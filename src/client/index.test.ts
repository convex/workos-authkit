/// <reference types="vite/client" />
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { WorkOS } from "@workos-inc/node";
import { httpRouter } from "convex/server";
import { AuthKit, type AuthFunctions } from "./index.js";
import type { ComponentApi } from "../component/_generated/component.js";

vi.mock("@workos-inc/node", () => {
  return {
    WorkOS: vi.fn().mockImplementation(function () {
      return {};
    }),
  };
});

const requiredEnv = {
  WORKOS_CLIENT_ID: "client_test",
  WORKOS_API_KEY: "sk_test",
  WORKOS_WEBHOOK_SECRET: "whsec_test",
};

const fakeComponent = {} as ComponentApi;

describe("AuthKit constructor", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(requiredEnv)) {
      process.env[k] = v;
    }
  });

  afterEach(() => {
    for (const k of Object.keys(requiredEnv)) {
      delete process.env[k];
    }
    vi.clearAllMocks();
  });

  describe("apiHostname", () => {
    test("forwards apiHostname option to the WorkOS SDK", () => {
      new AuthKit(fakeComponent, { apiHostname: "auth.example.com" });
      expect(vi.mocked(WorkOS)).toHaveBeenCalledWith(
        "sk_test",
        expect.objectContaining({ apiHostname: "auth.example.com" })
      );
    });

    test("forwards undefined when option is not set", () => {
      new AuthKit(fakeComponent);
      expect(vi.mocked(WorkOS)).toHaveBeenCalledWith(
        "sk_test",
        expect.objectContaining({ apiHostname: undefined })
      );
    });
  });

  test("clientId is forwarded to the WorkOS SDK", () => {
    new AuthKit(fakeComponent);
    expect(vi.mocked(WorkOS)).toHaveBeenCalledWith(
      "sk_test",
      expect.objectContaining({ clientId: "client_test" })
    );
  });

  test("warns when additionalEventTypes is set", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    new AuthKit(fakeComponent, { additionalEventTypes: ["session.created"] });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  test("does not warn when additionalEventTypes is unset", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    new AuthKit(fakeComponent);

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe("AuthKit.getAuthConfigProviders", () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(requiredEnv)) {
      process.env[k] = v;
    }
  });

  afterEach(() => {
    for (const k of Object.keys(requiredEnv)) {
      delete process.env[k];
    }
    vi.clearAllMocks();
  });

  test("falls back to api.workos.com when no custom hostname is set", () => {
    const authKit = new AuthKit(fakeComponent);
    const providers = authKit.getAuthConfigProviders();
    expect(providers[0].issuer).toBe("https://api.workos.com/");
    expect(providers[0].jwks).toBe(
      "https://api.workos.com/sso/jwks/client_test"
    );
    expect(providers[1].issuer).toBe(
      "https://api.workos.com/user_management/client_test"
    );
    expect(providers[1].jwks).toBe(
      "https://api.workos.com/sso/jwks/client_test"
    );
  });

  test("custom hostname rewrites issuer but not jwks", () => {
    const authKit = new AuthKit(fakeComponent, {
      apiHostname: "auth.example.com",
    });
    const providers = authKit.getAuthConfigProviders();
    expect(providers[0].issuer).toBe("https://auth.example.com/");
    expect(providers[0].jwks).toBe(
      "https://api.workos.com/sso/jwks/client_test"
    );
    expect(providers[1].issuer).toBe(
      "https://auth.example.com/user_management/client_test"
    );
    expect(providers[1].jwks).toBe(
      "https://api.workos.com/sso/jwks/client_test"
    );
  });
});

// @workos-inc/node 12 returns timestamps as Dates, which aren't Convex values.
describe("AuthKit.registerRoutes with SDK Dates", () => {
  const iso = "2024-01-01T00:00:00.000Z";
  const post = async (path: string, sdk: object) => {
    vi.mocked(WorkOS).mockImplementationOnce(function () {
      return sdk as WorkOS;
    });
    const authKit = new AuthKit(
      { lib: { onWebhookEvent: "onWebhookEvent" } } as unknown as ComponentApi,
      {
        clientId: "client_test",
        apiKey: "sk_test",
        webhookSecret: "whsec_test",
        actionSecret: "action_test",
        authFunctions: {
          authKitAction: "authKitAction",
        } as unknown as AuthFunctions,
      }
    );
    const http = httpRouter();
    authKit.registerRoutes(http);
    const [handler] = http.lookup(path, "POST")!;
    const runMutation = vi.fn().mockResolvedValue({});
    const response = await (
      handler as unknown as {
        _handler: (ctx: unknown, request: Request) => Promise<Response>;
      }
    )._handler(
      { runMutation },
      new Request(`https://example.com${path}`, {
        method: "POST",
        headers: { "workos-signature": "sig" },
        body: "{}",
      })
    );
    expect(response.status).toBe(200);
    return runMutation.mock.calls[0][1];
  };

  test("passes ISO strings to the webhook mutation", async () => {
    const args = await post("/workos/webhook", {
      webhooks: {
        constructEvent: async () => ({
          id: "event_1",
          event: "user.created",
          createdAt: new Date(iso),
          context: undefined,
          data: { id: "user_1", createdAt: new Date(iso), lastSignInAt: null },
        }),
      },
    });
    expect(args.event).toEqual({
      id: "event_1",
      event: "user.created",
      createdAt: iso,
      data: { id: "user_1", createdAt: iso, lastSignInAt: null },
    });
  });

  test("passes ISO strings to the action mutation", async () => {
    const args = await post("/workos/action", {
      actions: {
        constructAction: async () => ({
          object: "authentication_action_context",
          user: { id: "user_1", createdAt: new Date(iso) },
        }),
        signResponse: async () => ({}),
      },
    });
    expect(args.action).toEqual({
      object: "authentication_action_context",
      user: { id: "user_1", createdAt: iso },
    });
  });
});
