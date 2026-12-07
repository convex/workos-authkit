import { defineApp } from "convex/server";
import { v } from "convex/values";
import workOSAuthKit from "@convex-dev/workos-authkit/convex.config";

const app = defineApp({
  env: {
    WORKOS_API_KEY: v.optional(v.string()),
  },
});
app.use(workOSAuthKit, {
  env: {
    WORKOS_API_KEY: app.env.WORKOS_API_KEY,
  },
});

export default app;
