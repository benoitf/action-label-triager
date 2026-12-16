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
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Converter } from './converter.ts';
import type { Issue, Labels, Line, Mapping } from './types.ts';

// The local files of the eval tooling (git-ignored): data/ written by collect, runs/ by eval, report.html by report.
export class DataStore {
  readonly dir: string;

  constructor(dir = join(import.meta.dirname, '../.local')) {
    this.dir = dir;
  }

  private data(...path: string[]): string {
    return join(this.dir, 'data', ...path);
  }

  labels(): Labels {
    return JSON.parse(readFileSync(this.data('labels.json'), 'utf8'));
  }

  mappings(): Mapping[] {
    return new Converter().mappings(JSON.parse(readFileSync(this.data('folder-domains.json'), 'utf8')));
  }

  // oldest first
  issues(): Issue[] {
    return readdirSync(this.data('issues'))
      .map(f => JSON.parse(readFileSync(this.data('issues', f), 'utf8')) as Issue)
      .sort((a, b) => a.number - b.number);
  }

  issue(number: number | string): Issue {
    return JSON.parse(readFileSync(this.data('issues', `${number}.json`), 'utf8'));
  }

  // collect: the issues are replaced, the rest is overwritten
  resetIssues(): void {
    rmSync(this.data('issues'), { recursive: true, force: true });
    mkdirSync(this.data('issues'), { recursive: true });
  }

  saveLabels(labels: Labels): void {
    writeFileSync(this.data('labels.json'), JSON.stringify(labels, null, 2));
  }

  saveFolderDomains(raw: unknown): void {
    writeFileSync(this.data('folder-domains.json'), JSON.stringify(raw, null, 2));
  }

  saveIssue(issue: Issue): void {
    writeFileSync(this.data('issues', `${issue.number}.json`), JSON.stringify(issue, null, 2));
  }

  // runs: one <name>.jsonl per eval run (one line per issue) and its <name>.md report
  private run(file: string): string {
    mkdirSync(join(this.dir, 'runs'), { recursive: true });
    return join(this.dir, 'runs', file);
  }

  runNames(): string[] {
    return readdirSync(this.run('')).filter(f => f.endsWith('.jsonl')).sort().map(f => f.replace('.jsonl', ''));
  }

  readRun(name: string): Line[] {
    return existsSync(this.run(`${name}.jsonl`)) ? readFileSync(this.run(`${name}.jsonl`), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  }

  appendRun(name: string, line: object): void {
    appendFileSync(this.run(`${name}.jsonl`), JSON.stringify(line) + '\n');
  }

  // returns the path written
  saveRunReport(name: string, markdown: string): string {
    writeFileSync(this.run(`${name}.md`), markdown);
    return this.run(`${name}.md`);
  }

  saveHtml(html: string): string {
    writeFileSync(join(this.dir, 'report.html'), html);
    return join(this.dir, 'report.html');
  }
}
