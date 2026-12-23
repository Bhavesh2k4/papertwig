// Pages of the customer docs (apps/docs, docs.papertwig.com) that the dashboard links to.
// Always the production docs: they describe the product, not one environment. No Zod, so
// client components may import it. apps/docs/src/links.test.ts checks each page exists.

export const DOCS_URL = "https://docs.papertwig.com";

export const DOCS_LINKS = {
  embed: `${DOCS_URL}/forms/embed/`,
  verifyWebhooks: `${DOCS_URL}/webhooks/verify/`,
  aiApps: `${DOCS_URL}/ai-apps/`,
} as const;
