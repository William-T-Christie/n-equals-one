# Ingestion Contract

## Source Types

Phase 1 source types:

- `manual_bodyweight_csv`
- `manual_nutrition_csv`
- `manual_workouts_json`
- `plan_yaml`
- `phone_export_json`
- `apple_health_xml`

Apple Health zip parsing is allowed after the generic import pipeline is stable.

## Inbox Conventions

```text
data/inbox/manual/bodyweight.csv
data/inbox/manual/nutrition.csv
data/inbox/manual/workouts.json
data/inbox/manual/plan.yaml
data/inbox/phone-exports/*.json
data/inbox/apple-health/*.xml
data/inbox/apple-health/*.zip
```

## Import Run Lifecycle

Import run statuses:

- `queued`
- `running`
- `succeeded`
- `failed`

Phase 1 updates are all-or-nothing for processed outputs:

- Raw/inbox files are never mutated.
- Failed source files are recorded.
- Processed outputs are written to temp files first.
- Temp files are renamed into place only after successful validation.

## Hash Semantics

Every source file is hashed with SHA-256.

If a file hash has already been imported successfully, the file is skipped as a duplicate.

## Concurrency

The updater creates an update lock:

```text
data/logs/update.lock
```

If another update is running, the command fails clearly instead of running concurrently.
