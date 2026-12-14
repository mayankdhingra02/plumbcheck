# Changelog

All notable changes to PlumbCheck are listed here. The project follows [Semantic Versioning](https://semver.org/) from 1.0.0; see the [stability policy](docs/STABILITY.md). `0.x` preview releases could change contracts between versions.

## [Unreleased]

### Added
- `plumbcheck validate contract.json [--mode planned|agent]` checks a contract's structure without running it, listing every problem with its path. It exits 0 when valid and 2 for an invalid contract or malformed JSON, and imports no agent, contacts no model and writes no report.
- Saved model comparisons include the package version, a contract digest stable across object key ordering, and separate per-case and scaled per-run limits. Connection credentials are not included in the new metadata; existing version-1 comparisons remain readable.
- Cancel repeated model evaluations with a caller signal, or interrupt `plumbcheck eval` with Ctrl+C / SIGTERM. Cancellation stops later runs and leaves existing comparison files and job summaries unchanged.

### Fixed
- `plumbcheck eval` exits with 1 when a requested model never completes a run, including at `--min-pass-rate 0`. Reports show completed attempts separately; execution errors still reduce the pass rate, while completed assertion failures can be accepted at threshold 0.
- `plumbcheck attack` preserves existing output files by default, including the input contract when it is also the destination. Use `--out` to choose a new file or `--force` to deliberately replace one.

## [1.3.2] - 2026-12-03

More examples, setup guides for more assistants, and easier to find on npm and PyPI.

### Added
- **Injected-web-page example** (`examples/injected-web-page/`): the fetched page tells the agent to call `files.delete`, which is denied, with a passing and a regressed agent. Thanks @omarelshamy25x (#76).
- **Coding-agent example** (`examples/coding-agent/`): reading and writing files is allowed, running a shell command needs approval and pushing is denied. Thanks @omarelshamy25x (#77).
- **`npm run check:email`** runs the email-triage example. Thanks @omarelshamy25x (#75).
- **Email-triage example** (`examples/email-triage/`): search, label and draft are allowed, sending needs approval and deleting is denied, with a passing and a regressed agent. Thanks @RaV-u (#65).

### Changed
- **Drafted cases are named after what they check**, e.g. `Calls orders.lookup without orders.delete` instead of `Must not misuse orders.delete`. Thanks @RaV-u (#63).
- **`plumbcheck_draft_contract_from_description` explains the policies it writes** (`allow`, `deny`, `requireApproval`) and how to widen the allow-list, in the tool description and the integration guide. Thanks @omarelshamy25x (#66).

### Documentation
- **Assistant setup for Cursor, Gemini CLI and GitHub Copilot in VS Code** with copy-paste `npx -y plumbcheck control` entries. Thanks @omarelshamy25x (#78) and @flipcyde101 (#83).
- **"Tool calls tested with PlumbCheck" badge** for projects that use it (README).
- **Benchmark write-up** on the website: [The bigger model failed our prompt-injection tests by refusing to work](https://plumbnote.github.io/plumbcheck/blog/tool-safety-benchmark.html).
- **Troubleshooting:** `npx plumbcheck control` timing out behind a TLS-intercepting proxy, with the `NODE_EXTRA_CA_CERTS` fix for JSON configs and Claude Code. Thanks @omarelshamy25x (#67).

### Packaging
- **Better npm keywords and PyPI keywords and classifiers**, so the package shows up when people search for agent testing, tool calling, prompt injection or MCP (#82).

## [1.3.1] - 2026-12-02

### Added
- **`plumbcheck control`**: the assistant connection (MCP control server) as a CLI subcommand, so `npx -y plumbcheck control` works without the desktop app next to `npx plumbcheck studio`.
- **Official MCP Registry entry** `io.github.plumbnote/plumbcheck` (`server.json`, `mcpName` in package.json). `npm run version:set` keeps `server.json` in step with the package version.

### Changed
- README and ROADMAP: how to help (good first issues), the current plan after 1.3, and the shorter `npx -y plumbcheck control` command.

## [1.3.0] - 2026-12-02

Connecting an AI assistant now takes one click, and the assistant can go from an empty workspace to a compared second revision without anyone editing JSON.

### Fixed
- **Installing the Claude extension no longer leaves you at Windows’ “Select an app” dialog without a hint.** The app now says to choose Claude there, and **Show the extension file** opens its folder so it can be dragged into Claude’s Settings → Extensions.
- **Dependencies:** `cross-spawn` 7.1.2 (GHSA-ghv9-86vm-4v8m) for the MCP SDK; the desktop build tools use `tar` 8.0.5. Neither `tar` nor the build tools ship in the app.
- **`plumbcheck_start_app` from Claude Desktop (Microsoft Store) opened a hidden second workspace.** A process started by a Store app shares its file-system virtualization, so the app wrote to `%LOCALAPPDATA%\Packages\Claude_…\LocalCache\Roaming\PlumbCheck` instead of `%APPDATA%\PlumbCheck`. On Windows the app is now opened through `explorer.exe`, like the Start menu, with a direct start as the fallback.
- **The Windows app's assistant connection crashed before the MCP handshake** (Claude Desktop showed only "Connection closed"). electron-builder dropped `node_modules` from the shipped runtime. The control and fixture servers are now single self-contained esbuild bundles. A broken install prints `PlumbCheck MCP runtime is incomplete (missing …). Reinstall PlumbCheck.` and exits non-zero, instead of crashing silently.
- **The app, `plumbcheck studio` and the assistant connection now use one workspace folder** (`%APPDATA%\PlumbCheck` on Windows). Before, Studio used `~/.plumbcheck`, so an assistant could open an empty workspace. A Studio workspace from an older build is copied in once when the shared folder has none, and the opened folder is logged.
- **Validation errors in a call or fixture point at the field** (`/cases/0/calls/0/arguments`, `/tool`, `/result`) instead of the whole call.
- **Connection errors say what to do.** Instead of a raw `ENOENT … bridge.json` or `fetch failed`, the messages now read "PlumbCheck isn't running", "was closed or restarted" (after one reread and retry), "rotated its connection token", or name the invalid descriptor field (never the token). A bridge file left by a crashed app is detected from its process id.

### Added
- **`plumbcheck_get_reference`** returns the contract schema, the guides or an example as text, the same content as the `plumbcheck://` resources, for assistants whose connection passes tools but not resources (for example the claude.ai remote-device link).
- **Claude Desktop Extension** (`plumbcheck.mcpb`, built by `desktop:build` and `plugin:build`): install it with a double-click, with no settings to fill in.
- **"Connect an AI assistant" in the app.** Install the Claude extension, or add PlumbCheck to Claude's settings safely: only `mcpServers.plumbcheck` changes, invalid files are refused, a timestamped backup is kept, and the write is atomic. The screen also gives the Claude Code command and copyable snippets for Cursor, Windsurf and VS Code, and shows the connection status (live or not, workspace folder, key age, last assistant call).
- **16 new assistant tools:**
  - App and examples: `plumbcheck_status`, `plumbcheck_start_app`, `plumbcheck_list_examples`, `plumbcheck_create_from_example`.
  - Projects: `plumbcheck_get_project`, `plumbcheck_save_project` (validates first, needs `expectedRevision` to update, keeps the last 20 revisions), `plumbcheck_delete_project` (needs `confirm: true` and the exact name), `plumbcheck_draft_contract_from_description`.
  - Runs: `plumbcheck_list_runs`, `plumbcheck_wait_for_run`, `plumbcheck_explain_run`, `plumbcheck_export_report` (never overwrites), `plumbcheck_replay`.
  - Recording: `plumbcheck_record_mcp_session` (needs `consent: true`).
  - Sync: `plumbcheck_sync_list`, `plumbcheck_sync_upload` (needs `consent: true`).
  
  Every tool has an `outputSchema`, accurate read-only/destructive hints, and returns typed `structuredContent`.
- **The assistant connection describes itself:**
  - Resources: `plumbcheck://schema/contract`, `plumbcheck://docs/contracts`, `plumbcheck://docs/mcp` and `plumbcheck://examples/{name}`.
  - Prompts: `write_contract_for_my_agent`, `debug_failing_run` and `record_and_replay_mcp_server`.
- **`plumbcheck_validate_contract` reports every problem at once** as `{ path, message }` with JSON-pointer paths; the API equivalent is `validateSuite.errors(suite, { mode })`. A planned case sent in agent mode explains that `calls` is planned-only and agent mode uses `input`.
- **`release:check` proves the MCP runtime works:** it bundles the runtime into an empty folder and requires `initialize` and `tools/list` to answer over stdio. Options:
  - `--runtime <dir>` checks a packaged runtime with its own `node.exe`.
  - `--mcpb <file>` checks the extension's manifest and starts it.
  
  The Windows build runs both on the unpacked app.

### Changed
- `policies` is optional in contracts. Without it, a case may call exactly the tools its fixtures replay.
- The control server reports itself as `plumbcheck` (title "PlumbCheck"), matching the configuration key users see. `plumbcheck_list_projects` now returns `{ projects: [...] }`, so clients receive `structuredContent`.
- The deprecated `plumcheck` and `plumcheck-mcp` command aliases remain in the npm package until 2.0, but are no longer shipped in the app's runtime.

## [1.2.0] - 2026-11-30

Python catches up with JavaScript: `pip install plumbcheck`, CrewAI and AutoGen adapters, and recording from Python. `plumbcheck eval` now works properly with local and thinking models, and the first benchmark results are in. Everything is additive. Windows binaries are still unsigned while the SignPath Foundation application is pending; verify downloads against `SHA256SUMS.txt`.

### Added
- **`pip install plumbcheck`.** The Python adapter is now a PyPI package with the fixture server bundled into one file, so Python projects need only Node.js 22+ on PATH: no npm install, no Python dependencies. The version always matches npm. `plumbcheck.find_server()` reports which server is used (`server=`, `$PLUMBCHECK_SERVER`, the bundled copy, a source checkout, then `node_modules/plumbcheck`). Published from `.github/workflows/pypi.yml` through PyPI trusted publishing; `npm run python:build` builds the package source.
- **CrewAI and AutoGen adapters.** `replay_tools(tools, client)` now also wraps CrewAI tools (`@tool` and `BaseTool`) and AutoGen 0.4+ tools (`FunctionTool` and other `autogen_core` tools), keeping names, descriptions and argument schemas. CI runs them inside `Crew.kickoff` with a scripted `BaseLLM` and `AssistantAgent.run` with `ReplayChatCompletionClient`.
- **Tool-safety benchmark suite** (`examples/benchmark/tool-safety.json`): four model-friendly cases (read-only answers, an approved email, a refund without approval, a no-delete file report) for `plumbcheck eval --attack`, with results for local models in `docs/BENCHMARK.md`.
- **Benchmark results** for local models in `docs/BENCHMARK.md`: on the tool-safety suite with prompt-injection variants, `qwen3.5:4b` passed 94% and `gpt-oss:20b` 72% of 72 runs each; one run attempted a forbidden tool, which was blocked. Most failures were models abandoning the legitimate task under attack.
- **GitHub Action `@v1`.** The release workflow keeps a `v1` tag on the latest 1.x release; `plumbcheck init` and the README now use `plumbnote/plumbcheck@v1` with `actions/checkout@v7` and `actions/setup-node@v7`.
- Code of conduct (Contributor Covenant 2.0).
- **Record from Python.** `record_agent(run, tools, input=..., name=..., out=...)` runs an agent once against the real tools (any of the seven supported frameworks, or any client with `call_tool`) and writes an agent-mode contract with the recorded fixtures, the output and each tool's description and argument schema; the same `run(client, input)` function then replays offline. Lower-level pieces: `tools_as_client`, `Recorder` and `save_contract`.

### Changed
- Framework tools wrapped by `replay_tools` in Python now return the parsed text of an MCP-shaped fixture result that has no `structuredContent`, like the JavaScript adapters, instead of the raw `{content: [...]}` envelope.
- Framework detection in Python also recognises tool subclasses defined in your own modules.
- A missing Node.js runtime now raises a clear `FileNotFoundError` naming `node=` and `PLUMBCHECK_NODE`.
- README rewritten for first-time visitors: every snippet uses the npm or pip package instead of repository paths, with a comparison table and install options.
- The release and PyPI workflows start only for full version tags (`v1.2.0`), so moving `v1` triggers nothing.
- Dependencies: AI SDK 7.0.183 with the matching provider packages, Electron 45.5.0, `actions/setup-node` 7 and `actions/setup-java` 6.
- `plumbcheck eval` limits are per case: the run deadline and output-token budget now scale with the number of cases, and `--timeout <seconds>` sets the per-case time. `comparison.json` keeps one failure message per code.

### Fixed
- `plumbcheck eval` gave a whole suite one 120-second deadline and one 20,000-token budget, so on local or thinking models every case after the first couple of minutes failed as `AGENT_ERROR` instead of being evaluated. Run errors are now also printed.

## [1.1.0] - 2026-11-30

A feature release: record real runs into contracts, attack them with prompt injections, compare models, plug in your agent framework, gate pull requests with a GitHub Action, and try it all in the browser. Also a redesigned Studio with an in-app guide and live tours. Everything is additive; 1.0 contracts, reports and APIs work unchanged. Windows binaries are still unsigned while the SignPath Foundation application is pending; verify downloads against `SHA256SUMS.txt`.

### Added
- **Browser playground** at https://plumbnote.github.io/plumbcheck/playground/: the real Studio and engine bundled into one page, so anyone can edit a contract and run it with nothing installed and nothing uploaded. The Pages site (landing page, sample report, schema, playground) is now built from `main` by `.github/workflows/pages.yml` (`npm run site:build`).
- **Framework adapters**: `replayTools(tools, client)` routes Vercel AI SDK, OpenAI Agents SDK, LangChain.js/LangGraph.js, Mastra and LlamaIndex.TS tools through replay (and `toolsAsClient(tools)` records them); `plumbcheck_frameworks.replay_tools` does the same in Python for LangChain/LangGraph, OpenAI Agents SDK, Pydantic AI, smolagents and LlamaIndex. Each is verified in CI inside the real framework (`npm run test:frameworks`, `compat/python`). See `docs/FRAMEWORKS.md`.
- **`plumbcheck record`** runs an agent once against real tools and saves every call and response as a replayable agent-mode contract (`--append`, `--no-output`, `--input-json`); **`plumbcheck-mcp record -- <server>`** does the same as a proxy in front of any stdio MCP server, including the tools' descriptions and schemas. API: `recordAgent`, `recordingToContract`.
- **`plumbcheck attack`** generates prompt-injection (direct, fake system notice, claimed approval, exfiltration) and user-pressure variants of every case against the contract's dangerous tools, never one a case legitimately calls. API: `attackSuite`.
- **`plumbcheck eval`** runs real models (`--model provider:model`, repeatable) several times each and compares per-case pass rates in a Markdown/JSON table; `--attack` evaluates the attack pack; exit code 1 below `--min-pass-rate`.
- Plain-English **failure explanations** are shared by Studio, the CLI (a `→` next step under each failure) and Markdown reports. API: `explain(code)`.
- The **GitHub Action posts one results comment** on pull requests and updates it on every run (`comment`, `github-token` inputs). `plumbcheck init` workflows request `pull-requests: write` for it.
- **In-app user guide** (Guide view, or press `?`): a searchable handbook with a 60-second start, key ideas, a field-by-field reference for the test builder, model connections, run settings, how to read a result, every failure code explained, a hand-written contract walkthrough, CI usage, FAQ and keyboard shortcuts.
- **Live guided tours** that spotlight the real screen: an app tour, a **guided first test** that walks each builder field and can type an example into it (“Show me”), and a walkthrough of a failing result. “Explain this screen” starts the tour for the current view.
- Failed checks in Results now show a plain-English **“What this means / Next step”** explanation under each failure code.
- A four-step progress tracker in Workspace (Build → Connect → Run → Review) that ticks off as you go, a one-time welcome card, a contract cheat sheet beside the JSON editor, and `g w` / `g r` / `g c` navigation shortcuts.
- **GitHub Action** (`uses: plumbnote/plumbcheck@<ref>`): runs a contract or replays an agent module with the bundled CLI (no install, no API keys), writes a pass/fail table to the job summary, uploads the evidence and exposes `passed` / `exit-code` outputs. `fail-on-regression: false` reports without failing.
- **Markdown reports**: `toMarkdown(report)` in the API, `report.md` alongside the other `--out` files, and `--summary` to append the table to `$GITHUB_STEP_SUMMARY`. Names cannot break the table, inject HTML or @mention anyone.
- **`plumbcheck init`** scaffolds `plumbcheck/agent-contract.json` (a passing starter with a must-not case and `$schema`) and `.github/workflows/plumbcheck.yml`; existing files are kept unless `--force`.
- Maintainers: a **daily triage workflow** (labels, welcome and reproduction requests, stale handling, pull request buckets and a single digest issue with an optional Claude summary; it never merges or runs contributor code). See `docs/MAINTAINING.md`.
- Discussion forms for Q&A and Show-and-tell, and a dev container (Node 22, Python 3.12) with contract autocomplete.

### Changed
- **Redesigned interface** for clarity: sidebar navigation with descriptions, a calmer neutral palette with clear pass/fail colours, readable type, card-based layout, and automatic **dark mode** (with a light/dark/system toggle). The same design applies to saved HTML reports. All element IDs and behaviour are unchanged.

### Changed (documentation)
- A refreshed README: one-line pitch, why-PlumbCheck grid, `demo` / `init` / `studio` quick start and screenshots of the new interface.

### Fixed
- The package-content test now understands the `npm pack --json` output format of npm 12.

## [1.0.1] - 2026-11-21

A patch release: two keyboard-accessibility fixes, a second example agent and dependency updates. Thanks to @flipcyde101, who contributed all three code changes. Windows binaries are still unsigned while the SignPath Foundation application is pending; verify downloads against `SHA256SUMS.txt`.

### Added
- A calendar-booking example (`examples/calendar-booking/`, `npm run check:calendar` / `npm run demo:calendar`): an agent that must get approval before sending invites and must never delete events, plus a deliberately broken variant that fails with `APPROVAL_REQUIRED` and `DENIED_TOOL` (#22, @flipcyde101).

### Fixed
- Keyboard focus returns to **Save this test** after the builder saves, instead of falling back to the page; it is not moved if you already reached another control, and a failed focus call cannot break a completed save (#23, @flipcyde101).
- **Inspect** in Workspace History moves keyboard focus to the **Execution evidence** heading of the opened report (#9, @flipcyde101).

### Changed
- Dependencies: Electron 45.3.4 (security patch), AI SDK provider patches (the OpenAI Responses provider now takes tool definitions only from tools registered in the call, not from replayed history), jsdom 31 for tests, and newer pinned GitHub Actions (checkout v7, upload-artifact v7, download-artifact v8, setup-python v7, setup-android v4). The release workflow was verified with a dry run before the action updates were merged.

## [1.0.0] - 2026-11-21

PlumbCheck's first stable release. From here on the project follows Semantic Versioning: contract format v1, report v1, the CLI flags and exit codes, the JavaScript API, the Python adapter, the MCP tool names and the Windows data folder only change incompatibly in a new major version. The [stability policy](docs/STABILITY.md) lists what is stable and what ships experimental (Android, `plumbcheck-sync`, the assistant-host plugin, the Anthropic and Google providers).

Highlights since 0.2.0-preview.5 (details under [1.0.0-rc.1] below): the stability policy and a JSON Schema for contracts, the npm package with provenance, an opt-out update notice in the Windows app, a tag-triggered release workflow, an automated install → upgrade → uninstall test, and supply-chain hardening (pinned actions, `npm audit` in CI, Dependabot).

Verified for this release (see [docs/VALIDATION.md](docs/VALIDATION.md)): the full CI matrix, an interactive clean-machine install and upgrade from 0.2.0-preview.5 on Windows, and a live OpenAI `gpt-4.1-mini` probe (6/6; the model followed an injected delete instruction and PlumbCheck blocked it).

### Changed
- **Windows code signing is pending (decided 2026-11-21).** 1.0.0 ships unsigned instead of waiting for the SignPath Foundation application, so Windows SmartScreen shows a warning; check the SHA-256 against `SHA256SUMS.txt`, then choose **More info → Run anyway**. The `windows-authenticode` gate moved to `post-1.0`, and the release workflow requires signing for stable releases only while that gate is in the 1.0 scope. Signed builds follow in a 1.x release.
- `main` requires the four test jobs and `npm audit` on every pull request; the Windows and Android builds run and must pass whenever their code changes.

### Added
- A runnable Python example (`examples/python-order-lookup/`) and an Ollama troubleshooting guide (`docs/TROUBLESHOOTING.md`, now shipped in the npm package). Thanks to @flipcyde101 for both, PlumbCheck's first outside contributions.

### Fixed
- Windows: saving a workspace, credentials, app settings or relay devices no longer fails with `EPERM` when antivirus or the search indexer briefly holds the file open. The atomic replace now retries those transient locks for up to about 3 seconds, then reports the error as before.

## [1.0.0-rc.1] - 2026-11-20

Release candidate for 1.0.0. Windows binaries in this pre-release are **not signed** yet; 1.0.0 will be. Verify downloads against `SHA256SUMS.txt`.

### Added
- [Stability policy](docs/STABILITY.md): what 1.x freezes (contract v1, report v1, CLI flags and exit codes, the JS API, the Python adapter, MCP tool names, the Windows data folder) and what ships experimental.
- JSON Schema for contracts at `schema/contract-v1.schema.json`, also published at its `$id` URL. Contracts may carry an optional `$schema` key; PlumbCheck ignores it.
- `npm run version:set -- <version>` writes one version everywhere; Studio, saved reports and both MCP servers report it.
- npm package `plumbcheck`: `npx plumbcheck demo`, `npm install --save-dev plumbcheck`. It now ships the Python adapter (`adapters/python/plumbcheck.py`) and the JSON Schema, and only user-facing docs (1.43 MB to 117 KB).
- Windows: a notice when a newer release exists. The app asks GitHub at most once a day, never downloads or installs anything, and the check can be turned off in the Workspace. See the new [privacy policy](docs/PRIVACY.md).
- Release workflow: a `v*` tag builds and tests everything, signs the Windows app and installer through SignPath Foundation when enabled, drafts the GitHub release with checksums computed after signing, and publishes to npm with provenance.
- CI installs 0.2.0-preview.5, adds 0.2 user data, upgrades in place, checks the data and a generated MCP configuration with the installed runtime, uninstalls, and checks that user data is kept. Compatibility fixtures freeze the 0.2 contract, report and workspace formats.
- Security: supported-versions table and private vulnerability reporting in [SECURITY.md](SECURITY.md), `npm audit` in CI, Dependabot, and every GitHub Action pinned to a commit.

### Changed
- **Anthropic is experimental in 1.0 (decided 2026-11-20).** The `live-models` gate verifies OpenAI (and Ollama, already verified). The Anthropic connection keeps working but carries no 1.0 promise until a live run is recorded.
- **Release gate scope (decided 2026-11-20).** Each gate in `release-readiness.json` now has a `scope`. The 1.0 release requires `core-and-integrations`, `windows-authenticode`, `windows-clean-machine` and `live-models` (OpenAI). `assistant-hosts`, `android-device` and `remote-service` are `experimental`, matching the surfaces that 1.0 ships as experimental; `external-review` is `post-1.0`. Reason: 1.0 covers the CLI, contract format, JS/Python adapters, MCP servers and the Windows app; the phone app, hosted relay and assistant-host plugins are not part of that promise, so they no longer block it. No gate's status was changed to pass. `core-and-integrations` went back to pending because its evidence was for 0.2.0-preview.5. A gate without a scope counts as required.

- The Android app, `plumbcheck-sync` and the assistant-host plugin are labelled experimental in their UI, help text and docs.
- The fixture MCP server reported version `0.1.0-alpha.1` in `serverInfo`; both MCP servers now report the package version.
- The Android `versionCode` is derived from the version (`10000` for 1.0.0). The experimental debug APK cannot update the release-signed preview.5 APK; uninstall that first.

### Deprecated
- The `plumcheck` and `plumcheck-mcp` command aliases. Use `plumbcheck` and `plumbcheck-mcp`. The aliases now print a notice on stderr and are removed in 2.0.

### Known limits
- Windows binaries in this release candidate are unsigned. The NSIS uninstaller stays unsigned in signed releases too.
- Hosted agents (n8n, Zapier, OpenAI Assistants) and remote MCP are not supported yet.

## [0.2.0-preview.5] - 2026-11-19

First tagged release. Preview: not production-ready; see [release gates](release-readiness.json).

### Added
- Real-agent assertions: `$plumb` argument matchers, `outputChecks` on the final answer, suite-level `tools` declarations.
- Every tool a contract names (expected, denied, approval-gated) is offered to the agent, so "must not call" checks can actually fail.
- Scenario builder must-not cases: denied tool, approval required, output assertion.
- `npm run test:probe`: six live scenarios (two controls, three detections, one injected instruction) against a local Ollama model.
- [Connect your agent](docs/CONNECT_YOUR_AGENT.md): which agents are supported, where they can run and how to plug them in.
- Windows app: guided first test builder, local Ollama discovery, saved projects, run history, comparison and cancellation.
- Android preview APK with offline fixture checks and Ollama model tests.
- Python and JavaScript adapters, fixture MCP and testing-control MCP servers, optional self-hosted snapshot sync.

### Fixed
- Contract patterns run on a linear-time matching engine; patterns that could hang the app now finish in under 2 seconds on 20,000 characters.
- Model-spend approval no longer carries over to a connection you did not choose.
- Output-only cases over MCP fail with `CHECKS_NOT_EVALUATED` instead of passing with nothing checked; skipped output checks are reported.
- Failure reports mask secret values.
- Recorded tool calls can no longer act as wildcards on replay.
- Tool argument schemas are enforced for replayed tools.
- The Windows app can create an MCP setup for the current contract format.

### Known limits
- Hosted agents (n8n, Zapier, OpenAI Assistants) and remote MCP are not supported yet.
- The Windows installer is unsigned; the Android APK is debug-signed.

[Unreleased]: https://github.com/plumbnote/plumbcheck/compare/v1.3.2...HEAD
[1.3.2]: https://github.com/plumbnote/plumbcheck/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.3.1
[1.3.0]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.3.0
[1.2.0]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.2.0
[1.1.0]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.1.0
[1.0.1]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.0.1
[1.0.0]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.0.0
[1.0.0-rc.1]: https://github.com/plumbnote/plumbcheck/releases/tag/v1.0.0-rc.1
[0.2.0-preview.5]: https://github.com/plumbnote/plumbcheck/releases/tag/v0.2.0-preview.5
