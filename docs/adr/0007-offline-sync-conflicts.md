# Merge new offline records and surface same-record conflicts

**Status:** Accepted

Offline-created records sync as new entries. Ordinary updates/check-offs can queue, but if two devices change the same existing record before synchronizing, Compass surfaces a conflict instead of silently overwriting one device's edit; deletion waits until the device is online. This favors preserving personal records over a simple last-write-wins policy.
