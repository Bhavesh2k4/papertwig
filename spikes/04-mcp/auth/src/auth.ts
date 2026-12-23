import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins/jwt";
import type { Pool } from "pg";
import { allowlistedFetch, clientHostAllowlist, isAllowedMetadataUrl } from "./cimd-fetch.ts";

export type SpikeConfig = {
  /** Public origin of this Worker (the tunnel's https URL, or http://localhost:5181). */
  authUrl: string;
  /** Public origin of the MCP Worker; the resource is `${mcpUrl}/mcp`. */
  mcpUrl: string;
  secret: string;
  /** "1" turns on Dynamic Client Registration, to test clients that lack CIMD. */
  allowDcr: boolean;
};

export const SCOPES = ["read", "responses", "write", "publish", "offline_access"] as const;

// Fake workspaces. The real app reads memberships through a repository function.
export const MEMBERSHIPS: Record<string, readonly { id: string; name: string }[]> = {
  "alice@spike.test": [
    { id: "ws_alpha", name: "Alpha Studio" },
    { id: "ws_beta", name: "Beta Labs" },
  ],
  "bob@spike.test": [{ id: "ws_bob", name: "Bob's Bakery" }],
};

export function isMember(email: string, workspaceId: unknown): workspaceId is string {
  return (
    typeof workspaceId === "string" && (MEMBERSHIPS[email] ?? []).some((w) => w.id === workspaceId)
  );
}

export function createAuth(pool: Pool, config: SpikeConfig) {
  const allowed = clientHostAllowlist([new URL(config.authUrl).hostname]);
  const secure = config.authUrl.startsWith("https://");
  return betterAuth({
    appName: "Papertwig spike",
    baseURL: config.authUrl,
    secret: config.secret,
    trustedOrigins: [config.authUrl],
    database: pool,
    telemetry: { enabled: false },
    emailAndPassword: { enabled: true },
    // The JWT plugin's /token route would hand the browser a session JWT signed with
    // the access tokens' key (Better Auth MCP docs): off, with its header.
    disabledPaths: ["/token"],
    session: {
      additionalFields: {
        // The workspace picked on the post-login page for the current authorization.
        mcpWorkspaceId: { type: "string", required: false, input: false },
      },
    },
    advanced: { useSecureCookies: secure },
    plugins: [
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/sign-in",
        consentPage: "/consent",
        resource: `${config.mcpUrl}/mcp`,
        scopes: [...SCOPES],
        // Short, so a spike run exercises refresh and expiry.
        accessTokenExpiresIn: 120,
        // Strict refresh-token rotation (the MCP docs advise 0 unless clients need it).
        refreshTokenReuseInterval: 0,
        ...(config.allowDcr
          ? {
              allowDynamicClientRegistration: true,
              allowUnauthenticatedClientRegistration: true,
              clientRegistrationDefaultApplicationType: "infer" as const,
            }
          : {}),
        postLogin: {
          page: "/workspace",
          // Ask on every new authorization; on the way back, only if the pick is invalid.
          shouldRedirect: ({ user, session, isContinuation }) =>
            !(isContinuation && isMember(user.email, session.mcpWorkspaceId)),
          consentReferenceId: ({ user, session }) => {
            if (!isMember(user.email, session.mcpWorkspaceId)) {
              throw new APIError("BAD_REQUEST", { message: "No workspace chosen" });
            }
            return session.mcpWorkspaceId;
          },
        },
        // The workspace comes from the consent, never from a tool's input.
        customAccessTokenClaims: ({ referenceId }) =>
          referenceId ? { workspace_id: referenceId } : {},
      }),
      cimd({
        fetchClientMetadataResource: allowlistedFetch(allowed),
        metadataProfile: "mcp-2026-07-28",
        isMetadataDocumentUrlAllowed: (url) => {
          const ok = isAllowedMetadataUrl(url, allowed);
          if (!ok) console.log(JSON.stringify({ event: "cimd.refused_client_id", url }));
          return ok;
        },
        onClientCreated: ({ client }) => {
          console.log(JSON.stringify({ event: "cimd.client_created", clientId: client.clientId }));
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
