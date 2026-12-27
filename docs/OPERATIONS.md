# Operations runbook

**Audience:** maintainers, venue owners with technical support, release managers, and software agents

**Purpose:** provide tested procedures for local development, content maintenance, deployment, rollback, and service changes

**Last verified:** August 30, 2026

## Production endpoints

| Resource | Value |
| --- | --- |
| Repository | `https://github.com/aindaco1/zema-landing` |
| Production site | [https://zemabar.com/](https://zemabar.com/) |
| Redirect alias | `https://www.zemabar.com/` |
| Pages source | GitHub Actions workflow on `main` |
| Venue inquiries | [Protected editor](https://zemabar.com/admin/forms/) and separate `zema-forms` Worker |
| Formspree rollback | `xdaqrwyo` in `Zema Vinyl Lounge Website` |
| Complete film | YouTube `He3yv-EXuRk` via `youtube-nocookie.com` |
| Events source | Hotel Zazz events calendar, targeted to “Zazzy Events” |
| Content editor | [ZEMA website editor](https://zemabar.com/admin/) |
| Raw-master storage | Private Cloudflare R2 bucket `zema-media-masters` |
| Media upload | Session-protected `zema-media-uploader` Worker |
| Private source stream | Bearer-only `zema-media-source` Worker → `media-release.yml` |

No production secret is stored in committed source. The media control plane uses Cloudflare Worker secrets plus one matching GitHub Actions secret.

## Local setup

Match CI where possible: Ruby 3.3, Bundler from `Gemfile.lock`, and Node 24.

```sh
bundle install
npm ci
npx playwright install chromium
```

Start the editable Jekyll server:

```sh
bundle exec jekyll serve
```

Open [http://127.0.0.1:4000/](http://127.0.0.1:4000/). The root path matches the custom-domain production deployment.

Create a one-off production build:

```sh
JEKYLL_ENV=production npm run build:production
```

Generated `_site/`, dependencies, reports, traces, and local caches are ignored and must not be committed.

## Normal change workflow

1. Start from current `main` and create a focused branch.
2. Read the relevant handbook page and [AGENTS.md](../AGENTS.md) before editing.
3. Change the canonical source, not generated `_site` output.
4. Update documentation and regression coverage when a contract changes.
5. Run the checks in [Quality assurance](QUALITY_ASSURANCE.md).
6. Open a pull request and wait for the regression gate.
7. Merge with history preserved.
8. Watch the Pages and `main` regression runs.
9. Smoke-test the public URL.

Never rewrite project history to “reset” a design. Earlier prototypes are part of the record.

## Common maintenance tasks

### Change copy, hours, links, phone, address, or credits

1. Sign in to the [website editor](https://zemabar.com/admin/) with an approved email. Complete Turnstile and open the sign-in link within 15 minutes to go straight to **Website**. Keep editing in the tab that opens from the email. Reloading restores access for up to 12 hours. A new tab may require a new link. Use **Inquiries** in the same navigation to view responses or edit the form. Select a section and edit the text. The inline editor supports emphasis and links in introduction paragraphs, visitor notes and FAQ answers.
2. Update the display hours, weekday checkboxes and opening and closing times together. Confirm time-sensitive changes with the venue.
3. **Save draft** shares a private draft with the other venue admin. **Preview** shows the page with still images and inactive forms. Check desktop and phone. Unsaved previews cannot be published.
4. Choose **Publish** in the preview and confirm within 15 minutes. The publication workflow checks every 15 minutes. Allow time for the queue, tests and Pages deployment. Reload the editor, then verify the public page and structured data.
5. If another person saved or a media release changed the source, copy the pending edits before reloading. Compare against the new site before discarding a stale draft and reapplying the edits.

Developers can edit `_data/frames.yml` in a reviewed pull request. The editor excludes service and brand fields. **Inquiries** opens the separate form dashboard.

### Change CSS, JavaScript, scrub media, soundtrack, pointer, or inquiry poster

1. Make the implementation/media change.
2. Bump `asset_version` in `_config.yml` using the enforced `YYYYMMDDx` form, such as `20260802u`.
3. Run `npm test` and a production build.
4. Verify the new version appears on all versioned runtime URLs.

The version currently covers CSS, JavaScript, scrub media, soundtrack sources, the pointer, hero poster, and inquiry poster. For an unversioned logo, gallery poster, film poster, icon, or social image replacement, prefer a new filename or explicitly verify cache invalidation.

For precise cropping, drag the focal point sliders or enter a percentage from 0 to 100. Check both mobile and desktop framing. For the film, paste a YouTube link or video ID. Check the preview link before saving. Keep the displayed phone number separate from the international dial number. Overnight closing times can be earlier than the opening time.

### Update animations

In **Opening sequence**, **Gallery** or **Private events**, use the **Replace** link under the current filename. Save the draft when prompted or cancel to keep editing. Return to **Website** in the same tab to pick up where you left off. The [protected uploader](https://zemabar.com/admin/media/) preselects the slot. Verify it before uploading. The separate media workflow builds the videos and poster images. Save and publish text and focal points separately. Scroll speed, timing and reduced-motion behavior stay in code. Use the same uploader for the soundtrack, introduction image, film poster and social card.

### Replace media from a raw master

1. Sign in to the website editor and open the uploader from the slot you want to change.
2. Choose the semantic site slot. For images/video, set the crop focal point as percentages from the left and top; `50 / 50` is centered.
3. Select the editorially final source and choose **Upload and publish**. Video accepts MOV/MP4 H.264, HEVC, or ProRes up to 4K, 60 seconds, and 5 GB. Audio accepts WAV/AIFF/FLAC up to 15 minutes. Images accept JPEG/PNG/TIFF/WebP.
4. Keep the page open for browser upload progress, retry, or cancellation. Upload state is intentionally not resumed after the browser closes.
5. Open the linked GitHub run. It downloads the private object, transcodes canonical derivatives, validates the exact diff, rebases on current `main`, runs the complete release gate, commits, and deploys automatically.

Raw upload success is not production success. Production remains unchanged unless the GitHub run passes and the Pages deployment completes. Follow [Media pipeline](MEDIA_PIPELINE.md) for the derivative contract and editorial review.

#### Media release acceptance deferred

**Owner decision — September 6, 2026:** defer the real upload-through-publication acceptance test and revisit the pipeline if an actual media upload or publication fails. This is an accepted validation gap, not an active repair or release blocker.

At the review, the historical workflow expression error had been corrected and current automated checks passed, but no successful end-to-end media release had been recorded. Deferral does not establish that the full pipeline has been verified. Keep the existing uploader, processor, and release gates in place; no production test upload or speculative pipeline change is required for this deferred item. For a future media release, use the existing procedure above and the [media release troubleshooting steps](#media-release-fails) if a problem occurs.

### Change design tokens or responsive behavior

Start in `assets/css/_theme70s.scss`; reuse `%page-gutters`, `%utility-label`, and `%cover-media`. Update [Brand guide](BRAND_GUIDE.md) if a role changes, then run the full responsive suite. Do not patch the same exception into several components.

### Add or change a form field

Use the [owner dashboard](https://zemabar.com/admin/forms/) to
change labels, optional questions and delivery recipients. Check the stored
version and preview before publishing. Update the venue model, embed and
contract tests together for changes to the required core fields.

### Review the website editor locally

Run `npm run preview:content`. Visit
[Website content](http://127.0.0.1:18812/admin/forms/website/) and choose
**Open local admin**. The **Inquiries** link opens the separate form editor.
Use the section list for venue details, opening hours and FAQs, gallery
captions and focal points, film credits, metadata and inquiry copy.
Introduction paragraphs, visitor notes and answers support inline formatting.
Use **Add paragraph** for a new paragraph. Update both the display label and
the structured weekday and time fields when hours change.

**Save draft** stores a private copy in `.cache/venue-review/` on this computer.
**Preview** renders the current changes using Jekyll. Desktop and phone modes
are static and cannot submit inquiries. **Undo edits** restores the last save.
**Discard draft** restores the checked-out content. A conflicting revision
requires reopening the editor. Keep a copy of unsaved text first.

Local drafts stay on this machine. Only the hosted editor can queue publication. Media links open the live uploader.

### Review the venue form locally

Run `npm run preview:inquiry` with the pinned submodule, Ruby dependencies and
`npm ci` installed. Open [Inquire](http://127.0.0.1:18810/#inquire) and the
[local editor](http://127.0.0.1:18810/admin/forms/). Choose **Open local admin**.
Choose **Edit form** to change a question or recipient. **Inbox** shows the
current delivery list and inquiries. Switching between the two keeps your edits.
Save the draft before pausing intake or leaving Inquiries. Publish the draft
and reload the public inquiry tab to see the changes. Use test
data and **Verify locally**. Refresh the inbox to inspect the addressed message.
**Send submissions to** starts with `bar@hotelzazz.com`. Enter or paste up to
five addresses, or remove all addresses for inbox-only collection. Save to
stage changes. Publish to apply them to new inquiries. Each recipient gets
a separate full message with the guest as Reply-To. The venue adapter renders
the same fields in plain text and ZEMA-branded HTML with the pinned Worker Core
notice layout. The inbox reads the saved text. Existing retries keep their
original payload. Removed addresses are
skipped on retry. The inbox shows the published list and per-address status.
The temporary D1 database is discarded at shutdown. Miniflare blocks outbound
delivery and the review uses no venue, Cloudflare or mail credentials.

### Release venue inquiries

The [Pages build](../.github/actions/verify-site/action.yml) uses `npm run build:production`.
It enables the [Liquid embed](../_includes/inquiry-embed.html) and copies two public
scripts. The ordinary development build retains the Formspree fallback.
The [venue adapter](../_admin/forms/model.mjs) owns field constraints and the
initial recipient. The [Worker](../_admin/forms/worker.mjs) owns intake, the private
inbox, authenticated editor APIs, version checks, retries and 90-day cleanup.

- Deploy the Worker before Pages with `npx wrangler deploy --config _admin/forms/wrangler.jsonc` after testing.
  Its independent D1 binding uses [this schema](../_admin/forms/schema.sql).
  Initialize an empty database once with the validated starter as version 1
  and its matching config. Never reseed a production inbox.
- Bind `ADMIN_EMAIL` and `VENUE_ADMIN_EMAIL` as the two owners. Each can use **Account** to grant or revoke admin access. New admins can publish, manage inquiries and upload media. Share the sign-in URL directly after adding someone. No invitation is sent.
- Take a D1 recovery bookmark and apply `_admin/forms/auth.sql` before the first deployment. Login uses the `zema_admin` challenge and a one-use Resend link valid for 15 minutes. Sessions last 12 hours. Removing an added admin clears their sessions.
- Keep the public inquiry endpoint
  independent of sign-in. Require the exact site origin, managed Turnstile keys for
  `zemabar.com` and the `inquiry` action. Bind `TURNSTILE_SITE_KEY`,
  `TURNSTILE_SECRET_KEY` and a domain-scoped sending-only `RESEND_API_KEY`.
  The local review session must never be configured on the Worker.
- Verify the public endpoint and protected editor separately. Check actual
  delivery and Reply-To with authorized test data. Without JavaScript, the
  phone fallback is available. For rollback restore the previous Pages artifact,
  then pause intake while retaining the inbox and existing jobs.

## Deployment

`.github/workflows/pages.yml` runs on every ordinary `main` push and manual dispatch:

1. check out the exact commit;
2. run the shared content, documentation, Worker, browser, and production-build verification;
3. configure Pages paths;
4. upload the verified `_site` artifact;
5. deploy to the protected `github-pages` environment.

Official Actions are pinned to immutable commit SHAs with release comments. Update both when refreshing an action. Confirm the selected release uses Node 24 or newer to avoid deprecated-runtime annotations.

The regression workflow runs the same shared gate on pull requests. `media-release.yml` uses that gate after generating and rebasing a media commit and before pushing or deploying it. A failed ordinary or media verification never uploads a Pages artifact.

### Post-deploy smoke test

```sh
curl --fail --location --output /dev/null --write-out '%{http_code}\n' \
  https://zemabar.com/

curl --fail --location --range 0-1023 --output /dev/null \
  --write-out '%{http_code} %{size_download}\n' \
  https://zemabar.com/assets/media/editorial/zema-scroll.mp4
```

Expected responses are `200` and `206 1024`.

Also verify title, header navigation, zero 320 px overflow, lazy YouTube facade, form endpoint, and canonical/sitemap URLs.

### Known Pages annotation

GitHub's `jekyll-build-pages` container may emit a generic advisory that its preinstalled `github-pages` gem cannot satisfy the repository Gemfile. It is non-blocking only when all of the following are true:

- the Jekyll build step succeeds;
- the Pages deployment succeeds;
- the regression workflow succeeds on the same commit;
- the public URL serves the expected build.

Do not ignore an actual Bundler or build failure because the advisory has appeared before.

## Rollback

GitHub Pages publishes `main`. Use a new revert commit; do not reset or force-push history.

```sh
git revert COMMIT_SHA
git push origin main
```

Watch both workflows and repeat the smoke test. If the bad deployment involves an external service or venue fact, correct that source as well; a code rollback cannot reverse changes made in Formspree, YouTube, or Hotel Zazz.

For a generated media release, revert its single `media: publish …` commit. The raw source remains private in R2 until lifecycle expiry, so a corrected replacement can be re-uploaded without restoring the old derivative by hand.

## Custom domain migration

The canonical production origin is `https://zemabar.com/`, served from the root with an empty Jekyll `baseurl`. GoDaddy is authoritative for DNS; the apex publishes GitHub Pages A records and `www` is a CNAME to `aindaco1.github.io`. The repository uses a custom Actions workflow, so a source-tree `CNAME` file is ignored and not required.

On August 29, 2026, the authoritative and public DNS answers matched GitHub Pages, the repository custom domain was `zemabar.com`, GitHub's certificate was approved for both apex and `www`, and HTTPS enforcement was enabled. Complete these owner-controlled release steps:

1. Add and retain GitHub's account-level domain-verification TXT record.
2. Restrict Formspree submissions to `zemabar.com` and test both enhanced and native POST delivery with non-guest test data.
3. Submit `https://zemabar.com/sitemap.xml` and inspect the origin in Google Search Console.

For any future domain change:

1. Set `url` to the new HTTPS origin and set `baseurl` appropriately in `_config.yml`.
2. Update Playwright configuration, crawl/SEO assertions, and public documentation.
3. Verify domain ownership, configure the domain in GitHub Pages, and then change DNS.
4. Wait for certificate approval and enable HTTPS enforcement.
5. Update Formspree's allowed domain.
6. Test canonical/social/JSON-LD output, redirects, the YouTube facade, form submission, audio/video requests, and byte ranges.
7. Submit the new sitemap and inspect the origin in Google Search Console.

Do not point DNS at GitHub Pages before the domain is verified and assigned to the repository.

## External-service runbooks

### Website editor release

- Record the current Forms and uploader Worker versions and a D1 bookmark. Apply only the additive [website schema](../_admin/forms/website.sql) to `zema-forms`. Keep the inquiry tables and credentials intact.
- Run `npm test` and `npm run build:production`. Release the API with `_admin/forms/wrangler.jsonc` and publish the matching Pages build. The static dashboard opens at `/admin/`, inquiries at `/admin/forms/` and the uploader at `/admin/media/`. Check these routes on the venue domain. Old dashboard links redirect back to the venue site. After the switch from cookie sessions, request a fresh sign-in link. Keep credentials in Worker secrets.
- The [scheduled workflow](../.github/workflows/content.yml) uses a repository, branch, workflow and audience scoped GitHub identity. Only an explicitly approved draft leaves D1. The commit step revalidates YAML and source hash and pushes only `_data/frames.yml`. Pages builds the tested site from main. Run the workflow manually to check the queue or recover a missing receipt. A rejected revision stays editable. For a committed revision whose build failed, inspect the run, fix the cause and rerun Pages.
- For rollback, pause the publishing workflow, restore the prior Worker versions, revert the source commit through Git and rerun Pages. Leave draft and history tables intact. Keep the external CMS disconnected.

### Cloudflare media uploader

The canonical slot/output contract is `_admin/media-slots.json`; the Worker UI and GitHub processor both consume it. Do not duplicate slot limits in Worker code.

Production Cloudflare configuration:

- R2 bucket: `zema-media-masters`, private, with prefix `incoming/` expiring after 30 days and incomplete multipart uploads aborting after one day.
- Bind `MEDIA_ADMIN` to `zema-media-uploader` in the dashboard Worker and set a matching random `MEDIA_GATEWAY_KEY` on both Workers. The dashboard validates the session and CSRF before forwarding the authenticated editor through the binding. Direct administrative calls fail closed. Deploy the pair together. Restore the previous edge controls first if reverting to a version that requires Cloudflare Access.
- Admin Worker secret: `GITHUB_APP_PRIVATE_KEY` in unencrypted PKCS#8 PEM form. Source Worker secret: `MEDIA_SOURCE_TOKEN`. Never commit `.dev.vars` or a PEM file.
- GitHub App: installed only on `aindaco1/zema-landing`, with repository Actions write permission and metadata read permission. Store its client ID and installation ID as non-secret Worker variables.
- GitHub repository Actions secret: `MEDIA_SOURCE_TOKEN`, identical to the source Worker secret. Repository variable: `MEDIA_SOURCE_URL`, the `zema-media-source` HTTPS origin.

The GitHub-generated private key may need conversion before `wrangler secret put`:

```sh
openssl pkcs8 -topk8 -nocrypt -in github-app-key.pem -out github-app-key-pkcs8.pem
npx wrangler secret put GITHUB_APP_PRIVATE_KEY --cwd _admin/uploader
npx wrangler deploy --cwd _admin/uploader
npx wrangler secret put MEDIA_SOURCE_TOKEN --cwd _admin/uploader --config wrangler.source.jsonc
npx wrangler deploy --cwd _admin/uploader --config wrangler.source.jsonc
npx wrangler r2 bucket lifecycle list zema-media-masters
```

Pass secret values through the interactive prompts; do not place them in shell history. Remove the downloaded/generated PEM files after the Worker secret is confirmed. The admin deployment validates the gateway secret and editor identity and does not expose `/pipeline/source`. The source deployment rejects admin routes and serves only the bearer-protected `/pipeline/source` plus its health check.

### Formspree rollback

- Endpoint is public by design; credentials are not required in code.
- Confirm recipient verification, spam settings, allowed domains, and notification delivery in the Formspree project.
- If the form ID changes, update `_data/frames.yml`, then test enhanced and native submission.
- Never use a real guest's information in a test submission.

### YouTube

- Change only the `youtube_id` in `_data/frames.yml` when replacing the film.
- Keep the privacy-enhanced origin and local facade.
- Confirm availability, title, poster fit, native controls, and captions.
- A removed/private video is an owner/service incident, not a static-site build failure.

### Hotel Zazz

- The ZEMA venue page is the source for venue-specific operating information.
- The external events calendar remains the source for current event listings.
- The text-fragment calendar link depends on visible “Zazzy Events” text; re-test after Hotel Zazz redesigns its page.

## Troubleshooting

### Local site returns missing assets

Open `/`, not `/zema-landing/`. Check that templates use `relative_url`, `_config.yml` has an empty `baseurl`, and generated markup contains root-relative `/assets/` URLs.

### Playwright server cannot start

- Confirm `bundle install` and `bundle check` succeed.
- The test server must use `bundle exec ruby` so WEBrick from the GitHub Pages bundle is visible.
- Choose another `PW_TEST_PORT` if the port is occupied.

### Scrub jumps, stalls, or will not reverse

- Confirm the file decodes and every frame is a keyframe.
- Confirm the response supports byte ranges.
- Confirm the video has the expected duration and an `is-ready` state.
- Check whether a stale asset version is mixing old HTML/JS/media.
- Do not add arbitrary scroll delays; inspect the latest-target seek controller and hydration path.

### Raw upload completes but no release starts

- Inspect the Worker log for a GitHub App configuration/authentication error; do not log the private key or bearer token.
- Confirm the App is still installed only on the repository and can write Actions.
- Confirm `media-release.yml` exists on `main` and GitHub Actions is enabled.
- A completed R2 object is safe to leave in place while diagnosing; lifecycle policy will remove it after 30 days.

### Uploader login redirects repeatedly

- Confirm sign-in at [Admin](https://zemabar.com/admin/), then select the media slot again.
- Verify the `MEDIA_ADMIN` service binding and matching gateway secrets. Never log tokens, cookies or private request headers.
- The static `/admin/media/` page should show the sign-in form when signed out. The slots API must require a session. Direct navigation to the legacy uploader should return to the site sign-in.
- Check that the session is current and that the owner has not revoked the grant.

### Media release fails

- Download the 30-day `media-release-report` artifact and inspect the first source/encode/decode/content/browser failure.
- Confirm runner FFmpeg exposes `libx264`, `libopus`, and `aac`, and that `cwebp` was installed.
- Do not manually push partially generated derivatives. Correct the source or pipeline and start a new upload.
- If the run fails after rebasing, production is unchanged; inspect current `main` for a concurrent content change before retrying.

### YouTube loads too early

The initial DOM should contain no YouTube iframe. Confirm the template has a local facade and JavaScript creates the iframe only in the play-button handler.

### Form failure

Test the endpoint outside the enhancement, confirm Formspree recipient/domain configuration, and verify that the submit button recovers. Preserve the visible phone fallback.

### Header or footer overflows on mobile

Run the responsive test before adding a breakpoint. Check shared gutters, nav gap, footer equal tracks, long address wrapping, one-line credit, and soundtrack clearance.

## Periodic maintenance

Quarterly while the project is active:

- verify venue facts and every external link;
- test a Formspree delivery and YouTube captions;
- review dependency and GitHub Action releases;
- check Pages certificate/domain state;
- run the full automated and manual release checklist;
- inspect file sizes and compressed CSS/JavaScript budgets;
- update the handbook's verification date when the procedures are actually retested.
