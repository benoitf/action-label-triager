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
import { SimilarIssues } from './similar-issues.ts';

test('the closest issues first, with their score', () => {
  const issue = (number: number, title: string) => ({ number, title, body: '', createdAt: '', labels: [] });
  const pool = [issue(1, 'kubernetes context switch fails'), issue(2, 'container list does not refresh'), issue(3, 'refresh the container list after pull')];
  const found = new SimilarIssues(pool).find(issue(9, 'container list refresh is slow'), 2);
  expect(found.map(f => f.number)).toEqual([2, 3]);
  expect(found[0].score).toBeGreaterThan(found[1].score);
});
