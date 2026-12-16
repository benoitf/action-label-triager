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
import { Converter } from './converter.ts';
import { FolderMap } from './folder-map.ts';

test('folder hints: paths map to their domain, prose is not a path', () => {
  const folders = new FolderMap(new Converter().mappings([
    { repository: '*', mappings: [], globalMappings: [{ pattern: 'tests/**', domain: 'QE' }] },
    { repository: 'https://github.com/podman-desktop/podman-desktop', mappings: [{ pattern: 'website/docs/**', domain: 'Docs' }, { pattern: 'website/**', domain: 'Foundations' }, { pattern: 'extensions/kind/**', domain: 'Kubernetes' }], globalMappings: [] },
  ]));
  const hints = folders.hints({ title: 'x', body: 'see extensions/kind/src/a.ts and website/docs/intro.md, ask website/GitHub' });
  expect(hints).toContain('- extensions/kind/src/a.ts -> domain/kubernetes');
  expect(hints).toContain('- website/docs/intro.md -> domain/documentation');
  expect(hints).not.toContain('website/GitHub ->');
  expect(hints).toContain('- domain/qe: tests');
});
