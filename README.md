# N=1

Private fitness tracking for a sample size of one.

N=1 is a local-first personal fitness data tracker. The tracker is primary, the logger collects actuals, and the planner defines intent.

Phase 1 is the weekly signal loop:

```text
plan intent -> log actuals -> process data -> review weekly signal
```

The first version should answer:

```text
Did training, food, bodyweight, and activity support progress this week?
```

## Current Scope

Phase 1 includes:

- Local folder repository as source of truth.
- Strict schema validation.
- Source file hashing and duplicate prevention.
- Import manifests.
- Fake fixtures.
- Manual CSV/JSON inbox files.
- Basic compatibility with old phone logger JSON exports.
- Processed CSV + JSON outputs.
- Local Node API.
- Tiny dashboard with fixed widgets.
- Rules-based weekly review.

Phase 1 excludes:

- Native HealthKit.
- AI.
- Paid tools.
- Full phone logger rebuild.
- Full planner UI.
- Dashboard widget customization.
- Polished Excel.

## Commands

Install dependencies:

```bash
npm install
```

Copy fake fixtures into the ignored local data inbox:

```bash
npm run seed:fixtures
```

Generate a larger fake demo history:

```bash
npm run fake:data
```

Clear ignored local demo/import/output data:

```bash
npm run data:clear
```

Run the local update pipeline:

```bash
npm run update
```

Start the local dashboard/API:

```bash
npm run dashboard
```

Run tests:

```bash
npm test
```

## Repo Safety

This repo is GitHub-ready, but real personal data is ignored by Git.

Tracked:

- Code
- Docs
- Schemas
- Tests
- Fake fixtures
- Selected design references

Ignored:

- Real Apple Health exports
- Real phone exports
- Raw/processed personal data
- Logs
- Excel outputs
- Dependencies
- Build output

## Fake Data

Use `npm run fake:data` to generate a few months of fake bodyweight, nutrition, workout, plan, and Apple Health-like data into `data/inbox/`.

The generated planner uses a full seven-day week: four lifting days and three rest/recovery days. The generated workout logs include realistic details for product and analytics testing: time budgets, duration, readiness, pain score, modified sessions, equipment substitutions, warm-up sets, RIR, exercise notes, and progression across repeated sessions.

The fake Apple Health data is written as `data/inbox/apple-health/export.zip` with `apple_health_export/export.xml` inside it, matching the structure used by a normal Apple Health export.

The generated Apple Health export intentionally includes the fields the tracker will need for future calorie, recovery, and training-context modeling: active calories, basal calories, walking/running distance, steps, flights climbed, exercise minutes, stand time, sleep, workout heart rate, resting heart rate, HRV, VO2 max, sparse body mass, strength workouts, and occasional walking workouts.

Those generated files are ignored by Git. They are for local UI and pipeline testing only.

To clear local generated data later:

```bash
npm run data:clear
```

There is no Git remote by default.
