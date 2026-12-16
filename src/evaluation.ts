/**********************************************************************
 * Copyright (C) 2026 Red Hat, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * SPDX-License-Identifier: Apache-2.0
 ***********************************************************************/
import type { DataStore } from './data-store.ts';
import type { Scorer } from './scorer.ts';
import type { Triager } from './triager.ts';
import type { Line } from './types.ts';

// Replays collected issues through the triager and compares with the labels they really got.
export class Evaluation {
  private readonly store: DataStore;
  private readonly scorer: Scorer;
  private readonly log: (text: string) => void;

  constructor(store: DataStore, scorer: Scorer, log: (text: string) => void = text => console.log(text)) {
    this.store = store;
    this.scorer = scorer;
    this.log = log;
  }

  private pct(x: number): string {
    return `${Math.round(x * 100)}%`;
  }

  summary(lines: Line[]): Record<string, string> {
    const pct = (x: number): string => this.pct(x);
    const d = this.scorer.score(lines, 'domain/'), a = this.scorer.score(lines, 'area/'), all = this.scorer.score(lines);
    const avg = (f: (l: Line) => number): number => lines.reduce((s, l) => s + f(l), 0) / (lines.length || 1);
    return {
      issues: String(lines.length),
      'domain P/R': `${pct(d.micro.precision)}/${pct(d.micro.recall)}`,
      'domain exact': pct(d.exact),
      // the best domain or the second one is one of the expected ones
      'domain ok': pct(lines.filter(l => l.predicted.some(p => p.startsWith('domain/') && l.expected.includes(p))).length / (lines.length || 1)),
      // the specific extension labels (area/extension/*, area/extensions/compose) are exactly right, none included
      'ext ok': pct(this.scorer.score(lines.map(l => ({ expected: l.expected.filter(x => /^area\/extensions?\/./.test(x)), predicted: l.predicted.filter(x => /^area\/extensions?\/./.test(x)) }))).exact),
      'area P/R': `${pct(a.micro.precision)}/${pct(a.micro.recall)}`,
      'all F1': pct(all.micro.f1),
      'all exact': pct(all.exact),
      's/issue': avg(l => l.seconds).toFixed(1),
      'prompt tok': avg(l => l.promptTokens).toFixed(0),
    };
  }

  private table(rows: Record<string, string>[]): string {
    const cols = Object.keys(rows[0] ?? {});
    return [`| ${cols.join(' | ')} |`, `|${cols.map(() => '---').join('|')}|`, ...rows.map(r => `| ${cols.map(c => r[c]).join(' | ')} |`)].join('\n');
  }

  // one line per run
  compare(): string {
    return this.table(this.store.runNames().map(run => ({ run, ...this.summary(this.store.readRun(run)) })));
  }

  // Test set = the newest `test` issues (the first `only` of them); each one only sees older issues as examples.
  // pool n: only the n newest older issues as examples (0: none). Resumable: issues already in the run file are kept.
  async run(triager: Pick<Triager, 'triage'>, model: string, { test: size = 100, only = Infinity, pool = Infinity }: { test?: number; only?: number; pool?: number } = {}): Promise<string> {
    const pct = (x: number): string => this.pct(x);
    const issues = this.store.issues();
    const test = issues.slice(-size).slice(0, only);
    const name = model.replace(/[^\w.-]/g, '_') + (pool === Infinity ? '' : `-pool${pool}`);
    const done = new Set(this.store.readRun(name).map(l => l.issue));

    for (const [n, issue] of test.entries()) {
      if (done.has(issue.number)) continue;
      const { labels: predicted, stats, probabilities, explain } = await triager.triage(issue, pool ? issues.filter(p => p.number < issue.number).slice(-pool) : []);
      // probabilities and held: to study thresholds and the extension gate without asking the model again
      this.store.appendRun(name, { issue: issue.number, title: issue.title, expected: issue.labels, predicted, ...stats, probabilities, held: explain.held });
      const ok = predicted.join() === issue.labels.join() ? '=' : predicted.some(l => issue.labels.includes(l)) ? '~' : 'x';
      this.log(`${n + 1}/${test.length} ${ok} ${issue.number} ${stats.seconds.toFixed(1)}s  got ${predicted.join(', ') || '-'}  want ${issue.labels.join(', ')}`);
    }

    // report: only the issues of this test set, even if the file holds more
    const lines = this.store.readRun(name).filter(l => test.some(t => t.number === l.issue));
    const per = this.scorer.score(lines).perLabel;
    const confusions = new Map<string, number>();
    for (const l of lines) for (const p of l.predicted.filter(x => !l.expected.includes(x))) for (const e of l.expected.filter(x => !l.predicted.includes(x) && x.split('/')[0] === p.split('/')[0]))
      confusions.set(`${e} → ${p}`, (confusions.get(`${e} → ${p}`) ?? 0) + 1);
    const report = [
      `# ${name}`, this.table([this.summary(lines)]),
      '## Per label', this.table(Object.entries(per).sort((a, b) => b[1].tp + b[1].fn - (a[1].tp + a[1].fn)).map(([l, s]) =>
        ({ label: l, expected: String(s.tp + s.fn), predicted: String(s.tp + s.fp), precision: pct(s.precision), recall: pct(s.recall) }))),
      '## Most frequent confusions (expected → predicted)', [...confusions].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([c, n]) => `- ${c}: ${n}`).join('\n'),
    ].join('\n\n');
    return `\n${this.table([this.summary(lines)])}\n\nreport: ${this.store.saveRunReport(name, report + '\n')}`;
  }
}
