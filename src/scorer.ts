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
import type { PRF, Row } from './types.ts';

// Compares predicted labels with expected ones.
export class Scorer {
  private prf(tp: number, fp: number, fn: number): PRF {
    const precision = tp + fp ? tp / (tp + fp) : 0, recall = tp + fn ? tp / (tp + fn) : 0;
    return { tp, fp, fn, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0 };
  }

  // micro P/R/F1 over the labels starting with `prefix`, and per label
  score(rows: Row[], prefix = ''): { micro: PRF; exact: number; perLabel: Record<string, PRF> } {
    const counts: Record<string, [number, number, number]> = {};
    let exact = 0;
    for (const { expected, predicted } of rows) {
      const e = new Set(expected.filter(l => l.startsWith(prefix))), p = new Set(predicted.filter(l => l.startsWith(prefix)));
      if (e.size === p.size && [...e].every(l => p.has(l))) exact++;
      for (const l of new Set([...e, ...p])) {
        const c = (counts[l] ??= [0, 0, 0]);
        if (e.has(l) && p.has(l)) c[0]++; else if (p.has(l)) c[1]++; else c[2]++;
      }
    }
    const sum = Object.values(counts).reduce((s, c) => s.map((x, i) => x + c[i]), [0, 0, 0]);
    return {
      micro: this.prf(sum[0], sum[1], sum[2]),
      exact: rows.length ? exact / rows.length : 0,
      perLabel: Object.fromEntries(Object.entries(counts).map(([l, c]) => [l, this.prf(...c)])),
    };
  }
}
