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
import { LabelPicker } from './label-picker.ts';
import type { Issue, Labels, RawIssue, Report, Result } from './types.ts';

// What a run shows about one issue: the uploaded result, the log, the section of the run summary.
export class Reporter {
  static readonly NEED_TRIAGE = 'status/need-triage';
  private readonly labels: Labels;
  private readonly uses = new Map<string, number>();
  private readonly repo: string;

  // rawIssues: the fetched issues, to know which spelling of a label is used most; repo: where the example issues live
  constructor(labels: Labels, rawIssues: RawIssue[], repo: string) {
    this.labels = labels;
    this.repo = repo;
    for (const l of rawIssues.flatMap(i => i.labels.map(x => x.name))) this.uses.set(l, (this.uses.get(l) ?? 0) + 1);
  }

  // the result with the real label names ("area/renderer 📈"), every option of every question best first
  report(result: Result, issue: Issue): Report {
    const real = (k: string): string => [...this.labels[k].names].sort((a, b) => (this.uses.get(b) ?? 0) - (this.uses.get(a) ?? 0))[0];
    const { 'domain also': also = {}, ...questions } = result.probabilities;
    const p: Record<string, number> = Object.assign({}, ...Object.values(questions));
    const best = LabelPicker.sorted(questions.domain ?? {})[0]?.[0];
    const { explain } = result;
    return {
      issue: issue.number, labels: result.labels.map(real), seconds: result.stats.seconds,
      scores: Object.fromEntries(result.labels.map(k => [real(k), (k.startsWith('domain/') && k !== best && k in also ? also[k] : p[k]) ?? null])),
      probabilities: Object.fromEntries(Object.entries(result.probabilities).map(([q, v]) => [q, Object.fromEntries(LabelPicker.sorted(v).map(([k, x]) => [k === 'none' ? k : real(k), x]))])),
      explain: {
        ...explain,
        similar: explain.similar.map(s => ({ number: s.number, title: s.title, labels: s.labels.map(real), score: s.score })),
        held: explain.held.map(real), areas: explain.areas.map(a => ({ ...a, label: real(a.label) })),
      },
    };
  }

  // the same, readable, for the log of the run (folded groups)
  log(r: Report): string {
    const pct = (x: number): string => `${Math.round(x * 100)}%`.padStart(4);
    const group = (title: string, lines: string[]): string => `::group::${title}\n${lines.join('\n') || '(none)'}\n::endgroup::`;
    const { explain } = r;
    const best = Object.keys(r.probabilities.domain ?? {})[0];
    return [
      group(`Similar past issues given as examples (${explain.similar.length})`, explain.similar.map(s => `${s.score.toFixed(2)}  https://github.com/${this.repo}/issues/${s.number}  ${s.title}  =>  ${s.labels.join(', ')}`)),
      group(`Paths named in the issue (${explain.paths.length})`, explain.paths.map(h => `${h.path} -> ${h.domain}`)),
      group(`Extension labels not offered: the issue does not name them (${explain.held.length})`, explain.held),
      ...Object.entries(r.probabilities).map(([q, probs]) =>
        group(q === 'domain also' ? 'domain also: the "yes" of each domain asked on its own' : `${q}: ${Object.keys(probs).length} options, confidence ${pct(explain.confidence[q] ?? 0).trim()}`, Object.entries(probs).map(([k, v]) => `${pct(v)}  ${k}`))),
      `Decision for issue ${r.issue} (${r.seconds.toFixed(1)} s):`,
      ...r.labels.filter(l => l.startsWith('domain/')).sort((a, b) => Number(b === best) - Number(a === best))
        .map(l => `  + ${l}  ${r.scores[l] === null ? '(fallback: no domain answered)' : `${pct(r.scores[l]!).trim()}  ${l === best ? 'best domain' : 'also: yes at 80% or more when asked on its own'}`}`),
      ...explain.areas.slice(0, 5).map(a => `  ${a.kept ? '+' : '-'} ${a.label}  ${pct(a.p).trim()}  ${a.why}`),
    ].join('\n');
  }

  // The section of one issue in the run summary. Shown as text: no issue text, only titles, in a code span or stripped.
  summary(r: Report, issue: RawIssue, { dryRun, model }: { dryRun: boolean; model: string }): string {
    const code = (s: unknown): string => '`' + String(s).replace(/`/g, "'") + '`';
    const pct = (x: number): string => `${Math.round(x * 100)}%`;
    const list = (items: string[]): string => items.map(code).join(', ');
    const top = (entries: [string, number][]): [string, number][] => entries.sort((a, b) => b[1] - a[1]).slice(0, 8);
    const d = top(Object.entries(r.probabilities.domain ?? {}));
    const a = top(Object.entries(r.probabilities).filter(([q]) => q.startsWith('area')).flatMap(([, probs]) => Object.entries(probs)).filter(([k]) => k !== 'none'));
    const cell = (e?: [string, number]): string => !e ? ' | ' : `${r.labels.includes(e[0]) ? `**${code(e[0])}**` : code(e[0])} | ${pct(e[1])}`;
    const { explain } = r;
    return [
      `### Labels for issue ${issue.number} ${code(issue.title)}`,
      '',
      `${dryRun ? 'Dry run: nothing added.' : 'Added.'} Model ${model}, ${Math.round(r.seconds * 10) / 10} s.`,
      '',
      '| label | probability |', '|---|---|',
      ...Object.entries(r.scores).map(([label, p]) => `| ${code(label)} | ${p === null ? 'fallback' : pct(p)} |`),
      '',
      `Already on the issue: ${list(issue.labels.map(l => l.name)) || 'none'}`,
      ...(issue.labels.some(l => l.name === Reporter.NEED_TRIAGE) ? ['', `${code(Reporter.NEED_TRIAGE)} ${dryRun ? 'would be removed' : 'removed'}.`] : []),
      '',
      `<details><summary>Candidates: what the model scored (confidence: domain ${pct(explain.confidence.domain ?? 0)}, area ${pct(explain.confidence.area ?? 0)})</summary>`,
      '',
      '| domain | % | area | % |', '|---|---|---|---|',
      ...Array.from({ length: Math.max(d.length, a.length) }, (_, n) => `| ${cell(d[n])} | ${cell(a[n])} |`),
      '',
      ...explain.areas.slice(0, 5).map(x => `- area ${code(x.label)} ${pct(x.p)}: ${x.why}`),
      ...(explain.held.length ? [`- not offered (the issue does not name that extension): ${list(explain.held)}`] : []),
      ...(explain.paths.length ? [`- paths named in the issue: ${explain.paths.map(h => `${code(h.path)} → ${h.domain}`).join(', ')}`] : []),
      '',
      '</details>',
      '',
      `<details><summary>Examples: the ${explain.similar.length} most similar past issues given to the model</summary>`,
      '',
      '| similarity | issue | labels |', '|---|---|---|',
      ...explain.similar.map(s => `| ${pct(s.score)} | [${s.number} ${s.title.replace(/[[\]|`<>]/g, '')}](https://github.com/${this.repo}/issues/${s.number}) | ${list(s.labels)} |`),
      '',
      '</details>',
      '',
    ].join('\n');
  }
}
