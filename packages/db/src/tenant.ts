// The tenant guard's type half. A WorkspaceId is a workspace id the caller is allowed to
// act for: only workspace.ts makes one, from the signed-in user's membership. Tenant
// repository functions take it first, so an id read from a form field, URL or request
// body (a plain string) does not type-check as a workspace. tenant.test.ts checks that
// nothing else casts to it and that every tenant repository takes it first.

declare const brand: unique symbol;

export type WorkspaceId = string & { readonly [brand]: "WorkspaceId" };
