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
import { Inputs } from './inputs.ts';

const env = { ISSUE: '12', REPO: 'o/r', MODEL: 'd3:2b', DRY_RUN: 'true', FORCE: 'false', LIMIT: '10' };

test('inputs: one of issue and untriaged-days, everything checked', () => {
  expect(Inputs.fromEnv(env)).toEqual(Object.assign(new Inputs(), { issue: 12, days: undefined, limit: 10, repo: 'o/r', labelsRepo: 'o/r', model: 'd3:2b', dryRun: true, force: false }));
  expect(Inputs.fromEnv({ ...env, ISSUE: '', UNTRIAGED_DAYS: '7', LABELS_REPO: 'a/b', LIMIT: '' })).toMatchObject({ issue: undefined, days: 7, limit: 10, labelsRepo: 'a/b' });
  expect(() => Inputs.fromEnv({ ...env, UNTRIAGED_DAYS: '7' })).toThrow('one of issue and untriaged-days');
  expect(() => Inputs.fromEnv({ ...env, ISSUE: '' })).toThrow('one of issue and untriaged-days');
  expect(() => Inputs.fromEnv({ ...env, ISSUE: '12; rm -rf /' })).toThrow('issue must be a number');
  expect(() => Inputs.fromEnv({ ...env, REPO: 'o/r --flag' })).toThrow('bad repo');
  expect(() => Inputs.fromEnv({ ...env, MODEL: '$(id)' })).toThrow('bad model');
  expect(() => Inputs.fromEnv({ ...env, DRY_RUN: 'yes' })).toThrow('true or false');
  expect(() => Inputs.fromEnv({ ...env, LIMIT: '0' })).toThrow('limit');
});
