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
import { HtmlReport } from './html-report.ts';

test('the page holds every run and only the evaluated issues, newest first; issue text cannot close the script', () => {
  const store = new DataStore(mkdtempSync(join(tmpdir(), 'store-')));
  store.resetIssues();
  for (const n of [1, 2, 3]) store.saveIssue({ number: n, title: `t${n}`, body: n === 2 ? '</script><b>x' : '', createdAt: '', labels: ['domain/a'] });
  store.appendRun('run-a', { issue: 1, predicted: ['domain/a'], seconds: 1.5, promptTokens: 9 });
  store.appendRun('run-b', { issue: 2, predicted: ['domain/b'], seconds: 2 });
  expect(new HtmlReport(store).write()).toBe(`2 issues, 2 runs: ${join(store.dir, 'report.html')}`);
  const html = readFileSync(join(store.dir, 'report.html'), 'utf8');
  expect(html.startsWith('<!doctype html>')).toBe(true);
  expect(html).not.toContain('</script><b>x');
  const data = JSON.parse(html.match(/^const D = (.*);$/m)![1]);
  expect(data.repo).toBe('podman-desktop/podman-desktop');
  expect(data.issues.map((i: { number: number }) => i.number)).toEqual([2, 1]);
  expect(data.issues[0].body).toBe('</script><b>x');
  expect(data.runs).toEqual({ 'run-a': { 1: { predicted: ['domain/a'], seconds: 1.5 } }, 'run-b': { 2: { predicted: ['domain/b'], seconds: 2 } } });
});
