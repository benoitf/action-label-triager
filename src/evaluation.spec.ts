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
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataStore } from './data-store.ts';
import { Evaluation } from './evaluation.ts';
import { HtmlReport } from './html-report.ts';
import { Scorer } from './scorer.ts';
import type { Issue, Result } from './types.ts';

test('run: the newest issues, each with only older ones as examples, resumable; then compare and the HTML page', async () => {
  const store = new DataStore(mkdtempSync(join(tmpdir(), 'store-')));
  store.resetIssues();
  for (const n of [1, 2, 3, 4]) store.saveIssue({ number: n, title: `t${n}`, body: '', createdAt: '', labels: [n === 4 ? 'domain/b' : 'domain/a'] });
  const seen: [number, number[]][] = [];
  const triager = { triage: async (issue: Issue, pool: Issue[]): Promise<Result> => {
    seen.push([issue.number, pool.map(p => p.number)]);
    return { labels: ['domain/a'], probabilities: {}, stats: { seconds: 2, promptTokens: 10 }, explain: { similar: [], paths: [], held: [], confidence: {}, areas: [] } };
  } };
  const evaluation = new Evaluation(store, new Scorer(), () => {});
  const out = await evaluation.run(triager, 'd3:2b', { test: 2 });
  expect(seen).toEqual([[3, [1, 2]], [4, [1, 2, 3]]]);
  expect(out).toContain('| 2 | 50%/50% | 50% | 50% |');
  expect(out).toContain(join(store.dir, 'runs', 'd3_2b.md'));
  await evaluation.run(triager, 'd3:2b', { test: 3 });
  expect(seen.map(s => s[0])).toEqual([3, 4, 2]); // 3 and 4 were already in the run file
  expect(evaluation.compare()).toContain('| d3_2b | 3 | 67%/67% |');
  expect(new HtmlReport(store).write()).toContain('3 issues, 1 runs');
});
