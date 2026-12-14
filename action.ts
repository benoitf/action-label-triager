// Entry point of the action (action.yml): which issues to triage, then triage and label them.
//   node action.ts select   checks the inputs, writes $LABEL_TRIAGER_OUT/todo.json, output `count`
//   node action.ts triage   triages the issues of todo.json: run summary, labels added unless dry run
// Inputs come from the environment (ISSUE, UNTRIAGED_DAYS, LIMIT, REPO, LABELS_REPO, MODEL, DRY_RUN, FORCE),
// never from the command line. GitHub is reached through `gh` (GH_TOKEN), called without a shell.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { toIssue, toLabels, toMappings, type RawIssue, type RawLabel } from './src/lib.ts';
import { examples, log, options, report, triage, type Report } from './triage.ts';

export type Inputs = { issue: number | undefined; days: number | undefined; limit: number; repo: string; labelsRepo: string; model: string; dryRun: boolean; force: boolean };
type Env = Record<string, string | undefined>;
type ColoredLabel = RawLabel & { color: string };
const NEED_TRIAGE = 'status/need-triage';
const FIELDS = 'number,title,body,labels,createdAt';

// one of `issue` (that issue) and `untriaged-days` (catch-up: the recent issues with no domain)
export function checkInputs(env: Env): Inputs {
  const v = (name: string): string => (env[name] ?? '').trim();
  const repoRe = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
  const fail = (message: string): never => { throw new Error(message); };
  for (const name of ['ISSUE', 'UNTRIAGED_DAYS']) if (v(name) && !/^[1-9][0-9]{0,8}$/.test(v(name))) fail(`${name.toLowerCase().replace('_', '-')} must be a number`);
  if (!v('ISSUE') === !v('UNTRIAGED_DAYS')) fail('give one of issue and untriaged-days');
  if (!/^[1-9][0-9]{0,2}$/.test(v('LIMIT') || '10')) fail('limit must be a number from 1 to 999');
  if (!repoRe.test(v('REPO'))) fail('bad repo');
  if (v('LABELS_REPO') && !repoRe.test(v('LABELS_REPO'))) fail('bad labels-repo');
  if (!/^[A-Za-z0-9._/-]+(:[A-Za-z0-9._-]+)?$/.test(v('MODEL'))) fail('bad model');
  for (const name of ['DRY_RUN', 'FORCE']) if (!/^(true|false)$/.test(v(name) || 'false')) fail('dry-run and force are true or false');
  return {
    issue: v('ISSUE') ? Number(v('ISSUE')) : undefined, days: v('UNTRIAGED_DAYS') ? Number(v('UNTRIAGED_DAYS')) : undefined,
    limit: Number(v('LIMIT') || '10'), repo: v('REPO'), labelsRepo: v('LABELS_REPO') || v('REPO'), model: v('MODEL'),
    dryRun: v('DRY_RUN') === 'true', force: v('FORCE') === 'true',
  };
}

const domains = (issue: RawIssue): string[] => issue.labels.map(l => l.name).filter(n => n.startsWith('domain/'));

// an issue that already has a domain is left alone, before the model is even installed
export const skipReason = (issue: RawIssue, force: boolean): string | undefined =>
  domains(issue).length && !force ? `issue ${issue.number} already has ${domains(issue).join(', ')}: nothing to do (force: true to triage it anyway)` : undefined;

// catch-up: issues with no domain created in the last `days` days, oldest first, at most `limit`.
// Not the ones of the last hour: the run started by their own "opened" event may still be going.
export function untriaged(issues: RawIssue[], { days, limit, now }: { days: number; limit: number; now: number }): RawIssue[] {
  const age = (i: RawIssue): number => now - Date.parse(i.createdAt);
  return issues.filter(i => !domains(i).length && age(i) >= 3600e3 && age(i) <= days * 86400e3).sort((a, b) => a.number - b.number).slice(0, limit);
}

// `gh issue edit` arguments: never removes a label, except status/need-triage when the issue has it (it is triaged now)
export const editArgs = (labels: string[], issue: RawIssue): string[] => !labels.length ? [] : [
  ...labels.flatMap(l => ['--add-label', l]),
  ...(issue.labels.some(l => l.name === NEED_TRIAGE) ? ['--remove-label', NEED_TRIAGE] : []),
];

