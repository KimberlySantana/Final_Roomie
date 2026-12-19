# Scheduling setup and efficiency

Household creation offers optional starter chores. Selected chores have editable
weekly frequencies, effort estimates and staggered first due dates. They are
created in Roomie assignment mode without a roommate. The existing scheduler
still validates membership, availability, preferences, history and capacity,
and a human must approve the resulting draft. The Add Chore form also offers
presets and editable defaults.

The planner labels new rationales as Rule-based or AI-assisted. Older drafts
retain a generic rationale label when their source is unknown. Database UUIDs
and temporary model labels are removed from displayed explanations.

## Measurements

Run `npm run benchmark:scheduling` to compare the hybrid policy with an
always-consult reference on the same six local fixtures. Each fixture runs 30
times per policy after warm-up. Both use the same constraint checks and a local
decision stub. The reference consults the stub for every feasible plan, including
plans that the rules can resolve. Infeasible input never consults it.

One run on Node v22.24.0 produced the following results. Times are mean local
milliseconds per iteration and vary by machine and load.

| Scenario | Reference stub calls | Hybrid stub calls | Reference ms | Hybrid ms |
| --- | ---: | ---: | ---: | ---: |
| Clear preference | 30 | 0 | 0.077 | 0.059 |
| Only one available | 30 | 0 | 0.016 | 0.013 |
| Lighter recent workload | 30 | 0 | 0.076 | 0.061 |
| Competing preferences | 30 | 30 | 0.135 | 0.158 |
| Special circumstances | 30 | 30 | 0.118 | 0.107 |
| Missing availability | 0 | 0 | 0.009 | 0.009 |

The reference made 150 stub calls and the hybrid policy made 60, a 60% reduction. These are
local stub invocations, with zero provider calls. Live token usage, provider
latency and cost cannot be inferred from this benchmark.

## Runtime metrics

The Edge Function records call attempts, model response time, planning elapsed
time, provider token usage and estimated cost in
`agent_runs.input_summary.planning_metrics`. Retries count separately. Missing
usage or pricing is represented as unavailable. The plan review displays
metrics for newly generated plans when available.

For cost estimates, optionally configure the Edge Function secrets
`OPENAI_INPUT_USD_PER_MILLION` and `OPENAI_OUTPUT_USD_PER_MILLION` with the
current prices for the configured model. Set
`OPENAI_CACHED_INPUT_USD_PER_MILLION` when applicable. Without a cached rate,
all input tokens use the standard input rate. These are estimates, not invoices.
Keep pricing and provider credentials on the server.

No new database migration is required for these refinements. The updated
`generate-chore-plan` is deployed to Roomie Staging. Existing scheduling,
approval and household migrations must already be installed.
