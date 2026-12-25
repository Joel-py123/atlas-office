# Connect local T3 activity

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

- Use seats 0–1 for orchestrators, 2–6 for leads and 7–31 for workers. Select `research`, `build`, `review`, `video` or `debug` explicitly. A mapped room takes priority for that assignment only.
- Each thread has one seat. The bridge flags two distinct threads claiming the same seat as a conflict. Remove old mappings when reassigning a seat. The process reloads the file on every poll.
- Write short shareable labels, up to 48 characters for the project and 120 for the task. Use ordinary words and punctuation. Never include credentials, URLs, paths or private content. Anyone who can reach the local office can see the labels and links.
- To choose a different private mapping, pass `--config` with the same absolute JSON path during setup and polling. Keep both files outside the checkout, in an account-private directory without cloud sync.

## Follow active work across local projects

The default follows selected threads in a single project. For a live view of this computer, add the following **optional fields** to the existing private mapping, alongside `projectId` and `seats`. Keep at least one pinned thread available in the original project so the connector can verify the T3 environment.

```json
{
  "discoverActive": true,
  "includeTitles": false,
  "projectAliases": {
    "00000000-0000-4000-8000-000000000009": "Orchard"
  }
}
```

Run `npm run live` from the built office checkout with the T3 CLI and `T3CODE_HOME` available. Open [Live](http://127.0.0.1:4317/#live). The local server uses a separate worker for the CLI. It reads the local projection on demand, at most once per 1.5 seconds, and rechecks the CLI session every 30 seconds while viewed. Stopping T3 can therefore take a short time to appear. If the database, CLI or original project is unavailable, the feed disconnects. Set `discoverActive` to false to return to the selected threads.

- **Privacy.** Discovery covers this T3 installation across local projects. Keep it on a trusted single-user PC. The optional alias map links project UUIDs to short display names. Unmapped projects display as “T3 team”. With `includeTitles` set to true, short thread titles and helper names may appear in the private snapshot and local UI. Filters reject many paths and likely credentials, but a title can still contain private information. Leave this off if titles are sensitive. Mapped labels always win.
- **Work and seats.** Pins reserve their positions. With titles enabled, helpers named exactly “Delivery orchestrator” or “Quality orchestrator” can take a free matching seat. Other parents and helpers with their own children use free seats 2–6. Other helpers use seats 7–31 and share the team’s project. Seats are display identities. The assignment arrow comes from the recorded parent, even if a pinned orchestrator directly launched a worker. Helper counts include active helpers beyond capacity. The unmapped count reports assignments that could not get a seat.
- **Work stations.** A mapped desk applies only to its own thread. A recent completed web search can place the worker in Research for 30 seconds. When titles are enabled, a direct title such as “Verify login” or “Edit video” can suggest a station. The `stationSource` label explains the source. A title hint does not verify the current action. Unclear tasks use the team desk (`stationUnknown: true`, with `room: "build"` retained only for older readers). A project label, another agent’s room or a generic helper name never supplies a station.
- **Checking a swarm.** Select the activity summary to see how many helpers T3 currently reports as active or waiting. A parent alone cannot confirm a swarm. Recent helpers lists up to five recorded endings within 15 minutes. A completed run does not establish that the work was correct. Activity launched outside T3 may leave no T3 child records.
- **Scope.** The connector reads IDs, times, statuses and optionally titles from local thread, run and subagent projections. It ignores archived and deleted parent threads. A native child must match its parent's current active run. An app-owned delegate can have its own run and outlive its parent. The connector uses the CLI-verified environment for UUID links. Native workers and delegates with unsupported IDs use a parent link when one is available. If no safe destination exists, the link is omitted.

## Show only confirmed swarms

Set `discoverActive` and `swarmOnly` to true in your existing private mapping. Add one or more sources below. Omit unused folders. This is a fragment to merge alongside your existing project ID and seats.

```json
{
  "discoverActive": true,
  "swarmOnly": true,
  "autoRegisterSwarms": true,
  "atlasResults": "C:/example/parallel-results",
  "legacyResults": "C:/example/swarm-results",
  "swarmRunIds": [],
  "officeNames": {
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa": "Grove booking form"
  },
  "includeReports": false
}
```

Use `npm run live`. Discovery checks all projects in the local T3 installation. Leave `swarmRunIds` empty to avoid manually keeping any run visible. On the next refresh after a helper starts, look for its run and check the parent link in **People**. When the last helper ends, its automatically registered office closes. The connector never launches work, modifies T3 or reads a chat body to decide membership.

Each confirmed run gets 32 positions. Click its sign to enter. Matching labels never merge two runs. To give a run a friendly sign, put its exact raw run ID in `officeNames` in your private mapping. Use a short label safe to show locally. Naming a run never enrolls it. If project evidence is missing, the API uses “T3 team” or “Atlas team”. No job prompt is used to infer a project. The positions in the top-level snapshot remain for older clients and may omit or renumber people across offices. New clients should use `offices`, including `outside` for overflow.

An open T3 queue step for a configured Atlas workflow shows a dimmed, locked building. Its team size is still unconfirmed. When a job leaves the queue, it needs current team evidence before the office opens. Missing, stale or unreadable evidence can result in **Activity incomplete**. A pending building has no confirmed active calls. The office never changes scheduler limits. A team that ends or loses confirmation disappears and the view returns to campus.

Names and costumes belong to local seats. The detail panel distinguishes the recorded role from those visuals. A worker who takes on supervision keeps their face. Native teams larger than the room can be inspected in **People → Off floor**. Visible records include the task, status and time when available. Worker screenshots and handoffs require [office-specific checkpoints](../bridge/WORKERS.md). No screenshot or conversation is fabricated for missing events.

- **Atlas parallel** requires a running `atlas-parallel` workflow and matching private `<run-id>/calls.jsonl`. A solo plan is insufficient. The first team-specific role establishes the swarm. The connector ignores a stopped, closed or stale receipt. It retains only the role projection, including recent forwarded report metadata. Leave `includeReports` off to omit note text. Enabling it makes report excerpts available to local clients and the private snapshot.
- **Sequential Atlas** requires a running `atlas-swarm` workflow and a matching small or full team reservation under `legacyResults`. An idle checkpoint or a planned next step alone is insufficient. Short calls can end between polls.
- **Automatic T3 teams.** With `autoRegisterSwarms` enabled, a current parent run and at least one active or waiting native helper or app-owned delegate establish a team. T3 records assignments without a separate swarm flag, so even one real helper qualifies. This says nothing about whether a particular workflow was requested or its output verified. A solo chat or a title containing “swarm” is insufficient. Nested delegates stay under their original team. Discovery skips finished runs, conflicting ownership, archived threads and unmatched delegate restarts. A gap between helpers can temporarily close a floor. Very short assignments can pass between polls.
- **Exact enrollment.** With `autoRegisterSwarms` off or omitted, only exact current parent runs listed in `swarmRunIds` qualify for T3 enrollment. With both settings enabled, a listed active parent remains visible between helpers. Find `latestRunId` for the intended parent with `t3 thread list --json`. A later run in that conversation needs a new entry for manual enrollment. Remove the entry to withdraw the pin.

An assignment edge identifies the parent that launched a helper. A reporting relationship describes a team role. A message edge requires a completed, acknowledged T3 send to an exact seated run in the last 30 seconds. Only the most recent eligible send per sender appears. The connector reads receipt metadata, never chat bodies. Provider-native messages without a matching recorded event remain invisible. Duplicate seats, absent senders and concurrent runs cannot establish a relationship by role name alone.

Set both `swarmOnly` and `autoRegisterSwarms` to false for general T3 discovery. Neither mode covers other T3 installations or uninstrumented external providers.

## Set up permanent department floors

Save three distinct project names as a JSON array in `projects.json` beside your private `t3.json`, for example `["Grove", "Orbit", "Harbor"]`. The first project sits on the left, the second on the right, and the third above the shared AI Brain. For native T3 use matching `projectAliases` or pin labels. Both automatic and exact registration support aliases. An optional fourth name remains available in the tour.

For Atlas, merge the following example into your private mapping. Use the actual project guidance filenames recorded by your runner. Leave the guide mapping out if your runner does not record that evidence.

```json
{
  "departmentNames": {"web": "Grove", "sticky": "Orbit", "hq": "Harbor"},
  "departmentGuides": {"web": "Grove rules.md", "sticky": "Orbit rules.md", "hq": "Harbor rules.md"}
}
```

An explicit run name takes precedence. The parallel connector checks the project guidance receipt, and the sequential connector compares the job and snapshot projects. Unknown and queued runs without verified project information retain their separate label. The connector never classifies a job by searching chat text. Reception buttons open current evidence for a department without starting agents.

For a separate local test instance set `OFFICE_PROFILE_DIR` to an absolute private directory containing its own mapping and labels, and `OFFICE_PORT` to a free port before running `npm run live`. Use a separate snapshot and signals directory for each instance. This isolates monitoring data. It does not isolate jobs or increase the scheduler limit.

## Start and verify the standalone polling process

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

With discovery off, only direct provider-native children from each mapped thread's latest run qualify. Each gets the parent's project, a generic task label and a link through that parent. The local API marks these helpers’ stations as unconfirmed. An opaque assignment key ties each seat to a recorded parent, run and worker ID. The connector keeps allocations during polling and reserves manually assigned seats first. Seats 7–31 may be reassigned on restart or when mappings change. Overflowing active workers add to the unmapped count. Ended workers show unknown availability. App-owned delegations, deeper descendants and earlier runs are outside this selected view.

Native mode also shows the latest recorded command, file change, web search or explicit test event when available. It selects only type, status and time from `orchestration_v2_projection_turn_items`, filtering by thread and run. On 0.1.17, native child items can lack a run ID. These qualify only for a unique child thread within the worker's recorded lifetime. Missing or ambiguous records leave the generic description. The six-character worker label stays stable for that assignment.

The web cue lasts up to 30 seconds from a completed search on a working seat. During that cue, the seat timestamp tracks the search so another poll cannot extend it. A command alone cannot prove a test ran, a vault file was opened or a result was correct. No command, query, path, output or message text is read.

## What reaches the office

Every 15 seconds the standalone connector requests `t3 thread list --json --project UUID`. T3 includes titles in this metadata. The connector discards the CLI titles and writes a single snapshot by atomic rename. It never requests message bodies, opens threads, marks deliveries, starts runs or sends replies. The top timestamp records the last successful poll. Each seat retains the thread or worker's own update time.

- Waiting for input or another thread takes priority over running. Queued and failed jobs also appear as waiting, with the reason in the detail. Only an explicit idle state without pending work means idle. A completed, interrupted or missing run leaves availability unknown.
- Unmapped active threads contribute to a count. Only exact mapped thread IDs get seats by default. A thread can represent multiple runs. This feed cannot establish vault reads, which sites were visited, handoffs, screenshots or the number of hidden workers.
- The connector accepts only T3-provided links matching the exact environment and thread UUID format. For a listed native worker it follows the recorded parent chain and withholds the destination when the parent is missing. See [T3 subagents](https://t3.codes/docs/subagents) and the [versioned thread contract](https://github.com/pingdotgg/t3code/blob/v0.1.17/packages/contracts/src/orchestrationV2.ts).
- A failed poll writes a disconnected snapshot with no seats and preserves the last successful contact time when available. If writes stop entirely, the bridge marks the file stale after 185 seconds.

Stop both processes with Ctrl+C. To disconnect immediately, restart the bridge without `OFFICE_EVENTS`. Remove the two private JSON files when you no longer need them. No service is installed.
