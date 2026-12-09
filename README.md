# Roomie

Roomie is a BUS 4498 team-final web app concept for helping roommates create fair chore plans around preferences, availability, and past assignments.

The current starter is a local React + TypeScript app with a small Supabase backend foundation. It does not deploy code, call an AI model, or create calendar events.

## Run it locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Optional: create a local environment file:

   ```bash
   cp .env.example .env.local
   ```

   Fill in the publishable key locally using Supabase Dashboard → Connect. Do not paste it into chat or commit `.env.local`.

3. Start the development server:

   ```bash
   npm run dev
   ```

4. Open the local URL shown by Vite, usually `http://localhost:5173`.

Useful checks:

```bash
npm run build
npm run preview
```

## What is in the starter?

- `src/App.tsx` — the first dashboard screen and demo interactions.
- `src/index.css` — the visual style and responsive layout.
- `src/lib/supabaseClient.ts` — a safe, optional Supabase client. The app stays in demo mode until local environment variables exist.
- `src/components/BackendSetup.tsx` — small sign-up, sign-in, sign-out, and household-creation controls for testing the backend.
- `.env.example` — a safe template showing which variable names the app will use.
- `supabase/migrations/` — version-controlled migrations for the first three backend tables and their RLS/grant hardening.
- `docs/database-design.md` — the database and privacy design, including what is implemented now and what remains proposed.

## Backend foundation

The `roomie_backend` and `roomie_backend_hardening` migrations have been applied to Supabase project `qxrxoqxlzmqcbladauqu`. They create `profiles`, `households`, and `household_members`, enable RLS, and expose only the signed-in operations needed for the first test flow.

Household creation goes through the `create_household` RPC. It creates the household and the caller's owner membership together. Invitations and additional chore tables are intentionally not included yet.

To test the connection, configure `.env.local`, run the app, create or sign in to an account, and use the Backend connection card. If email confirmation is enabled in Supabase Auth, confirm the email before signing in.

## Suggested next steps

1. Agree on the household and membership rules as a team.
2. Add Supabase Auth before adding private household data.
3. Review the database proposal and turn it into a migration only after the team approves it.
4. Add RLS policies and test that one household cannot read another household's rows.
5. Build a server-side boundary for the AI agent. Keep model/provider secrets there, never in the browser.
6. Add the BUS4498 Skill Builder output as a versioned skill/configuration artifact.
7. Add memory with explicit scope and retention rules.
8. Add calendar OAuth and keep tokens server-side.
9. Require a draft → review → approve/reject checkpoint before creating calendar events.
