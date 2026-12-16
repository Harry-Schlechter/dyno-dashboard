# Daily memory runner preparation (not scheduled)

`daily_sources.py` implements explicit source selection; `daily_runner.py`
orchestrates those sources with injected host adapters. Start
with `manifest.example.json`; copy it to a private manifest and set
`selected: true` only for owner-approved session keys or document paths. A
selected session also requires its transcript UUID from native `sessions_search`
for incremental anchor pagination. Paths
are relative to the manifest directory; symlink escapes, missing files,
non-UTF-8 files, duplicate selections and files over 48,000 bytes are rejected.
Unselected entries are not opened. Selected documents are converted to a
bounded native-history-shaped page and can use
`memory-import-history-batch.py`'s shared extraction/evidence validation.

`run_daily` calls native-history/model/database adapters supplied by its host;
none are discovered implicitly.

## Source/access handoff

Do not enumerate owner conversations from a child session lacking person
authority. If native `sessions_search` returns an authority denial, there is no
child-side config override: the owner must resume this task in a person-authorized
main/requester session and perform discovery there, then provide an explicit
manifest containing only approved session keys plus transcript UUIDs. The child
must not select or impersonate a user to obtain that authority. The installed
The live `dyno-memory` plugin is an installed `@dyno/openclaw-memory` archive;
inspection shows it exposes only `memory_recent`, `memory_search`, and
`memory_write`, with conversation access disabled and no hooks. The serving
Gateway is not running the newer source-tree implementation.

The Python runner's `fetch_history`, `extract`, and `write_batch` arguments are
injected host callbacks, not Gateway clients; Python shell execution cannot
implicitly call this agent turn's native history, model, or tool handles. A
separate host bridge already exists in `src/lib/memory/openclaw/gatewayAgentTurn.ts`
and `plugin.ts`: it uses native `sessions_history` supplied by the agent, the
current model's structured extraction, authenticated memory RPC writes, and
private checkpoints. It only registers the history tools for owner-private
turns with an explicit source allowlist.

To activate that source implementation, a Gateway operator must package/update
the installed plugin and approve its requested conversation-read capability in
the plugin capability review (OpenClaw plugin capability docs), then configure
`plugins.entries.dyno-memory.config.historyImportSources` with only owner-approved
`{ sessionKey, sessionId }` pairs. The current config has no such entries; do not
infer them or enable a broad source set. The documented
`plugins.entries.<id>.hooks.allowConversationAccess` setting is for trusted plugin
hooks; this plugin has none, so that setting would not activate the host bridge.
The Python runner remains offline-mock-only until someone explicitly binds its
callbacks; do not embed credentials or bypass tool policy.

Do not substitute other sessions or infer scope from filenames. For documents,
place owner-approved files beneath the private manifest directory and list exact
relative paths with `selected: true`; keep every other entry false. An empty or
example manifest means there are no selected sources. Keep the schedule pending
until the owner supplies an execution time and the authorized manifest is ready.

The runner processes selected sessions serially via
`gateway_worker.run_source`, then selected documents through the same evidence
contract. `FileCheckpointStore` writes atomic owner-only (0600) files under a
0700 directory, scoped by session and mode. A checkpoint advances only after
all expected write keys are acknowledged. Offline mocks exercise successful
session+document processing, replay idempotency and partial-write checkpoint
withholding.

`schedule_spec(cron_expression)` prepares a disabled native `agentTurn` spec
with `America/New_York`; it requires a caller-provided cron expression and
does not create a job. OpenClaw's native CLI supports cron `--tz`, `--tools`,
`--disabled`, and `--message`. No job was created: no execution time or live
source manifest was provided, and the host bindings still need live validation.
