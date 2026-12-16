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
// Collect labels and the last issues of podman-desktop/podman-desktop into .local/data/. Read-only: gh GETs only.
//   bun src/collect.ts [--limit 500]
import { Collector } from './collector.ts';
import { Converter } from './converter.ts';
import { DataStore } from './data-store.ts';
import { GitHub } from './github.ts';

const limit = Number(process.argv[process.argv.indexOf('--limit') + 1]) || 500;
console.log(new Collector(new GitHub(), new DataStore(), new Converter()).collect(limit));
