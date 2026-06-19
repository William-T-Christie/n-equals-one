# Schema Contract

## Rules

- Every imported file has a `schema_version` or known source type.
- Every row uses stable IDs when available.
- Units are explicit in field names.
- Dates are local calendar dates in `YYYY-MM-DD`.
- Timestamps are ISO strings.
- Source provenance is preserved.
- Unknown required fields fail loudly.
- Missing optional fields degrade cleanly.

## Timezone

Phase 1 uses:

```text
America/Los_Angeles
```

Workout timestamps are attributed to local calendar dates.

## Units

- Bodyweight: `weight_lb`
- Load: `load_lb`
- Calories: `calories`
- Protein: `protein_g`
- Distance: `distance_mi`
- Heart rate: `bpm`

## Correction Policy

Raw files are immutable.

Corrections will be append-only records later. Phase 1 reserves the concept but does not build a correction UI.
