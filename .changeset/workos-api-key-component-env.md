---
"@convex-dev/workos-authkit": patch
---

Add an optional `WORKOS_API_KEY` component env var. When set, the user backfill
uses it in place of the key passed by the client. (#96)

To migrate, bind the env var in `convex/convex.config.ts`. The `AuthKit` client
still needs the key too, so keep the deployment env var:

```ts
const app = defineApp({
  env: {
    WORKOS_API_KEY: v.string(),
  },
});
app.use(workOSAuthKit, {
  env: {
    WORKOS_API_KEY: app.env.WORKOS_API_KEY,
  },
});
```

Existing setups keep working: without the env var, the backfill falls back to
the key passed by the client and logs a deprecation warning.
