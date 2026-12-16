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
import type { AreaReason, Labels } from './types.ts';

type Answer = Record<string, number>;

// The rules: which labels are offered to the model, and which of its scored answers become labels.
export class LabelPicker {
  // Every Podman Desktop issue talks about podman: a small model then picks area/extension/podman for anything.
  // A specific extension label is offered only when the issue names that extension.
  // (also offering it when a similar past issue has it was tried: the model then scores it 12 to 37%, nothing gained)
  // ponytail: keyword gate, replace with a learned rule if the eval shows it misses real cases
  static readonly EXTENSIONS: Record<string, RegExp> = {
    'area/extension/podman': /extensions\/podman|podman (machine|extension|install|installer|update|version)|\bwsl\b|hyper-?v|applehv|libkrun|krunkit/i,
    'area/extension/docker': /extensions\/docker|docker (extension|context)/i,
    'area/extensions/compose': /compose/i,
    'area/extension/kind': /\bkind\b/i,
    'area/extension/lima': /\blima\b/i,
    'area/extension/kube-context': /kube.?context|kubeconfig/i,
    'area/extension/kubectl-cli': /kubectl/i,
  };

  // ponytail: 0.3 is a guess (the eval shows no better value between 0.1 and 0.4), 0.7 comes from 8 picks: tune both from the eval
  readonly areaBar = 0.3;
  // The rarely used areas of the later questions need 0.7: in the eval the right ones scored 64 to 94%, the wrong ones 47 to 64%.
  readonly rareAreaBar = 0.7;
  readonly maxAreas = 2;
  // Measured on 200 issues: 50 second domains added, 25 of them on the issue (0.9: 26 and 15; 0.7: 66 and 31).
  readonly alsoDomainBar = 0.8;

  // best first
  static sorted(probs: Answer): [string, number][] {
    return Object.entries(probs).sort((a, b) => b[1] - a[1]);
  }

  offered(labels: Labels, text: string): string[] {
    return Object.keys(labels).filter(k => !(k in LabelPicker.EXTENSIONS) || LabelPicker.EXTENSIONS[k].test(text));
  }

  // areas only when "none" does not win their question, with probability >= 0.3, at most 2; each area option with the reason
  // (one record per area question: the areas are split over several, see Triager)
  areaReasons(...questions: Answer[]): AreaReason[] {
    let kept = 0;
    return questions
      .flatMap((area, n) => { const noneWins = LabelPicker.sorted(area)[0]?.[0] === 'none'; return Object.entries(area).filter(([k]) => k !== 'none').map(([label, p]) => ({ label, p, bar: n ? this.rareAreaBar : this.areaBar, none: noneWins ? area.none : undefined })); })
      .sort((a, b) => b.p - a.p)
      .map(({ label, p, bar, none }) => {
        const why = none !== undefined ? `"none" wins (${Math.round(none * 100)}%)` : p < bar ? `below ${bar * 100}%` : kept >= this.maxAreas ? `already ${this.maxAreas} areas` : 'kept';
        if (why === 'kept') kept++;
        return { label, p, kept: why === 'kept', why };
      });
  }

  // A second domain: the domain question is one choice among all, so a real second domain scores low there.
  // Each domain also gets its own yes/no question; the best other domain is kept when its "yes" reaches 0.8.
  alsoDomain(domain: Answer, also: Answer): string[] {
    const best = LabelPicker.sorted(domain)[0]?.[0];
    return LabelPicker.sorted(also).filter(([k, yes]) => k !== best && yes >= this.alsoDomainBar).slice(0, 1).map(([k]) => k);
  }

  // the best domain and the kept areas
  pick(domain: Answer, ...areas: Answer[]): string[] {
    return [...LabelPicker.sorted(domain).slice(0, 1).map(([k]) => k), ...this.areaReasons(...areas).filter(a => a.kept).map(a => a.label)];
  }
}
