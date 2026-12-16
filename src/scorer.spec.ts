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
import { Scorer } from './scorer.ts';

test('micro precision, recall, exact match, per prefix', () => {
  const scorer = new Scorer();
  const rows = [
    { expected: ['domain/a', 'area/x'], predicted: ['domain/a', 'area/y'] }, // domain exact, area wrong
    { expected: ['domain/b'], predicted: ['domain/a', 'domain/b'] },         // domain fp
    { expected: [], predicted: [] },
  ];
  const all = scorer.score(rows);
  expect([all.micro.tp, all.micro.fp, all.micro.fn]).toEqual([2, 2, 1]);
  expect(all.micro.precision).toBe(0.5);
  expect(all.exact).toBeCloseTo(1 / 3);
  const d = scorer.score(rows, 'domain/');
  expect(d.exact).toBeCloseTo(2 / 3);
  expect(d.perLabel['domain/a']).toMatchObject({ tp: 1, fp: 1, fn: 0 });
  expect(scorer.score(rows, 'area/').micro.recall).toBe(0);
});
