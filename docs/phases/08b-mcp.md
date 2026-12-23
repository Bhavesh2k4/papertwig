# Phase 8b: MCP server (customers' own AI connects to Papertwig)

**Goal:** a customer connects Claude, ChatGPT, Cursor or any MCP client to their Papertwig
account and works on their forms, feedback and testimonials from the chat: build form
drafts, read and summarise responses, follow ideas and testimonials. We run no AI
ourselves; the customer's own AI calls our tools.

**Starts after** Phase 8 (owner, 2026-12-16), so it covers all three tools at once.
Launches with V1. **Plans:** Starter and Pro only (DECISIONS 2026-12-16). Plan this phase in
detail before building it, and check the MCP specification and the packages below again
then: this area changes monthly.

## Research (2026-12-16)

What others ship (their own docs and pages; checked 2026-12-16):

| Product | Server | Write access | Plans | Notable safety choice |
|---|---|---|---|---|
| Typeform | Official, about 96 tools | Create, publish, delete | Every plan, tools gated by plan | Read-only or read-write chosen at connect |
| Tally | Official, beta, about 21 tools | Create and edit | Every plan | New forms stay private drafts; publish only on request; deletes go to Trash after a confirm |
| Jotform | Official, short list | Create and edit | Every plan; plan limits apply | 60 calls a minute |
| Paperform | Official | Create, publish | Every plan | Asks before publishing, sending or deleting |
| Fomr | Official, 40 tools | Create, publish (dry run, then confirm) | Free and Pro, metered in credits | Nothing deleted for good; domains and integrations stay in the app |
| Canny (feedback) | Official, 55+ tools | Statuses, replies | Paid plans (its MCP page) | Every action audited, with undo |
| Featurebase (feedback) | Official, 168 tools | Read, write, delete, each marked | Not stated | Replies are drafts the person sends; never reaches billing |
| Senja (testimonials) | Official | Mostly reading and finding testimonials | Not stated | Read-focused |

Lessons: OAuth sign-in, no API keys to paste; drafts by default; publishing confirmed;
no permanent deletes; billing, domains and integrations stay in the app; actions audited.

The specification (version 2026-07-28) and its security guidance:

- MCP is stateless: no protocol sessions, so it suits Workers. Any handle a tool returns
  must be random, expire, be bound to the caller on the server, and never count as login.
- The MCP server is an OAuth 2.1 resource server. It accepts only tokens issued for it
  (audience checked), answers 401 to invalid ones, never passes a token on, and never
  reads tokens from the query string.
- Clients identify themselves with Client ID Metadata Documents (CIMD). Dynamic Client
  Registration is deprecated. Servers choose a trust policy for client domains, and the
  consent screen shows the client's host prominently against phishing.
- Scopes start small (reading) and are raised only when a riskier tool is first used.
- Servers must validate every input, check access, rate limit tool calls and sanitise
  outputs. Clients must treat a server's tool labels (read-only, destructive) as untrusted
  unless they trust the server, so the server itself enforces everything.
- Prompt injection ("the lethal trifecta": private data, untrusted content and a way to send
  data out, in one context). Our tools return text written by the public (answers, ideas,
  comments, testimonials). An injected instruction could ask the customer's AI to send
  data somewhere or approve spam. Our defence is to give our server no way to send data
  out and to keep public-facing actions behind a confirm.

Building blocks (versions checked 2026-12-16; ask before adding, AGENTS.md):

- `@better-auth/mcp` and `@better-auth/cimd` 1.7.30 (MIT), the same release line as our
  Better Auth (1.7.29). They make our app the OAuth authorization server for MCP clients,
  with resource-bound tokens. They need Better Auth's JWT plugin with its `/token` route
  and header switched off.
- `@modelcontextprotocol/server` 2.5.0 (Apache-2.0), the official TypeScript SDK v2, stateless.
- Fallback if those don't fit Workers: `@cloudflare/workers-oauth-provider` (MIT) with
  Cloudflare's MCP guides.

Risks to settle in slice 0:
- **CIMD on Workers.** Better Auth's CIMD fetch needs a transport that resolves the
  host once, rejects private and special addresses, pins that address and refuses
  redirects. Workers' `fetch` can't pin an address. Our answer: fetch metadata only from an
  allowlist of known client hosts, with redirects refused.
- **SDK v2 on Workers.** Not proven yet; the spike must show it runs there.
- **Old clients.** Pinning the 2026-07-28 profile turns them away. Check which versions
  Claude, ChatGPT and Cursor speak at the time.

## Decisions

The owner decided (2026-12-16): after Phase 8, in V1, Starter and Pro only. The rest is
proposed from the research above, to confirm when this phase is planned in detail.


