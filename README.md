# Roomie

Roomie is a BUS 4498 team-final project: a roommate chore-management application
designed to help roommates create fair chore schedules based on preferences,
availability, and past chore assignments.

## Stack

- React
- Vite
- JavaScript
- Supabase (Auth, Postgres with row-level security, Edge Functions)
- GitHub Pages (hosting)

## Development

Install dependencies and start the development server:

```bash
npm install
npm run dev
```

Other available commands:

```bash
npm run lint
npm run build
npm run preview
```

## Supabase backend

The app uses the **Roomie Staging** Supabase project (`rgyfypwxkdsybhppliiz`).
Copy `.env.example` to `.env.local` and add the project's publishable key to run
against it locally. Without those two variables the app runs in demo mode with
sample data.

- Schema, row-level security and RPCs live in `supabase/migrations/` (all four are applied).
- `generate-chore-plan` (Edge Function) drafts a weekly plan with the
  `weekly-roommate-chore-scheduling` Skill. It needs the `OPENAI_API_KEY` and
  `OPENAI_MODEL` Supabase secrets.
- `send-roomie-email` prepares and sends chore assignment or approved schedule
  emails through Resend. It requires `RESEND_API_KEY` in Supabase Edge Function
  Secrets; optionally set `RESEND_FROM_EMAIL` after verifying a sending domain.
  Until then it uses Resend's `onboarding@resend.dev` testing sender. Delivery
  requires an explicit human approval in the UI and is deduplicated per source.
- Drafts change nothing until a household owner or admin approves them; approval
  (`review_plan`) copies the draft's assignments onto the chore board.
- Roommates join a household with its invite code (shown on the dashboard).
- Availability is weekly: a day marked available repeats every week (8 AM – 10 PM).
  Weekday numbers use 0 = Sunday.
- Only owners and admins can add or edit chores; anyone can edit their own
  preferences and availability and complete chores assigned to them.

Apply the new email migration and deploy the `send-roomie-email` Edge Function
before using email delivery. No real emails are sent by build or preview.

## Deploying to GitHub Pages

The site is built and published by `.github/workflows/deploy.yml` on every push to
`main`. GitHub Pages must serve the built `dist/` folder, not the source files, so in
the repository's **Settings → Pages**, set **Source** to **GitHub Actions** (once).

The workflow builds with the Staging project's URL and publishable key (both are
public). In Supabase, under **Authentication → URL Configuration**, add the
GitHub Pages address (for example `https://kimberlysantana.github.io/Final_Roomie/`)
to the redirect URLs so sign-up confirmation emails link back to the site.
