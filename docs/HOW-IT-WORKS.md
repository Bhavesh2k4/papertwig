# How the app works

What a person sees and gets when they use Papertwig today, so the owner can check it by
hand (Phase 12's checks). It describes behaviour, not code. When behaviour changes, change
this file in the same pull request. Written 2026-12-16, after PR #56.

Hosts: the app (`papertwig.com/dashboard`, sign-in) and the pages host, where each project
has `project.papertwig.link` for its live forms. Locally: app `localhost:5173`, pages
`project.localhost:5174`. Sign-in cookies never reach the pages host.

## Emails

Every email is sent by the jobs Worker through Resend, from the outbox, so a retry never
sends twice.

| Email | Subject | Sent when | To | Plans |
|---|---|---|---|---|
| Sign-in link | Sign in to Papertwig | Someone asks for a link on the sign-in page | That address | Every |
| Waitlist confirmation | Confirm your email for *waitlist name* | Someone joins a waitlist | The person who joined | Every |
| Daily summary | Your daily summary: *n* responses | 08:00 UTC, if the workspace had new responses since the last one | Everyone in the workspace, owner and members (verified addresses) | Every |
| Email on every response | New response to *form name* | Each response, if **Every response** (a waitlist: **Every signup**) is on in the form's Settings › Emails (off at first), up to 100 responses to it in an hour and the plan's responses in the month | The workspace's owners | Starter, Pro |
| Thank-you | The owner's, at first Thanks for your response to *form name* | Each response, if it is on for the form (not waitlists), at most once a day per address and 100 an hour per form; never to a known throwaway address. From "*project or chosen name* via Papertwig"; replies go to the owner or the member they picked | The address typed in the form's Email question | Starter, Pro |
| Code for an email question | *code* is your code for *form name* | A visitor reaches an Email question with **Verify email** on and goes on, or gives **Email you paid with** on a testimonial page (then *form name* is the project's); at most every 30 seconds and five an hour to an address, 1,000 an hour for a form or page. The code works for 10 minutes | The address they typed | Starter, Pro |
| Testimonial invite, and one reminder | Would you leave *project* a testimonial? (the reminder: Reminder: would you leave…) | The owner or a member invites customers under Testimonials › Invites; the reminder 5 days later, if they have not replied. At most 20 a day for a workspace and 30 for all customers together (`INVITE_EMAILS_PER_DAY`); the rest wait. From "*project* via Papertwig"; replies go to the owner. One-click unsubscribe | The customers they typed in | Starter, Pro |
| Responses at 80% or 100% | You’ve used 80% of this month’s responses, or You’ve reached this month’s responses | Once a month each, checked hourly | The workspace's owners | Every |
| Forms closed | Your forms stopped accepting responses | Once, when the account has as many extra responses as its plan takes, checked hourly | The workspace's owners | Every |

The feedback boards' own emails are not in this table yet (Phase 12's docs check).

No plan limits how many emails go out in a month.

## Signing in

1. **Sign-in page:** enter an email, then "Email me a sign-in link". The page changes to
   "Check your inbox" and the sign-in email goes out. "Use a different email" goes back with the
   address filled in.
2. The link in the email works for **10 minutes**, once. Opening it signs you in and
   opens All projects.
3. **Continue with Google** goes to Google and back.
4. An invalid email shows an error under the field and sends nothing. A sixth link
   request within a minute from the same place is turned away.
5. **Production only:** new accounts are accepted only for addresses on the sign-up list
   (`SIGNUP_EMAILS`), until launch.
6. A new account gets a workspace called "My workspace" on **Free**. The account pays, not
   the workspace: a workspace is on Starter or Pro while its owner has an active
   subscription (Phase 6).
7. Signed out, any dashboard address goes to the sign-in page. **Log out** (the menu
   under your name, at the sidebar's foot) signs out and goes to the sign-in page.

## The dashboard

- **Sidebar:** the Papertwig mark (All projects), the hide-sidebar button, the workspace
  menu, Search (⌘K), All projects, the projects, the responses meter (white; orange from 70%
  of the month's limit; red when used up; Upgrade) and your name, whose menu has Account, Log
  out and the policy pages.
- **Workspace menu:** your workspaces, to switch; New workspace; then Invite people, Workspace
  settings, and Plan and usage for the open one (a member sees only its settings).
- **A project's pages** (Overview, Forms, Feedback, Testimonials, Settings) are tabs in the top
  bar.
- **Search (⌘K):** finds a project or a form by name and opens it.
- **Stars:** a star keeps a project at the top of the sidebar.
- Each page's title is in the top bar, with links to the pages above it (a project's Overview
  has the project's name); its main actions are on the right.

## Projects

- **All projects:** one card per project: its address (its own domain once that is active), its
  responses over the last 30 days with their line and the change from the 30 days before, and how
  many things wait for the owner (ideas and testimonials to approve, drafts to publish). The card
  opens the project; its ⋯ menu views the site, copies the address, renames or deletes. A project
  past the plan's limit says it is locked. Free allows **1 project**, Starter 3, Pro
  20; at the limit the page says so, offers Upgrade and refuses another.
- **New project:** opens a card among the others; type a name and, if you like, change the
  address (`pitcher-forms` → `pitcher-forms.papertwig.link`). Escape, ✕ or the Back button puts it away. The address
  cannot be changed later. Bad, reserved or taken addresses show an error and keep what
  was typed.
- **Delete project:** type its name to confirm. It deletes its forms; the address becomes
  free for anyone.
- **Overview:** the last 7, 30 or 90 days, beside the same number of days before: visits,
  responses, completion rate, ideas and testimonials. Click a figure for its chart. Under the
  Responses chart, click **Forms** or **Waitlist** to see that line alone; click again for both.
  Below: the forms compared, what waits for you, and the latest from every tool. Until the first
  counted visit, response, idea or testimonial it shows three first steps instead.
  - **What a response is:** anything sent through a form, waitlist signups included. Spam, and
    responses hidden past the plan's limit, are left out. Ideas, votes and testimonials are
    counted on their own. The sidebar's meter counts the same things, but for the whole account
    and this month, so the two numbers differ.
  - Visits and completion rate are for forms only and up to an hour late, as in Analytics.
- **On the Overview's** top right: **View site** (the pages host; a placeholder until Phase 11) and
  **New waitlist**, which turns into **Waitlist** once the project has one: a draft opens in
  its builder, a live one on its signups. A project has one waitlist; a second is refused.
- **Testimonials:** see Testimonials (Dandelion Testimonials) below. Feedback (Acorn
  Feedback, Phase 7) is not described here yet.

## Forms (Pitcher Forms)

- **Forms page:** the project's forms with All / Live / Drafts and a name filter. A live form's
  row: its address, the last 30 days' responses with their line and change, how many who started
  it finished, and its newest response; pointing at it shows copy and open. The number opens the
  responses, the rest of the row the form. A draft's has **Finish and publish**, which opens the
  builder. The ⋯ menu edits, opens the responses or deletes. Empty: one **New form** button.
- **New form:** opens a row at the top of the list; type a name, and under it is the link it will
  get (`pitcher-forms.papertwig.link/contact-us`; `-2` when taken). **New waitlist** on the Overview opens
  the same row, already named. The link never changes,
  even after a rename. **Create form** opens the builder.
- **Builder tabs:** Build, Logic, Settings, Share, Responses, Analytics (and Waitlist for a
  waitlist).
  - **Build:** an optional welcome page, questions (20 types) and endings; a page's words, pictures
    and their place are changed on the page itself. Design has parts: Theme (ready-made ones, and the
    workspace's own with **Save as theme**), Background (a colour, a gradient or a picture), Text,
    Answers, Buttons, Layout (with the logo, paid) and Motion. Undo and redo are for the open page.
    **Preview** opens the whole form full screen, to fill in; it sends nothing. Changes save by
    themselves; the indicator says "Saved". A save from an older tab is refused, not merged.
  - **Logic:** a map of the form (drag to move, pinch to zoom, reset); pick a question to say where its answers lead (if, else if,
    else, always to a later question or an ending), with "and" or "or" over this answer, earlier ones, variables
    and hidden fields. Answers can add points or run a calculation; variables are
    listed there too. A question nobody can get to is grey, a rule that can never happen says
    why, and an unfinished or broken rule is saved but stops a publish. Deleting a question,
    a variable or a hidden field leaves the rules that use it unfinished.
  - **Settings:** General (name, layout, progress bar, navigation, privacy notice
    link, loading screen with your own logo on paid plans,
    Anonymous: no question may ask who someone is, and each page's title and text when the
    layout is Pages), Emails (to the team and to visitors, with those that always
    go out; on every response and a thank-you are on Starter and
    Pro; the owner writes the thank-you: sender's name, who gets replies, subject and text, with @
    for the form's name or an answer), Access (accept responses, close on a date, limit responses; password, one response per
    person, keeping unfinished answers (paid); embedding on any website or only those listed), Hidden fields
    (type a value, copy the link that carries it) and variables (numbers the answers change), Webhooks (which webhooks
    send this form).
  - **Publish:** checks the draft; problems are listed and stop it. Publishing makes the
    page live at its link and opens Share. Editing after that changes only the draft until you publish
    again; old responses keep the version they answered.
  - **Share:** three sections. Link (copy, open, send with X, LinkedIn, Facebook, WhatsApp or
    Email, and its preview: title, description, share image, favicon), Embed (the code for the form in the page or behind a button, with **How embedding
    works**, which opens the docs in a new tab) and QR code (download as PNG or SVG; ready-made
    designs, shapes, colours, a caption, and a logo in the middle or as the whole code).
- **Deleting a form** takes its page down and deletes its responses and files.

## A visitor filling in a form

- The live page shows the form in its theme with the "Made with Papertwig" badge (shown on
  every plan until billing). Unpublished forms and unknown addresses show "not found".
- One question per step, one page, or sections, as set. Answers can be recalled in later
  labels; hidden fields come from the link (`?name=Ada`). Hidden fields and variables, such as a
  quiz score, are kept with the response.
- **Loading screen**, if on: a sheet of paper with papertwig's name, or the owner's logo, that tears
  open once the form has loaded; in embeds too.
- **Coming back:** on paid plans, answers not sent yet are still there for a week, in the same browser.
- **Keys:** Enter goes on, and a choice's letter (A, B, C) picks it.
- **Email questions:** a likely typo ("gmial.com") gets a "Did you mean" to press. With **Verify email**
  on, the visitor types their email, presses OK and types the 6-digit code we email them; or presses
  **Continue with Google** below OK, which fills in and confirms the email and goes on to the next
  question by itself (a form's last question still waits for Submit). Coming back to the question shows
  the same choice, and a confirmed email needs no new code. A testimonial made from
  their response then says **Verified email** (not for responses from before migration 0068).
- **Submit:** Turnstile checks for bots (invisible for most people). A double click or a
  replay stores one response. A filled honeypot is stored as spam and not counted.
- **Ending:** the thank-you screen chosen by the rules (confetti and share buttons if set).
- **Testimonial permission:** the question's title is the statement (it starts as "You may
  publish what I wrote here as a testimonial, with my name."), with one "I agree" box.
  Ticked reads "Ticked" in the response; left, there is no answer. Optional unless the
  owner makes it required. A ticked response's page offers **Make a testimonial**: the owner
  ticks which answers are the words (several become paragraphs, in the form's order), and picks
  the name and, if there are any, the role and rating (a 5-star
  rating question; without one it has no stars), and
  it waits for approval in Testimonials, once per response.
- **Files and signatures:** stored privately; the owner opens them by links that work for
  5 minutes. Uploads never attached to a response are deleted after 24 hours.
- **Over the month's response limit, on Free and Starter:** the response is kept, locked and
  counted; the visitor still sees success; the owner sees the meter red, how many are locked,
  and is asked to upgrade. They unlock by themselves within minutes of an upgrade, oldest
  first. A new month unlocks none.
- **On Pro:** the owner sees every response as usual, with a warning on each dashboard page and
  a link to write to us for custom pricing. The email on every response stops until next month.
- **Too many extra ones** (Free 5,000 locked, Starter 25,000 locked, Pro 50,000 past the
  month's, over the whole account): every form and waitlist says "This form stopped accepting
  responses." The dashboard shows them as Closed and says why. An upgrade opens them again at
  once; on Pro, the next month does.
- **Closed form** (by date, count or switch): shows the closed message in the form's look.
- **Password:** the page asks for it first.

## Responses

- **Responses tab:** Inbox and Spam, each with its count; search; 25 a page.
- **List** shows people, with one opened beside it: every question, its answer and files, and any
  variables and hidden fields. A row is their email with their name under it. Without an
  email it is their name, else their first answer, and one more answer. On a phone the list and the opened one take turns.
- **Table** has a column per question; **Columns** hides some, in that browser only. Opening a
  row shows the response over the table.
- Tick some, or open one, to move to Spam, restore or delete (the owner only); **CSV** downloads the
  whole Inbox, safe to open in Excel.
- New responses appear in the next daily summary email.

## Waitlist

A waitlist is a form of kind waitlist: an email question first, then any others.

1. A person joins on the waitlist's page. They see the thank-you screen, and the
   confirmation email goes out.
2. **Confirmation link:** works for **7 days**. Opening it in a browser confirms, with no button to press; mail
   scanners that only fetch it confirm nothing. Joining again with the same email sends a
   new link at most every 10 minutes and looks the same as a first join.
3. After confirming, the same link becomes their **status page** for good: their place in
   line, their own referral link (`?ref=`), share buttons and how many they referred.
4. **Referrals** count only when the invited person confirms. **Whoever brings the most friends
   gets in first;** a tie goes to whoever joined first. The owner can switch to plain "First
   come" instead. Self-referral and disposable email domains do not count. Places are
   recalculated within about a minute.
5. **Leaving:** the status page has a leave link; it asks before removing them.
6. **Owner (Waitlist tab):** the list in order, with when each person joined, who invited them
   and how many friends they brought; open one to see whom they invited; find an email; export
   CSV. **Remove** deletes one person for good, and can take the people they invited too (off
   unless ticked; it names them), for someone who invited their own fake addresses. Without it,
   those people keep their places.

## Testimonials (Dandelion Testimonials)

Three tabs: **Testimonials**, **Collect** and **Walls**.

- **Empty:** "No testimonials yet" and **Turn on collection form**; once on, the page's link to copy.
  Off by default; off, `dandelion-feedback.papertwig.link/testimonial` is not found. Owner and members alike.
- **Collect:** the form's switch, its link (copy, open), and what it says and looks like, with the page
  itself beside it. Everything saves by itself. **Words** (a title and an intro), **Ask for** (role or
  company, photo and video link, each on or off; stars, words and a name are always asked), **Thank you**
  (a title and a message, shown after sending), and **Look** (the ready-made form themes, and your own
  logo on paid plans: PNG, JPEG or WebP, up to 1 MB). An empty title goes back to the usual one; an
  empty intro or message shows nothing. Turning the form off deletes nothing.
- **Testimonials:** **Waiting**, **Approved** and **Rejected** with their counts, newest first, 24 a
  page. Two looks: **Cards**, in three columns (two, then one, when narrow), or **List**, a row each
  with long words cut to two lines until pressed. The look is in the address (`?as=list`). Each has
  its photo or initials, name, role, stars, words, date, and "Added by hand", "Imported" or "From a
  form response" when it did not come from the form. A social post has no stars: its handle, the
  platform's mark (none for LinkedIn), **View on X ↗** and the day it was posted.
- **Approving:** each one has **Approve** or **Reject** (whichever it isn't); its ⋯ menu has
  **Edit tags** and **Delete**. Ticking some swaps the strip on top for **Approve**, **Reject**,
  **Add a tag**, **Delete** and **Select all**. Approved and rejected switch either way; nothing
  goes back to Waiting. Delete asks first, removes the words and photo for good, and frees
  a place under the plan's testimonials. Owner and members approve and reject; only the
  owner deletes. Only approved ones can be shown, on a wall.
- **Organising:** a search box (the words, the name and the role; Enter), and **Filter**: the least
  stars and one tag. **×** drops them. The tabs keep them and count only what matches; so does the
  address (`?q=&rating=&tag=`), which can be shared or bookmarked. Tags: type them with commas
  between, or pick from the project's tags (letters, numbers, spaces and hyphens, up to 30
  characters, at most 10, written in lower case). A tag on a testimonial shows only those with it.
  Tags are for the owner and members, never shown on a wall.
- **Add** (the top bar; owner and members), each in a side panel that stays open for the next one:
  **Type it in** (their words, name, rating, optional role, photo and video link) and **From a CSV
  file**. Each needs the tick "I have their permission to publish…" (for a file, from each person in
  it); who ticked it and when is kept. Both wait for approval like the form's.
- **Add › From a social post:** the post's link (X, LinkedIn, Reddit, Bluesky, Threads or Product
  Hunt; the platform shows as it is typed). **A Bluesky or X post is filled in**: its words, name,
  handle and date (and photo, from Bluesky) are shown and can't be changed. X gives only the start of a
  long post, ending in "…". For the others the owner types the words as posted,
  the name, an optional handle and photo, and the date. Both need the tick "I have permission to show
  this post". When the platform doesn't answer, or the author doesn't show it to everyone,
  the post can be typed in instead; one that isn't there can't. The link must be on the platform's own
  site; it is kept without its tracking (`?s=20`). The same post twice in a
  project is refused; two reviews of one product on Product Hunt are two posts. For a LinkedIn post, the
  owner sees LinkedIn's own card and drags a slider until it all fits, or switches it off. No rating. It waits for approval like the rest.
- **Verified:** the mark on a post filled in from Bluesky or X, in the list and on walls, beside the link to
  the original. One typed in never has it. Each is looked at once a day. If it is gone, was changed or
  is now for signed-in people only, it comes off every wall, the owners get an email, and the list shows
  why, with those first under Approved. If it comes back as it was, so does the testimonial. When
  the platform doesn't answer, nothing changes. An edit on X isn't noticed; X's card shows the new words.
- **Invites** (Starter and Pro; owner and members): **Invite customers** takes pasted addresses, in any shape, and
  a message to look over; a tick says they are customers. Each gets an email with a link of their own to
  the testimonial page, and one reminder after 5 days without a reply.
  - **The list** says for each: Waiting to send, Sent, Reminded, Replied, Unsubscribed or Not delivered. One
    that never went out can be removed; one that did stays, so its links work.
  - An address is invited once per project. Up to 200 can wait. None go out while the testimonial page is off.
  - Their link proves the inbox is theirs, so **Email you paid with** is filled in and needs no code.
  - The message can't have links: the email comes from our address.
- **Verified purchase** (Starter and Pro): on Collect the owner presses **Connect**, picks **Stripe** or
  **Dodo Payments**, makes a key there with the three steps shown, and pastes it. One provider a project.
  A key that could change anything is refused. It is checked at once and says what it
  lacks. It is never shown again, only its last four letters. Members see that it is connected.
  - **The customer** then sees **Email you paid with** (optional) on the form. They type the 6-digit code
    emailed to it, or press **Continue with Google**, as for Verify email, before it is taken. An email left unconfirmed must be confirmed
    or cleared. Nobody but the team sees it, and the page never says whether that email has paid.
  - **The list** shows the email, and **Verified purchase**, or **Verified email** with "No payment found" or
    "Refunded or disputed" when there is one to say so. The wall shows only the mark, one of the two. Any payment counts, a guest's too, that wasn't refunded in full.
  - It is looked up within a minute or so. One with a payment is looked at once a day: a refund or dispute
    takes the mark off, and the testimonial stays. When the provider doesn't answer, nothing changes. On Free
    the page stops asking; marks already given stay, still checked.
  - A testimonial made from a form response whose email was proved (Verify email) is looked up too, at the
    next hourly check.
  - When the provider stops accepting the key, the owners get one email and Collect says so; the marks go after 7
    days. **Replace** takes a new key, of either provider. **Disconnect** asks first and takes the marks off; connecting again
    brings them back.
- **A post on X, Threads, Reddit or LinkedIn, on a wall:** the platform's own card, with their photo,
  pictures, likes and links, light or dark by the wall's look (LinkedIn's is always light). It loads from the
  platform when the visitor scrolls near it. Our card, with the words and "View on X", shows until then, and
  stays when the visitor's browser blocks the platform or the post is gone. LinkedIn's card can't tell us
  that, so the link stays below it. A wall loads nothing from a platform it has no post from. Reddit's
  share links (`/s/`) don't say which post they are, so those keep our card, as Bluesky and Product Hunt do.
- **The CSV:** UTF-8 (Excel's "CSV UTF-8"; commas or semicolons), a first row naming the
  columns `name`, `text`, `rating` (1 to 5) and optionally `role`, in any case and order;
  other columns are ignored. Up to 1,000 rows and 2 MB. All or nothing: one bad row and
  nothing is imported, with each problem by its spreadsheet row ("Row 3: …"). No photos
  (each shows initials); nothing in the file is fetched. The same file sent twice from
  one open page is stored once.
- **The form** (a visitor), in its owner's words and theme: rating 1 to 5 stars, the testimonial (up to 2,000 characters),
  name, optional role or company, optional photo (PNG, JPEG or WebP, up to 1 MB), an
  optional video link, the email they paid with where payments are connected, and a box to agree to it being published, which must be ticked. Turnstile and a honeypot as on
  forms. The box names only what is asked for. Then the thank-you. An answer to a question
  switched off while the page was open is not kept.
- **The video:** a YouTube link (`youtube.com/watch`, `youtu.be`, a Short or a live video)
  or a Loom share link; any other site, a playlist or a channel is refused. Only which
  video it is is kept (not a start time or tracking); nothing is uploaded, and Papertwig
  never opens the link. In the list it shows as **Watch on YouTube**, to watch before
  approving.
- **The photo:** its type is decided by its bytes (an SVG named `.png` is refused), and its
  location, camera details and other metadata are removed before it is stored. The owner
  sees it through a five-minute link on the pages host; once approved, a wall shows it
  (public on the pages host while it is on the wall, cached for up to five minutes, so an
  unapproved or deleted one goes within about six).
- **Limits:** every testimonial counts (Free 15, Starter 1,000, Pro 10,000, across the
  owner's workspaces). Past that the form still takes them, up to 1,000 more, kept hidden: the
  page says how many, and they show after an upgrade or as others are deleted. An import must fit whole: past the limit it says how many more fit. A project locked
  after a downgrade shows the page but takes none, by form, hand or import.

- **Walls** (the **Walls** tab; owner and members): a wall shows approved testimonials on a page
  of their own and on the owner's site. The list shows each wall as a small picture, what it shows
  and its views in 30 days. **New wall** asks only for a name, which also makes its address
  (`<project>.papertwig.link/testimonials/<address>`; a second "Home page" gets `home-page-2`), and
  opens the wall showing every approved testimonial. Up to 20 a project, on every plan.
- **A wall's settings** sit beside the wall itself, drawn as visitors get it, for a computer or a
  phone. They save by themselves: the name; **Show** (**All**; **By tag**: any of the chosen tags, at
  least the chosen stars, which leaves out posts and others without stars; **By hand**: up to 100 ticked); **Layout** (below); **Look** (the default or any of the forms' 11 themes). While nothing is chosen under By
  tag or By hand, it says so and the public wall stays as it was. **Embed** has the code to paste and
  the sites that may use it (none listed: any site); **Open** opens the page. Changes show within a
  minute.
- **Layouts:** **Wall**: columns. **Carousel**: one row moved with Previous and Next, never by itself.
  **Rows**: the cards slide slowly in a loop, two rows from 8 testimonials, standing still under 4; they
  stop when pointed at and by a button, and words past 8 lines are cut with "…". **Spotlight**: the newest
  large above the rest. **List**: the person beside their words, no cards. **Single**: the newest that fits.
  In Rows, Spotlight and List a post has our own card, so all line up. An embed has the testimonials alone,
  without the page's name and heading.
- **Address** has its own **Change** button: the old link and code stop working. **Delete wall…** asks
  first. Renaming the project renames it on its walls and board within a minute.
- **Wall views:** each load of a wall's page, hosted or embedded, counts once, toward the
  plan's views a month too. **Open** marks that browser as the owner's, so the
  owner's own visits do not count. Rolled up once an hour, in UTC days; approximate. A
  locked wall counts nothing.
- **A wall's page** (a visitor): each card has the words, stars (not for a post), photo
  or initials, name and role or handle, and a post's platform mark, date and **View on
  X ↗**. A video shows first as a panel with **Play video on YouTube**; YouTube or Loom
  hear nothing of the visit until it is pressed, then their player plays it there, with
  **Watch on YouTube ↗** below. The hosted page tells search engines about the ratings (review markup); the
  embedded one doesn't. A project locked after a downgrade shows "This wall isn't
  available right now."; a wall with nothing to show says "No testimonials to show yet."

## Webhooks (Settings › Webhooks)

- Free allows **1** webhook, Starter 3, Pro 5, across the owner's workspaces. **Add
  webhook:** a public https address; private and local addresses are refused. The signing
  secret shows **once**. After a downgrade the extra ones stay but stop sending (the oldest
  keep going).
- Each new response (from all forms or only the chosen ones) is sent as a signed POST with
  the Standard Webhooks headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`).
- Success is any 2xx within 10 s. Redirects are not followed. Failures retry after 1 min,
  5 min, 30 min, 2 h and 8 h, then show as Failed; **Send again** retries one.
- The log shows the last 50 deliveries; deliveries older than 30 days are deleted.
- ⋯ menu: **New secret** (the old one stops at once), **Delete** (the log goes too).
- **Headers and retries** (folded) ends with **How to check signatures, with code**, which
  opens the docs in a new tab.

## Analytics (Analytics tab)

- **Visits, Started, Finished** for the last 7, 30 or 90 days, each with its change from the
  period before. **Who got how far** has the form's questions in order: how many saw each, and how
  many left there; the ones most people left at are marked. The first question's count includes those
  who opened the form and never started. A question since deleted is listed last.
- Counted from the live page only, not previews. Opening the live page from the
  dashboard marks that browser as the owner's, so the owner's own visits do not count.
- Numbers are rolled up **once an hour**, so new visits show up to an hour later.

## Settings and Account

- **Settings › General:** workspace name; **Export** downloads the workspace's data as
  JSON; **Delete workspace** (type its name) deletes everything and leaves you a new empty
  workspace. A subscription belongs to the person, so it stays: the new workspace has the
  same plan.
- **Settings › Plan and usage:** the plan and this month's use against its limits, then
  Free, Starter and Pro side by side (stacked on a phone) with every limit from the plan
  list. Monthly or Annual (Annual first). The current plan says "Current plan"; plans below
  it are greyed; plans above it have **Upgrade to …** (owner only), which opens Dodo's
  checkout (the person's Dodo customer is made first, once). No Upgrade on Pro. **Manage billing**
  (once the owner has a billing account) opens Dodo's customer portal. Coming back from
  checkout says the plan changes once the payment is confirmed: Dodo's webhook then sets
  the plan, usually within seconds (reload the page to see it). Renewals, plan changes,
  cancellations, refunds and disputes arrive the same way. A failed renewal that Dodo is
  still retrying keeps the plan; once Dodo puts the subscription on hold, or it is cancelled
  or expires, every workspace of the person is on Free. While billing is
  off (no Dodo settings), the page says paid plans aren't on sale and Upgrade is disabled.
  Every other Upgrade (sidebar, Projects, Webhooks) leads here.
- **Account:** photo (from Google, or a drawn avatar), name, and the email you signed in
  with. The same in every workspace.

## Customer docs (docs.papertwig.com)

- A separate site: Introduction, Embed a form, Allowed sites, Receive webhooks, Verify
  signatures. Sidebar, "On this page", search (type a word, results by page and heading);
  light only. No sign-in, no emails, nothing stored. Preview: the `papertwig-docs-preview`
  workers.dev address. An unknown address shows the docs' 404 page.

## Background timings (jobs Worker)

| What | When |
|---|---|
| Emails, snapshots of published forms, file deletes, webhook fan-out | Right away, through the queue; anything stuck is sent again within about 3 minutes |
| Waitlist places | Every minute |
| Webhook deliveries and retries | Every minute |
| Analytics roll-up | Once an hour |
| Locked responses and hidden testimonials that fit again | Right after a plan change, about 300 responses every few seconds; otherwise once an hour |
| The owner's emails about their responses | Once an hour |
| Unlocked signups' confirmation emails | Two an hour, for all customers together |
| Deleting unattached uploads | Every few minutes, for uploads older than 24 hours |
| Deleting old webhook deliveries | Once an hour, older than 30 days |
| Daily summary | 08:00 UTC |
