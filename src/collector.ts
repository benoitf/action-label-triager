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
import type { Converter } from './converter.ts';
import type { DataStore } from './data-store.ts';
import type { GitHub } from './github.ts';

// Collects labels and the last issues of a repository into the data store. Read-only on GitHub: gh GETs only.
export class Collector {
  private readonly github: Pick<GitHub, 'labels' | 'issues' | 'folderDomains'>;
  private readonly store: DataStore;
  private readonly converter: Converter;

  constructor(github: Pick<GitHub, 'labels' | 'issues' | 'folderDomains'>, store: DataStore, converter: Converter) {
    this.github = github;
    this.store = store;
    this.converter = converter;
  }

  // returns what to print
  collect(limit: number): string {
    this.store.resetIssues();
    const labels = this.converter.labels(this.github.labels(this.converter.repo));
    this.store.saveLabels(labels);
    this.store.saveFolderDomains(this.github.folderDomains());
    let kept = 0;
    for (const raw of this.github.issues(this.converter.repo, { state: 'all', limit })) {
      const issue = this.converter.issue(raw);
      // every issue gets a domain: one without a domain label was not triaged, no ground truth
      if (!issue.labels.some(l => l.startsWith('domain/'))) continue;
      this.store.saveIssue(issue);
      kept++;
    }
    return `${Object.keys(labels).length} labels, ${kept} issues with a domain label among the last ${limit} in ${this.store.dir}/data`;
  }
}
