# NavoPass editorial redesign implementation plan
> Use executing-plans with test-first checks.
Goal: approved editorial A across existing pages.
Architecture: keep Next routes, actions, providers and APIs unchanged; update landing JSX and CSS modules and shared theme. Isolate preview from production services.
- [x] Add failing tests for bilingual headline, responsive mobile menu, verified store/contract links and shared palette.
- [x] Build photo-led landing with existing demo and existing content; preserve QR example and explicit example label.
- [x] Apply compatible styling for auth, public/legal/pricing, guide and app surface, maintaining semantic statuses and print layout.
- [x] Verify tests, build, HTTP public entrypoints, auth redirect and local no-production DB config.

Preview environment: env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production DATABASE_URL=postgresql://preview:preview@127.0.0.1:1/preview APP_URL=http://127.0.0.1:3113 NEXT_TELEMETRY_DISABLED=1 npm start -- --hostname 127.0.0.1 --port 3113
No live database, mail, payment credentials, or user data. Protected routes redirect to existing login; no real form submission or authenticated workflow simulated.
