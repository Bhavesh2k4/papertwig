# @papertwig/core

Pure domain logic: schemas, rules, positions, plans, billing interface. Imports no other internal package and no framework.

- `SignInInput`, `signInErrorMessage`: the sign-in form's input and error texts.
- `OutboxTopic`, `OutboxMessage`, `MagicLinkPayload`, `PermanentError`, `MAX_ATTEMPTS`:
  outbox message shapes and rules.
- `importSealKey`, `seal`, `unseal`: AES-256-GCM for outbox payloads, bound to the row id.
