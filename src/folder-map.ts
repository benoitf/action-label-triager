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
import { matchesGlob } from 'node:path';
import type { Issue, Mapping } from './types.ts';

type Text = Pick<Issue, 'title' | 'body'>;

// Which folder of the code belongs to which domain (folder-domains.json), and what that says about one issue.
export class FolderMap {
  private readonly mappings: Mapping[];

  constructor(mappings: Mapping[]) {
    this.mappings = mappings;
  }

  private domainKey(d: string): string {
    return d === 'Docs' ? 'domain/documentation' : `domain/${d.toLowerCase().replace(/ /g, '-')}`;
  }

  // paths named in the issue, with the domain of the first matching folder rule
  hits(issue: Text): { path: string; domain: string }[] {
    // a file name or 3+ segments: prose like "website/GitHub" is not a path
    const paths = [...new Set((issue.title + ' ' + issue.body).match(/[\w@.-]+(?:\/[\w@.-]+)+/g) ?? [])].filter(p => /\.\w+$/.test(p) || p.split('/').length > 2);
    return paths.flatMap(path => { const hit = this.mappings.find(({ pattern }) => matchesGlob(path, pattern)); return hit ? [{ path, domain: this.domainKey(hit.domain) }] : []; }).slice(0, 10);
  }

  // domain -> folders, and the domain of each path the issue names
  hints(issue: Text): string {
    const byDomain = new Map<string, Set<string>>();
    for (const { pattern, domain } of this.mappings) {
      const k = this.domainKey(domain);
      if (!byDomain.has(k)) byDomain.set(k, new Set());
      byDomain.get(k)!.add(pattern.replace(/^\*\*\//, '').replace(/\/?\*+$/, '').replace(/\*/g, ''));
    }
    const hits = this.hits(issue).map(h => `- ${h.path} -> ${h.domain}`);
    return `Where the code of each domain lives:\n${[...byDomain].map(([k, f]) => `- ${k}: ${[...f].join(', ')}`).join('\n')}` +
      (hits.length ? `\n\nPaths named in the issue and their domain:\n${hits.join('\n')}` : '');
  }
}
