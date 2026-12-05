# @papertwig/email

Email content and sending. Plain HTML and text for now (no react-email yet, owner
2026-12-05).

- `magicLinkEmail(url)`: the sign-in email.
- `sendEmail(apiKey, message, idempotencyKey)`: sends through Resend and returns a typed
  result; 4xx other than 429 is `permanent`. Called only from the jobs Worker.
