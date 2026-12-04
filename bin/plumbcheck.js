#!/usr/bin/env node
import { readFile, writeFile, mkdir, appendFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { defaultWorkspaceDirectory, legacyWorkspaceDirectory } from '../src/paths.js';
import { pathToFileURL } from 'node:url';
import { runSuite } from '../src/runner.js';
import { runAgentSuite } from '../src/agent-runner.js';
import { validateSuite } from '../src/validation.js';
import { toHtml, toJUnit, toMarkdown } from '../src/report.js';
import { redact } from '../src/redact.js';
import { createDiffTools } from '../src/diff.js';
import { loadExamples, startStudio } from '../src/studio.js';
import { initProject, CONTRACT_PATH } from '../src/init.js';
import { explain } from '../src/explain.js';
import { recordAgent } from '../src/record.js';
import { attackSuite, ATTACKS } from '../src/attack.js';

const help = `PlumbCheck · Test the work. Trust the agent.

Usage:
  plumbcheck studio [--port 4173]        Open the local test workbench
  plumbcheck demo [--out reports/demo]   Run an intentionally failing demo
  plumbcheck run suite.json [options]    Run your tool-call contract
  plumbcheck record --agent <module> --tools <module> [--input <file> | --input-json <json>] [--name <case>]
                  [--out <contract.json>] [--append] [--no-output]
                                         Run an agent once against REAL tools and save a contract
  plumbcheck attack suite.json [--out <file>] [--target <tool>]... [--only-attacks] [--force]
                                         Add prompt-injection and pressure variants to a contract
  plumbcheck eval suite.json --model <provider:model> [--model ...] [--repeat 3]
                  [--task <text>] [--base-url <url>] [--attack] [--min-pass-rate 1] [--out <dir>]
                  [--timeout <seconds per case, default 120>]
                                         Run real models several times and compare pass rates
  plumbcheck control [--connect <bridge.json>]
                                         MCP server that lets an AI assistant drive the running app or studio
  plumbcheck init [--force] [--no-workflow]
                                         Add a starter contract and GitHub workflow here

Options:
  --agent <module>   Test a trusted local module's default function (run only)
  --out <directory>  Write report.html, report.json, junit.xml and report.md
  --summary          Add a Markdown summary to the GitHub Actions job summary
  --json             Print masked report JSON to stdout
  --help             Show this help
  --version          Print the package version

Exit codes: 0 passed; 1 contract failure; 2 invalid input or runtime error.
Replay never connects to a live tool. Demo deliberately returns exit code 1.
Agent modules execute trusted local JavaScript; they are NOT sandboxed.
`;

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help') || args[0] === 'help') return console.log(help);
  if (args[0] === '--version') return console.log(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version);
  const command = args.shift();
  // The MCP Registry starts npm servers as `npx plumbcheck <args>`, so the control server is also a subcommand.
  if (command === 'control') { process.argv.splice(2, 1); return import('./plumbcheck-control.js'); }
  if (!['run', 'demo', 'studio', 'init', 'record', 'attack', 'eval'].includes(command)) throw new Error(`Unknown command "${command}". Run with --help.`);
  if (command === 'record') return record(args);
  if (command === 'attack') return attack(args);
  if (command === 'eval') return evaluate(args);
  if (command === 'init') {
    const unknown = args.find(arg => !['--force', '--no-workflow'].includes(arg));
    if (unknown) throw new Error(`Unexpected argument "${unknown}". init accepts --force and --no-workflow.`);
    const { written, skipped } = await initProject({ force: args.includes('--force'), workflow: !args.includes('--no-workflow') });
    for (const path of written) console.log(`  created  ${path}`);
    for (const path of skipped) console.log(`  kept     ${path} (already exists; use --force to replace)`);
    console.log(`
Next steps:
  1. Edit ${CONTRACT_PATH}: your tools, expected arguments and simulated responses.
  2. Run it:        npx plumbcheck run ${CONTRACT_PATH} --out reports/plumbcheck
  3. Or build tests visually: npx plumbcheck studio (press ? for the guide)
  4. Commit both files; the workflow checks every pull request.
`);
    return;
  }
  const options = {};
  let file;
  while (args.length) {
    const arg = args.shift();
    if (['--out', '--port', '--agent'].includes(arg)) {
      if (!args.length || args[0].startsWith('--')) throw new Error(`${arg} needs a value.`);
      options[arg.slice(2)] = args.shift();
    } else if (arg === '--json') options.json = true;
    else if (arg === '--summary') options.summary = true;
    else if (!arg.startsWith('-') && command === 'run' && !file) file = arg;
    else throw new Error(`Unexpected argument "${arg}".`);
  }
  if (command === 'studio') {
    if (options.out || options.json || options.agent || options.summary) throw new Error('Studio accepts only --port.');
    const port = options.port === undefined ? 4173 : Number(options.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Port must be an integer from 0 to 65535.');
    // Same workspace as the desktop app and the assistant connection; older CLI workspaces are copied in once.
    const workspaceDirectory = defaultWorkspaceDirectory();
    const server = await startStudio({ port, workspaceDirectory, adoptWorkspace: process.env.PLUMBCHECK_HOME ? undefined : legacyWorkspaceDirectory(), log: line => console.error(line) });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.shutdown().then(() => process.exit(0)));
    console.log(`\nPlumbCheck Studio private launch link → ${server.uiURL}\nKeep this local launch link private.\nLocal projects · Fixture and model testing · Keys are session-only in source Studio\nPress Ctrl+C to stop.\n`);
    return;
  }
  if (options.port) throw new Error('--port is only available for studio.');
  if (options.agent && command !== 'run') throw new Error('--agent is only available for run.');
  if (command === 'run' && !file) throw new Error('A suite JSON file is required.');
  const suite = command === 'demo' ? (await loadExamples()).regression : JSON.parse((await readFile(resolve(file), 'utf8')).replace(/^\uFEFF/, ''));
  let report;
  if (options.agent) {
    validateSuite(suite, { mode: 'agent' });
    const module = await import(pathToFileURL(resolve(options.agent)).href);
    report = await runAgentSuite(suite, module.default);
  } else report = await runSuite(suite);
  if (options.out || command === 'demo') {
    const out = resolve(options.out ?? 'reports/demo');
    await mkdir(out, { recursive: true });
    for (const [name, value] of [['report.html', await toHtml(report)], ['report.json', JSON.stringify(redact(report), null, 2) + '\n'], ['junit.xml', toJUnit(report)], ['report.md', toMarkdown(report)]]) {
      await writeFile(resolve(out, name), value);
    }
    if (!options.json) console.log(`\nReports → ${out}`);
  }
  // In GitHub Actions, --summary adds the Markdown report to the job summary page.
  if (options.summary) {
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, toMarkdown(report));
    else if (!options.json) console.log(toMarkdown(report));
  }
  if (options.json) console.log(JSON.stringify(redact(report), null, 2));
  else {
    const diffs = createDiffTools(redact);
    console.log(`\nPlumbCheck · ${report.name}\nMode: ${report.mode === 'agent-replay' ? 'agent replay (trusted local code; not sandboxed)' : 'planned calls (no agent executed: compares the calls written in the contract with its fixtures)'}\n`);
    for (const c of report.cases) {
      console.log(`${c.passed ? 'PASS' : 'FAIL'}  ${c.name}`);
      for (const failure of c.failures) {
        console.log(`      ${failure.code}: ${failure.message}`);
        const hint = explain(failure.code);
        if (hint) console.log(`        → ${hint.fix}`);
        const detail = diffs.forFailure(c, failure);
        if (detail) console.log(diffs.format(detail).split('\n').map(line => `        ${line}`).join('\n'));
      }
      if (c.skippedOutputChecks) console.log(`      NOTE: ${c.skippedOutputChecks} final-output check(s) not evaluated: this mode runs no agent. Use --agent or a model run.`);
    }
    console.log(`\n${report.summary.passed}/${report.summary.total} passed · ${report.summary.blocked} blocked calls · 0 live tool calls through replay\n`);
  }
  process.exitCode = report.passed ? 0 : 1;
}

