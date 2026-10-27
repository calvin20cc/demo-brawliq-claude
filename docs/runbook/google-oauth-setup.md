# Google OAuth Setup Runbook (Supabase Auth)

## Overview

Supabase Auth handles the entire Google OAuth handshake server-side — this repo
never talks to Google directly. This is a one-time, manual setup done in the
Google Cloud Console and the Supabase Dashboard. **None of it is checked into
this repo** (there is no `supabase/config.toml` managing Auth settings) and none
of it can be performed by an AI coding agent — it requires clicking through two
external web consoles with your own Google/Supabase account credentials.

This runbook satisfies Story 5.1's AC1-AC3. Story 5.2 (sign-in/sign-out flow)
depends on this being done first.

---

## 1. Create the Google OAuth app

In [Google Cloud Console](https://console.cloud.google.com/):

1. Create or select a project.
2. **APIs & Services → OAuth consent screen**:
   - User type: External
   - App name: `BrawlIQ`
   - Support email: your email
   - Save through the remaining default steps (scopes can be left default).
   - **Add test users:** a new External app starts in "Testing" status, and
     Google blocks every account not listed (`Access blocked`). Under
     **Audience → Test users** (older console: **OAuth consent screen → Test
     users**), click **+ Add users** and add each Google account you'll sign in
     with. Alternatively, click **Publish app** — basic sign-in scopes (email,
     profile) don't require Google verification.
3. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `BrawlIQ (Supabase Auth)`
4. **Authorized redirect URIs** — add exactly:
   ```
   https://<project-ref>.supabase.co/auth/v1/callback
   ```
   Find `<project-ref>` in the Supabase Dashboard: **Settings → API** (it's the
   subdomain in your project URL, e.g. `abcdefghijklmnop`).
5. Click **Create**. Copy the **Client ID** and **Client Secret** shown — you'll
   paste both into Supabase in the next step. Treat the Client Secret like any
   other credential; don't paste it anywhere outside the Supabase Dashboard
   (never into this repo, `.env.example`, or a commit).

---

## 2. Enable the Google provider in Supabase

In the [Supabase Dashboard](https://supabase.com/dashboard), for this project:

1. **Authentication → Providers → Google**:
   - Toggle **Enabled**
   - Paste the **Client ID** and **Client Secret** from step 1
   - Save

2. **Authentication → URL Configuration**:
   - **Site URL**: set to your primary environment's URL (`https://brawliq.com`
     in production; `http://localhost:3000` if configuring a dev-only project)
   - **Additional Redirect URLs**: add both, one per line, so both environments
     work regardless of which is set as the primary Site URL:
     ```
     http://localhost:3000/**
     https://brawliq.com/**
     ```
     (Story 5.2 will land on `/auth/callback` specifically — the wildcard here
     covers that path without needing to update this list again later.)
   - **Preview deploys:** if you use Vercel (or similar) preview URLs, add their
     pattern too (e.g. `https://*-<team>.vercel.app/**`), otherwise sign-in
     redirects will fail on previews.

---

## 3. Verify

Visit this URL directly in a browser (replace `<project-ref>`):

```
https://<project-ref>.supabase.co/auth/v1/authorize?provider=google
```

**Expected:** an immediate redirect to Google's account chooser / consent
screen. If instead you see a Supabase error page, double-check:

- The provider toggle is actually saved as "Enabled" (step 2).
- The Client ID/Secret were pasted without extra whitespace.
- The redirect URI in Google Cloud Console (step 1.4) matches Supabase's
  project ref exactly — a mismatch here is the most common cause of a
  `redirect_uri_mismatch` error from Google.

---

## 4. Report back

Once the verification in step 3 succeeds, confirm it to whoever is running the
story (Story 5.1 was confirmed this way on 2026-10-27). Nothing in this repo can
check these console settings automatically, so a human confirmation is the only
evidence.
