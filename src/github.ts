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
import { execFileSync } from 'node:child_process';
import type { ColoredLabel, RawIssue } from './types.ts';

export type Run = (...args: string[]) => string;

// Every call to GitHub, through `gh` (GH_TOKEN), called without a shell.
export class GitHub {
  static readonly FIELDS = 'number,title,body,labels,createdAt';
  private readonly run: Run;

  // run: what executes gh with these arguments and returns its output (a fake in the tests)
  constructor(run: Run = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] })) {
    this.run = run;
  }

  issue(repo: string, number: number): RawIssue {
    return JSON.parse(this.run('issue', 'view', String(number), '-R', repo, '--json', GitHub.FIELDS));
  }

  issues(repo: string, { state, limit, search }: { state: 'open' | 'all'; limit: number; search?: string }): RawIssue[] {
    return JSON.parse(this.run('issue', 'list', '-R', repo, '--state', state, ...(search ? ['--search', search] : []), '--limit', String(limit), '--json', GitHub.FIELDS));
  }

  labels(repo: string): ColoredLabel[] {
    return JSON.parse(this.run('label', 'list', '-R', repo, '--limit', '500', '--json', 'name,description,color'));
  }

  // which code folder belongs to which domain, kept by issue-management/pdmn-dsktp-app
  folderDomains(): any[] {
    return JSON.parse(Buffer.from(this.run('api', 'repos/issue-management/pdmn-dsktp-app/contents/folder-domains.json', '--jq', '.content'), 'base64').toString());
  }

  createLabel(repo: string, label: ColoredLabel): void {
    this.run('label', 'create', label.name, '-R', repo, '--color', label.color, '--description', label.description);
  }

  // args: --add-label / --remove-label pairs
  editIssue(repo: string, number: number, args: string[]): void {
    this.run('issue', 'edit', String(number), '-R', repo, ...args);
  }
}
