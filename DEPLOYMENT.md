# Running an independent NMR instance

## Updating the original installation

For the documentation and founder’s note update, run `git pull --ff-only origin main` in a clean checkout. Check that the ignored local `wrangler.toml` still names your Worker and database, then run `npx wrangler deploy`. Do not overwrite a working configuration with the example. No migration or key rotation is needed for this update.

## New installation

Use free accounts only. If a step asks for payment details, stop. Quotas and service availability can change. Review [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) and [Hub storage](https://huggingface.co/docs/hub/storage-limits) before committing to hosting.

1. Start with Node.js 24, npm and your own GitHub and Cloudflare accounts. Leave Actions disabled on a fork until you have replaced all upstream URLs and dataset identifiers in the workflow. Adapt the founder’s note, guidelines, attribution and contact information. Keep the MIT notice.
2. Run these commands in the project root for a fresh installation only.

   ```sh
   npm ci
   npm test
   python3 -m unittest discover -s tests
   cp -n wrangler.example.toml wrangler.toml
   npx wrangler login
   npx wrangler d1 create nmr-db
   ```

3. Set a unique Worker name and the returned database ID in the local TOML. Keep the DB binding, asset routes and migration directory. If you renamed the database, change both the TOML and command below. Inspect the target before applying migrations. Back up existing data first. Apply migrations in order and never edit applied migrations.

   ```sh
   npx wrangler d1 migrations apply nmr-db --remote
   npx wrangler deploy
   ```

4. Record your HTTPS origin. Keep registration closed to public use while configuring. Register a [GitHub OAuth app](https://github.com/settings/developers) with that homepage and an authorization callback at `/auth/callback` on the same origin. Set `GITHUB_CLIENT_ID` and the founder’s **numeric** `ADMIN_GITHUB_ID` in [vars]. Verify the ID against your GitHub account. Use the exact hostname for your [Turnstile widget](https://developers.cloudflare.com/turnstile/) and set `TURNSTILE_SITE_KEY` there too.
5. Set secrets at private prompts, never in source, screenshots or chat.

   ```sh
   npx wrangler secret put GITHUB_CLIENT_SECRET
   npx wrangler secret put TURNSTILE_SECRET
   npx wrangler deploy
   ```

6. Test sign-in, sign-out, attribution and downloads on a staging instance with authorized test data. Check private reports, denied non-admin access, corrections and public removal reasons. Local SQLite and mocked network tests do not cover real OAuth, Turnstile, D1 limits or external withdrawal. To try a browser-local demo only, use a separate copy of public/ with DEMO=true in config.js. Never deploy that copy.

## Optional public archive

Without an archive, uploaded bytes stay in D1. The local image payload ceiling is 450 MB. Indexes and other data can exhaust capacity earlier. Uploads allow up to 10 images per observation, 10 MB each, 12 MB combined. Images are stored in 900,000-byte chunks. Monitor the founder’s Reports page. Check CPU and memory limits with representative files.

Before enabling the archive, confirm permission for **both images and public metadata**, including legacy contributions. Set up a dedicated public dataset with its own card. Adapt DATASET_CARD.md for your community. The initial card publisher is restricted to the original dataset and an empty card. Regular sync does not overwrite the card.

- Set HF_DATASET in Worker [vars] to your dataset owner/name. Use a random ARCHIVE_KEY of at least 32 characters via `npx wrangler secret put ARCHIVE_KEY`. Redeploy. Keep the same value in GitHub Actions secrets. Add HF_TOKEN there with write access limited to the dedicated dataset.
- Replace NMR_ORIGIN and HF_DATASET in .github/workflows/sync.yml **before enabling Actions**. Review the workflow and runner allowance. The upstream schedule requests minutes 12 and 42 of every hour (UTC). Scheduled and manual runs publish pending images, apply queued withdrawals and refresh the index. Pushes to main affecting the sync workflow or either sync script only check the queue and compare metadata without applying changes. The shared concurrency group prevents simultaneous transfers.
- For a local runner, install requirements.txt in a Python 3.11 virtual environment and set those four environment variables privately. Run `python sync.py` for counts. Use `python sync.py --apply` for a batch of up to 20 files, then `python publish_metadata.py --apply` for the public index. Omit --apply for a read-only index check. Avoid concurrent runners.
- The Worker checks the size and SHA-256 of a public read-back before releasing local bytes. It serves archived images through the same image route and verifies the downloaded bytes. Maintain independent backups.
- The index is rebuilt from public Browse pages and archived paths. It excludes private reports, sessions and later record history. Its cost grows with the collection. Inspect pagination errors, archive mismatches, quotas and job timeouts. Check the latest successful run before relying on the index.

## Image buffer alerts

Deploy the Worker **and** the public assets together using the existing private configuration. No migration, new secret, paid service or permission change is needed. After deployment, reload the site as the founder and open **Reports**. The image counter comes from the same D1 row as the upload limit. It measures all unarchived image bytes, including chunks and items outside the next batch. Check the Cloudflare dashboard separately for total D1 size, other data and daily quotas.

| Waiting image data | Response |
| --- | --- |
| Below 300 MB | The banner clears automatically. |
| 300 MB to below 400 MB | Amber warning. Check the next archive transfer and confirm the queue shrinks. |
| 400 MB or more | Red warning. Check sync errors, capacity and failed verifications immediately. |
| Status unavailable | Check the session, Worker version and D1. An unknown value never counts as zero. |

Thresholds use decimal MB and include the exact boundary. They do not pause uploads or delete anything. The existing 450 MB hard ceiling still rejects submissions that would exceed it.

While a signed-in founder has a visible tab, NMR checks every minute and on return to the tab. Reports also checks immediately on entry. **Enable tab notifications** opts the current tab into desktop alerts on supporting browsers. This allows checks while the tab is hidden. Background timers may be delayed. Alerts fire when entering warning or critical from a lower level, then rearm on recovery. Reloading, closing the tab or signing out ends that opt-in.

The existing GitHub Actions sync reports the pre-transfer level in its run summary even when no browser is open. Elevated or unavailable levels add a warning annotation. The public summary uses fixed messages and omits the exact count. It does not post issues, send email or stop the transfer. During rollout an older Worker can produce “status unavailable” until redeployed. Confirm the **schedule** event separately from manual runs. Sync timing depends on GitHub.

## Recovery and withdrawals

A removal hides the live observation and queues archived paths. The next successful sync removes those files from the current revision, checks for HTTP 404 and refreshes the index. Review older revisions, cached copies and the moderation log separately. Never promise permanent erasure.

If a run stops mid-transfer, compare the public records, current archive and pending withdrawals before retrying. A local runner may retain a nmr-sync-*.json journal. Ephemeral Actions runners may lose it. A concurrent removal may leave an unlinked image requiring manual review. An index failure can leave stale metadata until a successful refresh. Pause the runner on quota errors or unresolved mismatches. Never automatically delete unmatched files.
