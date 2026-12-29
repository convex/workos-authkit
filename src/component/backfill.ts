import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  env,
} from "./_generated/server.js";
import { components, internal } from "./_generated/api.js";
import { WorkOS } from "@workos-inc/node";
import type { FunctionHandle } from "convex/server";
import { vResultValidator, WorkflowManager } from "@convex-dev/workflow";
import { toConvexValue, vUser } from "../validators.js";

const ENV_HINT =
  "app.use(workOSAuthKit, { env: { WORKOS_API_KEY: app.env.WORKOS_API_KEY } }) in convex/convex.config.ts";
const NOT_SET = `WORKOS_API_KEY is not set. Pass it as component env: ${ENV_HINT}`;

// Prefer the component's WORKOS_API_KEY env var. Fall back to the deprecated
// key the client passed to startBackfill.
function resolveApiKey(stored: string | null): string {
  if (env.WORKOS_API_KEY) {
    return env.WORKOS_API_KEY;
  }
  if (stored) {
    console.warn(
      `[workos-authkit] Using the API key passed by the AuthKit client, which is deprecated. Set WORKOS_API_KEY as component env instead: ${ENV_HINT}`
    );
    return stored;
  }
  throw new Error(NOT_SET);
}

const workflow = new WorkflowManager(components.backfillWorkflow, {
  workpoolOptions: { maxParallelism: 1 },
});

export const getBackfillApiKey = internalQuery({
  args: {},
  returns: v.union(v.string(), v.null()),
  handler: async (ctx): Promise<string | null> => {
    const backfillState = await ctx.db.query("backfillState").unique();
    return backfillState?.apiKey ?? null;
  },
});

/** Fetches one page of users from WorkOS and upserts them, returning only the cursor. */
export const processUsersPage = internalAction({
  args: {
    after: v.optional(v.string()),
    onEventHandle: v.optional(v.string()),
    logLevel: v.optional(v.literal("DEBUG")),
  },
  returns: v.object({
    nextCursor: v.optional(v.string()),
  }),
  handler: async (ctx, args): Promise<{ nextCursor: string | undefined }> => {
    const storedKey: string | null = await ctx.runQuery(
      internal.backfill.getBackfillApiKey,
      {}
    );
    const workos = new WorkOS(resolveApiKey(storedKey));
    const { data, listMetadata } = await workos.userManagement.listUsers({
      limit: 100,
      after: args.after,
      order: "asc",
    });
    const users = data.map(({ object: _object, ...rest }) =>
      toConvexValue(rest)
    );
    if (users.length > 0) {
      await ctx.runMutation(internal.backfill.upsertUsersPage, {
        users,
        onEventHandle: args.onEventHandle,
        logLevel: args.logLevel,
      });
    }
    return {
      nextCursor: listMetadata.after ?? undefined,
    };
  },
});

export const upsertUsersPage = internalMutation({
  args: {
    users: v.array(vUser),
    onEventHandle: v.optional(v.string()),
    logLevel: v.optional(v.literal("DEBUG")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existingUsers = await Promise.all(
      args.users.map((user) =>
        ctx.db
          .query("users")
          .withIndex("id", (q) => q.eq("id", user.id))
          .unique()
      )
    );

    // A user.deleted webhook can arrive between the page fetch and this
    // mutation, so skip anyone recorded in deletedUsers or the backfill
    // would insert them again.
    const deletedUsers = await Promise.all(
      args.users.map((user, i) =>
        existingUsers[i]
          ? null
          : ctx.db
              .query("deletedUsers")
              .withIndex("id", (q) => q.eq("id", user.id))
              .unique()
      )
    );

    const newUsers = args.users.filter(
      (_, i) => !existingUsers[i] && !deletedUsers[i]
    );

    if (args.logLevel === "DEBUG") {
      console.log(
        `backfill: ${newUsers.length} new users out of ${args.users.length}`
      );
    }

    for (const user of newUsers) {
      await ctx.db.insert("users", user);

      if (args.onEventHandle) {
        await ctx.runMutation(
          args.onEventHandle as FunctionHandle<"mutation">,
          { event: "user.created", data: { ...user, object: "user" } }
        );
      }
    }
    return null;
  },
});

const MAX_PAGES_PER_BATCH = 50;

export const backfillBatch = workflow.define({
  args: {
    onEventHandle: v.optional(v.string()),
    logLevel: v.optional(v.literal("DEBUG")),
    after: v.optional(v.string()),
  },
  returns: v.object({
    done: v.boolean(),
    cursor: v.optional(v.string()),
  }),
  handler: async (step, args): Promise<{ done: boolean; cursor?: string }> => {
    let cursor = args.after;
    let pagesProcessed = 0;

    while (pagesProcessed < MAX_PAGES_PER_BATCH) {
      const result = await step.runAction(internal.backfill.processUsersPage, {
        after: cursor,
        onEventHandle: args.onEventHandle,
        logLevel: args.logLevel,
      });

      cursor = result.nextCursor;
      pagesProcessed++;
      if (!cursor) {
        return { done: true };
      }
    }

    return { done: false, cursor };
  },
});

export const backfillOnComplete = internalMutation({
  args: {
    workflowId: v.string(),
    result: vResultValidator,
    context: v.object({
      onEventHandle: v.optional(v.string()),
      logLevel: v.optional(v.literal("DEBUG")),
    }),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    if (args.result.kind !== "success") {
      console.error(`Backfill workflow ${args.result.kind}`, args.result);
      const backfillState = await ctx.db.query("backfillState").unique();
      if (backfillState) {
        await ctx.db.delete("backfillState", backfillState._id);
      }
      return null;
    }
    const returnValue = args.result.returnValue as {
      done: boolean;
      cursor?: string;
    };
    if (returnValue.done || !returnValue.cursor) {
      const backfillState = await ctx.db.query("backfillState").unique();
      if (backfillState) {
        await ctx.db.delete("backfillState", backfillState._id);
      }
    } else {
      await workflow.start(
        ctx,
        internal.backfill.backfillBatch,
        {
          ...args.context,
          after: returnValue.cursor,
        },
        {
          onComplete: internal.backfill.backfillOnComplete,
          context: args.context,
        }
      );
    }
    return null;
  },
});

export const startBackfill = mutation({
  args: {
    // Deprecated: use WORKOS_API_KEY env var.
    apiKey: v.optional(v.string()),
    onEventHandle: v.optional(v.string()),
    logLevel: v.optional(v.literal("DEBUG")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("backfillState").unique();
    if (existing) {
      console.warn("Backfill already in progress, skipping");
      return null;
    }
    if (!env.WORKOS_API_KEY && !args.apiKey) {
      throw new Error(NOT_SET);
    }
    // The row also marks the backfill as in progress.
    await ctx.db.insert(
      "backfillState",
      args.apiKey ? { apiKey: args.apiKey } : {}
    );
    const context = {
      onEventHandle: args.onEventHandle,
      logLevel: args.logLevel,
    };
    await workflow.start(ctx, internal.backfill.backfillBatch, context, {
      onComplete: internal.backfill.backfillOnComplete,
      context,
    });
    return null;
  },
});
