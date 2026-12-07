import { defineComponent } from "convex/server";
import { v } from "convex/values";
import workflow from "@convex-dev/workflow/convex.config";

const component = defineComponent("workOSAuthKit", {
  env: {
    WORKOS_API_KEY: v.optional(v.string()),
  },
});

component.use(workflow, { name: "backfillWorkflow" });

export default component;
