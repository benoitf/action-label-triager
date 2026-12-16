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
import type { Issue, Labels, Mapping, RawIssue, RawLabel } from './types.ts';

// From what GitHub returns to what the model works with.
export class Converter {
  static readonly REPO = 'podman-desktop/podman-desktop';
  readonly repo: string;

  // repo: the repository whose folder rules are kept by mappings()
  constructor(repo = Converter.REPO) {
    this.repo = repo;
  }

  // "area/renderer 📈" -> "area/renderer": the model sees plain keys, and two labels that differ by an emoji are one
  key(name: string): string {
    return name.replace(/[^\x20-\x7e]/g, '').trim().toLowerCase();
  }

  // candidate labels: domain/* and area/*, without review state (domain/x/inreview) and PR-only ones
  isCandidate(name: string): boolean {
    return /^(domain|area)\//i.test(name) && !/\/(inreview|reviewed)$/.test(this.key(name)) && !/^(area\/e2e-full|domain\/dependency-)/.test(this.key(name));
  }

  // what a model cannot use: comments, pictures, checklists; cut short because prompt eval dominates on CPU
  cleanBody(body: string, max = 2000): string {
    return String(body ?? '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)|<img[^>]*>|<video[\s\S]*?<\/video>/g, '')
      .replace(/^\s*[-*] \[[ xX]\].*$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, max);
  }

  issue(i: RawIssue): Issue {
    return {
      number: i.number, title: i.title, body: this.cleanBody(i.body), createdAt: i.createdAt,
      labels: [...new Set(i.labels.map(l => l.name).filter(n => this.isCandidate(n)).map(n => this.key(n)))].sort(),
    };
  }

  // the description of each label on GitHub tells the model what it means (the label name when there is none)
  labels(raw: RawLabel[]): Labels {
    const labels: Labels = {};
    for (const { name, description } of raw.filter(l => this.isCandidate(l.name))) {
      const k = this.key(name);
      labels[k] ??= { names: [], description: '' };
      labels[k].names.push(name);
      labels[k].description ||= description || '';
    }
    return labels;
  }

  // folder-domains.json (issue-management/pdmn-dsktp-app): which folder of the code belongs to which domain
  mappings(raw: any[]): Mapping[] {
    return raw
      .filter(r => r.repository === '*' || String(r.repository).endsWith(`/${this.repo}`))
      .reverse() // repository rules before the generic ones
      .flatMap(r => [...(r.mappings ?? []), ...(r.globalMappings ?? [])]);
  }

  // examples: triaged issues (they have a domain label), older than the issue when both come from the same repository
  // (sameRepo false: the issue is in another repository, its number says nothing about the examples' age)
  examples(raw: RawIssue[], issue: Issue, sameRepo: boolean): Issue[] {
    return raw.map(r => this.issue(r)).filter(p => (!sameRepo || p.number < issue.number) && p.labels.some(l => l.startsWith('domain/')));
  }
}
