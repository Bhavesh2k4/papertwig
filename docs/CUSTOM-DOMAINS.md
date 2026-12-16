# Custom domains, explained

How a customer's own address (such as `waitlist.priyabakes.com`) ends up showing their
Papertwig form, why each piece is there, and why preview has its own domain,
`papertwigstg.page`. Written for the owner, from the basics up. The short technical
version is in `ARCHITECTURE.md` (Custom domains, Environments) and the setup steps are in
`COMMANDS.md`. When this behaviour changes, change this file in the same pull request.
Written 2026-12-16.

## In one paragraph

Every project already has a free address on our pages domain, `project.papertwig.link`.
On Starter and Pro a customer can also use a subdomain they own, such as
`waitlist.priyabakes.com`. They add two DNS records at their DNS provider. One proves the
name is theirs. The other points it at us. Cloudflare (the "Cloudflare for SaaS" product)
then sends visitors of that address to our pages Worker and gives it an HTTPS
certificate. The pages Worker looks up which project owns the address and shows that
project's forms. Nothing on the customer's own website changes.

## The basics

**Domain.** A name you rent from a registrar (name.com, Namecheap and so on) for a year at a
time, such as `papertwig.link` or `priyabakes.com`. Whoever rents it decides what its names
point to.

**Subdomain.** A name under a domain: `waitlist.priyabakes.com` is under
`priyabakes.com`, and `priya.papertwig.link` is under `papertwig.link`. The owner of the
domain can make as many as they like, for free. The domain itself, with nothing in front
(`priyabakes.com`), is called the apex.

**DNS.** The internet's phone book. A browser asks "where is `waitlist.priyabakes.com`?"
and DNS answers. The answers are records the domain's owner sets:

| Record | Says | Example |
|---|---|---|
| `A` / `AAAA` | This name is at this IP address (IPv4 / IPv6) | `fallback.papertwig.link` → `100::` |
| `CNAME` | This name is another name; ask about that one instead | `waitlist.priyabakes.com` → `customers.papertwig.link` |
| `TXT` | A note anyone can read, used to prove control | `_papertwig.waitlist.priyabakes.com` = `papertwig-verify=…` |

A `CNAME` is like mail forwarding: "for this name, look up that other name". It is why a
customer never needs our IP addresses, which could change. They point at a name we
control.

**Nameservers.** Who answers DNS questions for a domain. We bought `papertwigstg.page`
at name.com, then set its nameservers to Cloudflare. name.com still bills us for the
name, but Cloudflare now answers for it, and we set its records in the Cloudflare
dashboard.

**Zone.** A domain added to Cloudflare, with all its records and settings. Ours are
`papertwig.link` and `papertwigstg.page` (and `papertwig.com` for the app). Settings such as
routes and Custom Hostnames are set per zone.

**Proxied (orange cloud).** A proxied record makes Cloudflare stand in front. Visitors
reach Cloudflare, which then runs our Worker. A grey-cloud record ("DNS only") just hands
out the address. Our records below are all proxied.

**Worker.** Our code running at Cloudflare. Papertwig has three: app (dashboard), pages
(the public forms) and jobs (background work). There is a preview copy and a production
copy of each, such as `papertwig-pages-preview` and `papertwig-pages`.

**Route.** A rule on a zone: "requests whose address matches this pattern go to this
Worker". `*` means "anything here". For example:

- `*--preview.papertwig.link/*` matches `priya--preview.papertwig.link/anything` and goes
  to the preview pages Worker.
- `*/*` matches every hostname and every path that reaches this zone. A zone can have only
  one `*/*`. When several routes match, Cloudflare picks the most specific one, so
  `*--preview.papertwig.link/*` wins over `*/*` for preview addresses.

**Cloudflare for SaaS, custom hostname.** A SaaS (us) lets customers bring their own names.
For each customer name we tell Cloudflare, through its API, "`waitlist.priyabakes.com` is a
custom hostname of our zone". Cloudflare then:

1. gets an HTTPS certificate for that name (it can, because the name's CNAME points at
   us), and
2. treats requests for that name as if they were for our zone, so our zone's routes,
   including `*/*`, apply to them.

A custom hostname belongs to exactly one zone. The same name cannot be on two zones at
once.