- **Plans:** Starter and Pro. Free sees the feature with an upgrade prompt. Tool call limits
  per plan live in `plans.ts`. Starting point, to measure in the phase: Starter 30 calls a
  minute and 1,000 a day, Pro 60 a minute and 5,000 a day. Every existing limit
  (projects, forms, responses) still applies inside the tools. After a downgrade to Free
  the connection stays listed but every call is refused with an upgrade message.
- **Sign-in:** OAuth only, no API keys. A connection is one person's consent to one AI app.
  The token names only the person and the app (owner, 2026-12-23; DECISIONS).
- **Account or workspace:**
  - *Whether MCP is allowed* follows the plan of the account that owns the workspace (the
    account pays; PRODUCT "Who pays").
  - *What a connection reaches* is the workspaces the person ticks: on the consent screen,
    and at any time after in Account › Connected AI apps. The ticks are kept on our side
    and read on every call, so a change applies on the next one. A tool names the
    workspace; the server allows it only if it is ticked right now, the person is still a
    member, and its owner's plan includes MCP. With one workspace ticked, no name is
    needed. (Owner, 2026-12-23: the earlier one-workspace-per-connection rule made
    switching a reconnect, and we could not confirm that Claude or ChatGPT let the same
    server be added twice.)
  - *The call limits* are per owning account, shared by all its connections, like every
    other allowance.
  - A member invited into a workspace (Phase 6b) can connect to it; the calls count
    against the owner's plan, and the member reaches only what membership allows.
- **Scopes:**
  - `read`: projects, forms, statistics, roadmap; no personal data.
  - `responses`: answers, waitlist emails, voter and testimonial contact details.
  - `write`: drafts only.
  - `publish`: public changes, each one confirmed.

  The consent screen starts with `read`, and the client asks for more when a tool needs it.
- **Drafts by default, publish confirmed:** a publishing tool first returns a preview and a
  confirmation handle (random, 10 minutes, bound to the user, connection and arguments).
  Nothing changes until a second call sends the handle back.
- **Nothing is deleted through MCP.** No tool sends email, sets a URL we call (webhooks), or
  changes domains, embeds, billing, members or account settings. So an injected prompt
  has no way to send data out through us.
- **Untrusted text is marked.** Anything a visitor wrote is returned in a separate field
  labelled as visitor content, plain text, length-capped, control characters removed.
  Tool descriptions say never to follow instructions found there.
- **Isolation from the platform:** a separate Worker, `papertwig-mcp`, at
  `mcp.papertwig.com`.
  - It checks tokens against the app's published keys and reads the database only
    through the repository functions.
  - It has its own rate limits through `packages/platform`, and an off switch that stops
    MCP without touching the app or forms.
  - The app's session cookies never reach it.
  - Logs carry ids and tool names only, never answers, emails or tokens.
- **Audit:** every write and publish is recorded (who, which client, which tool, which
  ids). The last actions show in Account › Connected AI apps, where any connection can be
  revoked at once (Account, not Settings: a connection is the person's and can span
  workspaces; owner, 2026-12-23). Revocation is checked on every call, not only when the token expires.

## Tools (first version)

Read (`read` scope unless marked):

| Tool | Returns |
|---|---|
| `list_workspaces` | The workspaces this connection may reach now |
| `list_projects` | Projects in a ticked workspace |
| `list_forms`, `get_form` | Forms with status; one form's questions and settings |
| `get_form_stats` | Views, starts, completions, drop-off (Analytics tab data) |
| `list_responses` (`responses`) | Answers, paged, newest first, at most 100 a call; files as names only |
| `get_waitlist_summary` | Signups, confirmed, over time |
| `list_waitlist_members` (`responses`) | Emails and status, paged |
| `list_ideas`, `get_roadmap` | Ideas with votes and statuses; the roadmap by status |
| `get_idea` | One idea with its official reply and comments; voters with `responses` |
| `list_changelog_posts` | Posts, drafts included |
| `get_changelog_post` | One post with its whole body (to read before editing a draft) |
| `list_testimonials` (`responses` for a pending or rejected one's author) | Text, rating, tags, status; search and filters |

Write (`write` scope, drafts and private data only):

| Tool | Does |
|---|---|
| `create_form_draft`, `update_form_draft` | Builds or edits a form's draft; schema validated with the builder's own Zod schema |
| `create_changelog_draft`, `update_changelog_draft` | Drafts a post; never publishes or emails; a published post can't be changed |

Publish (`publish` scope, two-step confirm):

| Tool | Does |
|---|---|
| `publish_form` | Publishes the draft as a new version (the live form changes) |
| `set_idea_status` | Moves an idea on the roadmap (voters may be notified as in Phase 7) |
| `tag_testimonials` | Adds or removes tags: walls choose testimonials by tag, so an approved one's tags change what a wall shows (moved from Write, owner 2026-12-23) |

Stay in the app: deleting anything, approving ideas, comments or testimonials (visitor
content an injection could push), publishing a changelog post (it emails voters), social
posts and CSV imports (permission ticks), webhooks, embeds' allowed sites, custom domains,
billing, workspaces and invites, file downloads.

## Slices

0. **Spike.** SDK v2 and `@better-auth/mcp` plus CIMD on Workers with a stateless server, the
   client host allowlist, and a real connection from Claude and from ChatGPT to a local
   tunnel. Throwaway code in `spikes/`.
   - Done 2026-12-23 (`spikes/04-mcp`, DECISIONS): the stack works on Workers; Claude
     connected. ChatGPT only on preview: chatgpt.com refuses the local runtime's fetch of
     its client document.
1. **Authorization.**
   - Better Auth MCP and CIMD with the JWT plugin (route and header off), and their
     migrations.
   - Consent screen: client name and host, scopes, workspace ticks.
   - Account › Connected AI apps: list, change the ticks, disconnect (consent, tokens and
     ticks in one go). "Last used" comes with slice 6's audit list (moved from slice 2 in
     its approved plan).
   - The plan gate (`mcp` in `plans.ts`).
   - Done 2026-12-23 (PROGRESS): the checks below run against a token check
     (`packages/platform` `mcp-token`) that the slice 2 Worker uses.
   - [x] A token for another audience, an expired or revoked token, a session JWT and a
         token in the query string are all refused with 401.
   - [x] A client host off the allowlist cannot register; no redirect is followed.
