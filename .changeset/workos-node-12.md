---
"@convex-dev/workos-authkit": patch
---

Support `@workos-inc/node` 11 and 12. SDK 12 returns timestamps as `Date`s,
which made webhooks, actions and the user backfill fail. They are converted to
ISO strings, as in earlier versions. (#98)
