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
// Triage one collected issue against the rest of .local/data, with a local Ollama. Nothing is written anywhere.
//   node src/triage.ts <issue number of .local/data> [--model d3:2b] [--url u]
import { DataStore } from './data-store.ts';
import { DecisionModel } from './decision-model.ts';
import { FolderMap } from './folder-map.ts';
import { Triager } from './triager.ts';

const argv = process.argv.slice(2);
if (argv.includes('--help') || !argv.length) {
  console.log('usage: node src/triage.ts <issue number of .local/data> [--model d3:2b] [--url u]');
  process.exit(argv.length ? 0 : 2);
}
const store = new DataStore();
const issue = store.issue(argv[0]);
const triager = new Triager(DecisionModel.fromArgs(argv), store.labels(), new FolderMap(store.mappings()));
const result = await triager.triage(issue, store.issues().filter(p => p.number < issue.number));
console.log(JSON.stringify({ issue: issue.number, suggested: result.labels, actual: issue.labels, seconds: result.stats.seconds }, null, 2));