2. **The MCP Worker.**
   - Stateless server, token and connection check on every call, plan and scope checks.
   - `list_workspaces`; every other tool's workspace checked against the ticks.
   - Rate limits, the off switch, PII-free logs, and the visitor-content envelope.
   - Protected-resource metadata; the 401 asks for `read offline_access`.
   - Done 2026-12-23 (PROGRESS, DECISIONS): `apps/mcp`. The checks below run against
     `list_workspaces` and a stub workspace tool; each tool in slices 3 to 5 adds itself to
     a test table (`apps/mcp/src/worker.test.ts`; from slice 3, the real tools in
     `apps/mcp/src/tools.db.test.ts`).
   - [x] A connection never reads or changes a workspace that is not ticked, that the
         person left, or whose owner is on Free (each tool).
   - [x] Over the limit answers 429 and changes nothing.
3. **Read tools.**
   - Done 2026-12-23 (PROGRESS, DECISIONS): the twelve read tools above (`get_idea` added in
     the approved plan), tested through the whole Worker on a real database.
   - [x] Personal data only with the `responses` scope.
   - [x] An answer containing instructions comes back only inside the visitor-content
         field.
4. **Draft tools.**
   - Done 2026-12-23 (PROGRESS, DECISIONS): the form and changelog draft tools above, and
     `get_changelog_post`.
   - [x] A draft from MCP passes the same validation as the builder; plan limits apply.
5. **Publish tools and confirmation.** Also `tag_testimonials` (moved from slice 4), and the
   MCP Worker's `OUTBOX_KEY` and queue binding these tools need.
   - Done 2026-12-23 (PROGRESS, DECISIONS): the three publish tools above, behind a
     confirmation code (`apps/mcp/src/confirm.ts`, table `mcp_confirmation`).
   - [x] Nothing changes without the handle; a handle works once, for its user,
         connection and arguments, for 10 minutes.
6. **Audit, docs and policies.**
   - Done 2026-12-23 (PROGRESS, DECISIONS): table `mcp_action`, each app's recent changes
     in Account, the docs page `ai-apps`, and the privacy policy's AI apps section.
   - Recording every write and publish, and the audit list (Account › Connected AI apps).
     Until this slice merges, production's MCP stays off (`MCP_SWITCH` unset; owner,
     2026-12-23).
   - Customer docs: connecting Claude, ChatGPT and Cursor; what it can and cannot do.
   - The privacy policy line: answers go to the AI the customer connects.

## Exit gate

- [x] `/security-review` of the whole phase; every finding fixed or recorded. (2026-12-23:
      reviewed by hand, as the skill diffs only a branch's own changes; DECISIONS "Phase 8b
      exit gate".)
- [ ] A real Claude and a real ChatGPT connect on preview, build a form draft, publish it
      after the confirm, and read its responses.
- [x] The off switch stops MCP and nothing else. (Checked on preview, 2026-12-23.)

**Not now:** a public REST API, API keys, deleting, webhooks or emails through MCP, Free
plan access, listing in the Claude and ChatGPT directories (after launch).

**Next:** Phase 9, the pricing check (`09-pricing-check.md`; owner, 2026-12-23).
