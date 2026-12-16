# ZodAIc

iOS-first Expo React Native news reader ("News from 12 angles"). It sorts news
and websites onto 12 AI news outlets, each with an opinion columnist, and
generates columnist content (Hot Takes, Editor's Notes, Ask a columnist) via
Claude. Full setup, deploy steps, and the "Key Decisions" rationale live in
`README.md` — read it before changing architecture.

## Vision

ZodAIc is a **news reader and a tool for understanding perspectives**: each
columnist reads the same story through a different worldview. It began as 12
"digital zodiac signs"; tester research showed the mysticism hurt adoption, so
since build 24 (merged to main 2026-12-16) signs are presented as **news
outlets** and personas as **opinion columnists**. The zodiac appears only on
the horoscope pages (Webstrology and the Profile's Horoscope Corner). Other
frameworks (e.g. Myers-Briggs) may follow, so when touching the sign model
(`signs.ts`, `personas.ts`, classification prompts, `zodaic_sign_id` columns),
don't deepen zodiac-only assumptions where a framework-agnostic shape costs
little. Write user-facing copy in newsroom terms (outlet, columnist, column,
byline, home outlet), not astrology, outside the horoscope pages.

## Outlet names are a display layer

- Code, the DB, and edge-function prompts still say "sign" and use the original
  sign names ("The Catalyst"). In `signs.ts`, `name` is the outlet name shown
  to users and `legacy_name` is the original name.
- AI-generated text still contains legacy names; the client rewrites them at
  display time with `toOutletNames()` (`signs.ts`). Use it on any new screen
  that shows generated text.
- Switching the prompts to outlet names is deliberately deferred (review
  around 2027-01-16): older TestFlight builds share the same server.
- A user's **home outlet** is `profiles.primary_zodaic_sign_id`, chosen with
  `OutletPicker` in setup and Profile. It replaced the birth date, which is no
  longer collected; `public_profiles` lists profiles that have a home outlet.

## Layout

- `app/` — Expo SDK 54 (New Architecture) + expo-router. Run commands from here.
- `supabase/migrations/` — schema, applied in filename order.
- `supabase/functions/` — Deno edge functions; `_shared/` holds code shared
  between them.

## Tab names ≠ file names

Tabs were renamed in the UI but not on disk. `app/app/(tabs)/_layout.tsx` is
the source of truth:

| File | Tab title |
|---|---|
| `home.tsx` | News (heading "Top Stories") |
| `takes.tsx` | Takes (Hot Takes) |
| `sites.tsx` | Sites |
| `feed.tsx` | Webstrology (formerly PortAils) |
| `discover.tsx` | Networking (segments: People, My Feed) |
| `profile.tsx` | Profile — hidden from the tab bar (`href: null`); only reachable by tapping "Home outlet: …" on News |

## Conventions

- **Supabase/API calls go in `app/src/lib/api.ts`**, except the Hot Takes data
  layer, which is deliberately kept separate in `app/src/lib/signTakes.ts`.
- **Sharing** is centralized: `attachShareContent` / `fetchUserShares` /
  `getShareRoute` in `api.ts`, card rendering in `components/ShareCard.tsx`,
  share-sheet mechanics in `hooks/useSignTakeSharing.tsx`. Reuse these rather
  than adding per-screen share logic.
- **Personas have two copies** — `app/src/constants/personas.ts` (client) and
  `supabase/functions/_shared/personas.ts` (edge). Edge functions can't import
  the client's path-aliased file, so **edit both** when changing persona data.
  Exception: `displayName`, `fullName`, `column`, and `avatar` are client-only
  (bylines use `fullName` and `personaCredit()`); edge prompts never use them.
- **Sign-trait prompt text is duplicated** across `classify-content`,
  `fetch-news`, and `generate-lens`. Keep them consistent when changing one.
- **Claude model**: high-volume edge functions (`fetch-news`, `generate-lens`,
  sign takes) use `claude-haiku-4-5-20251001`; lower-volume `classify-content`,
  `generate-horoscope`, and `generate-portails` use `claude-sonnet-4-6`.
  Don't swap models without checking cost/volume (see the
  `BATCH_GENERATION_LIMIT` comment in `generate-sign-takes-batch`).
- **User-submitted URLs** go through `_shared/resolveContent.ts`, which follows
  HTTP and client-side redirects (e.g. apple.news) to the source page and reads
  it, so classification uses real content and items are stored under the source
  URL.
- **RLS idiom**: public-readable content tables (`sign_takes`, `shares`, …)
  allow anyone to read and only the service role to write.
- **Account deletion** relies on FK cascades from `auth.users`/`profiles`. New
  user-owned tables must `on delete cascade` from them (Apple Guideline
  5.1.1(v) requires full in-app deletion).
- Never trust a client-supplied user id in an edge function. Derive it from the
  caller's JWT, as `delete-account` does.

## Verifying changes

There is no test suite. From `app/`:

```bash
npx tsc --noEmit   # type check — keep it at zero errors
npm run lint       # expo lint
```

For UI changes, run on device with the custom dev client
(`npx expo start --dev-client`). Expo Go is not supported.

## Deploying

- Edge function: `supabase functions deploy <name>` (project is already linked).
- Migrations: add a new dated file in `supabase/migrations/`; never edit an
  applied one. **Never run `supabase db push`** — the remote migration history
  is empty (all migrations were applied by hand), so it would re-run the whole
  schema. Apply a single new file with
  `supabase db query --linked -f supabase/migrations/<file>.sql`.
- New tables need explicit grants in the migration that creates them: since
  2026-10-30 Supabase no longer auto-grants Data API access to new `public`
  tables, so without one the client gets "permission denied". Match the read-only
  client model: `grant select ... to authenticated;` and `grant all ... to
  service_role;`. Add `anon` or write grants only when a table needs them (e.g.
  rows users edit directly). RLS still applies on top. Tables created before then
  kept their old grants but have none in their migrations, so rebuilding from
  migrations (new project, `db reset`) would need a backfill.
- Webstrology readings are pre-generated daily per sign by the
  `generate-webstrology-daily` cron (`20261112c` migration, 12:00 UTC = 5am MST)
  calling `generate-portails`, which generates at most once per sign per
  Mountain-time day and stores the result in `webstrology_readings`. The app
  only reads that table, invoking the function if the newest reading is over 24h old.
- `fetch-news`'s hourly `pg_cron` schedule exists only on the hosted project,
  not in any migration.
- `fetch-news` uses GNews's free plan (`GNEWS_API_KEY` secret): non-commercial
  use only, 100 requests/day, 10 articles/request, 12h delay. Headlines are
  limited to US outlets (`GNEWS_COUNTRY = 'us'`) for US readers. It makes one
  request per hourly run, rotating categories; keep total GNews calls (incl.
  any search features) under the daily cap. A paid plan is required if ZodAIc
  ever earns revenue.
- Builds: `npx eas build --profile production --platform ios` then
  `npx eas submit` (build number auto-increments remotely).

## Git

- Commit and push to `main` only when explicitly asked.
- **This repo is public.** Never commit secrets, API keys, service-role keys, or
  test-account credentials.
