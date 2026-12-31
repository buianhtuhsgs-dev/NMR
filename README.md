# NMR — Normality Mapping Repository (v0.2.0)

Open, attributed biological culture observations. Founder: Anh Tu Bui.

## What is included

- English web UI, founder's note, browse/search and filters, sample detail and image/metadata downloads.
- GitHub OAuth (random state, PKCE challenge, hashed opaque session tokens); GitHub account IDs used internally for authorization. Public usernames are snapshots at contribution time, not proof of identity.
- Multiple images per sample; required status and broad biological system; optional suggested metadata, 10 custom name/value fields and 3,000-character notes. A subsequent record can link to a previous sample. A note, correction or verification can be appended to the record history.
- Original metadata is immutable via SQL triggers. No user edit/delete API. Founder-only removal, public removal reason, private reports. Removal deletes public image objects from the live database and hides the record; infrastructure backups and previously downloaded copies may persist. Original metadata remains inaccessible to the public after removal.
- Turnstile server verification for new contributions, origin checks, per-account rate limits, repeat-submit IDs, basic magic-byte image checks and hard size limits. Uploaded originals are preserved; contributors must remove confidential and identifying metadata including EXIF before upload.
- Portable Cloudflare Worker, D1 migration, local SQLite-backed integration tests.

## Storage upgrade (v0.2.0)

Workers Free and D1 Free. No R2 or paid services. Run both migrations in order. A v0.1.0 database only needs the new migration. Existing BLOBs remain readable. The 450 MB ceiling is an application limit on local image payload. The Free database limit is 500 MB including other data, indexes and page overhead. It may fill sooner. Keep a separate backup before enabling transfers. The admin Reports screen displays current local and archived counts. Original files are split into 900,000-byte chunks, up to 10 MB per image and 12 MB per submission, at most ten files. Cloudflare CPU/memory limits can make smaller files necessary. Live uploads have not been benchmarked.

## Optional archive on Hugging Face

Disabled by default. Use a dedicated public Hugging Face dataset on a free account. Only enable after confirming that images, including legacy records, have permission to be shared there and that the dataset includes appropriate licensing and contributor attribution. The adapter mirrors image files only. The public NMR record retains the metadata and attribution. Include the link to NMR and a credit lookup on your dataset card before release. Version history can retain withdrawn files. Public HF capacity is best-effort. Do not purchase extra storage. If any service asks for billing information, stop.

1. Set HF_DATASET (owner/repo using letters, digits, underscores and hyphens) in the Worker vars. Use a new random ARCHIVE_KEY of at least 32 characters via wrangler secret put ARCHIVE_KEY. Never put tokens in code. Deploy only to your own approved host.
2. On a trusted operator machine install the optional client with python -m pip install -r requirements.txt. Set NMR_ORIGIN to the exact HTTPS Worker origin, HF_DATASET and ARCHIVE_KEY as above, plus HF_TOKEN scoped to this dataset. The HF token stays on this machine.
3. Run python sync.py for queue counts. After approval run python sync.py --apply for one batch (up to 20 files). Repeat with a single scheduled runner on an existing machine if desired. No scheduler is started by this package. Prioritize withdrawals. No external writes occur without --apply.
4. Every transfer keeps the D1 original until a public read-back matches length and SHA-256. Only then is D1 space released. Archive URLs point at main. Use a dedicated dataset, restrict writes and maintain backups. The script retains a local nmr-sync-*.json on interruption. Reconcile those paths before retrying, especially if an observation was withdrawn during its first upload. An interrupted first upload may leave an unlinked public copy requiring manual deletion.
5. NMR immediately hides removed records and queues already archived paths. The next successful sync removes them from the latest HF revision and checks for HTTP 404. Review the log, caches and older revisions separately. Never assume a 404 erases history. Stop the runner if HF quota is reached. New images stay in D1 until its free limit is reached.

Official documentation:
- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/reference/faq/
- https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- https://huggingface.co/docs/hub/storage-limits

## Deploy on your own free accounts (not executed yet)

Prerequisites: Node.js 24, npm, existing personal GitHub account and Cloudflare account on Workers Free. Do not add a payment method or register a paid plan. You must control these accounts. Keep passwords and secret values out of chat and source.

1. From this folder, run `npm install`, `npx wrangler login`. Confirm Free Workers plan in the Cloudflare dashboard.
2. Create the free database: `npx wrangler d1 create nmr`. Copy the returned database ID into `wrangler.toml` to replace the placeholder. Run `npx wrangler d1 migrations apply nmr --remote`. Treat migration history as immutable. Do not deploy with a placeholder ID.
3. Deploy initially with contributions disabled: `npx wrangler deploy`. Record the actual workers.dev URL. The account controls whether workers.dev is enabled. Until the OAuth and Turnstile configuration is complete, new contributions cannot be accepted.
4. Register a **GitHub OAuth App** at https://github.com/settings/developers. Set Homepage URL to the actual Workers URL and Authorization callback URL to that URL plus `/auth/callback`. Set `GITHUB_CLIENT_ID` in wrangler.toml. Secret: `npx wrangler secret put GITHUB_CLIENT_SECRET` (paste only into the private CLI prompt).
5. Set `ADMIN_GITHUB_ID` in wrangler.toml to the founder's **numeric** GitHub user ID (not the username), using the ID returned by the public GitHub API at https://api.github.com/users/YOUR_LOGIN. The owner ID must be correct before launch.
6. In Cloudflare Turnstile, create a free widget for the exact workers.dev hostname. Set `TURNSTILE_SITE_KEY` in wrangler.toml. Secret: `npx wrangler secret put TURNSTILE_SECRET`.
7. Redeploy. Test real login, sign-out, upload of a permitted dummy image, duplicate handling, filtering, export, append note, non-admin removal rejection, report, and admin removal. Test quotas/errors and image downloads on mobile. Verify actual Worker CPU, D1 query limits and upload reliability on Free. Only then invite external users.

No public deployment, external accounts, real images, or secret credentials were created in building this package.

## Testing

`npm test` uses Node.js 24's built-in SQLite to execute migration and application routes. Tests cover metadata validity, signature checking, public reads, rejection of anonymous and cross-origin writes, submission, idempotency, download, append, report, immutable original and founder-only removal. Turnstile response is mocked. SQLite adapter is a local simulation, not a D1 production compatibility test. Run python -m unittest discover -s tests for the mocked archive agent. Remote calls in transfer tests are simulated. GitHub OAuth, HF and live Turnstile must still be tested on the owner's accounts.

For a local static demonstration, copy public/ and set DEMO=true in config.js, then serve it with a static server. Demo sign-in and image uploads are browser-local, not real authentication or global data. Do not upload sensitive images. Cloudflare production uses DEMO=false.

## Known MVP limits

- The local buffer is bounded. The actual maximum throughput and Worker CPU time on the free plan have not been benchmarked.
- Basic file signature checking does not fully decode/sanitize images. EXIF is not removed automatically; the contributor must remove private metadata. The source filename is replaced.
- Browse export includes the current page (up to 50 samples); public image links are included, no all-images ZIP. Profiles show the latest 50 and moderation log the latest 500 entries. Exporting a complete versioned research dataset is a future extension.
- Rate limiting is basic and does not fully prevent simultaneous high-volume abuse. Monitor free limits. No scientific screening.
- GitHub identity is account attribution, not proof of real-world identity. No password stored. No provider fees have been incurred while building.
