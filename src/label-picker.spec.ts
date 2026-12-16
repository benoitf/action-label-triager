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
import { LabelPicker } from './label-picker.ts';

const picker = new LabelPicker();

test('one domain, areas only above 0.3 and when none does not win', () => {
  expect(picker.pick({ 'domain/a': 0.2, 'domain/b': 0.7 }, { none: 0.1, 'area/x': 0.5, 'area/y': 0.35, 'area/z': 0.31 })).toEqual(['domain/b', 'area/x', 'area/y']);
  expect(picker.pick({ 'domain/a': 1 }, { none: 0.6, 'area/x': 0.4 })).toEqual(['domain/a']);
  expect(picker.pick({ 'domain/a': 1 }, { none: 0.2, 'area/x': 0.25 })).toEqual(['domain/a']);
});

test('a specific extension label only when the issue names it', () => {
  const labels = new Converter().labels([{ name: 'area/extension/podman 🦭', description: '' }, { name: 'area/extensions/compose 🎹', description: '' }, { name: 'area/renderer 📈', description: '' }]);
  expect(picker.offered(labels, 'The container list does not refresh')).toEqual(['area/renderer']);
  expect(picker.offered(labels, 'podman machine fails to start, docker compose up')).toEqual(['area/extension/podman', 'area/extensions/compose', 'area/renderer']);
});

test('area reasons: kept, below 30%, already 2, none wins', () => {
  const reasons = (area: Record<string, number>) => picker.areaReasons(area).map(a => `${a.label}:${a.why}`);
  expect(reasons({ none: 0.05, 'area/x': 0.4, 'area/y': 0.35, 'area/z': 0.32, 'area/w': 0.1 }))
    .toEqual(['area/x:kept', 'area/y:kept', 'area/z:already 2 areas', 'area/w:below 30%']);
  expect(reasons({ none: 0.55, 'area/x': 0.45 })).toEqual(['area/x:"none" wins (55%)']);
});

test('areas over two questions: none is judged per question, the later questions need 70%, 2 areas at most in all', () => {
  expect(picker.pick({ 'domain/a': 1 }, { none: 0.1, 'area/x': 0.6, 'area/y': 0.3 }, { none: 0.2, 'area/z': 0.8 })).toEqual(['domain/a', 'area/z', 'area/x']);
  expect(picker.pick({ 'domain/a': 1 }, { none: 0.1, 'area/x': 0.6 }, { none: 0.4, 'area/z': 0.6 })).toEqual(['domain/a', 'area/x']);
  expect(picker.pick({ 'domain/a': 1 }, { none: 0.1, 'area/x': 0.6 }, { none: 0.7, 'area/z': 0.3 })).toEqual(['domain/a', 'area/x']);
});

test('a second domain only at 80% yes, never the best one again, one at most', () => {
  const domain = { 'domain/a': 0.8, 'domain/b': 0.15, 'domain/c': 0.05 };
  expect(picker.alsoDomain(domain, { 'domain/a': 0.99, 'domain/b': 0.95, 'domain/c': 0.92 })).toEqual(['domain/b']);
  expect(picker.alsoDomain(domain, { 'domain/a': 0.99, 'domain/b': 0.79 })).toEqual([]);
});
