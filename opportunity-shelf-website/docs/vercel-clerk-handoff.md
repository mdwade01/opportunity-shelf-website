# Vercel, Domain & Clerk Production Handoff (`opportunityshelf.com`)

Handoff notes for Morgan (`mdwade01`) as of **2026-12-31**.

## Status Overview

| Area | Status | Notes |
| --- | --- | --- |
| Vercel hosting (`opportunity-shelf-website`) | Done / Live | Project `prj_ESZYPE7bIdPbKEEId5A9w5C7qJZL` under `marcus-wades-projects` |
| Custom domain (`opportunityshelf.com` + `www`) | Done / Live | Hostinger DNS configured, Vercel verified, 90-day auto-renew TLS live |
| GitHub Actions auto-deploy (`push` to `main`) | Done / Live | `.github/workflows/deploy-vercel.yml` + `VERCEL_TOKEN` secret verified |
| Google auth flow fix in `src/account.js` | Done / Pushed | Commit `631bf35`; 27/27 Playwright tests passed |
| Clerk Production instance (`opportunityshelf.com`) | Pending Morgan | Existing app (`talented-orca-2084`) lives under Morgan's Clerk account |
| Clerk DNS CNAME records in Hostinger | Pending Morgan | Needs the exact CNAME targets from Morgan's Clerk Production instance |
| Google OAuth custom credentials (Production) | Pending Morgan | Needs Google Cloud Console Web OAuth Client ID & Secret |
| `VITE_CLERK_PUBLISHABLE_KEY` on Vercel | Pending Morgan | Unset on `marcus-wades-projects/opportunity-shelf-website` (`pk_live_...` needed) |
| Live auth end-to-end check on `opportunityshelf.com` | Pending | After `pk_live_...`, Clerk DNS, and Google OAuth are active |

---

## What's Completed & Live

### 1. New Vercel Project
- **Project:** `opportunity-shelf-website` (`prj_ESZYPE7bIdPbKEEId5A9w5C7qJZL`)
- **Team:** `marcus-wades-projects` (`team_MLXydueG0QDkfAW0C8x0XrWk`)
- **Build settings:** Root Directory `opportunity-shelf-website`, Framework `Vite`, Build Command `npm run build`, Output Directory `dist`, Node.js `26.x`, Region `iad1`
- **Production URL:** `https://opportunityshelf.com` (also `https://opportunity-shelf-website.vercel.app`)

### 2. Domain & HTTPS (`opportunityshelf.com`)
- Registered at **Hostinger** on `2026-12-31T15:26:10Z` (ICANN 60-day registrar transfer lock until ~`2027-03-01`, so it stays registered at Hostinger and connects to Vercel via DNS).
- Nameservers kept on Hostinger: `nova.dns-parking.com`, `cosmos.dns-parking.com`.
- Current DNS records on Hostinger:
  | Type | Name | Target / Value | TTL |
  | --- | --- | --- | --- |
  | `A` | `@` | `216.150.1.1` | `14400` |
  | `A` | `@` | `216.150.16.1` | `14400` |
  | `CNAME` | `www` | `32b0a2e6f4aedd84.vercel-dns-016.com` | `300` |
  | `TXT` | `@` | `"v=spf1 -all"` | `3600` |
  | `TXT` | `_dmarc` | `"v=DMARC1; p=reject"` | `3600` |
  | `MX` | `@` | `.` (priority `0`) | `3600` |
- Verified on Vercel with 90-day auto-renewing Let's Encrypt TLS certificates:
  - `https://opportunityshelf.com` → `HTTP 200` (`cert_KtLCjjZ871CKksxoh9y9ffAc`)
  - `https://www.opportunityshelf.com` → `HTTP/2 308` redirect to `https://opportunityshelf.com/` (`cert_P55n0vUd1m8g4jvk4WTJREEa`)

### 3. GitHub Actions Auto-Deploy
- Because the repo lives under personal GitHub account `mdwade01` and Vercel lives under `genesis1tech` / `marcus-wades-projects`, native Vercel GitHub App integration couldn't be installed directly from `genesis1tech`.
- Added `.github/workflows/deploy-vercel.yml` (commit `1515e44`):
  - Triggers on direct `push` to `main`, successful daily `Refresh opportunities` workflow runs on `main`, and manual `workflow_dispatch`.
  - Repository secret `VERCEL_TOKEN` (scoped to `marcus-wades-projects`) is already configured in GitHub Settings → Secrets and variables → Actions.
  - Verified end-to-end via run `52993440362` (`success`).

### 4. Google Auth Flow Fix (commit `631bf35`)
Updated `opportunity-shelf-website/src/account.js`, `tests/room.spec.js`, and `tests/password.spec.js` (27/27 Playwright tests passed across `password.spec.js`, `privacy.spec.js`, and `room.spec.js`):
- **Unified flow (birth date first → Google second → Username/Terms if new):** Clicking **Continue with Google** from either *Log in* or *Make an account* now routes to the birth month/year screen first (`google-age`, unless already verified in this tab or already entered in Sign up).
- **Fixed premature Login flip & `sessionStorage` loop:** Submitting a valid 13+ birth date no longer flips the modal back to *Welcome back* before `startGoogle()` finishes; an in-memory `ageConfirmed` fallback ensures blocked `sessionStorage` cannot trigger an infinite date-screen loop.
- **Loading & validation feedback:** Disables the buttons and shows `Connecting to Google…` while Clerk loads/redirects; missing birth month/year on `google-age` now shows a visible note instead of a screen-reader-only `.is-quiet` note.
- **Fixed callback fallthrough & `PointerEvent` bug:** `finishGoogle()` now handles `signUp.status === 'complete'`, checks `signUp.verifications.externalAccount.error`, and reopens Login with a clear error instead of failing silently; `finishTransfer()` logs `missingFields`/`unverifiedFields` if incomplete; the click handler no longer passes `PointerEvent` into `startGoogle()`.

