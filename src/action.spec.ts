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
import { Action, type ActionDeps } from './action.ts';
import { Inputs } from './inputs.ts';
import type { ColoredLabel, RawIssue, Result } from './types.ts';

const raw = (number: number, labels: string[] = [], createdAt = '2026-12-10T00:00:00Z'): RawIssue => ({ number, title: `t${number}`, body: '', createdAt, labels: labels.map(name => ({ name })) });
const now = Date.parse('2026-12-14T12:00:00Z');
const label = (name: string): ColoredLabel => ({ name, description: `about ${name}`, color: 'fff' });

// an Action on fakes: what GitHub holds, what the triager answers; `calls` records every write to GitHub
function setup(over: Partial<Inputs>, world: { issues?: RawIssue[]; repoLabels?: string[]; picked?: (n: number) => string[] } = {}) {
  const inputs = Object.assign(new Inputs(), { repo: 'o/r', labelsRepo: 'o/r', model: 'd3:2b' }, over);
  const calls: string[] = [], outputs: Record<string, string> = {}, summaries: string[] = [], logs: string[] = [];
  const issues = world.issues ?? [];
  const github: ActionDeps['github'] = {
    issue: (_repo, number) => issues.find(i => i.number === number)!,
    issues: () => issues,
    labels: repo => repo === inputs.labelsRepo ? ['domain/qe', 'area/tests 🚦'].map(label) : (world.repoLabels ?? []).map(label),
    folderDomains: () => [],
    createLabel: (repo, l) => { calls.push(`create ${repo} ${l.name} ${l.color}`); },
    editIssue: (repo, number, args) => { calls.push(`edit ${repo} ${number} ${args.join(' ')}`); },
  };
  const result = (labels: string[]): Result => ({ labels, probabilities: { domain: { 'domain/qe': 0.9 } }, stats: { seconds: 1, promptTokens: 0 }, explain: { similar: [], paths: [], held: [], confidence: {}, areas: [] } });
  const action = new Action({
    inputs, github, out: mkdtempSync(join(tmpdir(), 'action-')), now: () => now,
    triager: () => ({ triage: async issue => result((world.picked ?? (() => ['domain/qe']))(issue.number)) }),
    output: (name, value) => { outputs[name] = value; }, summary: text => { summaries.push(text); }, log: text => { logs.push(text); },
  });
  return { action, calls, outputs, summaries, logs };
}

test('an issue with a domain is skipped unless forced', () => {
  expect(setup({}).action.skipReason(raw(1, ['kind/bug']))).toBeUndefined();
  expect(setup({}).action.skipReason(raw(1, ['domain/qe']))).toContain('issue 1 already has domain/qe');
  expect(setup({ force: true }).action.skipReason(raw(1, ['domain/qe']))).toBeUndefined();
});

test('catch-up: no domain, in the window, older than an hour, oldest first, capped', () => {
  const issues = [
    raw(5, [], '2026-12-13T00:00:00Z'),
    raw(3, ['status/need-triage'], '2026-12-10T00:00:00Z'),
    raw(4, ['domain/qe'], '2026-12-12T00:00:00Z'), // triaged
    raw(2, [], '2026-12-01T00:00:00Z'), // before the window
    raw(6, [], '2026-12-14T11:30:00Z'), // its own run may still be going
    raw(7, [], '2026-12-14T10:00:00Z'),
  ];
  expect(setup({ days: 7, limit: 10 }).action.untriaged(issues).map(i => i.number)).toEqual([3, 5, 7]);
  expect(setup({ days: 7, limit: 2 }).action.untriaged(issues).map(i => i.number)).toEqual([3, 5]);
});

