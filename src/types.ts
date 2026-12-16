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
// The data shapes shared by the classes. Types only: nothing here exists at run time.
export type Issue = { number: number; title: string; body: string; createdAt: string; labels: string[] };
export type Labels = Record<string, { names: string[]; description: string }>;
export type Mapping = { pattern: string; domain: string };
// what `gh issue view/list --json number,title,body,labels,createdAt` and `gh label list --json name,description` print
export type RawIssue = { number: number; title: string; body: string; createdAt: string; labels: { name: string }[] };
export type RawLabel = { name: string; description: string };
export type ColoredLabel = RawLabel & { color: string };

export type Stats = { seconds: number; promptTokens: number };
export type Probabilities = Record<string, Record<string, number>>;
export type Question = { instructions: string; criteria: Record<string, string> };
export type Similar = Issue & { score: number };
export type AreaReason = { label: string; p: number; kept: boolean; why: string };
// what led to the pick: d3 scores options and writes no reasoning, so this is the reasoning there is
export type Explain = {
  similar: Similar[]; // the examples given to the model
  paths: { path: string; domain: string }[]; // paths named in the issue, matched to a domain by folder-domains.json
  held: string[]; // extension labels not offered: the issue does not name that extension
  confidence: Record<string, number>; // of the model, per question ("probability concentration", not correctness)
  areas: AreaReason[];
};
export type Result = { labels: string[]; probabilities: Probabilities; explain: Explain; stats: Stats };
// What the action shows and uploads: the result with the real label names ("area/renderer 📈": the one used most
// on the fetched issues), every option of every question (domain, area, area2...) best first
export type Report = {
  issue: number; labels: string[]; seconds: number;
  scores: Record<string, number | null>; // probability of each picked label (null for the fallback domain)
  probabilities: Probabilities;
  explain: Omit<Explain, 'similar'> & { similar: { number: number; title: string; labels: string[]; score: number }[] };
};

export type Row = { expected: string[]; predicted: string[] };
export type PRF = { tp: number; fp: number; fn: number; precision: number; recall: number; f1: number };
// one line of a run file of the eval
export type Line = Row & { issue: number; title: string } & Stats;
