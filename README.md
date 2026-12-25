# Atlas Office

Explore a miniature 3D office for AI work. Follow a character to a shared desk, trace a research request, compare a design checkpoint, or see who is waiting. The fictional tour works offline after installation. No model calls, accounts or personal notes are needed to play it.

## Start the demo

Use Node.js 24.2 or newer, npm, Git and a browser with WebGL 2. Tested on Windows with Node 24.18.1. From a terminal:

```sh
git clone --branch campus/department-map https://github.com/Joel-py123/atlas-office.git
cd atlas-office
npm ci
npm run build
npm start
```

Open [Atlas Office](http://127.0.0.1:4317/) in your browser or paste that address into [T3 Code’s Browser pane](https://t3.codes/docs/browser). Choose a building on the demo campus. Open **Headquarters → Take tour** and **Next stop** to follow a retrieval worker and compare two screenshots of a fictional date picker. The tour does not send messages or edit files. Home shows the whole floor. **Campus** returns to the buildings.

In [Live swarm mode](connectors/README.md#show-only-confirmed-swarms), each run gets a separate office. An active sign counts people with recorded work. Dimmed queued buildings stay closed until work starts and a team is confirmed. Open Astra or Opus at Headquarters for the list of offices. They are reserved display roles. The application neither dispatches work nor changes concurrency. Choose **Demo** to explore the buildings even when no team is working.

- Drag to rotate, right-drag to pan and scroll or pinch to zoom. Select a room or a character. Hover for a short label. Follow moves with the worker.
- People supports keyboard navigation and filters by name, project, task or role. Escape goes back, H shows the office and + or − changes zoom. The motion control pauses the scene. The app respects the initial reduced-motion preference.
- Shirts and initials identify projects. The 32 team seats comprise two Viking orchestrators, five supervisors and 25 workers. The two portfolio managers wear purple and remain idle. Robin, the AI Brain receptionist, has a separate desk by the vault. Reception routes requests and retrieval workers read notes in the demo. Live links to reception require a recent, assignment-bound receipt from a connected sender. Reading a note alone does not create an exchange. Display characters never start a model.
- Drag from a room label or use horizontal trackpad gestures to rotate. Select a gold line or speech bubble for a recent exchange. The interior shows up to five links at a time. Find the rest in **People → Recent exchanges**. Reports can include filtered text if enabled. Confirmed T3 sends show direction and timing, with a related chat link when available. They do not prove a reply or a read.
- **People → Who assigned whom** distinguishes recorded T3 assignments from the reporting structure in Atlas. An orchestrator’s report may be forwarded to a worker without assigning the job. The office observes dispatch and never changes it. Missing links mean the selected source cannot establish both endpoints.
- The demo uses staged events. Live shows only the chosen local source. Disconnected or unmapped seats are unconfirmed, even when parked in the lounge. A sender record is not a read receipt. A linked thread opens T3, where you decide what to send.

## See three departments together

The campus puts three departments and one shared **Media** studio around **Headquarters**. Hover over a station to locate its people, or select it to see their assignments and open a person. Zoom in to read the desk signs. The Lounge lists confirmed idle agents. Team desk lists people whose current station is unknown. A task-title hint is labeled as such. Media retains the originating team for each assignment. The studio shows the first 32 people and its directory includes the remaining seated media workers. Click a person to inspect the assignment, or a sign to enter a floor. Press Escape to return. The three desks at AI Brain list each department’s runs and workers with a recorded vault read. Receptionists and portfolio managers are visual guides. Demo illustrates handoffs. Live cannot establish any routing or conversation without events from a source.

Each floor has 32 positions. A green dot indicates work, amber means waiting, a diamond marks a vault read and a speech bubble indicates a recent exchange. Hover or focus for a task. An idle demo character and an unconfirmed live seat have different meanings. Unconfirmed positions do not count as workers. Multiple runs in a department keep separate pavilions on the same map. Open **People** inside the office to inspect any assignments beyond its seating capacity.

Run `npm run check:departments` after the browser setup below to exercise 96 fictional assignments and measure frame timing where hardware is available. The [Sculta floor and reception source](models/commons.sculta) exports 69 named parts to `models/commons.glb`. The rendering script bakes this scene and the floor’s existing character rigs into reusable images so the overview needs no additional 3D canvases. The connected spaces in [Hermes](https://github.com/JuniorXcoder/hermes-virtual-office) and the workstation groups in [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) influenced the layout. Other references include the [central desk in Agent Office](https://github.com/isisever/agent-office) and [status markers in OpenClaw Office](https://github.com/WW-AI-Lab/openclaw-office).

## Choose a data source

**Use one mode at a time.** Stop the previous server with Ctrl+C. This is a local single-user prototype. The loopback server has no login. Other processes on your machine can read its displayed data. Keep it off shared machines and public networks. No remote agent control, auto-approval or hosted service is included.

### T3 Code

Install and sign in to [T3 Code](https://t3.codes/). In a T3 terminal attached to the desired thread, run `node /absolute/path/to/atlas-office/connectors/t3.mjs --setup`. On Windows use the actual path, for example `node C:/tools/atlas-office/connectors/t3.mjs --setup`. See [manual mapping and compatibility](connectors/README.md) if the terminal does not have thread context. Review the generated private file at `~/.atlas-office/t3.json`, including the room and labels. These are your descriptions, not an inference about what the agent is doing.

Run from the checkout instead of npm start:

- `node live.mjs` uses T3 CLI thread metadata.
- `npm run live` also reads an optional local projection of provider-native worker metadata. It expects the T3 environment, including T3CODE_HOME, and the schema tested with T3 Code 0.1.17. Use CLI-only mode if that schema changes.

The live launcher starts in [Live](http://127.0.0.1:4317/#live). Use [Demo](http://127.0.0.1:4317/#demo) for the fictional tour. Keep the T3 server running. The default connector watches selected threads and refreshes about every 14 seconds. To follow active projects across this T3 installation, enable [local discovery](connectors/README.md#choose-the-threads) in the private configuration and run `npm run live`. Discovery checks for changes about every two seconds. Thread titles require a separate opt-in. The connector uses metadata and does not read chat transcripts.

Select the activity summary for helpers, waits, recent finishes and overflow. For [swarm-only visibility](connectors/README.md#show-only-confirmed-swarms), configure the local Atlas results directories. The connector checks matching active workflows across this T3 installation. Set `autoRegisterSwarms` to true with `discoverActive` and `swarmOnly` to include active T3 teams automatically. One current active or waiting helper is sufficient. Solo chats stay hidden. Exact run enrollment remains available. The optional report setting can place private text in the local snapshot. Keep the service on a trusted single-user PC.

To share a saved decision locally in People, optionally create `~/.atlas-office/review.json` with an array of up to eight entries like `[{"role":"Quality","question":"What was checked?","answer":"Camera movement with animation on."}]`. Use Delivery or Quality. The live launcher makes this text available to local clients. Keep sensitive content out. Reopen Live to reload it.

To personalize the demo, create `~/.atlas-office/projects.json` with an array of up to four display names, for example `["Orchard","Workshop","Library","Studio"]`. Restart live.mjs. These aliases also set shirt colours for matching projects. They never alter the source tasks.

### Other runners, Obsidian and screenshots

The [bridge guide](bridge/README.md) documents the event format, an optional Atlas parallel-run importer, and isolated PNG previews. Use `npm start` with the environment variables for that mode. A manually provided preview may be old. Check its source before approving anything.

To use the brain with your own notes, create or select a local [Obsidian vault](https://help.obsidian.md/). Connect a trusted retrieval worker to an allowed notes folder. A receptionist routes requests, while a worker performs the read. The [worker example](bridge/WORKERS.md) shows how to report a specific read, a sent handoff or a changed screenshot. These require explicit instrumentation. No automatic vault scan or Obsidian plugin is required. Never grant a worker access to a whole vault when a smaller collection will do.

### Other devices and removal

This PC must be online while it hosts a live office. For another trusted device, see [T3’s remote access guide](https://t3.codes/docs/remote-access). Verify access and the streamed Browser pane on your own devices before relying on them. No phone or laptop pairing is included. Do not expose port 4317 to the network. A separate clone starts an independent demo.

Stop the server to disconnect. No startup task is installed. Back up your private mappings before removing the checkout. The private configuration, signal files, PNGs and snapshot in your home directory remain until you remove them. If a port is busy set OFFICE_PORT to a free port, and use that port in the URL. If the scene fails to load, check WebGL 2, the build and the local model file. Run npm ci and npm run build again after updating.

## Develop and verify

- The [editable campus buildings](models/terrace.sculta) are a separate Sculta scene. Export all 84 parts together as `models/terrace.glb`. Run `npm run render:offices` with Playwright Chromium installed to bake the five views, then rebuild. The campus map uses these small renders while the interactive interior pauses in the background. The project draws on the room colors in [Workspace](https://github.com/Edd-io/Workspace) and entrance signs in [Agent Floor](https://github.com/develop212/agent-floor).

- To check frame pacing, run `npm run check:motion` after building and installing Playwright Chromium. It tests direction changes over a label, horizontal wheel input, emulated touch, zoom and worker selection at 1920 × 1080. It requires average and orbit rates of at least 30 FPS and checks that 95% of frame intervals take at most 34 ms. Input timing measures when the browser updates a marker. Physical display latency can differ. Check the printed renderer. For smooth local interaction, open the loopback address in a hardware-accelerated browser.

- [Sculta](https://github.com/wrong-nebula/sculta) v0.4.7 produced the architecture and reusable desk and sofa kit in [campus.sculta](models/campus.sculta). Export the complete scene as `public/campus.glb` with scene enabled. Furniture templates are authored at the origin and repositioned in the renderer. Preserve the node names. The character geometry, rig, illustrations, effects and controls run in Three.js. No Sculta installation is needed for viewing.
- `npm test` runs offline connector and bridge tests. For browser tests run `npx playwright install chromium`, `npm run build` and `npm run check`. Run `node checks/checkpoints.mjs` to recreate fictional previews before building. Use a disposable checkout for clean-install checks.
- Optional development workflows include [pstack](https://github.com/cursor/plugins/tree/main/harness/pstack) and [Matt Pocock’s skills](https://github.com/mattpocock/skills). Follow each project's installation instructions for your agent host. No skills are required to run the office.

## Credits and license

Original models, artwork and code under the [MIT license](LICENSE). Inspired by [Hermes Virtual Office](https://github.com/JuniorXcoder/hermes-virtual-office), the [GrokBot walkthrough](https://youtu.be/wzC2r426KWs) and [Bekhruz AI’s office tour](https://youtu.be/t0hGE-aaAds). No video clips or third-party office assets are distributed. Third-party dependencies retain their own licenses, including [Three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) and [Lucide](https://lucide.dev/license).
