# Connect one local T3 project

The demo works without this connector. To see real thread states, run a separate local process with **Node 24.2+** and a trusted [T3 CLI](https://t3.codes/docs/cli) attached to your running T3 server. The Windows desktop launcher was checked with T3 **0.1.17** and Node **24.18.1**. Other versions and platforms need verification.

## Choose the threads

From the project directory in a T3 session, run the following PowerShell commands. Replace the first path with your checkout. The setup command uses the current directory and `T3CODE_THREAD_ID` to find the current thread. It creates `~/.atlas-office/t3.json` once and refuses to replace it.

```powershell
$office = 'C:\path\to\atlas-office'
node "$office/connectors/t3.mjs" --setup
```

In a separate terminal without a current thread, use the following commands **instead**. Select the thread by its official link in T3 and match the last UUID to the printed table. The first UUID in the link identifies the environment. Get the project ID from the table.

```powershell
$office = 'C:\path\to\atlas-office'
$rows = t3 thread list --json | ConvertFrom-Json
$rows | Select-Object projectId,threadId,status
node "$office/connectors/t3.mjs" --setup --project PROJECT_UUID --thread THREAD_UUID
```

Review the private file before polling. The starter mapping assigns seat 0 to Build with generic labels. Change it to match the job. Here is a fictional example.

```json
{
  "projectId": "00000000-0000-4000-8000-000000000002",
  "seats": [
    { "threadId": "00000000-0000-4000-8000-000000000003", "id": 0, "room": "build", "project": "Grove", "task": "Plan calendar" },
    { "threadId": "00000000-0000-4000-8000-000000000004", "id": 7, "room": "review", "project": "Grove", "task": "Check keyboard use" }
  ]
}
```

- Use seats 0–1 for orchestrators, 2–6 for leads and 7–31 for workers. Select `research`, `build`, `review`, `video` or `debug` explicitly. The connector never guesses a role or room from a title.
- Each thread has one seat. The bridge flags two distinct threads claiming the same seat as a conflict. Remove old mappings when reassigning a seat. The process reloads the file on every poll.
- Write short shareable labels, up to 48 characters for the project and 120 for the task. Use ordinary words and punctuation. Never include credentials, URLs, paths or private content. Anyone who can reach the local office can see the labels and links.
- To choose a different private mapping, pass `--config` with the same absolute JSON path during setup and polling. Keep both files outside the checkout, in an account-private directory without cloud sync.

## Start and verify

Build the office using the main README. In a terminal at the office checkout, run

```powershell
$env:OFFICE_EVENTS = Join-Path $HOME '.atlas-office/office.json'
node connectors/t3.mjs --once
node connectors/t3.mjs
```

In a second terminal at the same checkout, set the same variable and start the bridge. Leave `OFFICE_ATLAS_RUN` unset.

```powershell
$env:OFFICE_EVENTS = Join-Path $HOME '.atlas-office/office.json'
npm start
```

Open the loopback address printed by the bridge and choose the live view. Compare the selected person's state and conversation destination with the corresponding T3 thread. Only open a link if you intend to visit that thread. Check the recipient in T3 before sending anything. Keep the bridge local.

If setup fails, check `t3 --version` and `t3 thread list --help`. Verify the server is running, the project is correct and your JSON file is valid. Set `T3CODE_CLI_PATH` to an absolute, trusted executable or T3 desktop `.cmd` launcher if it is missing from PATH. A nonzero exit from `--once` means the snapshot could not be collected or saved. The connector suppresses raw CLI errors to avoid logging personal data. Run `node --test connectors/t3.test.mjs` to check the connector against isolated fixtures.

## Include native workers on T3 0.1.17

The [0.1.17 CLI filters out child threads](https://github.com/pingdotgg/t3code/blob/v0.1.17/apps/server/src/cli/thread.ts). To include provider-native workers, use the commands below **in place of** the two polling commands above. Keep `OFFICE_EVENTS` set and use a terminal with `T3CODE_HOME` pointing to the same local T3 installation. Run one writer per snapshot.

```powershell
node connectors/t3.mjs --native --once
node connectors/t3.mjs --native
```

This optional mode uses Node's built-in SQLite reader with a read-only connection and query-only mode. It reads selected ID, status and time columns from `orchestration_v2_projection_subagents` and checks for pending requests in `orchestration_v2_projection_runtime_requests` under `T3CODE_HOME/userdata/statev2.sqlite`. It never selects transcript or payload columns. These are internal tables. If the schema changes or the file is unavailable, the poll fails closed. Remove `--native` to return to CLI-only operation.

Only direct provider-native children from each mapped thread's latest run qualify. Each gets the parent's project and room as a display convention, a generic task label and a link through that parent. An opaque assignment key ties each seat to a recorded parent, run and worker ID. The connector keeps allocations during polling and reserves manually assigned seats first. Seats 7–31 may be reassigned on restart or when mappings change. Overflowing active workers add to the unmapped count. Ended workers show unknown availability. App-owned delegations, deeper descendants and earlier runs are outside this view.

Native mode also shows the latest recorded command, file change, web search or explicit test event when available. It selects only type, status and time from `orchestration_v2_projection_turn_items`, filtering by thread and run. On 0.1.17, native child items can lack a run ID. These qualify only for a unique child thread within the worker's recorded lifetime. Missing or ambiguous records leave the generic description. The six-character worker label stays stable for that assignment.

The web cue lasts up to 30 seconds from a completed search on a working seat. During that cue, the seat timestamp tracks the search so another poll cannot extend it. A command alone cannot prove a test ran, a vault file was opened or a result was correct. No command, query, path, output or message text is read.

## What reaches the office

Every 15 seconds the default connector requests `t3 thread list --json --project UUID`. T3 includes titles in this metadata. The connector discards them and writes a single snapshot by atomic rename. It never requests message bodies, opens threads, marks deliveries, starts runs or sends replies. The top timestamp records the last successful poll. Each seat retains the thread or worker's own update time.

- Waiting for input or another thread takes priority over running. Queued and failed jobs also appear as waiting, with the reason in the detail. Only an explicit idle state without pending work means idle. A completed, interrupted or missing run leaves availability unknown.
- Unmapped active threads contribute to a count. Only exact mapped thread IDs get seats by default. A thread can represent multiple runs. This feed cannot establish vault reads, which sites were visited, handoffs, screenshots or the number of hidden workers.
- The connector accepts only T3-provided links matching the exact environment and thread UUID format. For a listed native worker it follows the recorded parent chain and withholds the destination when the parent is missing. See [T3 subagents](https://t3.codes/docs/subagents) and the [versioned thread contract](https://github.com/pingdotgg/t3code/blob/v0.1.17/packages/contracts/src/orchestrationV2.ts).
- A failed poll writes a disconnected snapshot with no seats and preserves the last successful contact time when available. If writes stop entirely, the bridge marks the file stale after 185 seconds.

Stop both processes with Ctrl+C. To disconnect immediately, restart the bridge without `OFFICE_EVENTS`. Remove the two private JSON files when you no longer need them. No service is installed.
