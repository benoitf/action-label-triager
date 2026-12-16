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
import { Collector } from './collector.ts';
import { Converter } from './converter.ts';
import { DataStore } from './data-store.ts';

test('collect: labels, folder map and the triaged issues only, read back from the store', () => {
  const store = new DataStore(mkdtempSync(join(tmpdir(), 'store-')));
  const issue = (number: number, labels: string[]) => ({ number, title: `t${number}`, body: 'b', createdAt: '', labels: labels.map(name => ({ name })) });
  const github = {
    labels: () => [{ name: 'domain/qe', description: 'tests', color: 'fff' }, { name: 'kind/bug', description: '', color: '000' }],
    issues: () => [issue(2, ['domain/qe']), issue(1, ['kind/bug']), issue(3, ['domain/qe', 'kind/bug'])],
    folderDomains: () => [{ repository: '*', globalMappings: [{ pattern: 'tests/**', domain: 'QE' }] }],
  };
  expect(new Collector(github, store, new Converter()).collect(500)).toContain('1 labels, 2 issues with a domain label among the last 500');
  expect(store.labels()).toEqual({ 'domain/qe': { names: ['domain/qe'], description: 'tests' } });
  expect(store.issues().map(i => [i.number, i.labels])).toEqual([[2, ['domain/qe']], [3, ['domain/qe']]]);
  expect(store.mappings()).toEqual([{ pattern: 'tests/**', domain: 'QE' }]);
});
