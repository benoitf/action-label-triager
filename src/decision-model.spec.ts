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
import { afterEach, expect, test } from 'bun:test';
import { DecisionModel } from './decision-model.ts';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('one request with every question as a choice; answers per question, empty when missing', async () => {
  let sent: any;
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    sent = { url, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ usage: { input_tokens: 7 }, answers: { domain: { probabilities: { 'domain/a': 1 }, confidence: 0.9 } } }));
  }) as any;
  const r = await new DecisionModel('http://h:1/', 'd3:2b').decide('state', { domain: { instructions: 'i', criteria: { 'domain/a': 'a' } }, area: { instructions: 'j', criteria: { none: 'n' } } });
  expect(sent.url).toBe('http://h:1/v1/systemone');
  expect(sent.body).toEqual({ model: 'd3:2b', state: 'state', questions: { domain: { type: 'choice', instructions: 'i', criteria: { 'domain/a': 'a' } }, area: { type: 'choice', instructions: 'j', criteria: { none: 'n' } } } });
  expect(r).toEqual({ probabilities: { domain: { 'domain/a': 1 }, area: {} }, confidence: { domain: 0.9, area: 0 }, promptTokens: 7 });
});

test('an error of the server is thrown with its text', async () => {
  globalThis.fetch = (async () => new Response('no such model', { status: 404 })) as any;
  expect(new DecisionModel('http://h:1', 'x').decide('s', {})).rejects.toThrow('ollama 404: no such model');
});

test('local tools: --url and --model, then the environment, then the defaults', () => {
  expect(DecisionModel.fromArgs(['--model', 'm', '--url', 'http://a/'], {})).toMatchObject({ model: 'm', url: 'http://a' });
  expect(DecisionModel.fromArgs([], { MODEL: 'e', OLLAMA_URL: 'http://b' })).toMatchObject({ model: 'e', url: 'http://b' });
  expect(DecisionModel.fromArgs([], {})).toMatchObject({ model: 'd3:2b', url: 'http://127.0.0.1:11434' });
});
