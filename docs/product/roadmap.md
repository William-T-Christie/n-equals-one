# Roadmap

## Phase 1 - Weekly Signal Loop

Goal:

```text
plan intent -> log actuals -> process data -> review weekly signal
```

Build:

- Local repository foundation.
- Manual fixture and phone JSON ingestion.
- Hardened Apple Health parser path.
- Dedupe and import manifests.
- Processed CSV/JSON outputs.
- Local API.
- Tiny fixed dashboard.
- Weekly review.
- Practical tests.

Done when:

- Same files imported twice do not duplicate data.
- Bad required data fails loudly.
- Processed outputs build.
- Dashboard shows bodyweight, plan vs actual, and data freshness.
- Weekly review gives a useful deterministic readout.

## Phase 2 - Better Capture

Build:

- Clean phone logger.
- Ultra-fast workout logging.
- Calories/protein/bodyweight capture.
- Export flow to iCloud Drive Downloads or Mac Downloads.

## Phase 3 - Dashboard Growth

Build:

- Exercise progression widget.
- Walking/running distance widget.
- Recovery flags.
- Widget show/hide and reorder.

## Phase 4 - HealthKit Spike

Build:

- Free personal Xcode signing test.
- SwiftUI HealthKit read spike.
- File export to iCloud Drive / Files.

## Phase 5 - AI Helpers

Only after data quality is strong:

- Plan import helper.
- Weekly trend summarizer.
- Planner assistant much later.
