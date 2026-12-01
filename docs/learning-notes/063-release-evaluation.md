# What the release benchmark measures

**Implemented and experimentally evaluated.** The six cohorts exercise different boundaries. An inbox case varies grant ownership, freshness and sync state. A table case varies numeric format and row filter. Both can be scored exactly from synthetic inputs. The recovery cases exercise persisted PostgreSQL events through the application store.

The release records each cohort's denominator. Repeated strategies against one prompt, historical skips and multiple assertions within a scenario do not add cases. Fixture outputs can detect a parser regression even when model quality has not changed. Human judgments, live model trials and external billing evidence answer different release questions. [Method and limitations](../phases/p12-release.md)
