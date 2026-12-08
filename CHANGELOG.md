# Changelog

## Unreleased

## 0.3.1

### Patch Changes

- Add an optional `WORKOS_API_KEY` component env var. When set, the user backfill
  uses it in place of the key passed by the client. ([#96](https://github.com/convex/workos-authkit/issues/96))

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

- Update the backfill component to Workflow 0.5.1 and Workpool 0.5.0.
  This requires Convex 1.47 or later.

## 0.3.0

- Call the `user.deleted` handler even when the component never stored the user (#82) @dominicwild

## 0.2.10

- Fix deleted user handling and drop the unused `additionalEventTypes` option (#77)
- Drop the Event API code and skip events for deleted users (#74)

## 0.2.9

- Moves from Event API to trusting WebHooks directly for update/delete events.
  This fixes a bug where some events were missed when interleaved with create
  events. (#73)
- This requires the WebHook to be configured to receive:
  - user.created
  - user.updated
  - user.deleted

## 0.2.8

- Changes the type definitions in the "thick client" to be more readable

## 0.2.7

- fix: accept WorkOS user name field (#63) @pereiraa15

## 0.2.6

- feat: Add public query to get user by `externalId` (#60)

## 0.2.5

- fix: skip unknown events (#56)
- feat: support custom auth api domain (#52)

## 0.2.4

- chore: support @workos-inc/node v9

## 0.2.3

- fix: change backfill function to mutation

## 0.2.2

- fix: unpin @workos-inc/node, fixed in 8.11.1

## 0.2.1

- fix: pin @workos/node temporarily to avoid node imports in convex runtime

## 0.2.0

- feat: add user backfill (#38)
- fix: handle create user webhooks immediately (#23)

## 0.1.7

- Support the latest versions of @workos-inc/authkit-react and @workos-inc/node

## 0.1.6

- Parse webhook payloads to avoid breakages on new properties

## 0.1.5

- fix: allow context property on webhook payloads

## 0.1.4

- fix: upgrade @workos-inc/node for crypto error fix

## 0.1.3

fix: remove assertion of WEBHOOK_ACTION_SECRET

## 0.1.2

- fix: temporarily pin @workos-inc/node to avoid crypto import
- fix: make options object not required

## 0.1.1

- Initial release.