test('labels are added, status/need-triage is removed only when the issue has it', () => {
  const { action } = setup({});
  expect(action.editArgs(['domain/qe', 'area/tests 🚦'], raw(1, ['kind/bug']))).toEqual(['--add-label', 'domain/qe', '--add-label', 'area/tests 🚦']);
  expect(action.editArgs(['domain/qe'], raw(1, ['status/need-triage']))).toEqual(['--add-label', 'domain/qe', '--remove-label', 'status/need-triage']);
  expect(action.editArgs([], raw(1, ['status/need-triage']))).toEqual([]);
});

test('labels to create in another repository: the picked ones it does not have', () => {
  const source = [{ name: 'domain/qe', description: 'd', color: 'fff' }, { name: 'area/tests', description: 't', color: '000' }, { name: 'area/ci', description: '', color: '111' }];
  expect(setup({}).action.missingLabels(['domain/qe', 'area/tests'], source, ['area/tests'])).toEqual([source[0]]);
});

test('select: one issue, skipped when it has a domain; catch-up lists the untriaged ones', () => {
  const issues = [raw(1, ['domain/qe']), raw(2), raw(3)];
  const skipped = setup({ issue: 1 }, { issues });
  expect(skipped.action.select()).toEqual([]);
  expect(skipped.outputs.count).toBe('0');
  expect(skipped.logs[0]).toContain('::notice::issue 1 already has domain/qe');
  const forced = setup({ issue: 1, force: true }, { issues });
  expect(forced.action.select().map(i => i.number)).toEqual([1]);
  const catchUp = setup({ days: 7, limit: 10 }, { issues });
  expect(catchUp.action.select().map(i => i.number)).toEqual([2, 3]);
  expect(catchUp.outputs.count).toBe('2');
  expect(catchUp.logs[0]).toContain('catch-up: 2 open issue(s)');
});

test('triage: a dry run writes nothing to GitHub', async () => {
  const t = setup({ issue: 2, dryRun: true }, { issues: [raw(2, ['status/need-triage'])] });
  t.action.select();
  expect(await t.action.triage()).toBe(true);
  expect(t.calls).toEqual([]);
  expect(t.outputs.labels).toBe('["domain/qe"]');
  expect(t.summaries[0]).toContain('Dry run: nothing added.');
});

test('triage: one edit per issue, status/need-triage removed, result files written', async () => {
  const t = setup({ issue: 2 }, { issues: [raw(2, ['status/need-triage'])], picked: () => ['area/tests', 'domain/qe'] });
  t.action.select();
  expect(await t.action.triage()).toBe(true);
  expect(t.calls).toEqual(['edit o/r 2 --add-label area/tests 🚦 --add-label domain/qe --remove-label status/need-triage']);
  expect(t.outputs.results).toBe('{"2":["area/tests 🚦","domain/qe"]}');
});

test('triage: in another repository the missing labels are created first', async () => {
  const t = setup({ issue: 2, repo: 'me/fork' }, { issues: [raw(2)], repoLabels: ['area/tests 🚦'], picked: () => ['area/tests', 'domain/qe'] });
  t.action.select();
  await t.action.triage();
  expect(t.calls).toEqual(['create me/fork domain/qe fff', 'edit me/fork 2 --add-label area/tests 🚦 --add-label domain/qe']);
});

test('triage: one issue failing does not stop the others, and the step fails', async () => {
  const t = setup({ days: 7, limit: 10 }, { issues: [raw(2), raw(3), raw(4)], picked: n => { if (n === 3) throw new Error('ollama 500:\nboom'); return ['domain/qe']; } });
  t.action.select();
  expect(await t.action.triage()).toBe(false);
  expect(t.calls).toEqual(['edit o/r 2 --add-label domain/qe', 'edit o/r 4 --add-label domain/qe']);
  expect(t.logs).toContain('::error::issue 3: ollama 500: boom');
  expect(t.summaries.join('')).toContain('### Issue 3: failed, see the log');
  expect(t.outputs.results).toBe('{"2":["domain/qe"],"4":["domain/qe"]}');
  expect(t.outputs.labels).toBe('[]');
});
