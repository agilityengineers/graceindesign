---
name: Preview rebuild loops
description: Environment-specific causes of interrupted navigation and preview failures.
---

Keep Tailwind content discovery limited to application source rather than the whole Replit workspace.

**Why:** Workspace-wide discovery coincided with continuous idle rebuilds, interrupted navigation, and intermittent JSON parsing failures. Restricting discovery and restarting the server produced zero idle rebuilds and successful browser navigation across the main menu.

**How to apply:** When expanding source locations, add only directories that contain application classes, not tooling or generated output. Verify real link clicks and an idle interval, not just HTTP responses.

Restart the development server after dependency reinstalls.

**Why:** A server surviving an `npm ci` continued failing with missing Next.js worker and PostgreSQL dependency modules even after those files existed again on disk.

**How to apply:** Check that post-merge reconciliation actually replaces the server process before diagnosing missing-module errors as missing package declarations.

Do not run a destructive dependency reinstall underneath the live preview during routine task merges.

**Why:** Repeated source-only merges triggered `npm ci`, which removed dependencies while Next was serving requests and repeatedly broke navigation. A successful install afterward did not repair the already-running server's module state.

**How to apply:** Preserve unchanged dependencies during merge setup; if a clean reinstall is necessary, stop the workflow first and restart it afterward.

Keep development and production build output isolated.

**Why:** Repeated missing generated chunks and stylesheets broke the live preview, including an unstyled homepage. Rebuilding into a separate development directory restored it; sharing output makes builds and cache cleanup unsafe while preview is running.

**How to apply:** Preserve phase-specific output directories. Clean only the affected generated directory with its server stopped; do not revert to shared build output.

Verify publishing with a clean production install and uncached build in an isolated temporary copy.

**Why:** A warm build passed despite a firewall-blocked locked dependency and a Google Fonts response the Next.js loader could not parse. Keep fonts bundled rather than relying on build-time downloads.

**How to apply:** Include pending workspace changes in the copy and use the configured publishing command without disturbing live preview dependencies.

After GitHub pulls that introduce migrations, verify development has actually applied them before checking the publish diff.

**Why:** A running preview has twice picked up new queries without running development setup. A zero diff can mean both databases are equally behind the code, even when compilation passes.

**How to apply:** Compare the migration journal with development, restart the existing development workflow for pending updates, then check the affected routes and the production schema diff before recommending publish.
