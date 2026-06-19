# Package Boundaries

Phase 1 keeps the code small, but the boundaries are explicit.

## `packages/schemas`

Owns:

- Zod validators.
- Schema versions.
- Unit/date contracts.

Does not own:

- File discovery.
- Derived metrics.
- Dashboard responses.

## `packages/ingestion`

Owns:

- Source discovery.
- Source hashing.
- Import runs.
- Duplicate prevention.
- Raw-to-normalized parsing.

Does not own:

- Dashboard UI.
- Long-term analytics decisions.

## `packages/analytics`

Owns:

- Normalized-to-processed transforms.
- Widget-shaped data.
- Weekly review facts.

Does not own:

- File watching.
- API routing.
- UI rendering.

## `packages/exporter`

Owns:

- CSV parsing/writing.
- JSON/text atomic writes.
- Later: basic Excel export.

## `apps/dashboard`

Owns:

- Local API.
- Fixed Phase 1 dashboard.
- Update Now command trigger.

Does not own:

- Arbitrary file writes.
- Corrections.
- Raw data mutation.
