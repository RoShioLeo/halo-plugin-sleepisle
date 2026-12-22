# SleepIsle Lab

Follow docs/PRODUCT-PLAN.md and docs/design-system.md. Preserve the deferred four data discrepancies.
Keep calculations in web/core independent of the DOM and cover consequential math, imports, inventory changes and team constraints with tests.
Personal archives belong to the authenticated Halo account and stay in private server documents; never trust a client-supplied owner. Guest browser storage is only a draft with explicit migration. Image requests go through the authenticated server proxy. Never expose provider credentials.
Use the copied approved design tokens. No deployment, release or remote repository is implied by a local build.
For UI changes, follow the spacing, alignment and layout stability checks in docs/design-system.md. Verify actual control edges and equal gutters on narrow and desktop screens. Reserve space for async content with matching skeletons or keep the last valid layout. Measure action positions across loading, success, empty and error states.
Follow docs/versioning.md: add/remove major feature modules -> MINOR; small feature adjustments -> PATCH; UI-only revisions -> build only, keeping the plugin version unchanged.
buildNumber is cumulative across all semantic versions. Never reset it when the major, minor or patch version changes; continue above the historical maximum and synchronize the footer, package classifier and manifest.
Keep README concise. Put detailed feature, calculation, design, development and verification notes under docs/ and maintain docs/README.md as their index.
