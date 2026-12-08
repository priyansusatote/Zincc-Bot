# 0029 · Schedule a briefing from its preview

Adopted 7 December 2026.

The one-time reader and daily scheduler used separate forms. Recreating the source selection made it easy to schedule the wrong account. A lost response could also leave a user unsure whether another schedule would duplicate the first.

The client submits the selected feed IDs, local time, zone, name, reader version, digest and a stable request UUID. A scoped transaction takes the member's scheduling lock, checks for an identical existing schedule, then rechecks the current reader and locks the selected fresh feeds. It installs an explicitly reviewed reader if needed and inserts the routine. Changed parameters under an existing ID cause a conflict. An incompatible installed reader requires a separate permissions review. An identical retry leaves a paused schedule paused.

An independent scheduling engine would duplicate clock, recovery and revocation behavior. Chaining generic install and create HTTP calls would allow the installation to succeed alone. The single server operation uses the existing routine table and job queue, requiring no schema migration. Manual previews still allow six accounts. The worker accepts twelve rows, so a daily briefing supports four accounts with up to three items each.

The home shortcut loads schedule metadata. The latest receipt is fetched when requested, under the caller's current permissions. One-item agent handoff retains the source label and quoted summary in an editable draft. Starting a run remains a separate user action.
