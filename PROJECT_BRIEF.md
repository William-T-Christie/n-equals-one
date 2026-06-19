# N=1 Project Brief

## Product Definition

N=1 is a personal fitness data tracker. It is not mainly a workout app.

- The tracker is primary.
- The logger collects actual training/nutrition/bodyweight data.
- The planner defines intent.
- The dashboard explains whether the week supported progress.

## Decisions

- Local-first.
- Personal only.
- Strict $0.
- No backend, accounts, paid Apple, or GitHub remote now.
- Source of truth is local repository files.
- Dashboard is the primary review surface.
- Excel is optional sanity/export output.
- Apple Health enriches the system but is not the V1 spine.

## Phase 1 Done State

Given manual data, one phone JSON fixture, and optional Apple Health fixture data, N=1 can:

1. Ingest files from the local inbox.
2. Validate schemas.
3. Hash source files.
4. Skip duplicate imports.
5. Record import runs and source files.
6. Produce processed CSV and JSON.
7. Serve fixed widget data through a local API.
8. Show bodyweight trend, plan vs actual, and data freshness.
9. Generate a deterministic weekly review.
10. Pass practical tests.

## Phase 1 Non-Goals

- No full phone logger rebuild.
- No HealthKit bridge.
- No AI.
- No paid tools.
- No widget customization UI.
- No full planner editor.
- No polished Excel workbook.

## Weekly Signal Loop

```text
plan intent -> log actuals -> process data -> review weekly signal
```

Everything in Phase 1 should support that loop.

## Re-Audit Result

Final audit scores:

- Product/scope: 93
- Technical architecture: 92
- UX/workflow: 91

Average: 92.0

Blockers: none.
