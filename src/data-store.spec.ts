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
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataStore } from './data-store.ts';

const temp = (): DataStore => new DataStore(mkdtempSync(join(tmpdir(), 'store-')));
const issue = (number: number) => ({ number, title: `t${number}`, body: '', createdAt: '', labels: ['domain/a'] });

test('issues: saved one per file, read oldest first or by number, replaced by a reset', () => {
  const store = temp();
  store.resetIssues();
  for (const n of [10, 9, 100]) store.saveIssue(issue(n));
  expect(store.issues().map(i => i.number)).toEqual([9, 10, 100]);
  expect(store.issue(10)).toEqual(issue(10));
  expect(store.issue('100').title).toBe('t100');
  store.resetIssues();
  expect(store.issues()).toEqual([]);
});

test('labels and folder map: the folder rules of podman-desktop and the generic ones', () => {
  const store = temp();
  store.resetIssues();
  store.saveLabels({ 'domain/a': { names: ['domain/a 📖'], description: 'd' } });
  store.saveFolderDomains([
    { repository: '*', globalMappings: [{ pattern: 'tests/**', domain: 'QE' }] },
    { repository: 'https://github.com/podman-desktop/podman-desktop', mappings: [{ pattern: 'website/**', domain: 'Docs' }] },
    { repository: 'https://github.com/other/repo', mappings: [{ pattern: 'x/**', domain: 'X' }] },
  ]);
  expect(store.labels()).toEqual({ 'domain/a': { names: ['domain/a 📖'], description: 'd' } });
  expect(store.mappings()).toEqual([{ pattern: 'website/**', domain: 'Docs' }, { pattern: 'tests/**', domain: 'QE' }]);
});

test('runs: lines appended and read back by name, the report and the page written where it says', () => {
  const store = temp();
  expect(store.runNames()).toEqual([]);
  expect(store.readRun('m')).toEqual([]);
  store.appendRun('m', { issue: 1 });
  store.appendRun('m', { issue: 2 });
  store.appendRun('a', { issue: 3 });
  expect(store.readRun('m').map(l => l.issue)).toEqual([1, 2]);
  expect(store.runNames()).toEqual(['a', 'm']);
  expect(readFileSync(store.saveRunReport('m', '# m\n'), 'utf8')).toBe('# m\n');
  expect(store.runNames()).toEqual(['a', 'm']); // the .md is not a run
  expect(store.saveHtml('<p>x</p>')).toBe(join(store.dir, 'report.html'));
  expect(readFileSync(join(store.dir, 'report.html'), 'utf8')).toBe('<p>x</p>');
});
