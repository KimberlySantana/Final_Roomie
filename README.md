# Roomie

Roomie is a BUS 4498 team-final project: a roommate chore-management application
designed to help roommates create fair chore schedules based on preferences,
availability, and past chore assignments.

See the [handoff](HANDOFF.md) for setup, deployment and safeguards, and the
[testing guide](TESTING.md) for verification and remaining manual checks.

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
npm test
npm run lint
npm run build
npm run preview
npm run benchmark:scheduling
```

## Supabase backend

The app uses the **Roomie Staging** Supabase project (`rgyfypwxkdsybhppliiz`).
Copy `.env.example` to `.env.local` and add the project's publishable key to run
against it locally. Without those two variables the app runs in demo mode with
sample data.

- Schema, row-level security and RPCs live in `supabase/migrations/`. All
  eleven migrations are applied to Roomie Staging.
- `generate-chore-plan` (Edge Function) drafts a weekly plan with the
  `weekly-roommate-chore-scheduling` Skill. It needs the `OPENAI_API_KEY` and
  `OPENAI_MODEL` Supabase secrets.
- `send-roomie-email` prepares and sends chore assignment or approved schedule
  emails through Resend. It requires `RESEND_API_KEY` in Supabase Edge Function
  Secrets; optionally set `RESEND_FROM_EMAIL` after verifying a sending domain.
  Until then it uses Resend's `onboarding@resend.dev` testing sender. Delivery
  requires an explicit human approval in the UI and is deduplicated per source.
- Drafts change nothing until a household owner or admin approves them.
  The staging backend supports weekly voting, workload history, and
  revision-aware approval. This repository includes the matching frontend. See
  [weekly voting and fairness](docs/weekly-voting-fairness.md) for rollout steps.
- Roommates join a household with its invite code (shown on the dashboard).
- Availability is weekly: a day marked available repeats every week (8 AM – 10 PM).
  Weekday numbers use 0 = Sunday.
- Only owners and admins can add or edit chores; anyone can edit their own
  preferences and availability and complete chores assigned to them.

The `send-roomie-email` Edge Function is deployed to Roomie Staging. No real
emails are sent by build or preview.

## Deploying to GitHub Pages

The site is built and published by `.github/workflows/deploy.yml` on every push to
`main`. The workflow runs tests and lint, builds `dist/`, and deploys it using
the existing GitHub Pages Actions configuration. It uses the verified Roomie
Staging **public publishable key** already in the workflow. No repository
variable or administrator access is needed for routine releases. Keep
row-level security enabled. The public key can be rotated in the workflow after
verifying the replacement against the same project.

The published site is [Roomie on GitHub Pages](https://kimberlysantana.github.io/Final_Roomie/).
If Pages is ever disabled or its source changes, a repository maintainer with
the required permissions must restore **Settings → Pages → GitHub Actions**.
GitHub does not allow the default workflow token to enable Pages. Existing
environment protection rules can also require deployment approval.

In Supabase, under **Authentication → URL Configuration**, ensure the Pages
address is in the redirect URLs for sign-up confirmation links.
