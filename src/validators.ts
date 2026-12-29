import { v } from "convex/values";

export const vUser = v.object({
  id: v.string(),
  email: v.string(),
  name: v.optional(v.union(v.null(), v.string())),
  firstName: v.optional(v.union(v.null(), v.string())),
  lastName: v.optional(v.union(v.null(), v.string())),
  emailVerified: v.boolean(),
  profilePictureUrl: v.optional(v.union(v.null(), v.string())),
  lastSignInAt: v.optional(v.union(v.null(), v.string())),
  externalId: v.optional(v.union(v.null(), v.string())),
  metadata: v.record(v.string(), v.any()),
  locale: v.optional(v.union(v.null(), v.string())),
  createdAt: v.string(),
  updatedAt: v.string(),
});

/**
 * Converts a WorkOS SDK object to Convex values. SDK 12 and later return
 * timestamps as `Date`s, which become the ISO strings older versions returned.
 */
export function toConvexValue<T>(value: T): SerializedDates<T> {
  return JSON.parse(JSON.stringify(value));
}

/** `T` with every `Date` replaced by the ISO string it is stored as. */
export type SerializedDates<T> = 0 extends 1 & T
  ? T // Leave `any` alone.
  : T extends Date
    ? string
    : T extends object
      ? { [K in keyof T]: SerializedDates<T[K]> }
      : T;
