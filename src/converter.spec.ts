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
import { Converter } from './converter.ts';

const converter = new Converter();

test('raw gh issue: candidate label keys only, body cleaned', () => {
  const i = converter.issue({ number: 1, title: 't', createdAt: '', body: '<!-- template -->\n- [x] done\nreal text', labels: [{ name: 'domain/containers' }, { name: 'domain/containers/inreview' }, { name: 'area/renderer 📈' }, { name: 'bug' }] });
  expect(i.labels).toEqual(['area/renderer', 'domain/containers']);
  expect(i.body).toBe('real text');
});

test('examples: triaged issues, older ones only when in the same repository', () => {
  const raw = [5, 50, 500].map(n => ({ number: n, title: '', body: '', createdAt: '', labels: [{ name: n === 500 ? 'area/renderer' : 'domain/qe' }] }));
  const issue = converter.issue({ number: 10, title: '', body: '', createdAt: '', labels: [] });
  expect(converter.examples(raw, issue, true).map(i => i.number)).toEqual([5]);
  expect(converter.examples(raw, issue, false).map(i => i.number)).toEqual([5, 50]);
});
