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
none are discovered implicitly. It processes selected sessions serially via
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
