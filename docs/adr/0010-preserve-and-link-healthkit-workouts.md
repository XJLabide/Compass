# Preserve Apple Health workouts as distinct records

**Status:** Accepted

An Apple Watch workout imported through HealthKit keeps its own record identity, keyed by `HKWorkout.uuid`. Compass does not replace or merge that source record into a manually logged Compass session. When both describe the same training, a relationship links the two records; Compass set details remain authoritative for the Compass session and HealthKit measurements remain attached to the imported record.

Repeated imports of the same HealthKit UUID are deduplicated. When an import flow is implemented, uncertain matches require the user's decision. The original platform direction in this ADR is superseded by [ADR 0011](0011-pwa-only-health-import.md); the distinct-record and linking behavior remains in force.
