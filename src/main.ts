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
// Entry point of the action (action.yml): which issues to triage, then triage and label them.
//   node src/main.ts select   checks the inputs, writes $LABEL_TRIAGER_OUT/todo.json, output `count`
//   node src/main.ts triage   triages the issues of todo.json: run summary, labels added unless dry run
// Inputs come from the environment, see Inputs. GitHub is reached through `gh` (GH_TOKEN).
import { appendFileSync } from 'node:fs';
import { Action } from './action.ts';
import { DecisionModel } from './decision-model.ts';
import { FolderMap } from './folder-map.ts';
import { GitHub } from './github.ts';
import { Inputs } from './inputs.ts';
import { Triager } from './triager.ts';

const command = process.argv[2];
if (command !== 'select' && command !== 'triage') {
  console.log('usage: node src/main.ts select|triage   (inputs in the environment, see action.yml)');
  process.exit(command === '--help' ? 0 : 2);
}
let inputs: Inputs;
try { inputs = Inputs.fromEnv(process.env); } catch (e) { console.log(`::error::${(e as Error).message}`); process.exit(1); }
// outside a runner (no GITHUB_OUTPUT, no GITHUB_STEP_SUMMARY): printed
const write = (file: string | undefined, text: string): void => file ? appendFileSync(file, text) : void console.log(text);
const model = new DecisionModel(DecisionModel.fromArgs([]).url, inputs.model);
const action = new Action({
  inputs,
  github: new GitHub(),
  triager: (labels, mappings) => new Triager(model, labels, new FolderMap(mappings)),
  out: process.env.LABEL_TRIAGER_OUT ?? '.',
  output: (name, value) => write(process.env.GITHUB_OUTPUT, `${name}=${value}\n`),
  summary: text => write(process.env.GITHUB_STEP_SUMMARY, text),
});
if (command === 'select') action.select();
else if (!await action.triage()) process.exit(1);
