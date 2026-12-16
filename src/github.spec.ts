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
import { GitHub } from './github.ts';

test('gh is called with separate arguments, never a shell string', () => {
  const calls: string[][] = [];
  const github = new GitHub((...args) => { calls.push(args); return args[0] === 'api' ? Buffer.from('[{"repository":"*"}]').toString('base64') : '[]'; });
  github.issues('o/r', { state: 'open', search: 'created:>=2026-12-01', limit: 500 });
  github.issues('o/r', { state: 'all', limit: 150 });
  github.editIssue('o/r', 7, ['--add-label', 'area/tests 🚦']);
  github.createLabel('o/r', { name: 'domain/qe', description: 'a "quoted"; text', color: 'fff' });
  expect(github.folderDomains()).toEqual([{ repository: '*' }]);
  expect(calls.slice(0, 4)).toEqual([
    ['issue', 'list', '-R', 'o/r', '--state', 'open', '--search', 'created:>=2026-12-01', '--limit', '500', '--json', 'number,title,body,labels,createdAt'],
    ['issue', 'list', '-R', 'o/r', '--state', 'all', '--limit', '150', '--json', 'number,title,body,labels,createdAt'],
    ['issue', 'edit', '7', '-R', 'o/r', '--add-label', 'area/tests 🚦'],
    ['label', 'create', 'domain/qe', '-R', 'o/r', '--color', 'fff', '--description', 'a "quoted"; text'],
  ]);
});

test('one issue and the labels of a repository are parsed from what gh prints', () => {
  const calls: string[][] = [];
  const github = new GitHub((...args) => { calls.push(args); return args[0] === 'issue' ? '{"number":7,"title":"t","body":"","createdAt":"","labels":[]}' : '[{"name":"domain/qe","description":"d","color":"fff"}]'; });
  expect(github.issue('o/r', 7).number).toBe(7);
  expect(github.labels('o/r')).toEqual([{ name: 'domain/qe', description: 'd', color: 'fff' }]);
  expect(calls).toEqual([
    ['issue', 'view', '7', '-R', 'o/r', '--json', 'number,title,body,labels,createdAt'],
    ['label', 'list', '-R', 'o/r', '--limit', '500', '--json', 'name,description,color'],
  ]);
});