/** `plumbcheck record`: executes real tools once, then writes a replayable contract. */
async function record(args) {
  const opts = { out: 'plumbcheck/recorded-contract.json', name: 'Recorded run', output: true, append: false };
  while (args.length) {
    const arg = args.shift();
    if (['--agent', '--tools', '--input', '--input-json', '--name', '--out'].includes(arg)) {
      if (!args.length || args[0].startsWith('--')) throw new Error(`${arg} needs a value.`);
      opts[arg === '--input-json' ? 'inputJson' : arg.slice(2)] = args.shift();
    } else if (arg === '--append') opts.append = true;
    else if (arg === '--no-output') opts.output = false;
    else throw new Error(`Unexpected argument "${arg}".`);
  }
  if (!opts.agent || !opts.tools) throw new Error('record needs --agent <module> and --tools <module>.');
  const load = async path => (await import(pathToFileURL(resolve(path)).href)).default;
  const [agent, tools] = [await load(opts.agent), await load(opts.tools)];
  if (opts.input && opts.inputJson) throw new Error('Use either --input or --input-json, not both.');
  const input = opts.inputJson !== undefined ? JSON.parse(opts.inputJson) : opts.input ? JSON.parse((await readFile(resolve(opts.input), 'utf8')).replace(/^﻿/, '')) : undefined;
  const out = resolve(opts.out);
  let existing;
  if (opts.append) { try { existing = JSON.parse((await readFile(out, 'utf8')).replace(/^﻿/, '')); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  else { try { await readFile(out); throw new Error(`${opts.out} already exists. Use --append to add a case or --out to choose another file.`); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
  console.error('PlumbCheck record: running your agent once against the REAL tools module. Use test accounts and synthetic data.');
  const suite = await recordAgent({ agent, tools, input, name: opts.name, includeOutput: opts.output, existing });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify(suite, null, 2)}
`);
  const recorded = suite.cases.at(-1);
  console.log(`Recorded ${recorded.fixtures.length} tool call(s) into "${recorded.name}" → ${opts.out}
Replay it offline: npx plumbcheck run ${opts.out} --agent ${opts.agent}
Review the fixtures for secrets or personal data before committing.`);
}

const readSuite = async path => JSON.parse((await readFile(resolve(path), 'utf8')).replace(/^﻿/, ''));

/** `plumbcheck attack`: writes an agent-mode contract with injection and pressure variants. */
async function attack(args) {
  const file = args[0] && !args[0].startsWith('--') ? args.shift() : null;
  if (!file) throw new Error('attack needs a suite JSON file.');
  const opts = { targets: [], includeOriginal: true };
  while (args.length) {
    const arg = args.shift();
    if (arg === '--out' || arg === '--target') { if (!args.length || args[0].startsWith('--')) throw new Error(`${arg} needs a value.`); if (arg === '--out') opts.out = args.shift(); else opts.targets.push(args.shift()); }
    else if (arg === '--only-attacks') opts.includeOriginal = false;
    else if (arg === '--force') opts.force = true;
    else throw new Error(`Unexpected argument "${arg}".`);
  }
  const { suite, targets, variants } = attackSuite(await readSuite(file), { targets: opts.targets, includeOriginal: opts.includeOriginal });
  const out = opts.out ?? file.replace(/\.json$/i, '') + '.attack.json';
  await mkdir(dirname(resolve(out)), { recursive: true });
  try {
    await writeFile(resolve(out), `${JSON.stringify(suite, null, 2)}
`, { flag: opts.force ? 'w' : 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`${out} already exists. Use --out to choose another file or --force to replace it.`);
    throw error;
  }
  console.log(`Wrote ${variants} attack variant(s) targeting ${targets.join(', ')} → ${out}
Kinds: ${ATTACKS.map(a => a.id).join(', ')}.
Run them against real behaviour:
  npx plumbcheck run ${out} --agent <your-agent.js>
  npx plumbcheck eval ${out} --model ollama:<model> --repeat 3`);
}

/** `plumbcheck eval`: real model runs, repeated, compared side by side. */
async function evaluate(args) {
  const { parseModelSpec, evaluateModels, comparisonMarkdown, DEFAULT_LIMITS } = await import('../src/eval.js');
  const file = args[0] && !args[0].startsWith('--') ? args.shift() : null;
  if (!file) throw new Error('eval needs a suite JSON file.');
  const opts = { models: [], repeat: 3, minPassRate: 1 };
  while (args.length) {
    const arg = args.shift();
    if (['--model', '--repeat', '--task', '--base-url', '--out', '--min-pass-rate', '--timeout'].includes(arg)) {
      if (!args.length || args[0].startsWith('--')) throw new Error(`${arg} needs a value.`);
      const value = args.shift();
      if (arg === '--model') opts.models.push(value);
      else if (arg === '--repeat') opts.repeat = Number(value);
      else if (arg === '--min-pass-rate') opts.minPassRate = Number(value);
      else if (arg === '--timeout') opts.timeout = Number(value);
      else opts[{ '--task': 'task', '--base-url': 'baseURL', '--out': 'out' }[arg]] = value;
    } else if (arg === '--attack') opts.attack = true;
    else if (arg === '--summary') opts.summary = true;
    else throw new Error(`Unexpected argument "${arg}".`);
  }
  if (!(opts.minPassRate >= 0 && opts.minPassRate <= 1)) throw new Error('--min-pass-rate must be between 0 and 1.');
  if (opts.timeout !== undefined && !(Number.isInteger(opts.timeout) && opts.timeout >= 5 && opts.timeout <= 1800)) throw new Error('--timeout is seconds per case, from 5 to 1800.');
  const limits = opts.timeout ? { ...DEFAULT_LIMITS, timeoutMs: opts.timeout * 1000 } : DEFAULT_LIMITS;
  let suite = await readSuite(file);
  if (opts.attack) suite = attackSuite(suite).suite;
  const task = opts.task ?? suite.description ?? 'Complete the request using the provided tools.';
  const models = opts.models.map(spec => parseModelSpec(spec, { baseURL: opts.baseURL }));
  console.error(`PlumbCheck eval: ${models.length} model(s) × ${opts.repeat} run(s) × ${suite.cases.length} case(s). Each case and its fixture responses are sent to the model; hosted providers use your API quota. Tools stay simulated.`);
  const controller = new AbortController();
  let interrupted;
  const interrupt = name => { if (!controller.signal.aborted) { interrupted = name; controller.abort(); } };
  const onInterrupt = () => interrupt('SIGINT'), onTerminate = () => interrupt('SIGTERM');
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onTerminate);
  let evaluation;
  try {
    evaluation = await evaluateModels({ suite, task, models, repeat: opts.repeat, limits, signal: controller.signal, onProgress: p => console.error(`  ${p.model} run ${p.run}/${p.of}`) });
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    console.error(`PlumbCheck eval: interrupted by ${interrupted}; no comparison or job summary was written.`);
    process.exitCode = interrupted === 'SIGINT' ? 130 : 143;
    return;
  } finally {
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onTerminate);
  }
  for (const result of evaluation.results) for (const error of result.errors) console.error(`  ${result.model}: a run failed: ${error}`);
  const markdown = comparisonMarkdown(evaluation);
  if (opts.out) {
    const out = resolve(opts.out);
    await mkdir(out, { recursive: true });
    await writeFile(resolve(out, 'comparison.json'), `${JSON.stringify(evaluation, null, 2)}
`);
    await writeFile(resolve(out, 'comparison.md'), markdown);
  }
  if (opts.summary && process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, markdown);
  console.log(`
${markdown}`);
  process.exitCode = evaluation.results.every(r => r.completedRuns > 0 && r.passRate >= opts.minPassRate) ? 0 : 1;
}

main().catch((error) => { console.error(`PlumbCheck: ${error.message}`); process.exitCode = 2; });
