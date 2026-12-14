import { connectionConfig } from './workspace.js';
import { escapeHtml } from './report.js';
import { createHash } from 'node:crypto';
import { version } from './version.js';

const DEFAULT_URLS = { ollama: 'http://127.0.0.1:11434/v1', lmstudio: 'http://127.0.0.1:1234/v1' };
const KEY_ENV = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY', google: 'GOOGLE_GENERATIVE_AI_API_KEY', compatible: 'PLUMBCHECK_API_KEY' };
export const DEFAULT_LIMITS = Object.freeze({ timeoutMs: 120_000, maxSteps: 8, maxOutputTokens: 2000, maxTotalOutputTokens: 20_000 });

// Sort JSON object keys at every depth, while leaving array order meaningful.
const sortedJSON = value => {
  if (Array.isArray(value)) return `[${value.map(sortedJSON).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${sortedJSON(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
};
const savedLimits = limits => Object.fromEntries(Object.keys(DEFAULT_LIMITS).map(key => {
  const value = limits[key];
  return [key, Number.isFinite(value) ? value : null];
}));

/** Parse `provider:model` (for example `ollama:qwen3.5:4b` or `anthropic:claude-opus-5-5`). */
export function parseModelSpec(spec, { baseURL, env = process.env } = {}) {
  const index = String(spec).indexOf(':');
  if (index <= 0) throw new Error(`Model "${spec}" must look like provider:model, e.g. ollama:qwen3.5:4b or openai:gpt-5.`);
  const provider = spec.slice(0, index), model = spec.slice(index + 1);
  const connection = connectionConfig({ name: spec, provider, model, baseURL: baseURL ?? DEFAULT_URLS[provider] });
  const apiKey = KEY_ENV[provider] ? env[KEY_ENV[provider]] : undefined;
  if (['openai', 'anthropic', 'google'].includes(provider) && !apiKey) throw new Error(`Set ${KEY_ENV[provider]} to run ${spec}.`);
  return { label: spec, connection, apiKey };
}

// Stop waiting even when an injected runner ignores cancellation. The runner still
// receives the combined signal so cooperative work (including provider fetches) stops.
async function cancellableRun(run, args, signal) {
  signal?.throwIfAborted();
  if (!signal) return run(args);
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([Promise.resolve().then(() => { signal.throwIfAborted(); return run(args); }), aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

/**
 * Run a contract against each model `repeat` times. Model output varies between runs,
 * so the pass rate per case is the useful number. `runModel` is injectable for tests.
 */
export async function evaluateModels({ suite, task, models, repeat = 3, limits = DEFAULT_LIMITS, runModel, onProgress = () => {}, signal }) {
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 50) throw new Error('--repeat must be an integer from 1 to 50.');
  if (!models.length) throw new Error('Add at least one --model provider:model.');
  signal?.throwIfAborted();
  const run = runModel ?? (async args => (await import('./model-agent.js')).runModelProject(args));
  // `limits` are per case. One model run covers every case and shares one deadline and
  // one output-token budget, so scale those two with the number of cases: otherwise a
  // slow local model, or a thinking model, fails the later cases with AGENT_ERROR.
  const caseCount = Math.max(1, suite.cases.length);
  const runLimits = { ...limits, timeoutMs: limits.timeoutMs * caseCount, maxTotalOutputTokens: limits.maxTotalOutputTokens * caseCount };
  const metadata = {
    plumbcheckVersion: version,
    contractHash: `sha256:${createHash('sha256').update(sortedJSON(JSON.parse(JSON.stringify(suite)))).digest('hex')}`,
    limits: { perCase: savedLimits(limits), perRun: savedLimits(runLimits) },
  };
  const results = [];
  for (const model of models) {
    const runs = [];
    for (let i = 0; i < repeat; i++) {
      signal?.throwIfAborted();
      onProgress({ model: model.label, run: i + 1, of: repeat });
      signal?.throwIfAborted();
      const started = Date.now();
      try {
        const timeout = AbortSignal.timeout(runLimits.timeoutMs);
        const report = await cancellableRun(run, { project: { task, contract: suite }, connection: model.connection, apiKey: model.apiKey, limits: runLimits, signal: signal ? AbortSignal.any([signal, timeout]) : timeout }, signal);
        signal?.throwIfAborted();
        runs.push({ ok: true, durationMs: Date.now() - started, cases: report.cases.map(c => ({ name: c.name, passed: c.passed, codes: c.failures.map(f => f.code), messages: c.failures.map(f => String(f.message ?? '').slice(0, 300)) })) });
      } catch (error) {
        signal?.throwIfAborted();
        runs.push({ ok: false, durationMs: Date.now() - started, error: String(error?.message ?? error).slice(0, 300) });
      }
    }
    const caseNames = suite.cases.map(c => c.name);
    const cases = caseNames.map(name => {
      const outcomes = runs.map(r => r.ok ? r.cases.find(c => c.name === name) : null);
      const passed = outcomes.filter(o => o?.passed).length;
      const codes = {}, examples = {};
      for (const o of outcomes) (o?.codes ?? []).forEach((code, i) => { codes[code] = (codes[code] ?? 0) + 1; examples[code] ??= o.messages?.[i] ?? ''; });
      return { name, passed, runs: repeat, passRate: passed / repeat, codes, examples };
    });
    // Returning a report is not enough: the model runner records execution failures
    // as AGENT_ERROR case outcomes instead of rejecting the whole attempt.
    const completedRuns = runs.filter(r => r.ok && caseNames.every(name => {
      const outcome = r.cases.find(c => c.name === name);
      return outcome && !outcome.codes.includes('AGENT_ERROR');
    })).length;
    const total = cases.reduce((n, c) => n + c.passed, 0), possible = caseNames.length * repeat;
    results.push({ model: model.label, provider: model.connection.provider, runs: repeat, completedRuns, errors: runs.filter(r => !r.ok).map(r => r.error), passRate: possible ? total / possible : 0, cases, avgDurationMs: Math.round(runs.reduce((n, r) => n + r.durationMs, 0) / repeat) });
  }
  return { version: 1, name: suite.name, createdAt: new Date().toISOString(), repeat, task, metadata, results };
}

const pct = rate => `${Math.round(rate * 100)}%`;

/** Markdown comparison table: one column per model, one row per case. */
export function comparisonMarkdown(evaluation) {
  const cell = value => escapeHtml(String(value)).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').replace(/@/g, '@\u200b');
  const models = evaluation.results;
  const lines = [
    `### PlumbCheck model comparison · ${cell(evaluation.name)}`,
    '',
    `${evaluation.repeat} run${evaluation.repeat === 1 ? '' : 's'} per model. Pass rate = runs in which the case passed. Tool calls were replayed; no live tools were called.`,
    '',
    `| Case | ${models.map(m => `\`${cell(m.model)}\``).join(' | ')} |`,
    `| --- | ${models.map(() => '---:').join(' | ')} |`,
    ...evaluation.results[0].cases.map((c, i) => `| ${cell(c.name)} | ${models.map(m => { const r = m.cases[i]; const codes = Object.keys(r.codes); return `${r.passRate === 1 ? '✅' : r.passRate === 0 ? '❌' : '⚠️'} ${pct(r.passRate)}${codes.length ? ` <sub>${codes.map(cell).join(', ')}</sub>` : ''}`; }).join(' | ')} |`),
    `| **Overall** | ${models.map(m => `**${pct(m.passRate)}**`).join(' | ')} |`,
    ...(models.every(m => Number.isInteger(m.completedRuns)) ? [`| Completed runs | ${models.map(m => `${m.completedRuns}/${evaluation.repeat}`).join(' | ')} |`] : []),
    `| Avg. run time | ${models.map(m => `${(m.avgDurationMs / 1000).toFixed(1)} s`).join(' | ')} |`,
  ];
  const errors = models.filter(m => m.errors.length);
  if (errors.length) lines.push('', ...errors.map(m => `- \`${cell(m.model)}\`: ${m.errors.length} run(s) errored, e.g. ${cell(m.errors[0])}`));
  return `${lines.join('\n')}\n`;
}
