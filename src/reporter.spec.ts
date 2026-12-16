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
import { Reporter } from './reporter.ts';
import type { Report } from './types.ts';

const raw = (number: number, labels: string[] = []) => ({ number, title: `t${number}`, body: '', createdAt: '', labels: labels.map(name => ({ name })) });

test('summary of one issue', () => {
  const reporter = new Reporter({}, [], 'o/r');
  const r: Report = {
    issue: 9, labels: ['area/a', 'domain/x'], seconds: 1.26, scores: { 'area/a': 0.734, 'domain/x': null },
    probabilities: { domain: { 'domain/x': 0.9, 'domain/y': 0.1 }, area: { none: 0.2, 'area/a': 0.734 }, area2: { none: 0.9, 'area/z': 0.1 } },
    explain: {
      similar: [{ number: 4, title: 'a [b] | `c` <d>', labels: ['domain/x'], score: 0.081 }], paths: [{ path: 'a/b.ts', domain: 'domain/x' }], held: ['area/h'],
      confidence: { domain: 0.92, area: 0.75 }, areas: [{ label: 'area/a', p: 0.734, kept: true, why: 'kept' }],
    },
  };
  const dry = reporter.summary(r, { ...raw(9, ['status/need-triage']), title: 'a `tick`' }, { dryRun: true, model: 'd3:2b' });
  expect(dry).toContain("### Labels for issue 9 `a 'tick'`");
  expect(dry).toContain('Dry run: nothing added. Model d3:2b, 1.3 s.');
  expect(dry).toContain('| `area/a` | 73% |\n| `domain/x` | fallback |');
  expect(dry).toContain('`status/need-triage` would be removed.');
  expect(dry).toContain('(confidence: domain 92%, area 75%)');
  expect(dry).toContain('| **`domain/x`** | 90% | **`area/a`** | 73% |\n| `domain/y` | 10% | `area/z` | 10% |');
  expect(dry).toContain('- area `area/a` 73%: kept');
  expect(dry).toContain('- not offered (the issue does not name that extension): `area/h`');
  expect(dry).toContain('- paths named in the issue: `a/b.ts` → domain/x');
  expect(dry).toContain('| 8% | [4 a b  c d](https://github.com/o/r/issues/4) | `domain/x` |');
  const real = reporter.summary(r, raw(9), { dryRun: false, model: 'd3:2b' });
  expect(real).toContain('Added. Model d3:2b');
  expect(real).toContain('Already on the issue: none');
  expect(real).not.toContain('need-triage');
});

test('report and log: real label names, the second domain with its yes/no score', () => {
  const labels = { 'domain/a': { names: ['domain/a'], description: '' }, 'domain/b': { names: ['domain/b 📖', 'domain/b'], description: '' } };
  const reporter = new Reporter(labels, [raw(1, ['domain/b 📖'])], 'o/r');
  const r = reporter.report({
    labels: ['domain/a', 'domain/b'], stats: { seconds: 2, promptTokens: 0 },
    probabilities: { domain: { 'domain/b': 0.1, 'domain/a': 0.9 }, 'domain also': { 'domain/a': 0.99, 'domain/b': 0.85 } },
    explain: { similar: [], paths: [], held: [], confidence: { domain: 0.9 }, areas: [] },
  }, { number: 7, title: '', body: '', createdAt: '', labels: [] });
  expect(r.labels).toEqual(['domain/a', 'domain/b 📖']);
  expect(r.scores).toEqual({ 'domain/a': 0.9, 'domain/b 📖': 0.85 });
  const log = reporter.log(r);
  expect(log).toContain('Decision for issue 7 (2.0 s):\n  + domain/a  90%  best domain\n  + domain/b 📖  85%  also: yes at 80% or more when asked on its own');
});
