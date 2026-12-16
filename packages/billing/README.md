# @papertwig/billing

The payment provider's adapter (Dodo Payments) and the work that keeps our subscriptions in
step with it: incoming webhooks and the regular check against the provider. The app Worker
uses it for checkout, switching plans and webhooks; the jobs Worker for the check (Phase 6
slice 5). Rules: `docs/ARCHITECTURE.md`, Billing.
