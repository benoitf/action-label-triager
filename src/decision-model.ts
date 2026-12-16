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
import type { Probabilities, Question } from './types.ts';

export type Decision = { probabilities: Probabilities; confidence: Record<string, number>; promptTokens: number };

// d3 "decision" models served by Ollama: no chat, one scored pick per question
// (POST /v1/systemone, 2 to 26 options per question)
export class DecisionModel {
  readonly url: string;
  readonly model: string;

  constructor(url: string, model: string) {
    this.url = url.replace(/\/$/, '');
    this.model = model;
  }

  // local tools: --url / OLLAMA_URL and --model / MODEL
  static fromArgs(argv: string[], env: Record<string, string | undefined> = process.env): DecisionModel {
    const arg = (name: string, fallback: string): string => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : fallback; };
    return new DecisionModel(arg('url', env.OLLAMA_URL ?? 'http://127.0.0.1:11434'), arg('model', env.MODEL ?? 'd3:2b'));
  }

  async decide(state: string, questions: Record<string, Question>): Promise<Decision> {
    const res = await fetch(`${this.url}/v1/systemone`, {
      method: 'POST',
      body: JSON.stringify({ model: this.model, state, questions: Object.fromEntries(Object.entries(questions).map(([k, q]) => [k, { type: 'choice', ...q }])) }),
    });
    if (!res.ok) throw new Error(`ollama ${res.status}: ${await res.text()}`);
    const r: any = await res.json();
    return {
      probabilities: Object.fromEntries(Object.keys(questions).map(k => [k, r.answers?.[k]?.probabilities ?? {}])),
      confidence: Object.fromEntries(Object.keys(questions).map(k => [k, r.answers?.[k]?.confidence ?? 0])),
      promptTokens: r.usage?.input_tokens ?? 0,
    };
  }
}