**Fallback origin.** Where a zone sends custom hostname traffic by default. Ours is
`fallback.<zone>`, an `AAAA` record to `100::`, a "nowhere" address that Cloudflare
documents for setups where a Worker answers every request. Nothing is ever served from it:
the `*/*` route catches the request first. It must exist because Cloudflare for SaaS needs a
fallback origin to be switched on.

## The example: Priya's bakery

Priya (made up) owns `priyabakes.com`. Her website is wherever she built it; we never touch
it. She has a Papertwig project, `priya`, with a waitlist.

The three names involved:

| Name | Whose | What it is |
|---|---|---|
| `priya.papertwig.link` | Ours (a subdomain of our zone) | Her project's free address; works from day one |
| `waitlist.priyabakes.com` | Hers (a subdomain of her domain) | The custom domain she wants visitors to see |
| `customers.papertwig.link` | Ours | The one shared "door" every customer points at; it is not hers and not a page |

**What she does** (Project settings › Custom domain):

1. She types `waitlist.priyabakes.com` and saves. We show her two records to add at her
   DNS provider:
   - `TXT` `_papertwig.waitlist.priyabakes.com` = `papertwig-verify=<her token>`. This proves the
     name is hers. Only someone who controls `priyabakes.com` can add it. Nothing is created
     at Cloudflare before this proof, so nobody can claim a name they don't own.
   - `CNAME` `waitlist` → `customers.papertwig.link`. This points the name at us.
2. She waits, or clicks Check now.

**What we do** (the jobs Worker, every 5 minutes for domains not live yet):

1. Read her `TXT` record through DNS over HTTPS. If the token matches, the name is hers.
2. Ask Cloudflare to add `waitlist.priyabakes.com` as a custom hostname of the
   `papertwig.link` zone. Cloudflare issues the certificate.
3. When Cloudflare says it is live, write `custom-host/waitlist.priyabakes.com` → `priya`
   into the SNAPSHOTS KV store, and mark the domain Active in her settings.

**What a visitor's browser does** when they open `https://waitlist.priyabakes.com`:

```
browser: where is waitlist.priyabakes.com?
DNS:     it's a CNAME for customers.papertwig.link
DNS:     customers.papertwig.link is on Cloudflare (proxied)
         → the browser connects to Cloudflare
Cloudflare: waitlist.priyabakes.com is a custom hostname of the papertwig.link zone
            → certificate for it, then the zone's routes: */* → papertwig-pages
pages Worker: host is waitlist.priyabakes.com
              → KV custom-host/waitlist.priyabakes.com = "priya"
              → shows project priya's forms
```

`priya.papertwig.link` keeps working too. The custom domain is an extra address for the
same pages, not a move.

**Why one shared door.** Every customer's `CNAME` points at the same
`customers.papertwig.link`. We don't create a name per customer, and the customer never
needs to know about our Workers or IP addresses. The door only gets a request to
Cloudflare. Cloudflare then knows the real name the visitor typed and treats it as part of
our zone. The pages Worker uses that name to find the project.

**Turnstile on a custom domain.** Cloudflare Turnstile (the bot check on submit) is set up
for `papertwig.link`. On a custom domain the form loads the check in a small frame from
`priya.papertwig.link/api/challenge` and gets the result back by message. Visitors don't
see a difference.

**When it stops.** If Priya's plan no longer allows the domain (too many domains for the
plan, or the project is locked), the newest domains are paused. The KV entry and the
Cloudflare custom hostname are removed, so the address stops showing her forms, but the
row is kept and Reconnect brings it back. If she removes the domain or deletes the project,
it is removed at Cloudflare too. Starter allows 1 custom domain. Pro allows 5, then extras
at $3 a month or $25 a year each.

Only subdomains work (`waitlist.priyabakes.com`, not `priyabakes.com`). Pointing an apex
at another company needs Cloudflare's Enterprise plan.

## Production and preview

We run two copies of everything: **production** (real customers) and **preview** (where
each merged change is tried first). The app and the forms are on:

| | App (dashboard) | Forms | Customers' domains point at |
|---|---|---|---|
| Production | `papertwig.com` | `priya.papertwig.link` | `customers.papertwig.link` |
| Preview | the preview app's address | `priya--preview.papertwig.link` | `customers.papertwigstg.page` |
| Local | `localhost:5173` | `priya.localhost:5174` | none (no custom domains locally) |

Preview's forms share the `papertwig.link` zone with production. That is fine for our own
addresses: the `--preview` part is a separate, more specific route. The only problem is
customers' domains, as explained below.

The routes, per Worker:

