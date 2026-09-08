# 🫙 Sampūrṇ
### *Fill your day, feel complete.*

Sampūrṇ is a minimal productivity web app for daily habits, visual jar progress, streaks, Calendar, History, and Pocket Notes.

## Stack
- HTML / CSS / JavaScript
- Supabase Auth (Google)
- Supabase Postgres
- Row Level Security (RLS)
- Netlify

## Supabase data model
- `profiles`: one profile per `auth.users` record
- `habits`: daily habits owned by the authenticated user
- `notes`: day-wise Pocket Notes owned by the authenticated user

A database trigger creates/syncs a profile whenever a Supabase Auth user is created. RLS restricts profile, habit, and note access to the current user.

## Local development
Serve the folder with any static server. For example:

```bash
node scripts/generate-config.mjs
npx serve .
```

The app uses the browser-safe `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` values in `.env.example`. Run `node scripts/generate-config.mjs` after changing them; the generated runtime configuration is checked in so Live Server works without a build step.

## Netlify
Build command:

```text
node scripts/generate-config.mjs
```

Publish directory:

```text
.
```

In Supabase Authentication → URL Configuration, add your Netlify production URL to the allowed redirect URLs. Enable Google as an OAuth provider and configure the Google OAuth client/secret there.

## Security
The browser only uses the Supabase publishable key. Never put a Supabase service-role/secret key in this project. Database access is protected by RLS.
