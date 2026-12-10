# Releasing Phut

Phut goes to the Chrome Web Store the same way as Yoda's extension (Yoda Tester): a Google Cloud **service account**
added to the Web Store publisher, its JSON key stored as a GitHub secret, and the Chrome Web Store API v2 (upload,
wait, publish), run by `.github/workflows/release.yml` through `scripts/cws-publish.mjs`.

## What a release does

Push a tag `vX.Y.Z` that matches `version` in `package.json`:

1. **build**: installs, fetches the model (SHA-256 pinned), runs the unit tests, builds the store package. Read-only
   token.
2. **github-release**: attaches `phut-<version>.zip` to a GitHub release. The only job with write access; it runs no
   project code.
3. **web-store**, in the `release` environment: uploads the zip and submits it for review.
   - The publish type follows Yoda, `DEFAULT_PUBLISH`, so the version goes live once review passes.
   - To keep the manual gate from the proposal, set the repository variable `CWS_PUBLISH_TYPE` to `STAGED_PUBLISH`
     (Settings → Secrets and variables → Actions → Variables). The version then waits after review until you
     press **Publish** in the Developer Dashboard.
   - If a secret is missing, the step logs the missing names (never the values), skips the upload, and succeeds.
   - If an earlier submission is still in review, the step warns and does not fail. Run the workflow again once the
     review has ended.

A dry run: **Actions → Release → Run workflow** with `publish` left at `UPLOAD_ONLY`. It builds, tests and uploads
the zip as a draft without submitting it, and makes no GitHub release. The other two choices submit for review and
are refused unless the ref is a `v*` tag.

## Secrets to add to tantee/speech-to-text-ext

Three secrets, with the same names as in Yoda. Put them in the `release` environment (see the one-time setup below):

| Secret | What it is | Where to get it |
|---|---|---|
| `CWS_EXTENSION_ID` | Phut's item ID: 32 letters a–p | The Developer Dashboard, after the first upload by hand (below). This is the only value that differs from Yoda. |
| `CWS_PUBLISHER_ID` | The publisher's ID | Developer Dashboard → **Account**. The same value as in Yoda if the same publisher owns both items. |
| `CWS_SERVICE_ACCOUNT_KEY` | The whole JSON key file of the service account | Google Cloud console. See below. |

**If the same Google account (publisher) owns Yoda Tester and Phut**, reuse Yoda's setup. The publisher has one
service account, and it can publish every item of that publisher. Store the same `CWS_PUBLISHER_ID` and the same
service-account key here. If the downloaded key file is gone, make a new key for that service account (Cloud console
→ IAM & Admin → Service accounts → the account → **Keys → Add key → JSON**). You don't need a new service account.
You can delete old keys once both repositories use the new one.

**If Phut has a different publisher**, set up a service account for it as in Yoda's `docs/releasing.md` ("Chrome Web
Store API credentials"):

1. In the Google Cloud console, signed in as the publisher's Google account, create a project and enable the
   **Chrome Web Store API**.
2. Create a service account (for example `phut-cws-publisher`) and grant it no roles.
3. Open the account, then **Keys → Add key → Create new key → JSON**.
4. In the Developer Dashboard, open **Account**. Under **Service account**, add the account's email and save.
5. Copy the **Publisher ID** from the same page.

Store them from a terminal. `gh secret set` prompts for the value without echoing it. Never paste a value into an
issue, a commit or a chat:

```bash
gh secret set --repo tantee/speech-to-text-ext --env release CWS_EXTENSION_ID
gh secret set --repo tantee/speech-to-text-ext --env release CWS_PUBLISHER_ID
gh secret set --repo tantee/speech-to-text-ext --env release CWS_SERVICE_ACCOUNT_KEY < key.json
rm key.json
```

To revoke access, delete the key in the Cloud console, or remove the service account in the dashboard. Either
affects every item of that publisher, Yoda Tester included.

## One-time setup (owner, before the first tag)

1. **Environment.** Go to Settings → Environments → **New environment** `release`:
   - Add yourself as a **required reviewer**. Without one, the store job runs unattended on any `v*` tag.
   - Under **Deployment branches and tags**, choose **Selected** and add the tag rule `v*`.
   - Add the three secrets above to the environment, not to the repository.
2. **The first upload by hand.** The API cannot create an item, so the first version goes through the dashboard:
   1. Build the package with `pnpm fetch-model && pnpm build && pnpm package`. Or download `phut-<version>.zip` from
      a release or a CI run.
   2. In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), go to **Items → New item** and
      upload the zip.
   3. Write down the **item ID**: the 32 letters under the item name, also in the address bar
      (`…/devconsole/<publisher id>/<item id>/edit`). This is `CWS_EXTENSION_ID`.
   4. Fill the store listing, privacy and distribution tabs from [docs/store/listing.md](store/listing.md) and
      [docs/privacy.md](privacy.md), then submit that first version for review by hand.
3. Optionally, set the repository variable `CWS_PUBLISH_TYPE=STAGED_PUBLISH` (see above).

From the next version on, push the tag. Approve the `web-store` job when GitHub asks, and the log shows
`Chrome Web Store: uploaded.` then `submitted (…)`.

If you change the item's visibility by hand in the dashboard, the API cannot publish until you have published once
by hand with the new visibility.
