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
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Converter } from './converter.ts';
import type { GitHub } from './github.ts';
import type { Inputs } from './inputs.ts';
import { Reporter } from './reporter.ts';
import type { Triager } from './triager.ts';
import type { ColoredLabel, Labels, Mapping, RawIssue } from './types.ts';

export type ActionDeps = {
  inputs: Inputs;
  github: Pick<GitHub, 'issue' | 'issues' | 'labels' | 'folderDomains' | 'createLabel' | 'editIssue'>;
  // built once the labels and the folder map are fetched
  triager: (labels: Labels, mappings: Mapping[]) => Pick<Triager, 'triage'>;
  out: string; // folder of todo.json and of what is uploaded
  output: (name: string, value: string) => void; // an output of the step
  summary: (text: string) => void; // appended to the run summary
  log?: (text: string) => void;
  now?: () => number;
};

// The two steps of the action: which issues to triage (select), then triage and label them (triage).
export class Action {
  private readonly inputs: Inputs;
  private readonly github: ActionDeps['github'];
  private readonly triager: ActionDeps['triager'];
  private readonly out: string;
  private readonly output: ActionDeps['output'];
  private readonly writeSummary: ActionDeps['summary'];
  private readonly log: (text: string) => void;
  private readonly now: () => number;

  constructor(deps: ActionDeps) {
    this.inputs = deps.inputs;
    this.github = deps.github;
    this.triager = deps.triager;
    this.out = deps.out;
    this.output = deps.output;
    this.writeSummary = deps.summary;
    this.log = deps.log ?? (text => console.log(text));
    this.now = deps.now ?? (() => Date.now());
    mkdirSync(this.out, { recursive: true });
  }

  private domains(issue: RawIssue): string[] {
    return issue.labels.map(l => l.name).filter(n => n.startsWith('domain/'));
  }

  // an issue that already has a domain is left alone, before the model is even installed
  skipReason(issue: RawIssue): string | undefined {
    return this.domains(issue).length && !this.inputs.force ? `issue ${issue.number} already has ${this.domains(issue).join(', ')}: nothing to do (force: true to triage it anyway)` : undefined;
  }

  // catch-up: issues with no domain created in the last `days` days, oldest first, at most `limit`.
  // Not the ones of the last hour: the run started by their own "opened" event may still be going.
  untriaged(issues: RawIssue[]): RawIssue[] {
    const age = (i: RawIssue): number => this.now() - Date.parse(i.createdAt);
    return issues.filter(i => !this.domains(i).length && age(i) >= 3600e3 && age(i) <= this.inputs.days! * 86400e3).sort((a, b) => a.number - b.number).slice(0, this.inputs.limit);
  }

  // `gh issue edit` arguments: never removes a label, except status/need-triage when the issue has it (it is triaged now)
  editArgs(labels: string[], issue: RawIssue): string[] {
    return !labels.length ? [] : [
      ...labels.flatMap(l => ['--add-label', l]),
      ...(issue.labels.some(l => l.name === Reporter.NEED_TRIAGE) ? ['--remove-label', Reporter.NEED_TRIAGE] : []),
    ];
  }

  // labels of labels-repo that the repository of the issue does not have yet: created with the same color and description
  missingLabels(picked: string[], source: ColoredLabel[], existing: string[]): ColoredLabel[] {
    return source.filter(l => picked.includes(l.name) && !existing.includes(l.name));
  }

  // writes todo.json and the output `count`
  select(): RawIssue[] {
    const i = this.inputs;
    let todo: RawIssue[];
    if (i.issue !== undefined) {
      const issue = this.github.issue(i.repo, i.issue);
      const reason = this.skipReason(issue);
      if (reason) this.log(`::notice::${reason}`);
      todo = reason ? [] : [issue];
    } else {
      const since = new Date(this.now() - i.days! * 86400e3).toISOString().slice(0, 10);
      todo = this.untriaged(this.github.issues(i.repo, { state: 'open', search: `created:>=${since}`, limit: 500 }));
      this.log(`::notice::catch-up: ${todo.length} open issue(s) with no domain label created in the last ${i.days} day(s)${todo.length ? `: ${todo.map(t => t.number).join(', ')}` : ''}`);
    }
    writeFileSync(join(this.out, 'todo.json'), JSON.stringify(todo));
    this.output('count', String(todo.length));
    return todo;
  }

  // triages the issues of todo.json: run summary, labels added unless dry run. false when an issue failed.
  async triage(): Promise<boolean> {
    const i = this.inputs, out = this.out;
    const todo: RawIssue[] = JSON.parse(readFileSync(join(out, 'todo.json'), 'utf8'));
    // read once for every issue: the labels and the last 150 issues (examples) of labels-repo, the folder -> domain map
    const rawLabels = this.github.labels(i.labelsRepo);
    // examples: ~100 triaged issues; 50 or 100 score as well as 320 in the eval, none loses a third of the areas
    const rawIssues = this.github.issues(i.labelsRepo, { state: 'all', limit: 150 });
    const folders = this.github.folderDomains();
    writeFileSync(join(out, 'labels.json'), JSON.stringify(rawLabels));
    writeFileSync(join(out, 'issues.json'), JSON.stringify(rawIssues));
    writeFileSync(join(out, 'folder-domains.json'), JSON.stringify(folders));
    const converter = new Converter(i.labelsRepo);
    const labels = converter.labels(rawLabels);
    const triager = this.triager(labels, converter.mappings(folders));
    const reporter = new Reporter(labels, rawIssues, i.labelsRepo);
    let existing: string[] | undefined; // label names of the repository of the issues, read when a label may be missing there
    const results: Record<number, string[]> = {};
    const failed: number[] = [];
    for (const raw of todo) {
      try {
        const issue = converter.issue(raw);
        const r = reporter.report(await triager.triage(issue, converter.examples(rawIssues, issue, i.repo === i.labelsRepo)), issue);
        mkdirSync(join(out, String(raw.number)), { recursive: true });
        writeFileSync(join(out, String(raw.number), 'issue.json'), JSON.stringify(raw, null, 2));
        writeFileSync(join(out, String(raw.number), 'result.json'), JSON.stringify(r, null, 2));
        this.log(reporter.log(r));
        if (!i.dryRun) {
          if (i.repo !== i.labelsRepo) {
            existing ??= this.github.labels(i.repo).map(l => l.name);
            // an existing label is never changed
            for (const l of this.missingLabels(r.labels, rawLabels, existing)) { this.github.createLabel(i.repo, l); existing.push(l.name); }
          }
          const args = this.editArgs(r.labels, raw);
          if (args.length) this.github.editIssue(i.repo, raw.number, args);
        }
        this.writeSummary(reporter.summary(r, raw, { dryRun: i.dryRun, model: i.model }));
        results[raw.number] = r.labels;
      } catch (e) {
        // one issue failing does not stop the others
        failed.push(raw.number);
        this.log(`::error::issue ${raw.number}: ${String((e as Error).message).replace(/\s+/g, ' ')}`);
        this.writeSummary(`### Issue ${raw.number}: failed, see the log\n\n`);
      }
    }
    this.output('labels', JSON.stringify(i.issue !== undefined ? results[i.issue] ?? [] : []));
    this.output('results', JSON.stringify(results));
    return !failed.length;
  }
}
