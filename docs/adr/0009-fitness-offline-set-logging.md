# Queue new Fitness sets offline; edit existing sets online

**Status:** Accepted

The iPhone PWA may create new workout sets offline. It stores them locally with stable client identities, displays that they are waiting to sync, and appends them to an in-progress workout transactionally after connectivity returns. Duplicate appends with the same client identity are ignored.

Editing or deleting an existing set requires an internet connection and uses a transaction against the current workout record. The PWA does not queue edits to existing sets or show a multi-choice merge screen in the single-user first release. If an offline workout is finished elsewhere before queued sets sync, Compass offers to preserve those sets in a separate recovered workout.

This scopes the broader same-record conflict rule in [ADR 0007](0007-offline-sync-conflicts.md): Fitness offline changes are append-only, while mutations to existing sets happen online.
