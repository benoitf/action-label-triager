#!/usr/bin/env bash
#
# Copyright (C) 2026 Red Hat, Inc.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
# http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
# SPDX-License-Identifier: Apache-2.0
# Downloads Ollama, starts it and pulls the model. Called by action.yml with MODEL (already checked by src/inputs.ts),
# LABEL_TRIAGER_TOOLS (where to install) and LABEL_TRIAGER_OUT (logs, uploaded with the run).
# Downloaded at each run, no Actions cache: restoring ~4 GB from the cache was slower than downloading them.
# d3 needs Ollama 0.40.9 or later.
set -euo pipefail

mkdir -p "$LABEL_TRIAGER_TOOLS" "$LABEL_TRIAGER_OUT"
version=v0.40.22
case "$RUNNER_OS-$RUNNER_ARCH" in
  Linux-ARM64) asset=ollama-linux-arm64.tar.zst sha256=4bb660af9bfc4314f88ee6645860b95c261be56a1c8eaf1614cc97330dbaad1a ;;
  Linux-X64)   asset=ollama-linux-amd64.tar.zst sha256=6145ff43ff5238ad5ff4ddec271f45ab87e6f068dd6be8c288b95417e78c4bc2 ;;
  *) echo "::error::runs on Linux runners only (ubuntu-26.04-arm is the one measured)"; exit 1 ;;
esac
cd "$LABEL_TRIAGER_TOOLS"
curl -fsSL --retry 3 -o "$asset" "https://github.com/ollama/ollama/releases/download/$version/$asset"
echo "$sha256  $asset" | sha256sum -c -
mkdir -p ollama && tar --zstd -xf "$asset" -C ollama && rm "$asset"
ollama=$(find ollama -type f -name ollama | head -1)
[ -n "$ollama" ] || { echo "::error::ollama binary not found"; exit 1; }
chmod +x "$ollama"
export OLLAMA_MODELS="$LABEL_TRIAGER_TOOLS/models"
nohup "$ollama" serve > "$LABEL_TRIAGER_OUT/ollama.log" 2>&1 &
for _ in $(seq 60); do curl -sf http://127.0.0.1:11434/api/version > /dev/null && break; sleep 1; done
"$ollama" pull "$MODEL" > "$LABEL_TRIAGER_OUT/ollama-pull.log" 2>&1 || { tail -n 20 "$LABEL_TRIAGER_OUT/ollama-pull.log"; exit 1; }
echo "ready in ${SECONDS}s"
