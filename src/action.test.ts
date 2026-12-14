import { expect, test } from 'bun:test';
import { checkInputs, editArgs, missingLabels, skipReason, summary, untriaged } from '../action.ts';
import type { Report } from '../triage.ts';

const raw = (number: number, labels: string[] = [], createdAt = '2026-12-10T00:00:00Z') => ({ number, title: `t${number}`, body: '', createdAt, labels: labels.map(name => ({ name })) });
const env = { ISSUE: '12', REPO: 'o/r', MODEL: 'd3:2b', DRY_RUN: 'true', FORCE: 'false', LIMIT: '10' };

test('inputs: one of issue and untriaged-days, everything checked', () => {
  expect(checkInputs(env)).toEqual({ issue: 12, days: undefined, limit: 10, repo: 'o/r', labelsRepo: 'o/r', model: 'd3:2b', dryRun: true, force: false });
  expect(checkInputs({ ...env, ISSUE: '', UNTRIAGED_DAYS: '7', LABELS_REPO: 'a/b', LIMIT: '' })).toMatchObject({ issue: undefined, days: 7, limit: 10, labelsRepo: 'a/b' });
  expect(() => checkInputs({ ...env, UNTRIAGED_DAYS: '7' })).toThrow('one of issue and untriaged-days');
  expect(() => checkInputs({ ...env, ISSUE: '' })).toThrow('one of issue and untriaged-days');
  expect(() => checkInputs({ ...env, ISSUE: '12; rm -rf /' })).toThrow('issue must be a number');
  expect(() => checkInputs({ ...env, REPO: 'o/r --flag' })).toThrow('bad repo');
  expect(() => checkInputs({ ...env, MODEL: '$(id)' })).toThrow('bad model');
  expect(() => checkInputs({ ...env, DRY_RUN: 'yes' })).toThrow('true or false');
  expect(() => checkInputs({ ...env, LIMIT: '0' })).toThrow('limit');
});

test('an issue with a domain is skipped unless forced', () => {
  expect(skipReason(raw(1, ['kind/bug']), false)).toBeUndefined();
  expect(skipReason(raw(1, ['domain/qe']), false)).toContain('issue 1 already has domain/qe');
  expect(skipReason(raw(1, ['domain/qe']), true)).toBeUndefined();
});

test('catch-up: no domain, in the window, older than an hour, oldest first, capped', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  const issues = [
    raw(5, [], '2026-12-13T00:00:00Z'),
    raw(3, ['status/need-triage'], '2026-12-10T00:00:00Z'),
    raw(4, ['domain/qe'], '2026-12-12T00:00:00Z'), // triaged
    raw(2, [], '2026-12-01T00:00:00Z'), // before the window
    raw(6, [], '2026-12-14T11:30:00Z'), // its own run may still be going
    raw(7, [], '2026-12-14T10:00:00Z'),
  ];
  expect(untriaged(issues, { days: 7, limit: 10, now }).map(i => i.number)).toEqual([3, 5, 7]);
  expect(untriaged(issues, { days: 7, limit: 2, now }).map(i => i.number)).toEqual([3, 5]);
});

test('labels are added, status/need-triage is removed only when the issue has it', () => {
  expect(editArgs(['domain/qe', 'area/tests 🚦'], raw(1, ['kind/bug']))).toEqual(['--add-label', 'domain/qe', '--add-label', 'area/tests 🚦']);
  expect(editArgs(['domain/qe'], raw(1, ['status/need-triage']))).toEqual(['--add-label', 'domain/qe', '--remove-label', 'status/need-triage']);
  expect(editArgs([], raw(1, ['status/need-triage']))).toEqual([]);
});

test('labels to create in another repository: the picked ones it does not have', () => {
  const source = [{ name: 'domain/qe', description: 'd', color: 'fff' }, { name: 'area/tests', description: 't', color: '000' }, { name: 'area/ci', description: '', color: '111' }];
  expect(missingLabels(['domain/qe', 'area/tests'], source, ['area/tests'])).toEqual([source[0]]);
});

test('summary of one issue', () => {
  const r: Report = {
    issue: 9, labels: ['area/a', 'domain/x'], seconds: 1.26, scores: { 'area/a': 0.734, 'domain/x': null },
    probabilities: { domain: { 'domain/x': 0.9, 'domain/y': 0.1 }, area: { none: 0.2, 'area/a': 0.734 }, area2: { none: 0.9, 'area/z': 0.1 } },
    explain: {
      similar: [{ number: 4, title: 'a [b] | `c` <d>', labels: ['domain/x'], score: 0.081 }], paths: [{ path: 'a/b.ts', domain: 'domain/x' }], held: ['area/h'],
      confidence: { domain: 0.92, area: 0.75 }, areas: [{ label: 'area/a', p: 0.734, kept: true, why: 'kept' }],
    },
  };
  const dry = summary(r, { ...raw(9, ['status/need-triage']), title: 'a `tick`' }, { dryRun: true, model: 'd3:2b', repo: 'o/r' });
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
  const real = summary(r, raw(9), { dryRun: false, model: 'd3:2b', repo: 'o/r' });
  expect(real).toContain('Added. Model d3:2b');
  expect(real).toContain('Already on the issue: none');
  expect(real).not.toContain('need-triage');
});
