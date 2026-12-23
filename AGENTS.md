# Atlas Office

Use Node 24.2 or newer. Run npm ci, npm test, npm run build and npm run check (requires Playwright Chromium). Keep production inputs outside the checkout. Use fictional data for demonstrations, documentation and tests. Do not copy private notes, thread identifiers, runs, screenshots, credentials or user configuration into this project.

- src owns the interactive rendering. Keep the 32 office seats separate from the two reserved portfolio seats. A role is distinct from a running session.
- bridge owns the loopback server and input validation. Treat all input as untrusted. Keep unknown, waiting, idle and stale distinct. Exercise denied requests as well as successful responses.
- connectors reads explicitly selected sources. Do not retrieve chat bodies or mark results delivered. Keep the demo independent of private dependencies.
- models contains the editable Sculta source. Test complete GLB exports and rendered movement in the running product before replacing assets.

Preserve unrelated work. Scope every task and its acceptance check. Verify the combined checkout and report untested paths. Publishing, external communications, cost-bearing operations and live connections require authorization. Contributor-specific workflow instructions belong outside this repository.