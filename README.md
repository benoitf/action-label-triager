# action-label-triager

Adds one `domain/*` and up to two `area/*` labels to a new issue, picked by a small local decision
model (`d3:2b`, served by Ollama on the CPU of the runner). Made for `podman-desktop/podman-desktop`.

## Use it

Copy [`examples/label-triage.yaml`](examples/label-triage.yaml) to `.github/workflows/` of the
repository and replace `<sha>` with the commit of a
[release](https://github.com/benoitf/action-label-triager/releases) (`@<sha> # vX.Y.Z`,
so Dependabot or Renovate can bump it). It runs:

- when an issue is opened or reopened;
- every day, as a catch-up: the open issues of the last 7 days that still have no `domain/*` label (GitHub
  does not always start the run of an "opened" event), at most 10, in one run that loads the model once;
- by hand (Actions → label-triage → Run workflow): one issue, or the catch-up when the number is left empty.

- **Dry run**: the labels are only written in the run summary. By hand: the checkbox (on by
  default). On issue events and the daily run: repository variable `LABEL_TRIAGE_DRY_RUN=true`. Start with it to watch
  the suggestions for a while, then remove it.
- An issue that already has a `domain/*` label is left alone (`force: 'true'` to triage it anyway).
- When labels are added, `status/need-triage` is removed if the issue has it.
- No other label is ever removed.

| input | default | |
|---|---|---|
| `issue` | | issue number (this or `untriaged-days`) |
| `untriaged-days` | | catch-up instead of one issue: the open issues created in the last N days (and more than an hour ago) with no `domain/*` label |
| `limit` | `'10'` | catch-up: at most this many issues in one run, oldest first |
| `repo` | `${{ github.repository }}` | repository of the issue |
| `labels-repo` | same as `repo` | repository whose labels, descriptions and past issues are used; labels missing in `repo` are created with its color and description |
| `dry-run` | `'false'` | only report the labels |
| `force` | `'false'` | triage `issue` even with a `domain/*` label |
| `model` | `d3:2b` | Ollama decision model |
| `token` | `${{ github.token }}` | reads issues and labels; adds labels unless dry run (`issues: write`) |

Outputs: `labels`, JSON array of the labels added to `issue` (or that would be); `results`, JSON object of
issue number to labels, for every issue of the run.
Each run downloads Ollama and the model (about 3 GB, under a minute): no Actions cache, restoring it was slower.

## How it decides

1. The action fetches, read-only: the issue, the labels of the repository, the last 150 issues (about 100 triaged ones, the
   examples), and
   [`folder-domains.json`](https://github.com/issue-management/pdmn-dsktp-app/blob/main/folder-domains.json)
   (which folder of the code belongs to which domain).
2. `triage.ts` (run by Node 24 as it is, no build) asks the model choice questions with the
   issue text, the folder map, the paths the issue names and their domain, and the 5 most similar
   older triaged issues (TF-IDF) with their labels:
   - which `domain/*` (always one);
   - which `area/*`, or none (areas scored 30% or more, at most 2). The areas are asked 25 at a time, most used
     first; the rarely used ones of the later questions need 70%.
3. Only labels of the repository can come out: the model scores the options it is given and
   writes no text. A specific extension label (`area/extension/podman`, `area/extensions/compose`...)
   is offered only when the issue names that extension. What each label means to the model is its
   description on the labels page of the repository: edit it there to change the triage.

The model writes no reasoning: it scores options. What led to each pick is shown instead, in the log of the
`decide` step (folded groups: examples, paths, extension labels held back, every option with its %, why each
area was kept or dropped), in the run summary (Candidates, Examples), and in `result.json` of the artifact.

The model runs with no tool and no token; the issue text is only ever data for it. The worst an issue
can do is get a wrong label from the list.

## Measured

Newest 100 triaged issues of podman-desktop/podman-desktop (November 2026), each one compared with the
labels a maintainer gave it, using only older issues as examples:
the domain is right for 86% of issues, 76% of the area labels added are right, 1.5 s per issue on a Mac
GPU. Other models tried (bonsai-2, qwen3.5, gemma4 as chat models, d3:4b) were below or slower.

## Development

```sh
bun run test                                  # src/*.test.ts
bun collect.ts [--limit 500]                  # podman-desktop issues and labels -> .local/data/ (read-only)
bun eval.ts [--model d3:2b] [--only 20]       # replay the newest 100, .local/runs/<model>.jsonl + .md
bun eval.ts --compare                         # one line per run
bun report.ts                                 # .local/report.html: every run issue by issue, mark 👍/👎
node triage.ts 20302                          # one issue of .local/data against a local Ollama
```

`action.yml` is only wiring. `action.ts` is what it runs: which issues (`select`), then the summary and the
labels of each (`triage`), as small functions tested in `src/action.test.ts`. `triage.ts` is the model part,
`install-ollama.sh` the download of Ollama and the model.

`--url` / `OLLAMA_URL` and `--model` / `MODEL` pick the server and the model. The `test` workflow runs the
action of this repository on an issue of another repository in dry run, on `ubuntu-26.04-arm`.
