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
// Replay collected issues through the triager and compare with the labels they really got.
//   bun src/eval.ts [--model d3:2b] [--url u] [--test 100] [--only n] [--pool n]
//   bun src/eval.ts --compare
// Test set = the newest `--test` issues; each one only sees older issues as examples. Resumable.
import { DataStore } from './data-store.ts';
import { DecisionModel } from './decision-model.ts';
import { Evaluation } from './evaluation.ts';
import { FolderMap } from './folder-map.ts';
import { Scorer } from './scorer.ts';
import { Triager } from './triager.ts';

const argv = process.argv.slice(2);
const store = new DataStore();
const evaluation = new Evaluation(store, new Scorer());
if (argv.includes('--compare')) {
  console.log(evaluation.compare());
  process.exit(0);
}
const num = (name: string): number | undefined => { const i = argv.indexOf(`--${name}`); return i >= 0 ? Number(argv[i + 1]) : undefined; };
const model = DecisionModel.fromArgs(argv);
const triager = new Triager(model, store.labels(), new FolderMap(store.mappings()));
console.log(await evaluation.run(triager, model.model, { test: num('test'), only: num('only'), pool: num('pool') }));
