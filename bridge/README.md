# Local office bridge

Build the app once with Node.js 24.2 or newer and run the bridge from the repository root. The bridge and HTTP tests ran on Windows with Node.js 24.18.1. Other systems still need verification.

```sh
npm ci
npm run build
node bridge/server.mjs
```

Open [the office](http://127.0.0.1:4317/) in a browser or the T3 browser pane. Open [/api/office](http://127.0.0.1:4317/api/office) to check the feed. A default installation reports `connected: false` and an empty roster. The fictional walkthrough works without a connector. Stop with Ctrl+C. Set `OFFICE_PORT` to choose another port.

## Connect one local source

Keep all configuration, events and screenshots outside the repository, public assets and build directory. Use a private, trusted directory with permissions restricted to your account. Choose one feed per server process. Both options read files on request. The server never starts jobs, opens a vault, captures a screen, sends a message or calls a provider.

| Environment variable | Purpose |
| --- | --- |
| `OFFICE_EVENTS` | Absolute path to a private JSON snapshot. Follow [T3 setup](../connectors/README.md) or use a custom exporter as described below. |
| `OFFICE_SCREENSHOTS` | Optional dedicated folder for approved PNGs named in that snapshot. |
| `OFFICE_ATLAS_RUN` | Alternative to `OFFICE_EVENTS`. The path to a single Atlas `parallel-results/<run>` directory containing `calls.jsonl`. |
| `OFFICE_PROJECT` | Optional display label for that Atlas run. Defaults to `Unknown`. |

For a configured snapshot on PowerShell, start the producer separately and use the same path for the server.

```powershell
$env:OFFICE_EVENTS = Join-Path $HOME '.atlas-office/office.json'
node bridge/server.mjs
```

On macOS or Linux, run `OFFICE_EVENTS="$HOME/.atlas-office/office.json" node bridge/server.mjs`. If the file is absent, invalid or too large, the API reports an unavailable feed. Supplying both inputs also disables the feed. After stopping the server and exporter, unset the variables or close the shell to return to the demo. Remove the private exports when no longer needed. Keep original job records separate.

## Reception checkpoints

Only a trusted transport that observed a real exchange should call `reportReception` from [checkpoint.mjs](checkpoint.mjs). Pass the same private options as the [worker reporter](WORKERS.md), including the exact office, seat and assignment. After the worker's request reaches reception, use `reportReception(options, 'to-desk')`. After the desk sends a reply to this worker, use `reportReception(options, 'from-desk')`. The call records a cue and sends no message.

The local API exposes only the latest direction as `reception` and its UTC timestamp as `receptionAt` on that office's working or waiting agent for up to 30 seconds. A queued office, conflicting seat or changed assignment invalidates the cue. Message text stays outside the signal. A vault read, job title, assignment link or raw snapshot field cannot supply the cue. Without transport instrumentation, no desk exchange appears. Like the other checkpoints, these markers rely on the trustworthiness of local writers.

## Publish a snapshot

Use UTF-8 JSON, up to 1 MiB and 128 rows. Replace the whole file atomically. The producer owns identity, permission checks and redaction. Include only short, approved display labels. Keep prompts, transcripts, filenames of notes, secrets and personal details out of the export. The bridge drops unexpected fields and screens labels for common path, link and credential patterns. These checks cannot identify all private text.

This fictional format example is intentionally expired. Test fixtures never need real credentials.

```json
{
  "source": "Local feed",
  "connected": true,
  "updatedAt": "2000-01-01T12:00:00.000Z",
  "agents": [
    {
      "id": 8,
      "assignmentId": "review-2",
      "room": "review",
      "project": "Bird",
      "status": "work",
      "task": "Check menu",
      "detail": "Opened the approved style guide.",
      "source": "vault",
      "updatedAt": "2000-01-01T11:59:58.000Z"
    }
  ]
}
```

- Set `connected` only after a successful source read. The top-level `updatedAt` is the last check in UTC with a trailing `Z`. Keep it current while connected. The feed expires after 185 seconds. The API uses the Unix epoch when no time is available.
- Use numeric seat IDs 0–31. Supply a stable private `assignmentId` for each distinct job. Keep simultaneous rows if two jobs claim a seat. Exact duplicates collapse. Conflicts produce an unknown seat and sanitized `conflicts[].records`. Invalid seats or rooms add to `unmapped`, along with any unmapped count supplied by the producer.
- Use `research`, `build`, `review`, `video` or `debug` for the room. Report `work`, `waiting`, `idle` or `unknown`. Reserve idle for confirmed availability. Project, task and detail are capped at 48, 120 and 300 characters.
- Set agent `updatedAt` to the last recorded update. Omit only when it matches the snapshot time. Set `source` to `vault` or `web` for an observed action, otherwise `null`. Optional `to` identifies the recorded recipient of a directed message. Omit it for inferred relationships. These cues expire after 30 seconds. Disconnected snapshots clear activity and mark all statuses unknown.
- For Obsidian, have an authorized integration emit just the seat, observed action, timestamp and a permitted summary. Only mark a vault read when a specific note was actually opened. Keep vault files and paths private. No Obsidian integration runs automatically.
- Optional `thread` accepts `https://app.t3.codes/threads/<environment UUID>/<thread UUID>`. Set `viaLead: true` and supply the lead's URL when that person must relay a message. Omit the URL if the route is unknown. The link opens T3, where the user controls any send.
- Optional `screenshot` is a plain filename such as `menu-2.png`. Use letters, digits, hyphens and underscores before the extension. Export an approved app view with private text and metadata removed. Use a unique file for each revision. The bridge checks the PNG header, bounds (8 MiB, 24 megapixels), file location and current assignment before returning an opaque local URL. Stale, removed or disputed entries lose access on the next request. Previously viewed copies cannot be recalled.

## Read an Atlas run

The adapter reads only the selected run's call log (up to 8 MiB) and checks for `STOP` and `summary.json`. It never follows the newest folder or infers activity from nearby jobs. Delivery and Quality map to 0 and 1, leads to 2–6 and workers to 7–31 in groups of five. Reconciliation labels `4 to 5` and `5 to 4` belong to the originating lead. Other roles, including compact teams without these IDs, remain unmapped.

Planning, lead and edit calls display in Build. Inspection, review, reconciliation and votes display in Review. These are display conventions. A recent open call indicates work. A call without an end after 185 seconds, a stop marker or a final summary leaves the outcome unresolved. Finished or failed calls provide no evidence of availability. The bridge shows recorded votes and known senders of forwarded reports without exposing the contents or inferring direct conversations, vault reads or web searches.

## Access and verification

The server listens only on IPv4 loopback and checks Host, Origin and browser fetch metadata. It has no user login. Other processes and users on the same machine may be able to read an active feed. Only enable private feeds on a trusted single-user computer. Do not proxy, tunnel or expose this port on a network. Keep the build directory under your control.

Run `node --test bridge/server.test.mjs` from the repository root. Tests use disposable inputs and real loopback requests to exercise offline startup, browser request restrictions, file boundaries, sanitization, stale feeds, conflicts, screenshot revocation and Atlas call handling.