```
Production pages Worker (papertwig-pages)
  └─ on zone papertwig.link:     */*                          ← priya.papertwig.link and every customer domain

Preview pages Worker (papertwig-pages-preview)
  ├─ on zone papertwig.link:     *--preview.papertwig.link/*  ← priya--preview.papertwig.link
  └─ on zone papertwigstg.page:  */*                          ← every preview customer domain
```

It is just routing: each environment's customer domains enter through its own zone, and
that zone's `*/*` sends them to that environment's pages Worker.

## Why preview needed its own domain

A customer domain enters through a zone, and the zone's `*/*` route picks the Worker. So the
question is which zone preview's test domains enter through.

- **Share `papertwig.link` with production?** That zone's one `*/*` goes to production. A
  domain we test on preview would be served by production's Worker, reading production's
  KV. It would show "not found", or worse, a production project. A zone can have only one
  `*/*`, so it can't point to both.
- **A route per test domain, such as `forms.example.com/*` → preview?** Cloudflare only lets
  a hostname-specific route win when the customer's own record is grey-cloud on their
  own Cloudflare account. We can't rely on that, and it would make preview behave
  differently from production. The point of preview is to test the real thing.
- **A subdomain as its own zone, such as `stg.papertwig.link`?** A subdomain can be its own
  zone only on Cloudflare's Enterprise plan.
- **Skip custom domains on preview?** Then the first real test of the whole flow (proof,
  certificate, KV, Turnstile frame, pausing) would be on production with real customers.

So preview got its own domain, `papertwigstg.page`, a separate zone with the same setup as
production's. Its `*/*` goes to the preview pages Worker, its token can only touch that
zone, and production is never involved. Bought at name.com on 2026-12-16, free for a year
with student benefits. **Renew it before it lapses**, or preview custom domains stop
working (production is not affected).

A third environment (for example a "dev" one deployed to Cloudflare) would need the same
again: its own domain and zone, its own `*/*`, its own token. `customHostnamesZone()` in
`packages/platform/src/resources.ts` is the one place that maps an environment to its zone.

## Local development and e2e

There are no custom domains locally: there is no Cloudflare in front, and nobody's DNS
points at your laptop. `CUSTOM_HOSTNAMES_TOKEN` and `CUSTOM_HOSTNAMES_ZONE_ID` stay blank,
so the jobs Worker skips the check, and a domain added locally stays "Waiting for DNS". The
rules, the check and the host lookup are covered by unit and database tests instead.

The local and e2e build has no routes at all. The local runtime turns routes into local
ones, and `*/*` also matches `localhost`. That sent every request straight to the Worker
and past the static files, so pages loaded without their scripts. `pnpm e2e` builds the
pages app with `PAPERTWIG_E2E_BUILD=1`, which leaves the routes out. Real deploys keep them.

## Setting it up (once per environment)

The exact list is in `COMMANDS.md`. In short, on that environment's zone
(`papertwig.link` for production, `papertwigstg.page` for preview):

1. The domain's nameservers point at Cloudflare, in the same account as the Workers.
2. SSL/TLS › Custom Hostnames: enable it.
3. DNS: proxied `AAAA` `fallback` → `100::`. In Custom Hostnames, set the fallback origin
   to `fallback.<zone>`.
4. DNS: proxied `CNAME` `customers` → `fallback.<zone>`. This is the door customers point at.
5. An API token with Zone › SSL and Certificates › Edit on that zone only. Set it as the
   jobs Worker's `CUSTOM_HOSTNAMES_TOKEN`, and the zone's id as `CUSTOM_HOSTNAMES_ZONE_ID`.
6. Deploy. `cf deploy` adds the pages Worker's `*/*` route on that zone.

## Where it lives in the code

- Which zone and door per environment: `packages/platform/src/resources.ts`
  (`customHostnamesZone`, `customDomainTarget`), and the app gets the door as
  `CUSTOM_DOMAIN_TARGET`.
- Routes: `apps/pages/cloudflare.config.ts`.
- Rules (what names are allowed, statuses, limits): `packages/core/src/custom-domain.ts`.
- Storage and the check loop: `packages/db/src/custom-domain.ts`,
  `custom-domain-rules.ts` and `custom-domain-check.ts`. Cloudflare calls happen in the jobs Worker.
- The settings screen: `apps/app/app/dashboard/(app)/projects/[slug]/settings/custom-domain.tsx`.
