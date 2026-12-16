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
type Env = Record<string, string | undefined>;

// The inputs of the action. They come from the environment (ISSUE, UNTRIAGED_DAYS, LIMIT, REPO, LABELS_REPO,
// MODEL, DRY_RUN, FORCE), never from the command line, and are all checked before anything is run.
export class Inputs {
  // one of `issue` (that issue) and `days` (catch-up: the recent issues with no domain)
  issue: number | undefined;
  days: number | undefined;
  limit = 10;
  repo = '';
  labelsRepo = '';
  model = '';
  dryRun = false;
  force = false;

  static fromEnv(env: Env): Inputs {
    const v = (name: string): string => (env[name] ?? '').trim();
    const repoRe = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
    const fail = (message: string): never => { throw new Error(message); };
    for (const name of ['ISSUE', 'UNTRIAGED_DAYS']) if (v(name) && !/^[1-9][0-9]{0,8}$/.test(v(name))) fail(`${name.toLowerCase().replace('_', '-')} must be a number`);
    if (!v('ISSUE') === !v('UNTRIAGED_DAYS')) fail('give one of issue and untriaged-days');
    if (!/^[1-9][0-9]{0,2}$/.test(v('LIMIT') || '10')) fail('limit must be a number from 1 to 999');
    if (!repoRe.test(v('REPO'))) fail('bad repo');
    if (v('LABELS_REPO') && !repoRe.test(v('LABELS_REPO'))) fail('bad labels-repo');
    if (!/^[A-Za-z0-9._/-]+(:[A-Za-z0-9._-]+)?$/.test(v('MODEL'))) fail('bad model');
    for (const name of ['DRY_RUN', 'FORCE']) if (!/^(true|false)$/.test(v(name) || 'false')) fail('dry-run and force are true or false');
    return Object.assign(new Inputs(), {
      issue: v('ISSUE') ? Number(v('ISSUE')) : undefined, days: v('UNTRIAGED_DAYS') ? Number(v('UNTRIAGED_DAYS')) : undefined,
      limit: Number(v('LIMIT') || '10'), repo: v('REPO'), labelsRepo: v('LABELS_REPO') || v('REPO'), model: v('MODEL'),
      dryRun: v('DRY_RUN') === 'true', force: v('FORCE') === 'true',
    });
  }
}