// labels of labels-repo that the repository of the issue does not have yet: created with the same color and description
export const missingLabels = (picked: string[], source: ColoredLabel[], existing: string[]): ColoredLabel[] =>
  source.filter(l => picked.includes(l.name) && !existing.includes(l.name));

// The section of one issue in the run summary. Shown as text: no issue text, only titles, in a code span or stripped.
export function summary(r: Report, issue: RawIssue, { dryRun, model, repo }: { dryRun: boolean; model: string; repo: string }): string {
  const code = (s: unknown): string => '`' + String(s).replace(/`/g, "'") + '`';
  const pct = (x: number): string => `${Math.round(x * 100)}%`;
  const list = (items: string[]): string => items.map(code).join(', ');
  const top = (entries: [string, number][]): [string, number][] => entries.sort((a, b) => b[1] - a[1]).slice(0, 8);
  const d = top(Object.entries(r.probabilities.domain ?? {}));
  const a = top(Object.entries(r.probabilities).filter(([q]) => q.startsWith('area')).flatMap(([, probs]) => Object.entries(probs)).filter(([k]) => k !== 'none'));
  const cell = (e?: [string, number]): string => !e ? ' | ' : `${r.labels.includes(e[0]) ? `**${code(e[0])}**` : code(e[0])} | ${pct(e[1])}`;
  const { explain } = r;
  return [
    `### Labels for issue ${issue.number} ${code(issue.title)}`,
    '',
    `${dryRun ? 'Dry run: nothing added.' : 'Added.'} Model ${model}, ${Math.round(r.seconds * 10) / 10} s.`,
    '',
    '| label | probability |', '|---|---|',
    ...Object.entries(r.scores).map(([label, p]) => `| ${code(label)} | ${p === null ? 'fallback' : pct(p)} |`),
    '',
    `Already on the issue: ${list(issue.labels.map(l => l.name)) || 'none'}`,
    ...(issue.labels.some(l => l.name === NEED_TRIAGE) ? ['', `${code(NEED_TRIAGE)} ${dryRun ? 'would be removed' : 'removed'}.`] : []),
    '',
    `<details><summary>Candidates: what the model scored (confidence: domain ${pct(explain.confidence.domain ?? 0)}, area ${pct(explain.confidence.area ?? 0)})</summary>`,
    '',
    '| domain | % | area | % |', '|---|---|---|---|',
    ...Array.from({ length: Math.max(d.length, a.length) }, (_, n) => `| ${cell(d[n])} | ${cell(a[n])} |`),
    '',
    ...explain.areas.slice(0, 5).map(x => `- area ${code(x.label)} ${pct(x.p)}: ${x.why}`),
    ...(explain.held.length ? [`- not offered (the issue does not name that extension): ${list(explain.held)}`] : []),
    ...(explain.paths.length ? [`- paths named in the issue: ${explain.paths.map(h => `${code(h.path)} → ${h.domain}`).join(', ')}`] : []),
    '',
    '</details>',
    '',
    `<details><summary>Examples: the ${explain.similar.length} most similar past issues given to the model</summary>`,
    '',
    '| similarity | issue | labels |', '|---|---|---|',
    ...explain.similar.map(s => `| ${pct(s.score)} | [${s.number} ${s.title.replace(/[[\]|`<>]/g, '')}](https://github.com/${repo}/issues/${s.number}) | ${list(s.labels)} |`),
    '',
    '</details>',
    '',
  ].join('\n');
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command !== 'select' && command !== 'triage') {
    console.log('usage: node action.ts select|triage   (inputs in the environment, see action.yml)');
    process.exit(command === '--help' ? 0 : 2);
  }
  const gh = (...args: string[]): string => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
  const oneLine = (s: unknown): string => String(s).replace(/\s+/g, ' ');
  // outside a runner (no GITHUB_OUTPUT, no GITHUB_STEP_SUMMARY): printed
  const write = (file: string | undefined, text: string): void => file ? appendFileSync(file, text) : void console.log(text);
  const output = (name: string, value: string): void => write(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
  let i: Inputs;
  try { i = checkInputs(process.env); } catch (e) { console.log(`::error::${(e as Error).message}`); process.exit(1); }
  const out = process.env.LABEL_TRIAGER_OUT ?? '.';
  mkdirSync(out, { recursive: true });
  const todoFile = join(out, 'todo.json');

  if (command === 'select') {
    let todo: RawIssue[];
    if (i.issue !== undefined) {
      const issue: RawIssue = JSON.parse(gh('issue', 'view', String(i.issue), '-R', i.repo, '--json', FIELDS));
      const reason = skipReason(issue, i.force);
      if (reason) console.log(`::notice::${reason}`);
      todo = reason ? [] : [issue];
    } else {
      const since = new Date(Date.now() - i.days! * 86400e3).toISOString().slice(0, 10);
      todo = untriaged(JSON.parse(gh('issue', 'list', '-R', i.repo, '--state', 'open', '--search', `created:>=${since}`, '--limit', '500', '--json', FIELDS)), { days: i.days!, limit: i.limit, now: Date.now() });
      console.log(`::notice::catch-up: ${todo.length} open issue(s) with no domain label created in the last ${i.days} day(s)${todo.length ? `: ${todo.map(t => t.number).join(', ')}` : ''}`);
    }
    writeFileSync(todoFile, JSON.stringify(todo));
    output('count', String(todo.length));
  } else {
    const todo: RawIssue[] = JSON.parse(readFileSync(todoFile, 'utf8'));
    // read once for every issue: the labels and the last 150 issues (examples) of labels-repo, the folder -> domain map
    const rawLabels: ColoredLabel[] = JSON.parse(gh('label', 'list', '-R', i.labelsRepo, '--limit', '500', '--json', 'name,description,color'));
    // examples: ~100 triaged issues; 50 or 100 score as well as 320 in the eval, none loses a third of the areas
    const rawIssues: RawIssue[] = JSON.parse(gh('issue', 'list', '-R', i.labelsRepo, '--state', 'all', '--limit', '150', '--json', FIELDS));
    const folders = JSON.parse(Buffer.from(gh('api', 'repos/issue-management/pdmn-dsktp-app/contents/folder-domains.json', '--jq', '.content'), 'base64').toString());
    writeFileSync(join(out, 'labels.json'), JSON.stringify(rawLabels));
    writeFileSync(join(out, 'issues.json'), JSON.stringify(rawIssues));
    writeFileSync(join(out, 'folder-domains.json'), JSON.stringify(folders));
    const o = { model: i.model, url: options([]).url, labels: toLabels(rawLabels), mappings: toMappings(folders, i.labelsRepo) };
    let existing: string[] | undefined; // label names of the repository of the issues, read when a label may be missing there
    const results: Record<number, string[]> = {};
    const failed: number[] = [];
    for (const raw of todo) {
      try {
        const issue = toIssue(raw);
        const r = report(await triage(issue, { ...o, pool: examples(rawIssues, issue, i.repo === i.labelsRepo) }), issue, rawIssues, o.labels);
        mkdirSync(join(out, String(raw.number)), { recursive: true });
        writeFileSync(join(out, String(raw.number), 'issue.json'), JSON.stringify(raw, null, 2));
        writeFileSync(join(out, String(raw.number), 'result.json'), JSON.stringify(r, null, 2));
        console.log(log(r, i.labelsRepo));
        if (!i.dryRun) {
          if (i.repo !== i.labelsRepo) {
            existing ??= JSON.parse(gh('label', 'list', '-R', i.repo, '--limit', '500', '--json', 'name')).map((l: { name: string }) => l.name);
            // an existing label is never changed
            for (const l of missingLabels(r.labels, rawLabels, existing!)) { gh('label', 'create', l.name, '-R', i.repo, '--color', l.color, '--description', l.description); existing!.push(l.name); }
          }
          const args = editArgs(r.labels, raw);
          if (args.length) gh('issue', 'edit', String(raw.number), '-R', i.repo, ...args);
        }
        write(process.env.GITHUB_STEP_SUMMARY, summary(r, raw, { dryRun: i.dryRun, model: i.model, repo: i.labelsRepo }));
        results[raw.number] = r.labels;
      } catch (e) {
        // one issue failing does not stop the others
        failed.push(raw.number);
        console.log(`::error::issue ${raw.number}: ${oneLine((e as Error).message)}`);
        write(process.env.GITHUB_STEP_SUMMARY, `### Issue ${raw.number}: failed, see the log\n\n`);
      }
    }
    output('labels', JSON.stringify(i.issue !== undefined ? results[i.issue] ?? [] : []));
    output('results', JSON.stringify(results));
    if (failed.length) process.exit(1);
  }
}