---

## Why Clerk Setup Is Handed Off to Morgan

- `VITE_CLERK_PUBLISHABLE_KEY` is currently **not set** on `marcus-wades-projects/opportunity-shelf-website`, so `https://opportunityshelf.com` currently shows *"Accounts aren’t switched on yet."*
- The older deployment (`https://opportunityshelf.vercel.app`) uses a Clerk **Development** instance at `talented-orca-2084.clerk.accounts.dev`, which lives under Morgan's Clerk account (not `genesis1tech`).
- When we created a fresh Clerk app under `genesis1tech` (`app_3OFJIAQBgNQucWx9Ixkgxxv3CYL`) and tried to promote it to Production for `opportunityshelf.com`, Clerk rejected it with:
  > **The `opportunityshelf.com` root domain is already in use by another application.**
- `clerk.opportunityshelf.com` has no DNS records yet on `1.1.1.1`, so `opportunityshelf.com` appears to already be claimed inside Morgan's Clerk account. Using that existing Clerk app preserves any existing users/settings and avoids the domain claim conflict.

---

## Remaining Steps for Morgan

1. **Verify/finish the Clerk Production instance for `opportunityshelf.com`**
   - In Clerk Dashboard under Morgan's account (the app with Dev FAPI `talented-orca-2084.clerk.accounts.dev`), switch to **Production** and confirm `opportunityshelf.com` is the configured domain (or create/promote Production for `opportunityshelf.com` if only partially started).
   - Confirm settings match the custom headless `src/account.js` form:
     - **Email:** Enabled & required, email verification code Enabled.
     - **Username:** Enabled & required (min `4`, max `24`), numeric usernames OFF.
     - **First and last name:** OFF. **Phone number:** OFF.
     - **Password:** Required, min length `8`. *(Note: Clerk's 4 server-side character-type complexity rules require the Clerk Pro plan in Production; on the free Hobby plan leave those off — `src/password.js` already enforces uppercase, lowercase, number, and symbol client-side.)*
     - **Sign-in security → Device Trust:** **OFF** (the custom headless password form does not implement the new-device 2FA step).
     - **Protect → Challenge suspicious sign-ups (CAPTCHA):** **OFF** (the custom form does not mount `#clerk-captcha`).

2. **Add Clerk's DNS CNAME records in Hostinger**
   - From Clerk Production → **Configure → Domains**, copy the exact required CNAME records (typically `clerk`, `accounts`, `clkmail`, `clk._domainkey`, `clk2._domainkey`).
   - Send those targets to Marcus to add in Hostinger DNS for `opportunityshelf.com` (leaving the existing `@` `A`, `www` `CNAME`, `TXT`, and `MX` records untouched; omit trailing dots in Hostinger).
   - Back in Clerk Dashboard → **Domains**, click **Verify configuration** and confirm `https://clerk.opportunityshelf.com/v1/environment` responds `HTTP 200`.

3. **Configure Production Google OAuth custom credentials**
   - In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs** (Web application):
     - **Authorized JavaScript origin:** `https://opportunityshelf.com`
     - **Authorized redirect URI:** `https://clerk.opportunityshelf.com/v1/oauth_callback` (double-check exact value shown in Clerk)
     - Publish the OAuth consent screen to **Production** (not Testing).
   - In Clerk Production → **Configure → SSO Connections → Google**, enable **Use custom credentials** and paste the Client ID & Client Secret.

4. **Add `VITE_CLERK_PUBLISHABLE_KEY` (`pk_live_...`) to Vercel and redeploy**
   - Share **only** the public **Publishable Key (`pk_live_...`)** — never share or commit `sk_live_...`.
   - Marcus runs from repo root:
     ```bash
     printf '%s' "pk_live_..." | vercel env add VITE_CLERK_PUBLISHABLE_KEY production --scope marcus-wades-projects
     printf '%s' "pk_live_..." | vercel env add VITE_CLERK_PUBLISHABLE_KEY preview --scope marcus-wades-projects
     ```
   - Trigger **Actions → Deploy to Vercel → Run workflow** on `main` (or push a commit to `main`).

5. **Test auth end-to-end on `https://opportunityshelf.com`**
   - New user via **Log in → Continue with Google** (birth date → Google → *Almost done* username + terms, no repeat birth date).
   - New user via **Sign up → Continue with Google** (birth date first, visible note when date is missing, never loops back to Login).
   - Under-13 birth date (blocked for 30 days on device, no request sent to Google/Clerk).
   - Returning Google user.
   - Email/password sign-up, verification code, login, password reset.

---

## Optional Cleanup Later
- Delete the unused duplicate Clerk app **`Opportunity Shelf`** (`app_3OFJIAQBgNQucWx9Ixkgxxv3CYL`) under Marcus's `genesis1tech` Clerk workspace once Morgan's Production Clerk instance is live on `opportunityshelf.com`.
- ~~Update the live site link in `README.md` and `scripts/sources/openlearn.mjs` User-Agent URL~~ — already done in commits `5b117f3` and `bd3dcbe`.
