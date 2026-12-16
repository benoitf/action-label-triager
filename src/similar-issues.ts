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
import type { Issue, Similar } from './types.ts';

// The past issues closest to one issue, given to the model as examples.
// TF-IDF cosine over title + body: no embedding model to download or run on the CPU runner
// ponytail: plain bag of words, swap for ollama /api/embed if the eval says similarity is the weak point
export class SimilarIssues {
  private readonly pool: Issue[];

  constructor(pool: Issue[]) {
    this.pool = pool;
  }

  private words(s: string): string[] {
    return s.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) ?? [];
  }

  find(issue: Issue, n = 5): Similar[] {
    const pool = this.pool;
    const df = new Map<string, number>();
    const docs = pool.map(p => new Set(this.words(p.title + ' ' + p.body)));
    for (const d of docs) for (const w of d) df.set(w, (df.get(w) ?? 0) + 1);
    const vec = (ws: Iterable<string>): Map<string, number> => new Map([...ws].map(w => [w, Math.log((pool.length + 1) / ((df.get(w) ?? 0) + 1))]));
    const norm = (v: Map<string, number>): number => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
    const q = vec(new Set(this.words(issue.title + ' ' + issue.body)));
    return docs
      .map((d, i) => { const v = vec(d); let dot = 0; for (const [w, x] of q) dot += x * (v.get(w) ?? 0); return { i, s: dot / norm(q) / norm(v) }; })
      .sort((a, b) => b.s - a.s).slice(0, n).map(({ i, s }) => ({ ...pool[i], score: s }));
  }
}
