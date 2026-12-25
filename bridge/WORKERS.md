# Optional worker events

Use this module only in a trusted, authorized worker. It has the file access of that process. The office does not give it additional permissions. Keep configuration, event files, screenshots and notebook paths outside the checkout. The default live launcher uses the following private paths. For a custom event file set OFFICE_EVENTS and OFFICE_SCREENSHOTS on the server and use those same paths here.

```js
import {reporter} from './bridge/checkpoint.mjs'
import {homedir} from 'node:os'
import {join} from 'node:path'

const privateRoot = join(homedir(), '.atlas-office')
const report = reporter({
  events: join(privateRoot, 'office.json'),
  directory: join(privateRoot, 'signals'),
  officeId: myOfficeId,
  id: mySeat,
  assignmentId: myAssignment
})
const guidance = report.readNote(approvedFolder, 'Brief.md')
```

For a campus, get the raw `officeId` from the matching `offices[].id` in the private `office.json` file. Use the runner’s exact run identifier with its `atlas-` or `t3-` prefix. Browser labels and short IDs cannot select a reporting office. Find your own `assignmentId` and numeric seat `id` in that office’s `agents` array. The same seat number can appear in other offices. Never guess from a project name. If your assignment has no local seat, wait for a confirmed seat before reporting. Keep raw identifiers private.

For a legacy single-floor feed omit `officeId` and use the top-level `agents` list. Campus signals are stored separately by office and local seat.

The worker must be active in the private event file. The reporter checks on creation and again before writing a cue. It binds events to the current assignment, office and run when available. It returns the Markdown only to the caller. The local signal contains a time and fingerprint. The source folder should contain only approved, trusted Markdown. This helper is not a sandbox.

Call `report.sentTo(recipientSeat)` only after a real message transport accepted a send. Both participants must have active assignments in the same office. This does not transmit a message or assert delivery. The interface displays short-lived cues for up to 30 seconds.

For a visual change use `await report.capture(page.locator('main'), [page.locator('.clock')])` on a dedicated, isolated Playwright test page with fictional data. Only do this at useful checkpoints. The helper masks the supplied elements, disables animations for capture and stores a content-addressed PNG. Identical images reuse the same file. The current assignment can display the preview for up to one hour. Capture is optional and does not send images to models. Verify the image yourself. A screenshot does not establish approval or code revision.

These files are local data. Stop the worker and remove old signals and images when no longer needed. No automatic deletion is performed.
