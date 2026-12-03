# Launch Kit: start here

This kit turns an AI coding tool into a planned, reviewed build. You never ask it to "build the app". You ask it to plan one small slice, you approve, it builds, you check, you commit.

The product is **Papertwig**. The app domain is `papertwig.com` and the pages domain is `papertwig.link` (bought 2026-12-03). The app domain is where people sign in. The pages domain serves customer pages and must be a different domain.

## What is in the folder

| File | Purpose | Who edits it |
|---|---|---|
| `AGENTS.md` | Rules the AI reads every session (`CLAUDE.md` points to it) | You, rarely |
| `docs/PRODUCT.md` | What to build, what not to build, plan limits | You |
| `docs/ARCHITECTURE.md` | Stack, structure, data model, security | You and the AI, with approval |
| `docs/DESIGN.md` | Design tokens, layouts, calm-design rules | You |
| `docs/REUSE.md` | Open-source code to use instead of writing your own | AI, with approval |
| `docs/phases/*.md` | The plan, one phase per file | You |
| `assets/` | The three bird sketches (see `assets/README.md`) | You |
| `docs/PROGRESS.md` | The AI's memory between sessions | AI |
| `docs/DECISIONS.md` | Why things were decided | AI |

## Do these yourself (the AI should not)

- [ ] Talk to 20 founders. Get 10 written commitments. Do not charge yet.
- [ ] The name is Papertwig. Check the name and trademark yourself, then buy **two** domains: one for your app, a different one for customer pages and short links.
- [ ] Apply to two payment processors (Dodo plus one more). Ask whether waitlist tools and user-generated pages are accepted. Approval can take a while, so start now.
- [ ] Do not sell pre-orders through Dodo. Its acceptance policy restricts pre-launch offerings with no immediate usable value. Ask for written permission first.
- [ ] Create accounts: GitHub, Cloudflare, a Postgres host (Supabase or Neon), Resend, Google OAuth, Dodo test mode.
- [ ] Enter secrets yourself. Never paste live keys into a chat.

## Setup

1. Create an empty folder, copy this kit into it, run `git init`, and commit.
2. Install Node 24.22 or later (the `cf` CLI needs it), pnpm and Docker.
3. Open the folder in your AI coding tool.
4. Paste the master prompt below.

---

## Master prompt (paste once, at the very start)

```text
You are the principal engineer and design lead for Papertwig, a micro-SaaS suite
for founders and creators. Each tool is named after a bird (see docs/PRODUCT.md):
Magpie Forms first (a waitlist is one of its templates), then Owl Board (ideas,
roadmap, changelog tab), then Parrot Wall for testimonials. One login, one database,
one embed script.
I am a solo founder in India building this with AI assistance. I will approve
plans and test results; you design and write the code.

Read these files completely before replying, in this order:
AGENTS.md, docs/PRODUCT.md, docs/ARCHITECTURE.md, docs/DESIGN.md,
docs/REUSE.md, docs/PROGRESS.md, docs/DECISIONS.md, docs/phases/00-spike.md.
Skim the other phase files so you know what is coming.

Do not write or generate any code yet. Do not install anything yet.

Reply with:
1. The product and architecture in your own words, in at most 15 lines.
2. Contradictions, gaps or risky assumptions you found in the docs. Be blunt.
3. Version check: for each core package in ARCHITECTURE.md, run `npm view` if you
   can run commands, and report anything newer, deprecated or incompatible.
   Read the current official docs for vinext, the Cloudflare config format,
   shadcn/ui and Better Auth. Your training data is older than these tools.
4. Questions that block Phase 0, at most five, each with your recommended answer.
5. A plan for Phase 0: ordered slices, files you will create, commands you will
   run, what I must do by hand, how we verify each slice, and the fallback if a
   slice fails.

Then stop and wait for my approval.

How we work from now on: one slice at a time; plan, approve, build, verify,
review, commit. Never start the next slice or phase without my approval. If
something in the docs is wrong, say so and propose an edit instead of silently
doing something else.
```

---

## The loop (repeat for every slice)

Start a **new chat for each slice**. Long chats drift. The docs carry the memory.

### 1. Plan

```text
Read AGENTS.md, docs/PROGRESS.md and docs/phases/<PHASE>.md.
We are doing slice <N>: <name>.
Plan only. List: files to add or change, database changes, libraries to reuse
(check docs/REUSE.md first), tests you will write, edge cases, security risks,
and what is out of scope. Keep it under 60 lines. Wait for my approval.
Env and secrets: each Worker reads local values from secrets/<worker>/
(app, pages, jobs; scripts for migrations and seed). Each folder has .env.example
(committed, variable names only, no values) and .env (git-ignored, real local values).
Never put a value in .env.example, never use a .dev.vars file or a VITE_ prefix.
Production secrets go on the Worker with cf, never in a file. List every new
variable, which Worker needs it and which file it goes in.
```

Read the plan. Push back if it adds features, new dependencies or abstractions you did not ask for.

### 2. Build

```text
Approved. Build exactly this plan.
Write tests for domain logic and tenant isolation first. Keep the diff small.
If you must deviate from the plan, stop and tell me why before continuing.
```

### 3. Verify

```text
Run format check, lint, typecheck, tests and build. Show the real output.
Start the app and walk through each acceptance criterion in the phase file.
For UI work, take screenshots at 390px and 1440px and compare with docs/DESIGN.md.
List each criterion as PASS, FAIL or NOT TESTED, with evidence.
```

Then click through it yourself. "Tests pass" is not the same as "it works".

### 4. Review (new chat, so the reviewer did not write the code)

```text
You are reviewing code you did not write. Read AGENTS.md, the slice in
docs/phases/<PHASE>.md, and the uncommitted diff.
Look for: missing workspace scoping, missing input validation, non-idempotent
webhook or queue handlers, secrets or personal data in logs, unsafe user
content, unnecessary dependencies, copied code with an incompatible licence,
and acceptance criteria that are not really met.
Report findings by severity with file and line. Do not change code.
```

### 5. Fix, then close

```text
Fix the findings marked high and medium. Re-run all checks.
Update docs/PROGRESS.md (done, next, open issues) and docs/DECISIONS.md.
Propose a commit message. Do not push or deploy without asking me.
```

---

## Rescue prompts

**It failed twice on the same bug.** Revert to the last commit first.

```text
Stop patching. Reproduce the bug with a failing test. List three possible root
causes with evidence for each. Check the official docs for the library involved.
Propose one fix and wait.
```

**The code is drifting.**

```text
Compare the codebase with AGENTS.md and docs/ARCHITECTURE.md. List every
violation, duplicated logic, unused dependency and oversized file. Propose a
cleanup in small slices. Change nothing yet.
```

**The design feels busy.**

```text
Audit this page against the calm checklist in docs/DESIGN.md. Screenshot it at
390px and 1440px. Tell me what to remove before suggesting anything to add.
```

**Before any launch.**

```text
Act as a hostile user. Try to read or change another workspace's data, forge
webhooks, spam submissions, game referrals, inject script through any text
field or markdown, make our webhooks call internal addresses, and open a CSV
export that runs a spreadsheet formula. Only test our local or preview
environment. Report what worked and how to fix it.
```

## Habits that keep vibe coding under control

- Commit before every slice. Reverting is cheaper than debugging a bad rewrite.
- A slice should be reviewable in one sitting. Split anything bigger.
- Ask "what existing library or block does this?" before any new component.
- Never accept a disabled test, an `any` type or a "temporary" security bypass.
- Respect the gates: 20 paying users before Phase 8.
