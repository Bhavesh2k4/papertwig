# Decisions

Newest first. Format: date, decision, why, what would make us change it.

## 2026-12-26: Phase 10, Feedback: votes are only ever the voter's own

- Owner:
  - **No votes added for a customer**, and no ideas added in a customer's name (Phase 7 slice 3
    had both). If the owner can add votes, the numbers can be faked, as with editing a
    testimonial. A customer who writes in can be sent the idea's link. Votes already added stay.
  - **The owner can add ideas of their own**: straight onto the board, at no votes. The board
    shows the project's name on them, as on a reply.
  - **Who voted** is 10 a page with a search, instead of the newest 500.
  - **Voter emails keep no limit for now** (a shipped idea emails everyone who voted, and the
    weekly email everyone who follows): it goes with the pricing review, before launch.
- **The Ideas tab, picked live from three versions:** the board as four columns, with what waits in a
  tab of its own, "Show more" on long columns, and one bar instead of three stacked ones.
- **Collect, picked live:** settings beside a picture of what visitors see, as in Testimonials.
- **Changelog, picked live:** a list by date, and a page to write on with its settings beside it. The
  owner asked what happens with very many ideas: a post lists only the ones picked, and "Add idea"
  searches the board, what is being built first. The old list was cut at 500 ideas without saying so.
- **Settings, picked live:** a line for each setting. Nothing there has a Save button.
- **An idea's page, picked live:** the reply and comments beside who voted. Merge is a search over the
  board, as the old list was cut at 500 ideas too.
- **The public board, picked live from three versions:** rows in one frame, with one bar. The project's
  name leads, not the word "Feedback". The list says "Replied" and leaves the reply, the author and
  the date to the idea's page. Tag and order change at once, without loading the page again.
- **Owner, after seeing it:** 1040px wide, as 800 felt short on a computer; the drawer shows 3 posts, not
  5, with less of their text, so its ideas are seen; and the **Roadmap and the Changelog can be put in a
  page of the customer's site**. Ideas stays a link: voting needs cookies that browsers block in a frame.
  Any site may show them and every plan has them, as with the button. A closed board leaves nothing there.
- **Owner: ready-made blocks around the board**, for their own look, an offer or a sponsor: a logo, a
  colour, links at the top, up to 3 banners (over, beside or under the list) and a footer. Each is
  optional, and a board with none looks as before. They are set in a new "Page" tab, beside a live
  picture, and go out with a Save button, as half a banner should not be seen. **The logo and banners
  are paid; the rest is on every plan.** On a downgrade they are hidden, not deleted.
  - **No code of the customer's own**, so no ad network's script: every customer shares
    `papertwig.link`, where a script could read other boards' voters or ask for passwords, and one bad
    page can get the whole address blocked. A picture, words and a link cover a sponsor.
  - Kept as one JSON column (`board.page`, **migration 0070**), as it is read and saved whole.
- "Made with papertwig" goes by itself on paid plans, on the board, the drawer and the embeds, with
  nothing to switch. Settings now says so, and has "Upgrade" on Free.
- **Merging is the owner's choice.** The app only points at the idea on the board whose title shares at
  least half its words, one per waiting idea, and never merges by itself. It misses the same wish in other words ("night
  colours" and "dark mode"); any idea can be merged into any other from its own page.
- **"Categories" read "Tags"** on screen, for the owner and visitors. Names in code, addresses, webhooks
  and MCP stay, so nothing a customer built breaks.
- No migration for the rest: only an idea the owner added has no author.

## 2026-12-26: "Continue with Google" for visitors (Phase 10)

- **Owner:** beside the codes and links, never in their place, to send fewer emails. On **every plan**
  for feedback's votes and comments, where it makes voting easier. **Paid only** for Collect and a
  form's Verify email, as those are paid features. **Not for the waitlist:** its email carries the
  person's own link to their place and invites, so it is sent anyway.
- One window through the app's address, because Google returns only to registered addresses and ours
  include customers' domains. Tried first in Chrome from a form embedded on another site, through
  Google's own page: the answer comes back.
- Only addresses Google can vouch for (Gmail and Workspace), as Google's own guidance says.
- Proving an address does not let through a vote or comment already waiting under it: somebody else may
  have typed it, and it would show as theirs. The emailed link still does, as it says what it confirms.
- No package, no database change, no new secret. What would change it: Google starting to enforce the
  header it only reports on today (`Cross-Origin-Opener-Policy`), which would cut the window off from
  the page. Visitors would then see "use your email instead", and we would need another way back.

## 2026-12-26: Testimonials, what this round adds (Phase 10)

- **Owner's picks, live, from three versions:** the list as cards in three columns, and version 2, a
  row each, one press away. The look is in the address, as the Responses tab's is.
- **Owner: these are in:** a Collect tab with its look and words; a post filled in from its link, with a
  Verified mark (Bluesky, then X); a "Verified purchase" mark (Stripe, then Dodo); invites by email.
  Pricing is looked at again as a whole afterwards.
- **Nobody edits a customer's words,** not even to fix a typo: an owner who could would leave the mark
  meaning nothing (owner's worry).
- Pages of 24, instead of "the newest 100". Asking past the end shows the last page.
- **Owner's pick for Collect, from three:** settings on the left, the page beside them. It takes the
  forms' ready-made themes, not the whole Design panel: enough to match a site, and one press.
- Only what the owner changed is stored (`project.collect_page`), so a renamed project's intro follows
  its name. The logo is apart (`collect_logo`), as another request saves it; it is the same paid
  feature as a form's logo, and its file goes with the project's testimonials' photos.
- An answer to a question its owner has switched off is dropped, not refused: the visitor's page may
  have been open since before.
- **Owner's pick for Walls, from three:** a list, and a wall's settings beside the wall, as Collect is.
  Walls now take all 11 form themes, not the first four, so the choice is the same everywhere.
- A new wall asks for a name and nothing else. Its address is made from it once and then changes only by
  its own button, because a wall that moved while its name was typed would break the owner's site.
- By tag or By hand with nothing chosen is not saved: saving it would empty the wall on the owner's site.
- The figure for the last 7 days is gone from a wall's page; 30 days is what the picked design shows.
- **A read post is stored from the server's own reading,** never from what the browser sent, or the mark
  would mean nothing. Replaces "never fetched" (2026-12-22) for Bluesky only: its public API allows it,
  without a key or a price.
- The mark reads "Verified" beside the date and link, not beside the name: it vouches for the post, not
  for who the author is.
- **Gone is not "rejected":** the owner's approval stays, and the post is only kept off the walls, so one
  that comes back (a closed account opened again, a fault at Bluesky) returns by itself.
- The email about it is for approved posts only, and doesn't repeat the words: deleting them may be why.
- An author who shows posts only to signed-in people is not read. The owner may still type it in, with
  permission, without the mark.
- A wall puts an @ before a handle only when it has none: "@ada" used to show as "@@ada".
- **A wall shows X's own card for a post on X** (owner, from pictures of real ones on our walls). X lets
  a site show a post only as its own embed or through its paid API (about $0.015 a post). The embed is
  free and needs no developer account. Changes "never a request to a platform from a wall" (2026-12-22)
  for X only.
- It is X's frame alone, sealed, and never X's script, which would run inside the owner's dashboard and
  on every wall. Our card shows first and stays when X is blocked or has lost the post.
- X's free answer gives only the start of a long post and no photo (owner: fine, with a link to the
  post). X's card folds long posts too, with "Show more".
- The mark is kept for a post read from X, for the list and for our card. X's card has none of ours.
- X says "not found" with one page for any wrong address, so the daily look believes it only while X
  still finds another post. Otherwise a move at X would empty every wall and email every owner.
- An edited X post isn't noticed: X's answer has no fingerprint, and its card shows the new words anyway.
- **Threads, Reddit and LinkedIn posts show the platform's own card too** (owner). Their words are still
  typed in: Meta's terms forbid keeping anything from its free answer, Reddit's gives only a title and a
  name, and LinkedIn has none. So these posts have no Verified mark and no daily look.
- **LinkedIn's card never says how tall it is,** so the owner sets it once, beside the real card, or
  switches it off and ours shows. Its words are folded ("…more"), so only a picture changes the height
  with the width. It has no dark look, and shows "Page not found" for a post that isn't public. The link
  to the post stays below it, for we can't tell when it fails. Posts added before this keep our card.
- **Product Hunt keeps our card.** Its old review card showed another person's review of another product,
  its new one is only a copy of the words, and its comment card cuts them off and loads tracking.
- **The cards get none of the visitor's sign-in** (`credentialless`; Chrome and Edge only). Without it,
  LinkedIn showed the visitor's own account notices inside the owner's wall.
- **"Verified purchase" asks the owner's own Stripe** (owner), with a restricted key that only reads,
  not Stripe Connect: that needs a platform account and a review by Stripe. A secret key is refused, since
  it could move money. Change if: owners find the key too hard to make.
- **Dodo Payments is the second** (owner). Its keys don't show what they may do, but Dodo tells when asked,
  so one with any "Write" is refused, as a Stripe secret key is. One provider a project.
- **The customer proves the inbox with a code.** Without it anyone who knows a customer's email could
  write in their name. The page never says whether an email has paid, or it would tell strangers.
- It is paid only, as Verify email is: each one sends an email. The question is optional, and appears by
  itself once payments are connected: a switch of its own would only ever be on.
- Any payment that wasn't refunded in full or disputed counts, whatever it was for. A key refused for 7
  days, and disconnecting, take the marks off, since a refund could no longer be seen.
- **A response needs no stars to become a testimonial** (owner). Replaces "the rating only from a 5-star
  rating answer" (2026-12-22) where there is none: it then shows no stars, as a post does. The stars are
  still never typed in by the owner.
- **Invites go out a few a day:** 20 for a workspace, 30 for everyone (`INVITE_EMAILS_PER_DAY`). Resend's free
  plan sends 100 a day for all of Papertwig, sign-in links included. Not a plan's limit, so "no plan limits
  emails" (2026-12-24) stands. Change if: we pay for email.
- One reminder, 5 days later. An address is asked once per project, and one that unsubscribed never again,
  so an invite that went out can't be removed.
- The owner ticks that they are customers, and the message can't have links: it is sent from our address to
  people who never signed up with us.
- **An invite's link proves the inbox,** as a code would, so its customer types none. Any other address does.
- Invites have a tab of their own, not a setting on Collect: it is a list that is looked at again.
- **"Verified email" is a mark of its own** (owner), for an address its writer proved: it says nothing of
  a purchase, and "Verified purchase" takes its place once a payment is found. The proof is kept with the
  response as it is sent, never worked out later from the form, which may have been on Free by then.
- **Rows, Spotlight and List** (owner, from three pictures) draw a post in our card, so that all line up
  and no platform's frame is loaded twice for the loop. Rows is the one wall that moves, against "nothing
  moves by itself" (2026-12-23), so it can be stopped, and doesn't move for those who ask for less motion.

## 2026-12-26: Every question type gone through, and the loading screen (Phase 10)

- **Owner: all question types at once, not one by one.** Opinion scale, ranking and the testimonial
  permission stay as they were. No new package and no database change.
- **"Other"** on single and multiple choice is kept in the answer as `other:Podcast`, where an option's
  id would be. No option id can have a colon, so old answers cannot be mistaken for it. To logic it is
  one choice (`@other`), whatever was typed.
- **A signature is kept by itself** when the visitor goes on or back. One drawn without pressing "Use
  this signature" was lost without a word.
- **Thousands get a comma only where the owner sets a unit:** without one the number may be a year or an
  order number. CSV files keep plain numbers, for sums.
- "Block past days" goes by the earliest place on earth, so nobody's own today is refused.
- Random order is per visitor; the builder shows the owner's order. "Other" stays last.
- A pasted list fills the options nobody has named, then adds the rest, one on each line.
- Dropdowns of 11 or more, countries and phone codes have a search box, loaded only where used.
- Phone, contact, address, date and dropdown answers are on a line, as text answers are.
- **Owner: the loading screen is a sheet of paper that tears open,** at least 1.1 seconds, on every plan,
  with papertwig's name. **On paid plans the owner's own logo takes its place** (`ownLoader`; a GIF may
  move). With "Made with papertwig" off and no logo the paper is blank. **In embeds too** (owner). Not on
  password prompts or closed forms. It lifts after 5 seconds without a script, and only fades with
  reduced motion.
- "Verify email" is built, on paid plans, except on waitlists, which confirm by a link already.

## 2026-12-25: A form's Build tab: pages, pictures and the Design panel (Phase 10)

- **Owner's pick, live, from several rounds:** the list, the page and the settings as loose sheets of
  paper on the builder's backdrop, the page itself in the middle as visitors get it.
- **Owner: a picture on any page** (question, ending, welcome page), one each, in five places: above the
  words, a band across the top, half the page, beside the words, or behind them. The form can have one
  behind every page. How transparent it is can be set, but never so little that text is hard to read.
- **Owner: far more design, on every plan:** gradient, button, question and answer colours, 14 fonts
  with one of their own for headings, size, corners, line or box, alignment, motion and a click sound.
  Colours that would be hard to read are moved just far enough and the panel says so, as before.
- **Owner: a workspace can save its own themes** (`form_theme`, up to 30). A theme is the look only: it
  never carries the logo or a picture, which belong to one form.
- **Owner: the logo and an ending's button are paid now,** as the redirect was. Forms that were live
  with one before keep it; only putting a new one on needs a paid plan.
- **Owner: unfinished answers are kept** in the visitor's own browser for a week, on paid plans, with a
  switch in Settings › Access. Never on our servers. Not files or signatures: their uploads may be gone.
- **Owner: undo and redo, for the page that is open.** Opening another page or tab starts afresh, so an
  undo never changes something out of sight. Up to 100 steps.
- **Owner: verify an email by a code** (paid): six digits, 10 minutes, five guesses, checked again when
  the form is sent. A code and not a link, so the visitor never leaves the form. Limits: one every 30
  seconds and five an hour to an address, 1,000 an hour for a form, and the bot check on every send.
- **Owner: a likely typo in an email** ("gmial.com") is pointed out with the fix to press, never refused.
- **Owner: publishing opens Share.** "Made with papertwig" on an ending is a torn slip of our own paper.
- A title is one line of text that wraps. While it fits on one line, up and down still go to the next
  question; once it wraps they move its cursor.

## 2026-12-25: A form's Logic tab is a map with "if, else if, else" (Phase 10)

- **Owner's pick, live, after the first rounds were too confusing:** questions everyone gets run down
  the left, those only some people get stand to the side, and beside the map is what happens after the
  picked question: If … go to …, else if …, else …. Its answers are written on its own lines only.
- **Owner: rules only go downward,** so a form cannot loop. "Who sees this question" is not offered any
  more: it said the same thing the other way round. A form that has it keeps it, shown and removable.
- **Owner: grey only when nobody can get there.** `form-reach.ts` walks the form with every kind of
  answer at once. What it cannot know (a sum with too many outcomes) counts as "maybe", so it can miss
  a dead end but never calls a question unreachable that somebody reaches.
- **Owner: rules that cannot happen are pointed out, not blocked:** "is test" and "is no" together, or a
  rule after one that already takes everyone. They harm nobody, so publishing still works.
- **Owner: "and / or", and calculations, now.** One "and" or "or" joins a rule's conditions: this
  answer, an earlier one, a variable or a hidden field. Groups inside groups are not built. Change if:
  owners need "(A and B) or C" and two rules to the same place are not enough.
- **Owner: the map moves like a canvas:** drag or scroll to move, pinch or Ctrl/⌘ and the wheel to zoom,
  with zoom and reset buttons. Our own code (`logic-canvas.tsx`): a map library was removed on
  2026-12-12 as too much for this.
- **Owner: variables can be added and renamed here too.** It is the same list as in Settings.
- A rule not filled in yet is saved in the draft and stops a publish, so nothing typed is lost.
- Deleting a question or an ending sends the rules that went there to the next question or the usual
  ending. Deleting an answer takes it out of the rules; one left with none says so.
- **Owner: rules, "only asked if" and sums that use a deleted question's answer stay, unfinished,** and
  stop a publish until fixed. Before, the check was dropped, so "Coming is yes and score is 10 or more"
  became "score is 10 or more" and fitted more people without a word. New questions never get the id of
  a deleted one that rules still use. This replaces "removes every reference" (Phase 3 slice 4).
- **Owner: the same for a deleted variable or hidden field.** Its checks, and sums that read it, stay
  unfinished; points and sums that only change it go. Giving a new one the old name gives it those rules
  back. Settings asks before deleting one that is used, as the Logic tab did.
- An answer another rule has is off only when both say "is" (or "includes"): "is not" and "includes all
  of" are different rules, and "Never happens" covers the ones that cannot run.
- **Owner: changing between single choice, multiple choice, dropdown, picture choice and ranking keeps the
  options,** as many as the new type takes (ranking 15, dropdown 250, the others 50); pictures are not
  kept. Changing to a type without options takes them out of the rules, as deleting them does.
- Phone numbers in a rule match in any spacing, and decimals compare as written (0.1 + 0.7 is at least
  0.8; 12 significant digits).
- A response over 64 KB is stopped in the visitor's browser with a message. Going on by itself after a
  choice never submits the form.
- 60 rules per question, not 10: points for each answer take a rule each.
- Editing a question writes its rules back in one order: points, calculations, then where to go. A rule
  that did both is split in two. The one difference: a rule that checked a variable before a later
  calculation changed it now sees the changed number. Only forms made before this tab can have that.

## 2026-12-25: A form's Analytics tab (Phase 10)

- **Owner's pick, live:** visits, starts and finishes on the left, each with its days as a line and
  the change from the period before; on the right the form itself, each question filled as far as the
  people who saw it, with how many left there. Not a chart per number, nor a column per step.
- "Completion rate" is gone as a name (the owner had asked what it was): it is written under
  Finished as "60% of those who started". AI apps still get it as `completionRate`.
- The bars are out of the visits, not the starts: whoever opens the form sees its first question, so
  those who never start are counted as leaving there.
- The questions most people left at are marked: three at most, and at most a third of them, or a
  form with three questions would have them all marked.
- Days are still UTC days, as the hourly count is kept per day, not per hour. No dates are on the
  tab, so it is not mentioned there. Change if: owners compare days with their own records.

## 2026-12-25: A form's Responses tab, a list or a table (Phase 10)

- **Owner's pick, live, for forms with 20 or 30 questions:** the people in a list with one response
  opened beside it, its answers in two columns. **Owner: with a switch to a table,** one column per
  question, where a response opens in a panel over it.
- **Owner: a row shows the email first, whenever there is one,** with the name under it. Without an
  email it is the name, else the first answer, and under it the next answer in the form's order. The
  name is Contact details' or a short text question's that asks for one, going by its wording: "name",
  "Who are you?", "Who is this?" or "What should we call you?" (English only).
- Every question of the version they answered is shown. One without an answer says "No answer", not
  "Skipped": the form's logic may never have shown it to them.
- Columns hidden in the table are kept in that browser, not in the database: it is a way of looking,
  not a setting of the form. Change if: owners ask to share a view.
- Pages are counted (`?page=2`), 25 each, like the waitlist's. AI apps keep their cursor.
- A response's old address opens it in the list: the project's Overview
  links to it, and bookmarks keep working.

## 2026-12-25: A waitlist's order, and its Waitlist tab (Phase 10)

- **Owner: whoever brings the most friends gets in first,** ties to whoever joined first. Before, each
  friend moved you up 5 places, which nobody could explain, and which a number from 0 to 100 would
  have made harder. That number had no setting on screen; now it will not get one.
- **Owner: or plain first come, first served,** a switch on the tab, saved at once. The status page then
  no longer says friends help.
- Kept in the existing `referral_boost` column (0 first come, else most friends), so no migration. An
  existing waitlist takes the new order at its next confirm, removal or switch, not at the deploy.
- **Owner: Remove can also take the people someone invited,** for fakes made to climb. The box names
  them and starts unticked: a real person's friends are usually real. Nobody who joined after the page
  was opened is taken.
- **Owner's pick, live:** the list with one person opened beside it, the day joined on each row, who
  invited them, and a search. Top referrers is dropped: with this order, it is the top of the list.
- **Owner: times in the reader's zone, not UTC,** here and wherever the dashboard printed a UTC time:
  responses, webhook deliveries, invites, the changelog's email time and the weekly email. Only the
  browser knows the zone, so the time appears once the page is live. The database stays in UTC.
- **Owner: not everything at once,** on screen or in loading. The waitlist and Responses load 25 at a
  time, not 50; the waitlist says "1–25 of 59" with Previous and Next. Its pages are counted
  (`?page=2`), not a cursor: every page sorts the whole list anyway, so going back costs nothing more.
- Not now: letting people in (many at once, and marking who is in). Change if: people game the order
  with friends who confirm but are not real.

## 2026-12-25: A form's Share tab, and a logo as the whole QR code (Phase 10)

- **Owner's pick, live:** Settings' own look, with Link, Embed and QR code in the list on the left.
  Link and Embed are rows; the QR code has the code on one side and its design on the other. No
  preview beside it and no pop-ups. Turned down on the way: a narrow column in the middle ("not
  utilizing the width"), everything at once ("too jumbled"), and content stretched across the
  screen ("too wide and AI type").
- **Owner: the link preview moved here from Settings,** under the link: it is about how the link
  looks when shared. It still goes live only when the form is published.
- The link can also be sent with WhatsApp and Email, using the status page's links.
- **Owner: a logo can be the whole QR code,** not only sit in its middle. This is the picture-style
  code left out on 2026-12-14. It is on every plan, like the rest of the design.
- Each module is a small dot over the logo in the logo's own colour, darkened to the same 7:1 the
  other codes keep, or in the background colour. Corners, timing and alignment patterns stay whole.
  A dark dot is 0.7 of a module (0.8 when round): the smallest that Apple's reader took in every test.
- Tested on made-up logos, small, blurred, dimmed and tilted: Apple's Vision reader read 180 of 180.
  jsQR, the tests' reader, misses dimmed pictures, and misses them for a plain black code too. **An
  Android phone has not been tried.** Change if: one fails; make the dots larger.
- The code takes the logo's main colour when the logo is made the whole code; the owner can change it.
- Two dot and corner shapes more (bars, leaf) and two more ready-made designs (Leaf, Bars).

## 2026-12-25: A form's Link preview and Webhooks settings (Phase 10)

- **Owner's pick of three, live, for each.** Link preview: what you set beside how the link and the
  browser tab will look. Webhooks: the form wired to each webhook, so what sends and what does not
  shows without reading.
- The preview shows only what the live page will: no picture box when there is no share image, and
  none for one the plan no longer includes.
- The title starts as the form's name instead of an empty box that means it (an empty field never
  stands for a setting).
- A webhook that is on for this form but off for the workspace, or over the plan, has a dashed
  line and says "Not sending".

## 2026-12-25: Hidden fields and variables, and scores are kept (Phase 10)

- **Owner's pick of three, live:** hidden fields on one side, variables on the other, each with a small
  example, because the two names say little. What each is for is in a tooltip.
- A hidden field's row has a box for a value and gives the finished link. The value is only for the
  link: it is not saved. A variable says where it is used, with a way straight to Logic.
- **Owner: what a form's variables came to is saved with each response,** and shown on the response
  and in the CSV. Before, a quiz's score was shown to the visitor and then lost. The server works it out from
  the answers; a value sent by the browser is ignored.
- Not worked out again for older responses: they show none (migration 0056).
- Webhooks and AI apps do not get variables yet; adding a field there changes what others build on.

## 2026-12-25: "Upgrade", not a plan's name (Phase 10)

- **Owner: a setting the plan lacks says "Upgrade" and links to Settings › Plan and usage,** instead
  of "Starter", "From Starter" or "Pro". Every paid feature is on both paid plans, so the name told people
  little, and it could not be clicked. The publish check says "needs a paid plan".
- A member cannot open the plans page, so they read "Paid plans" without a link.
- "Verify email" on an Email question said "Pro"; it was not built, so it said "Coming soon" (built 2026-12-26).

## 2026-12-25: The owner writes the thank-you email (Phase 10)

- **Owner: the sender's name, reply address, subject and text are the owner's,** in an editor laid
  out as an email, filled in with a template. This replaces the fixed heading, the 500-character
  message without links, and the no-reply sender of 2026-12-17 (slice 4b). A message written before
  is kept in the template's middle.
- **Owner: the name shows as "Acme via Papertwig",** starting as the project's name; the address
  stays ours. A name with "Papertwig" in it is refused, so nobody writes as us.
- **Owner: replies go to the owner, or a member they pick,** and back to the owner if that member
  leaves (looked up when it is sent). The screen says that recipients can see the address.
- **Owner: answers can go in, but the template has none.** Anyone can type a stranger's address, by
  mistake or to send them spam through us, so the screen warns once an answer is in. Web addresses
  in answers are broken up so mail apps don't link them; only the owner's own https links work.
- Nothing is sent to known throwaway addresses (mailchecker's list); the response is still saved. One
  a day per address, 100 an hour per form, paid plans, and the footer saying why it came all stay.
- **Tiptap** (owner approved; 3.35.3, MIT, last release 2026-12-18): bold, links and @ in one text
  need a real editor. About 138 KB compressed, loaded only when the thank-you email is on. What is saved is our own
  short format, not Tiptap's, so it can be replaced. No migration: it is in the form's settings.
- The public page no longer receives any of the form's email settings; before, the message was in
  its source.
- Would change: once "Verify email" is built, answers could go only to confirmed addresses.

## 2026-12-25: A form's General settings sit around a sketch of the form (Phase 10)

- **Owner: the form in the middle, each setting joined by a line to the part it changes.** Picked
  live from three; the others were rows beside a sketch, and a grid of small drawings. The notes
  are written out, not behind a "?". The sections (General, Emails and so on) stay in a sidebar.
- **Owner: Anonymous is a real switch.** On, the form cannot have a question that asks who someone
  is: contact, email, phone, address or signature. With one already there it cannot be switched
  on, and the note names the question. The palette and "Question type" show those types greyed,
  and the publish check refuses them, whichever way the draft was made. This replaces the
  2026-12-12 note that left "Anonymous responses" out because nothing identifying is stored.
  It does not catch a text question that asks for a name, a file, or a hidden field in the link.
- **Owner: the Loading screen switch stays, though the screen is not built;** it comes with the form
  builder's turn. The choice is saved (`settings.loadingScreen`) and marked "Coming soon". It was
  tagged Pro before. Built 2026-12-26, on every plan.
- **Owner: the privacy notice link is inside the form,** in its bottom row beside "Made with
  papertwig", on every page and the ending. It was a line under the form, so Preview did not
  show it.
- No migration: both switches are fields of the form's saved settings.

## 2026-12-25: A form's Access settings are when, who and where (Phase 10)

- **Owner: three columns,** "Availability", "Visitors" and "Embedding", picked live from three; the others were the checks a visitor passes in
  order, and a list beside a picture of what they see. The one-sentence summary above the columns
  was switched off by the owner. The settings do what they did before.
- **Owner: an empty field must not mean "any" or "none".** Closing on a date and the response limit
  are now switches that open their field, starting a week from now and at 100. Embedding is "Any
  website" or "Only these websites", which says that any website can show the form until one is
  listed. What is saved has not changed.
- "Verify email" was not built yet and said "Coming soon" instead of Pro. Built 2026-12-26, for paid
  plans.

## 2026-12-25: A form's Emails settings have two sides (Phase 10)

- **Owner: emails to the team on the left, emails to the person answering on the right.** Picked live
  from three; the others were one list with "Goes to" and "When", and lines from "Someone answers"
  to each email. The daily summary and a waitlist's confirmation are listed too, "Always on", so
  this is the whole list of what a response sends. The emails' own look is later (owner).
- **Owner: the daily summary goes to everyone in the workspace,** members too, as they can read the
  same responses. The email on every response stays the owner's, off until switched on. Usage and
  plan notices stay the owner's. Who is in the workspace is read when it is sent, so someone who
  has left gets nothing. The sides are therefore "Team" and "Visitors". Would change: members asking
  to switch the summary off for themselves.
- **A new page of a form is called "Page 1", not "Section 1",** as the layout is called Pages. Pages
  that already have a title keep it.

## 2026-12-24: One waitlist and one site per project (Phases 10 and 11)

- **Owner: the database allows one waitlist per project** (a unique index, migration 0055). Before,
  only the dashboard's button kept the rule: two tabs, or an AI app, could make a second. Now a
  second is refused with "This project already has a waitlist" and a link to it.
- **Owner: the Overview has one button for each.** "View site" is what visitors see; "Waitlist" is
  where the owner runs it: the builder while it is a draft, the signups once it is live or closed
  (Build and Analytics are tabs there). Without one it says "New waitlist".
- **Owner: a project's site is one of our templates with the waitlist in it, or the customer's own
  website with our embed,** which `project.papertwig.link` then sends visitors to. It can be
  edited or changed later in project Settings, without touching the waitlist or its signups.
  Built with the templates in Phase 11; until then View site stays, on the placeholder page, so
  it is not forgotten.
- Would change: customers asking for two waitlists in one project.

## 2026-12-24: A project's Overview is its numbers (Phase 10)

- **Owner: figures with a line chart, the period before shown, in blue.** Picked live from three,
  then again from three richer versions of it. The extra row of small stats was turned off.
- **Owner: no list of tools,** as the top bar already shows them.
- **Owner: "Responses" is everything the plan's limit counts, split into "Forms" and "Waitlist".**
  The sidebar's meter counts signups as responses, so a "Responses" without them would
  contradict it, and "form responses (excluding waitlist)" was too long.
- **Owner: "Completion rate", not "Finished",** which did not say what was finished; its change is
  an arrow and a percentage like the others' ("was 69%" was tried first).
- **Owner: Forms and Waitlist under the chart show one line alone** and fade the other.
- **The two lines are not stacked, and are blue and a light orange (owner), as are the bars in the
  list of forms.** Stacked, one signup drew the Forms
  line up; the owner read it as the colours swapped, and two blues as too close. The grey line
  shows only with a single line, as nobody could tell whose past it was with two.
- The chart is our own SVG, not a library: it is a few lines and washes.
- Not shown: countries and traffic sources. We do not record them.

## 2026-12-24: All projects shows each project's responses (Phase 10)

- **Owner: a card per project with its last 30 days drawn along the bottom.** Picked live from
  three; the others were one list of rows, and a sheet cut into cells. The old card's picture of a
  browser window said nothing about the project.
- The count and what waits are the Overview's own, so the two pages agree.
- Copying the address and opening the site moved into the card's ⋯ menu. The created date and the
  number of forms are gone from the card.

## 2026-12-24: New form and New project open in the list (Phase 10)

- **Owner: no dialog; a new row or card opens where the thing will live, and is typed into.**
  Picked live in a second round, with the pale blue and the rest faded. Turned down first: a small
  dialog, a wide one with a preview, and sign-in's torn card ("none of these feel good"). Beside it
  in the second round: the name as a big title, and one frame of cells on black.
- The browser preview beside the fields is gone: it showed grey bars, not the owner's page.
- "New waitlist" goes to the project's Forms, as the Overview has no list to open a row in.

## 2026-12-24: The Forms list is rows with numbers (Phase 10)

- **Owner: a row per form with its last 30 days drawn in it, with the pale wash.** Picked live from
  three; the others were cards like All projects', and a list with the open form beside it.
- Counts are now the last 30 days, not all time, so they match the Overview and the cards. A
  form's all-time count is no longer shown anywhere.
- Added after the pick: "in 30 days" under the count, which had no name in the preview.

## 2026-12-24: The dashboard's sidebar, top bar and menus (Phase 10)

- **Owner: the sidebar is ink (black), with the workspace and account menus in the same ink.**
  Picked live from four; the others were a white index with a letter tab per project, a torn paper
  sheet, and no sidebar but two bars across the top. The old one "looks like AI generated slop".
- **Owner: sign-in's lines frame it, faint, with dimmer crosses** and more room around the
  wordmark and hide button. Picked live from three; the others were plain rules between the parts,
  and one thread down the side. This is the one working screen with crosses.
- **A project's pages moved from the sidebar's tree to tabs in the top bar,** part of the look the
  owner picked. The sidebar then lists projects only. Log out and the policy links moved into the
  menu under your name: one more click for each.
- **Owner: the top bar is framed by the sidebar's lines, its tabs are cells in the frame.** The
  first version (underlined tabs under "test / Overview") was "still bad": it said the page's name
  twice. Picked live from three; the others were everything on one line, and the sidebar's ink
  carried across with the open tab cut from the paper. No crosses, clear lines. A project's
  Overview is titled with the project's name.
- **Owner: the title is set like a sidebar row, and the Overview's two boxed buttons are plain
  words.** The large display type did not match the sidebar, and the address in a box and "Open
  waitlist" did not say what they did: now "View site" and "Waitlist". Picked live from
  three; the others were the actions as cells in the frame, and the address under the name. The
  first letter of a project's name shows as a capital there; the stored name does not change (so
  "iPhone app" shows as "IPhone app"). Settings' tab got a mark too (owner).
- Would change: people not finding a project's pages, or Dodo wanting the policy links in plain
  sight on every page (checked before the launch review).

## 2026-12-24: Sign-in fixes after a design review (Phase 10)

- **Owner: past the limit the page says "Try again in 12 min",** never how many links are
  allowed. The server still answers the same past 3 links per address per 15 minutes and sends
  nothing, so the page works the wait out from this browser's own sends (core `sign-in-links`,
  the same limit). Known gap: links asked for on another device are not counted, so there the
  old "on its way" can still show. Would change: people reporting that.
- **The addresses a link went to are kept in localStorage** (was this tab's sessionStorage), and
  used for an hour: a link opens in a new tab, and an expired one now finds its address filled
  in. They stay in that browser until the next visit to the page after the hour.
- **Owner: thin guide lines around the card** in place of the dot grid, picked live from three
  (the others: hatched stripes down both sides, slanted pinstripes in the tools' colours). Invite
  and AI app pages share the lines.
- **Owner: the paper sheets at the card's top looked AI-made; a torn top replaces them,** picked
  live from three (the others: the three plant marks with the tools' names, and no picture but
  the Sprout). It uses the 404's paper, so it is ours, and shows on laptop windows, where the
  sheets were left out.
- **Owner: that card still looked "vibe coded"; it is now squarer and calmer.** Picked live from
  six versions of the same card, after three rounds of new ideas (a paper form, a parcel label and
  others) were turned down: "hello" pressed into stone-coloured paper, 4px corners, flat buttons
  and a cleaner tear. The invite and AI app pages share it.
- **Owner: no Refunds on the sign-in page.** Terms and Privacy are links in "By continuing…" (the
  2026-12-14 entry waited for those pages) and the foot has our address. Dodo wants the policies
  linked from every page: check this before the launch review. Would change: Dodo asking for it.
- **Owner: the 404 is the sign-in card's twin,** with "lost" pressed into the sheet, picked live
  from four (the others: "404" on the same card, across a wide card, and across the whole
  window). It replaces the torn "404" drawing, and "Nothing's nested here." is now "Page not
  found" in plain words. The old drawing stays in `docs/design/brand/`.
- **Owner: this look is the standard for the whole app from now on** (fonts, corners, colours,
  lines): DESIGN.md, "The standard". **Everything else matches sign-in, not the other way round,**
  marketing pages, docs site and emails too, so the loud marketing look (pills, tilt, hard
  shadows, full-colour sections, serif accent, marquee) is dropped. Colour stays, small and one
  tool's at a time. Screens move over one at a time in Phase 10, marketing pages when they are
  built in Phase 12. A customer's own pages keep the customer's theme.
- **Owner: a little motion and more lines,** picked live from three: a dash leaves along the guide
  lines when a link is sent. The others: lines that draw themselves, and a sheet that slides shut
  over "hello".
- The line under the email field that repeated the button is gone; the intro says there is no
  password.
- A likely typo ("gmial.com") stops the first send and asks; sending again sends it as typed.
- An AI app's host is named on the page only once its signed request is checked, as on the
  consent screen, and a reload after sending keeps the request.

## 2026-12-24: Cloudflare's email moves to the launch phase

- **Owner: turning on Cloudflare's email and sending through it happen just before launch,** so
  Phase 9's slices 4 and 7 are now Phase 12's slices 6 and 7, unchanged. Phases 10 and 11 come
  first. Resend's 100 a day is enough until then: only `SIGNUP_EMAILS` may sign up in
  production. Workers Paid is bought two or three weeks before launch, as Cloudflare's daily
  limit grows with use.

## 2026-12-24: Simpler limits, and no limit on emails (Phase 9 slice 5)

The owner's brief: the cards listed 23 rows, Free took 1,000 signups but sent 250 emails, and
every limit behaved differently. Replaces parts of the entry below and of 2026-12-23.

- **Owner: no email limit on any plan.** Confirmations, alerts, thank-yous, shipped ideas and
  weekly emails just go. The counting, the "Emails this month" meter, the waiting confirmations
  and the $10 email pack (slice 6) are gone. The bot check, tries per minute, 100 responses an
  hour and one thank-you a day per address stay. Accepted: heavy accounts cost us more. At
  Cloudflare's $0.35 per 1,000, a Pro account's 75,000 signups (25,000 and
  50,000 extra) cost about $26 of its $29, and about $35 if its owner also gets an email on
  every response, which stops at 25,000 (next line). Until
  slice 7 Resend sends 100 a day for all customers together, so **slice 7 (now Phase 12) comes before launch**.
- **Owner: the email on every response is paid again** (it was on every plan for a day), and
  stops for the rest of the month past the plan's responses. That changes only Pro: Starter's
  are locked past 10,000 and never sent one. Confirmations and thank-yous go on.
- **Owner: Pro includes 25,000 responses, not 100,000,** and locks nothing: extra ones show with a
  warning and "Contact us for custom pricing". Forms close at 50,000 extra in a month and open
  the next. No bigger plan. The "half of a new month" rule goes with it.
- **Owner: workspaces are not a plan limit.** 20 an account on every plan, to limit abuse.
  Projects and responses still count over the whole account.
- **Owner: nine rows on a plan card;** the rest is on a fair use page, linked from both.
- **Owner: opening the emailed link confirms, with no button.** The page still confirms by its
  script, never when only fetched, so mail scanners confirm nobody.
- **A vote's link works until it expires** instead of once. It was the likely cause of people
  being asked for a second email: opening it again, or pressing the button while the page was
  confirming, said the link no longer worked. Risk accepted: someone holding that email can vote
  as that person for up to 7 days.
- **Left in the database:** `board.digest_stopped_at` and `changelog_post.notice_stopped_at`,
  unused. The Workers running during a deploy still read them; a later migration drops them.
  `voter.held_at` goes now (0054): it was added on this branch and never released.
- What would change it: one account's emails costing more than it pays; confirmation spam.

## 2026-12-24: What a limit held back comes back (Phase 9 slice 5)

Partly replaced the same day (above): Pro, the waiting emails.

- **Owner: locked responses wait for an upgrade.** Past the month's limit the form stays live
  and the extra responses are kept locked. A new month starts from zero and unlocks nothing. An
  upgrade unlocks what fits each month's new limit, and counts nothing twice. (First built with
  each new month giving back up to half its limit; the owner replaced that the same day, as
  waiting would do what paying does.)
- **Pro is the exception:** nothing is above it to buy, so there a new month does unlock older
  ones, with at most half of it (`RETURNED_SHARE`, core `release.ts`), so new ones still show.
- **Owner: a most for locked ones, over the account:** Free 5,000, Starter 25,000, Pro 150,000.
  Then every form and waitlist closes until an upgrade, or on Pro a new month. This ends the
  older promise that nothing a visitor sends is refused; without it a Free account could fill
  our database. Visitors read "This form stopped accepting responses.", never "paused"; the
  owner sees Closed and the way to upgrade. Accepted: spam that passes the bot check counts too.
- **Owner: three emails to the owners,** at 80%, at 100% and when the forms close.
- **Owner approved for emails:**
  - Those held back go out in a new month too: Free takes 1,000 signups but sends 250 emails, so
    a new month is the only other way they get theirs. They use that month's emails, at most
    half of them. (The owner would rather have no waiting at all, 2026-12-24: open, see
    PROGRESS.)
  - Held votes and comments get their confirmation too (they were deleted after 30 days).
  - They go slowly, 2 an hour for all customers together (about 50 a day), because
    Resend's free plan allows 100 a day in all, sign-in links included. One setting
    (`HELD_EMAILS_PER_HOUR`); it goes up with our email plan.
  - None goes more than 60 days after the signup, vote or comment.
- **A locked signup joins the end of the line when it unlocks**, not at the time it came: people
  ahead have already been told their place.
- **Testimonials:** the visitor sees no difference, and at most 1,000 an account are hidden, so
  nobody can fill our database. The owner's own adds are still refused: they see why.
- **Not brought back:** confirmations held before this shipped (nothing marked them), and other
  emails over the allowance (thank-yous, an email per response, shipped ideas, the weekly one).
- **Views:** one email a month to us at three times the plan's; pages stay up.
- What would change it: forms closed by spam; more emails held in a day than go out.

## 2026-12-23: Email on Cloudflare (replaces "email on Amazon SES")

- **Owner: Cloudflare's email service**, because it is simpler, even at a slightly higher
  price: the same as SES at 100 users (under $1 a month), about $18 against $9 at 1,000.
- **Simpler because** there is no AWS account to secure, no approval to wait for and no keys to
  keep. The domain and the Worker that sends are already at Cloudflare.
- **What we give up: SES's tenants**, which pause one customer's email without touching the
  others. Cloudflare counts bounces and complaints over our whole account and can pause all of
  it, so the app must pause a customer first (Phase 9 slice 7).
- **It needs Workers Paid:** on the free plan it sends only to addresses verified in our
  account. Resend's free plan (100 a day) stays until then, and then as the way back for a month.
- **Still open:** the daily limit (it starts low and isn't published), whether the weekly email
  to voters is allowed (its terms: no marketing), and that it is a beta.
- What would change it: no daily limit of about 1,000 by launch (then Resend at $20), or
  Cloudflare pausing our account.

## 2026-12-23: Phase 9, new prices and limits, and email on Amazon SES

- **Owner approved the prices and limits** in `plans.ts` and PRODUCT.md "Plans" (reasons and
  what a "no" would cost: `docs/research/microeconomics.md` sections 8 to 10): Starter $12,
  Pro $29, a year at ten months' price, an extra person $3 ($25 a year). Free's emails 250
  (500 was proposed: too much, owner), Pro's 10,000 and its views 1,000,000. Pro invites 10.
- **Free has one webhook, Starter three** (owner: Free's too, now). Its rules, signing and
  retries are the paid plans'. A delivery no longer checks the plan before it is sent: queuing
  already picks only the account's oldest active endpoints within the limit, so after a
  downgrade nothing extra goes out.
- **Form passwords, QR code design and an email on every response are on every plan.** They
  cost us nothing (the emails use the allowance) and rivals give them free. Their locks were
  taken out of the code, not set to "every plan", so nothing is left to check.
- **The pricing and Plan pages now list** workspaces, people and what one more costs, and the
  three features every plan has.
- **Prices change on the same Dodo products, never on new ones** (owner edits them). Dodo's
  docs: a new price is for new customers, and an existing subscription keeps its price until
  its plan is changed. Nobody is subscribed in live mode, so nobody is affected now. If we
  raise a price later: our Plan page would show old subscribers the new one, and switching
  plan (perhaps also adding an extra, which goes through the same Dodo call) may move them to
  it. Try both in test mode first, and keep to the Terms' 30 days' notice.
- **Email moves to Amazon SES** (owner; replaced later that day, see above. It was SES on
  2026-12-03 too, and this morning's proposal was Cloudflare's): the owner has $100 of AWS
  credits, it has no monthly fee, and its **tenants** pause one customer's email without
  stopping everyone's. Resend stays until AWS approves the account (Phase 9 slices 4 and 7),
  then as the way back.
- **Workers Paid and Neon's paid plan start at launch** (owner; Phase 12).
- What would change it: real usage once there are customers; few people choosing Starter at
  $12; AWS refusing twice (then Cloudflare's email, else Resend at $20).

## 2026-12-23: Phase order: pricing next, then a full UI revamp

- Owner: after Phase 8b, the order is **pricing check, UI, templates, launch**, and the
  files are renumbered to match: **9 pricing check** (`09-pricing-check.md`, was 11),
  **10 UI** (`10-ui.md`, was 9), **11 templates** (`11-templates.md`, was 10), **12 launch**.
- Entries before this one that say "Phase 9", "Phase 10" or "Phase 11" mean the old
  numbers: the old Phase 9 was UI, checks and docs, and its checks are now in Phase 12.
- **The UI phase is now only the UI** (was `09-ui-checks-docs.md`): a full revamp,
  every detail the owner names, one item at a time, each its own slice as in Phase 5b. It
  has no fixed list and ends when the owner says it is done. `DESIGN.md` changes with it.
- **Its checks and docs moved to Phase 12** (real emails and services, devices and
  assistive tech, criteria left from Phases 4, 5 and 7, plans and limits, HOW-IT-WORKS and
  the customer docs): checked once, on the finished UI, not before a revamp that would
  undo them.
- **The production deploy is not tied to a phase**: it is due before about 28 December
  (the database sleep fix; PROGRESS), with production's missing Worker secrets set first,
  each step with the owner's OK.
- Phase 8b's exit gate stays open until the real Claude and ChatGPT runs (the owner, and
  a friend invited into the owner's preview workspace); Phase 9 may start meanwhile.
- What would change it: the owner reorders again.

## 2026-12-23: Phase 8b exit gate

- **The security review was done by hand over the whole phase** (`git diff 614367f..main`,
  the commit before slice 0 to slice 6's merge): `/security-review` could not run here (it
  diffs against `origin/HEAD`, not set in this clone, and reviews only a branch's own
  changes). Read: the token check, the client document fetch, the OAuth provider setup,
  the consent screen and its action, the sign-in resume, Account's actions, the per-call
  workspace check, the call limits, every tool, the confirmation codes, the audit, the
  new database reads, what is logged, and that the test harness is not in the Worker's
  build.
- **Fixed: a token's scopes now count only as far as the connection grants them now**
  (platform `protectMcp`, db `connectionScopes`). Access tokens live an hour and carry the
  scopes they were issued with, and the check only asked whether the connection existed:
  after a disconnect and a reconnect with fewer scopes, the app's old token got its old
  scopes back until it expired. The scopes are now intersected with the consent's on every
  call, from the same lookup; no clocks are compared.
- **Recorded, not fixed (accepted):**
  - The server can't tell that the person agreed to a publish: the confirmation code goes
    to the AI app, which the descriptions ask to show the preview and ask. An app that
    doesn't, or an injected instruction, could confirm on its own. What limits the harm:
    nothing can be deleted, emailed or sent out through MCP, visitor text is marked, every
    change is recorded and shown in Account, and disconnecting is immediate. Elicitation,
    where the client asks the person itself, would close it for clients that support it;
    the request log now shows which do.
  - Unticking a workspace or disconnecting applies on the next call; a token's own expiry
    (an hour) is not the limit for either.
  - The audit's rows are bounded by the call limits (at most a day's calls for 90 days).
- **Each request's log line names the AI app** (its name and version, the protocol, and
  whether it declares elicitation; from `initialize`, or the 2026-07-28 `_meta`), so the
  real runs show whether Claude and ChatGPT support elicitation. Plain and capped at 64
  characters; nothing personal.
- vinext advisories: the two of October only, both covered (vinext 1.4.7, plugin-rsc
  0.5.41).

## 2026-12-23: Phase 8b slice 6, the audit, docs and policies

- Owner (2026-12-23, approved plan):
  - **A change is recorded after it succeeds, not in its transaction.** Recording inside
    would mean every repository the tools call taking a transaction. If the record fails,
    the change stands, the failure is logged (`mcp.audit`, ids and the request id), and
    the tool still answers.
- Also decided while building:
  - **What's recorded**: the person, the AI app, the workspace, the tool and ids, numbers,
    a status or a tag (`detail`); never answers, titles or anything a visitor wrote.
    Previews, refusals and reads record nothing. Kept 90 days: a workspace's older rows go
    when it records a new one (no cron), and the privacy policy says 90 days.
  - **The list reads by person and app, in `mcp.ts`, not per workspace** (a change from the
    plan, which said one workspace-scoped read per workspace). Reading per workspace needs a
    `WorkspaceId` for every membership, which only `workspace.ts` makes and deliberately
    doesn't for listed workspaces. `mcp.ts` already reads a person's connection data across
    workspaces (`tenant.test.ts` names it), so the list lives there, joined to membership:
    a workspace the person left drops out. Recording stays a tenant function
    (`recordMcpAction`, `WorkspaceId` first); the list's index is named in
    `tenant.test.ts` like the ticks' one.
  - **The consent screen's wording follows slice 5**: `write` is drafts only and tagging is
    under `publish`, which had not been updated when tagging moved.
  - **The docs page covers Claude, ChatGPT and Cursor**, from each one's official page on
    23 December. Cursor's MCP docs URL now redirects to a page titled Grok Build that still
    configures `~/.cursor/mcp.json`; Cursor stays untested until the exit gate.
  - **The legal pages' shared date moves to 23 December 2026** (legal.tsx `UPDATED`, bumped
    whenever a policy's wording changes).

## 2026-12-23: Phase 8b slice 5, the publish tools

- Owner (2026-12-23, approved plan):
  - **The confirmation is a code only, no elicitation.** The first call returns a preview
    and a code; the same arguments with the code make the change. MCP's elicitation (the
    client asks the person itself) would be stronger, but whether Claude and ChatGPT
    declare it is unknown: the exit gate checks, and a follow-up may add it for clients
    that do. The server can't tell whether a person agreed; the descriptions ask the AI app
    to show the preview and ask, and slice 6's audit records what was done.
  - **`set_idea_status` moves only ideas already on the board** (open, planned, in
    progress, shipped). Approving a waiting idea and declining one stay in the app: an
    idea is visitor content, and an injection could push it onto the board.
- Also decided while building, as planned:
  - **The code**: 32 random bytes, base64url; only its SHA-256 is stored (`mcp_confirmation`,
    migration 0051), bound to the person, the AI app (client), the workspace, the tool and
    a hash of the arguments (sorted-key JSON, without `confirm`), for 10 minutes, once.
    Spending it is one conditional update, so two calls with one code can't both win. A
    wrong code spends nothing. Codes expired over a day are deleted when that workspace
    gets a new one, so the table stays small without a cron.
  - **Each tool checks what it can before giving a code, and again after it**: a form that
    can't be published lists its problems and gets no code; a stale revision, a form
    already up to date, an idea off the board or already at that status, and testimonials
    not in the project are refused first. The change itself is the dashboard's own
    repository call (`publishForm`, `setIdeaStatus`, `addTestimonialTag`, and the new
    `removeTestimonialTag`), which checks again inside its transaction.
  - **The MCP Worker gets `OUTBOX_KEY` and the outbox `QUEUE` producer**, as the app Worker
    has, and enqueues the jobs the change wrote. A failed send is logged and left to the
    jobs Worker's sweep, as in the app.

## 2026-12-23: Phase 8b slice 4, the draft tools

- Owner (2026-12-23, approved plan):
  - **`tag_testimonials` moves to slice 5, as a `publish` tool with the confirm.** Walls
    choose testimonials by tag (Phase 8 slice 7), so tagging an approved testimonial
    changes a public page, which `write` ("drafts and private data only") must not do. It
    also needs the outbox key and a queue binding, which slice 5's tools need anyway.
  - **Recording writes and publishes comes with the audit list in slice 6.** Until slice 6
    merges, production's MCP stays off (`MCP_SWITCH` unset), so no write goes unrecorded
    there.
  - **`get_changelog_post` added** (read): `list_changelog_posts` cuts bodies at 4,000
    characters, and an AI editing a draft from a cut body would shorten the post.
- Also decided while building, as planned:
  - **A draft is checked by the builder's own schema** (`SaveDraftInput`, `FormDraft`), and a
    refused one lists the builder's own problems (core `refusedDraftProblems`, moved out of
    the builder's save action so both use it). As in the builder, a draft that couldn't be
    published yet is saved, with `blocksPublishing` from `publishProblems` and the
    workspace's plan. On Starter and Pro the draft rules are the same today (same features,
    same 25 MB file cap), so no plan-only problem can come up through MCP yet.
  - **The draft is an object in the tool's input schema, checked inside the tool**: the
    builder's schema as JSON Schema is about 27 MB (its logic rules nest). The tool's
    description gives the shape, the question types and an example; `get_form` shows a
    real draft.
  - **`update_form_draft` replaces the whole draft and takes the revision** (from
    `get_form`, which now returns it), as the builder's autosave does: a draft changed
    meanwhile is never overwritten.
  - **Changelog drafts never touch a published post** (db `updatePostDraft`: editing a
    published post rebuilds the public changelog and can email voters), and leave idea
    links and the address as they are. Linking ideas stays in the app: publishing a post
    with linked ideas emails their voters.
  - **The 413 names the 64 KB cap**, which is below the builder's draft cap; a draft that
    big is rare.

## 2026-12-23: Phase 8b slice 3, the read tools

- Owner (2026-12-23, approved plan):
  - **`get_idea` added** to the read tools: one idea with its official reply and comments,
    which `list_ideas` leaves out to stay short. Who voted only with `responses`.
  - **Personal data.** `list_responses` and `list_waitlist_members` need the `responses`
    scope (without it, the SDK's 403 asking for it). Elsewhere, without `responses`, the
    names and emails of idea authors, commenters and voters are left out and the answer
    says so (`note`). A testimonial's author name, role and post handle show without
    `responses` only once it is approved, since an approved testimonial is public on a
    wall anyway.
- Also decided while building, as planned:
  - **What a visitor wrote is visitor content, what the owner wrote is plain**: answers,
    ideas, comments, testimonials, names, emails and file names are wrapped; question
    labels, official replies, changelog posts and tags are not. Every tool that returns
    visitor content says how to treat it in its description (core `VISITOR_CONTENT_RULE`).
  - **An id from another workspace reads as not found** ("That form was not found in this
    workspace."), the same as one that doesn't exist.
  - **Changelog bodies are cut at 4,000 characters** in `list_changelog_posts`, marked
    `truncated`; posts are the owner's own, so they're not visitor content.
  - **Paging:** responses by `before` (as the Inbox), waitlist members by `after` (as the
    Waitlist tab), ideas and posts by `offset` over the lists the dashboard already reads
    (at most 500 ideas).
  - **`get_waitlist_summary`'s signups per day come from the form's analytics**
    (completions), so they cover the same days as `get_form_stats`.
  - **The tools run their queries one at a time** (a request has one connection);
    `workspaceChoices` and `tickedWorkspaces` (slices 1 and 2) now do too. They looked up
    plans in parallel on one connection, which pg 8 queues and pg 9 will refuse.
  - **`connectTestDatabase`** in `@papertwig/db/test-database`, so the MCP Worker's database
    test needs no `pg` of its own; two `packages/db` scripts pass a URL string to
    `fileURLToPath` so they typecheck under the Worker's types as well.

## 2026-12-23: Phase 8b slice 2, the MCP Worker

- Owner (2026-12-23, approved plan):
  - **`@modelcontextprotocol/server` 2.6.0** (Apache-2.0), the official SDK the spike used,
    in a new Worker `papertwig-mcp` (`apps/mcp`): stateless, built per request.
  - **Whose limits a call counts against:** a tool call that resolves to a workspace counts
    against that workspace owner's account, its plan's calls a minute (a Workers rate-limit
    binding per paid plan) and a day (`mcp_call_daily`, migration 0050, one atomic upsert).
    Any other call (`list_workspaces`, or a workspace the app can't reach) counts against
    the caller's own minute at Starter's rate and never against a day. Why: the account
    pays, so its connections share one budget, and a call that reads no workspace has no
    owner to charge but still must not be free of limits. Over a limit: HTTP 429 with
    `Retry-After`, before any tool runs. Only `tools/call` is counted.
  - **The off switch** is a secret, `MCP_SWITCH`: anything but `on` answers 503 to every
    request, the metadata included. A secret so cf changes it at once, without a deploy;
    it fails closed.
- Also decided while building, as planned:
  - **`subscriptions/listen` is refused** (`maxSubscriptions: 0`, the SDK's in-band
    error): our tool list never changes. Spike finding 5; Claude's reaction is checked on
    preview.
  - **2025-era clients are served** (`legacy: "stateless"`) until ChatGPT's protocol
    version is known.
  - **The workspace is resolved once, before the SDK**, from the body the Worker reads
    itself (64 KB at most, no batches), because the limits depend on it; workspace tools
    (`workspaceTool`) get that result and refuse if their own argument names another.
  - **Answers are read to the end before the response**, so the database connection (opened
    only when needed, `withLazyDb`) closes after the tool ran, even for a streamed answer.
  - **`global_fetch_strictly_public`** on the MCP Worker: found on preview. Without it the
    token check's fetch of the app's keys was refused (Cloudflare error 1042, another Worker
    on the same zone) and every call with a token answered 500; with it, a forged token
    gets its 401. Production's `papertwig.com` and `mcp.papertwig.com` share a zone too.
  - **The first preview deploy was made from the branch** (owner, 2026-12-23), with its
    three values uploaded in the same step (`cf deploy --secrets-file`, a temporary file
    deleted at once): cf can't set secrets on a Worker that doesn't exist yet, and
    `cf deploy` fails while any is unset.
  - **The 401 for a disconnected app** carries the same `scope="read offline_access"` as
    Better Auth's, so an AI app signs in again the same way.
  - **Visitor content** is `{ kind: "visitor_content", text, truncated }` (core `mcp.ts`):
    control and format characters removed (newlines and tabs kept), 4,000 characters.
  - **Variables:** `APP_URL`, `MCP_URL` and `MCP_SWITCH`, MCP Worker only; `MCP_URL` in
    `secrets/.env` moves to the e2e build's :4303 (`pnpm dev` keeps :5177).
- **Change if:** a client needs `subscriptions/listen`, or the minute limits prove too
  tight or loose once measured (plans.ts and the Worker's config change together; a test
  keeps them equal).

## 2026-12-23: Phase 8b slice 1, AI app sign-in and the workspace ticks

- Owner (2026-12-23):
  - **Workspaces are ticked, not bound** (replaces slice 0's workspace per connection). A
    connection is one person's consent to one AI app; the token names only the person and
    the app. The person ticks the workspaces it may reach on the consent screen and can
    change them at any time; we keep the ticks (`mcp_connection_workspace`) and the MCP
    Worker reads them on every call with membership and the owner's plan
    (`connectionAllows`). Tools take a workspace, allowed only while ticked. Why: switching
    meant disconnecting and reconnecting, and we could not confirm that Claude or ChatGPT
    let the same server be added twice. Cost: one more indexed query per call, and a
    stolen connection reaches every ticked workspace, not one. Change if: a client offers
    per-connection workspace choice itself.
  - **Connected AI apps live in Account**, not Settings: a connection is the person's and
    spans workspaces, while Settings tabs belong to one workspace.
  - **Better Auth 1.7.31** (from 1.7.29), with `@better-auth/mcp`, `@better-auth/cimd` and
    `@better-auth/oauth-provider` 1.7.31 (MIT): the plugins need it; two bug-fix releases.
- Also decided while building, as planned:
  - **Better Auth's OAuth tables in Drizzle** (`schema/oauth.ts`, migration 0049): its own
    migrator's columns, snake_case, timestamps with a time zone, native `text[]` arrays.
  - **`resourceSeedScope: "process"`:** Better Auth is built per request, so the MCP
    resource row is seeded once per isolate (its documented Workers setting), which also
    answers slice 0's finding that the background seed outlived the request's pool.
  - **Disconnect** deletes the consent, the person's refresh and stored access tokens for
    that app, and the ticks, in one transaction (slice 0: deleting the consent alone left
    refresh working). Access tokens are JWTs; the per-call consent check refuses them at once.
  - **Sign-in continues the app's request:** the sign-in forms carry Better Auth's signed
    query. Google takes it to Better Auth (`oauth_query`), which keeps it through the
    callback. A magic link cannot (its verify step has no `oauth_query`), so its
    callback is the authorize request again, rebuilt without the signature's fields;
    authorize checks the client, redirect URI and PKCE again.
  - **The token check is shared:** `packages/platform` `mcp-token` (issuer, audience,
    `at+jwt`, `sub`, `azp`, expiry, header only, then a connection callback), so slice 1's
    401 checks run against what the slice 2 Worker uses.
  - **`MCP_URL`** (app Worker): the MCP server's origin; `/mcp` is the only audience.
- **Change if:** Better Auth's magic link gains `oauth_query`, which would replace the
  rebuilt callback.

## 2026-12-23: Phase 8b slice 0, the MCP spike

- **What:** keep the planned stack; the fallback (`@cloudflare/workers-oauth-provider`) is
  not needed. `spikes/04-mcp` (README has the evidence):
  - Better Auth `mcp()` and `cimd()` (1.7.29, the app's version; 1.7.31 is out and the
    1.7.31 plugins need `better-auth` ^1.7.31, so slice 1 decides the upgrade) run on
    Workers, with the JWT plugin's `/token` route and header off.
  - `@modelcontextprotocol/server` 2.6.0 (the phase file said 2.5.0) runs stateless in
    workerd with `nodejs_compat`. The MCP Worker checks tokens with
    `createMcpProtectedRequestHandler`: issuer, audience (the MCP resource), `typ: at+jwt`,
    `azp`, JWKS over HTTP.
  - **CIMD only, DCR off:** Claude and ChatGPT both identify with CIMD.
  - **Client host allowlist:** `cimd`'s required `fetchClientMetadataResource` is our
    allowlisted fetch (https, default port, exact host, no redirects, 16 KB, 5 s), gated by
    `isMetadataDocumentUrlAllowed`. Hosts seen: `claude.ai`, `chatgpt.com`.
  - **Workspace per connection:** a `postLogin` picker; the workspace is the consent's
    reference and the token's `workspace_id` claim.
  - **Revocation:** the MCP Worker checks on each call that the consent still exists (one
    database query); revoking must also revoke the connection's refresh tokens, which
    deleting the consent does not.
  - **Protocol:** Claude's authenticated calls are all 2026-07-28. ChatGPT's version is
    not known yet, so whether to set `legacy: "reject"` is decided in slice 2.
- **Why:** Claude connected for real through a tunnel and called a tool; the smoke script
  covers the refusals (34 checks). ChatGPT could not connect locally because chatgpt.com
  refuses the local Workers runtime's fetch of its client document (403 challenge), while
  a Worker deployed to workers.dev got it (owner approved one throwaway deploy, deleted
  the same day).
- **Change if:** ChatGPT fails on preview for a reason other than the local runtime, a
  client we must support only offers DCR, or Better Auth's plugins change their CIMD
  transport contract.

## 2026-12-23: Phase 8 exit gate

- Owner (2026-12-23):
  - **The gate**, as proposed (the phase file had none): a security review of what
    visitors reach, member coverage in the tenant tests for `testimonial` and
    `testimonial_wall`, existing embeds unchanged (a form, a wall and the launcher on one
    page), and a green full e2e run with the changelog test's wrong-token flaw fixed.
  - **Three gaps fixed now**, not moved on: a project rename rebuilds its walls and board;
    an unapproved photo leaves caches within minutes; wall views are counted.
  - **Moved to Phase 9:** board and changelog views; production's jobs Worker secrets and
    deploy.
- Also decided while building, as planned and approved:
  - **A wall's photo is served from its copy**, at `/files/testimonial/<wall>/<id>`: only
    while the wall is open and the card is on it with a photo. The copy (version 2) gains
    the wall's, workspace's and project's ids and each card's photo type, so the route
    reads R2 with no Postgres query. `public, max-age=300` (was an hour, from Postgres on
    every request). The old `/files/testimonial/<id>` and db `findPublicAvatar` are gone;
    they only reached preview. Cost: one KV read per photo request. Change if: KV reads
    cost more than the database did.
  - **Wall views use the forms' dataset**, with a fifth blob for the resource type (`form`
    or `wall`; older points have none and read as forms). The pages Worker finds the open
    wall from the host and its copy, never the body, and never queries Postgres. Rows are
    `stats_daily` type `wall` (migration 0048 widens the check), views only, written only
    for a wall that exists in that workspace, and deleted with the wall, its project or
    its workspace. They count in the plan's month (PRODUCT "Views": wall loads count).
  - **"Open the wall" is a signed self-visit link**, as "Open the form": a member's or the
    owner's own visits are not counted. Open to members, as the form's.
  - **The dashboard shows** each wall's last 30 days on the list, and 7 and 30 days on its
    page, marked approximate. No chart: Testimonials has no Analytics tab. Change if:
    owners want one.
- The security review (each rule with a test): the collection form's submit (host, same
  origin, rate limit, body cap, Turnstile, honeypot, consent, photo type from its bytes and
  metadata removed: pages `testimonial-submit.test.ts`); the owner's photo link (five
  minutes, never cached: `files.test.ts`); a wall's photo (above: `files.test.ts`, the
  e2e); the wall copy (approved only, no tags, emails, consent or source:
  `testimonial-wall.db.test.ts`); words shown as text only (no raw HTML on wall pages or
  in the loader); review markup escaped (`testimonial-wall.test.ts`); embedding by the
  wall's sites (`embed-policy.test.ts`); post and video links on their platforms' own
  hosts, only the video's id kept, `nofollow noopener noreferrer ugc` on every outbound
  link, the player sandboxed (`testimonial-post.test.ts`, `testimonial-video.test.ts`,
  their e2e); the dashboard's actions and routes each authorise inside, delete
  owner-only (`owner-only.test.ts`, the new open route named); `/api/events` and
  `/api/self` for walls (same origin, rate limit, body cap, strict body, a redirect to a
  path on this host only: `events.test.ts`). Known, as for forms: a script that fakes the
  Origin header can add views, within the per-address rate limit; views never block a page.
  An address with no copy (a wall that doesn't exist, or one not yet built) is looked up in
  Postgres on each request, for the photo route as for the page (slice 7's fallback, as
  the board's); the old photo route queried Postgres on every request.
- vinext's security advisories, checked 2026-12-23: two, both fixed in versions we are past
  (vinext 1.4.7, `@vinext/cloudflare` 1.5.0, `@vitejs/plugin-rsc` 0.5.41).

## 2026-12-23: Phase 8 slice 8 (a YouTube or Loom video)

- Owner (as proposed, 2026-12-23):
  - **Click to play.** A wall's card shows a panel of ours ("Play video on YouTube"); the
    provider's player is framed only when the visitor presses it, so a view asks nothing
    of YouTube or Loom. No thumbnail: YouTube's is an image from Google on every view, and
    Loom's needs its API. Change if: owners want thumbnails (fetch once and keep a copy).
  - **Where:** the collection form and the owner's add by hand. Not the CSV import,
    responses or social posts. Change if: owners ask.
  - **No switch** for the form's field: it is optional, and the owner sees every video
    before approving.
- Also decided while building, for the owner to check:
  - **Only the provider and id are kept**, never the link: every address is built from
    them, and the table checks each id's form. A start time and tracking (`?si=`) are
    dropped.
  - **Links taken:** YouTube's `youtube.com`, `www.`, `m.` (watch, Shorts, live, embed),
    `youtu.be` and `youtube-nocookie.com`; Loom's `loom.com` and `www.` share and embed
    pages (with or without the title before the id). Not `music.youtube.com`, playlists or
    channels.
  - **The player:** YouTube's privacy-enhanced host (`youtube-nocookie.com`), which sets no
    cookies before playing; Loom's embed. Both start at once (`autoplay=1`, after the
    press). Sandboxed (scripts, same origin, presentation, popups), with the referrer
    YouTube now requires (error 153 without). Checked by hand with the real players on a hosted
    wall: both play in the sandbox. The loader's wall frame passes autoplay and full
    screen down (its attribute checked by the e2e; real playback inside an embedded wall
    not checked).
  - **YouTube's and Loom's own terms apply to their players** (YouTube's API Services
    Terms for embeds); we use the players unaltered and never download the video.
  - **The consent wording** now names the video: "…with my name, role, photo and video."
    (and the owner's tick the same). Older testimonials' consent is unchanged; they have no
    video.
  - The video's link in the queue and on a wall opens its page in a new tab (`nofollow
    noopener noreferrer ugc`).
- Change if: a provider changes its embed rules; owners want Vimeo or Wistia.

## 2026-12-23: Phase 8 slice 7 (walls and widgets)

- Owner (2026-12-23):
  - **One PR** for the masonry wall, carousel and single embed, hosted and embedded.
  - **Each wall at `/testimonials/<wall>`** on the project's host; the embed at
    `/embed/testimonials/<wall>`.
  - **View counts deferred** to Phase 9, as the board's. (Counted at the exit gate, owner.)
  - **20 walls a project** on every plan, a core constant (`WALLS_PER_PROJECT`), not a
    plan limit.
  - **Review markup my choice**: one `Product` JSON-LD on the hosted wall (the project's
    name, the rated cards as `Review`s and their `AggregateRating`); posts and unrated
    cards are left out, and no script when nothing is rated. None on the embed (Google
    reads it from the host page, not a frame). Why `Product`: Google shows review
    snippets for `Product`, not for `Organization` reviews a business writes about
    itself; the owner should still check Google's self-serving review rules apply to
    their case. Change if: Google drops the snippet or penalises it.
  - **No autoplay**: Previous and Next, keys and touch only.
- Also decided while building, for the owner to check:
  - **`/testimonials` alone is not a page.** It is a reserved form slug, so it is not
    found, rather than showing the first wall. Change if: owners want a default wall.
  - **A copy in KV** (`wall/<project>/<wall>`), rebuilt as the board's: the owner's changes
    at once; an approved testimonial approved, unapproved, deleted or retagged rebuilds the
    project's walls. So `setTestimonialStatus`, `deleteTestimonials`, `setTestimonialTags`
    and `addTestimonialTag` now take the seal key and run in one transaction, returning the
    job ids to enqueue.
  - **A project rename doesn't rebuild its walls** (boards have the same gap); the new
    name shows at the next rebuild. Change if: owners notice. (Changed at the exit gate:
    a rename rebuilds both.)
  - **Approved photos are public** at `/files/testimonial/<id>` on the pages host, cached
    for an hour, so one may linger in caches up to an hour after being unapproved; others
    stay behind the five-minute link. (Changed at the exit gate: served from the wall's
    copy at `/files/testimonial/<wall>/<id>`, five minutes.)
  - **Sites to embed**: the form's rules (none listed: any site; up to 20). The proxy reads
    the wall's copy for `frame-ancestors`, and the page reads it again (two KV reads a
    view). Change if: KV reads cost.
  - **Up to 100 cards** a wall (newest first) and 100 picked by hand; tags any-of, rating
    at least; the dashboard offers the 200 newest approved to pick from.
  - **Look**: plain or a form theme's preset, by key.
- Change if: owners want more than 100 cards (paging), or view counts sooner.

## 2026-12-22: Phase 8 slice 6 (social posts)

- Brand rules checked first, as the phase file asks (2026-12-22, reading each platform's
  own page; not legal advice):
  - LinkedIn "generally does not permit … third party developers … to use its name,
    trademarks, logos"; its [in] logo only links to one's own profile, or for API
    partners. Simple Icons removed LinkedIn in v14.0.0 for this reason.
  - Reddit asks for a licence (licensing@reddit.com) for commercial use of its brand.
  - X allows only its own assets and real, unaltered posts.
  - AGENTS.md said "Never copy another site's logo".
- Owner (as proposed, 2026-12-22, after that check):
  - **Logos for X, Reddit, Bluesky, Threads and Product Hunt**: Simple Icons 16.41.0 paths
    (CC0-1.0), five copied into `platform-mark.tsx` rather than the 16 MB package, drawn
    unaltered and small, in the platform's own colour (X and Threads in ink), beside "Posted
    on …" and the "View on …" link. The card is otherwise ours, so it cannot pass for a
    screenshot. The marks stay their owners' trademarks: the owner takes that on.
  - **LinkedIn in text only** ("Posted on LinkedIn", "View on LinkedIn") until LinkedIn
    agrees; not "[in]" either, which is its logo.
  - **AGENTS.md's exception** for these marks only.
  - **The six platforms** and their exact hosts (core `testimonial-post.ts`): X
    (`x.com`, `twitter.com`, with `www.` and `mobile.`), LinkedIn, Reddit (with `old.`),
    Bluesky (`bsky.app`), Threads (`.net` and `.com`), Product Hunt. No short links
    (`t.co`, `redd.it`, `lnkd.in`) and no Mastodon (no single host).
  - **No rating**: `rating` is null exactly for social posts (a check); the rating filter
    leaves them out, and slice 7's review markup will too.
- Also decided while building, for the owner to check:
  - **Same table**, source `social`, with `platform`, `post_url`, `posted_on` and an
    optional `author_handle`, so the queue, tags, plan count and walls treat posts like
    any testimonial. Waits for approval like slice 2's.
  - **The platform comes from the link**, so the two cannot disagree. The link is kept
    without query, fragment or trailing slash (tracking such as `?s=20` goes), and one post
    per link in a project (a unique index; refused with a message).
  - **The date**: from 2003 (LinkedIn's start) to a day after the server's today (for
    time zones ahead of UTC).
  - The handle is kept as typed ("@ada", "u/ada"), without spaces, up to 60 characters.
- Change if: LinkedIn grants permission (add its mark); another platform's rules change;
  owners want posts on platforms with many hosts (Mastodon).

## 2026-12-22: Phase 8 slice 5b (a response made into a testimonial)

- Owner (as proposed, 2026-12-22):
  - **On the response's page**, a Testimonial card when the version answered has a
    Testimonial permission question: **Make a testimonial** if it was ticked, "They did not
    give permission…" if not. Nothing is offered for a response marked as spam, and the
    server refuses one (moved back to the Inbox, it can).
  - **The owner picks the answers** for the words, name, optional role and rating, each
    used exactly as given (trimmed, never edited). Only clear guesses are chosen already:
    the one long text, the one contact's name or a short text titled with "name" (not a
    company's or product's), a short text titled role, job, title, position or company,
    and the one 5-star rating. The rating comes only from a 5-star rating question.
  - **Once per response**: the response's id is the testimonial's `submit_key`, so a
    repeat, or two at once, makes one.
- Also decided while building, for the owner to check:
  - **A source of its own, `response`**, with `consent_by` empty like a visitor's: the
    person gave permission themselves. `consent_at` is when the response was sent.
    Migration 0044 changes the two checks.
  - It **counts toward the plan's testimonials** and waits for approval like any other; a
    locked project takes none. Owner and members, like adding one by hand.
  - An answer longer than a testimonial's field is refused, naming the question, rather
    than cut.
- Change if: owners want to edit the words (a typo) before approving; that would need the
  person's words kept separately.

## 2026-12-22: Phase 8 slice 5a (the testimonial permission question)

- Owner (as proposed, 2026-12-22):
  - **A question type of its own, Testimonial permission** (`testimonial_consent`), not a
    general consent box: only it can count as permission to publish, so a privacy-policy
    box never does. Added to PRODUCT.md's question types.
  - **Slice 5 in two PRs**: 5a this question in Pitcher Forms; 5b a ticked response made
    into a testimonial (the rating only from a 5-star rating answer; the words as given).
- Also decided while building, for the owner to check:
  - **Its title is the statement**, starting as "You may publish what I wrote here as a
    testimonial, with my name."; the owner may reword it. One row, "I agree".
  - **Ticked is `true`; unticked is no answer**, never `false`, so "answered" in logic means
    ticked. `false`, "yes" or 1 sent by hand are refused. Optional by default.
  - **"Ticked"** in the inbox, the response's page and the CSV export; it cannot be
    recalled in later text, like a matrix, file or signature.
  - Found and fixed: the builder offered "Recall its answer with {{q:…}}" for matrix, file
    and signature questions, which cannot be recalled; it now shows only for those that can.
- Change if: owners want a consent box for other purposes (terms, newsletters).

## 2026-12-22: Phase 8 slice 4 (organise)

- Owner (as proposed, 2026-12-22):
  - **Tags are an array on the testimonial** (`tags text[]`, at most 10, a check), not a
    table: no join, and slice 7 can pick a wall's testimonials with `tags && ...`.
  - **Tags are private** to the owner and members, never shown on a wall.
  - **Add a tag to selected**, as well as each one's own tags; add only, no bulk remove.
  - **The rating filter is "this many stars and up"**.
- Also decided while building, for the owner to check:
  - **Tags are written one way**: lower case, NFC, spaces collapsed; letters (any script),
    numbers, spaces and hyphens, 1 to 30 characters. So "Pricing" and "pricing " are one
    tag, and slice 7's sets match exactly.
  - **The filters are the address** (`?q=&rating=&tag=`), a plain GET form that works
    before scripts load. The page redirects to the clean address, dropping empty fields
    and values it does not understand (never an error). The tabs and actions keep them.
  - **Search is one ILIKE** over the words, name and role in Postgres, across every row,
    not MiniSearch over the 100 shown; `%`, `_` and `\` match only themselves (the
    escape now shared with the responses search, db `like.ts`). No index: a project
    holds at most 10,000.
  - **The tab counts follow the filters**; "the newest 100 that match" when there are
    more. The tag menu and the dialogs offer the project's 100 most used tags.
  - **Migration 0043** adds `tags`; existing rows have none.
- Change if: owners want to rename or merge a tag across a project, filter by several
  tags, tags in the CSV import, or search ranked by relevance.

## 2026-12-22: Phase 8 slice 3 (approval queue)

- Owner (as proposed, 2026-12-22):
  - **Deleting is the owner's**, as for responses; members approve and reject.
  - **Photos stay private until walls (slice 7)**: an approved one is still seen by the
    five-minute link, since no public page shows testimonials yet. This replaces slice 1's
    "public serving comes with approval (slice 3)", corrected below.
  - **Approved and rejected switch either way**; nothing goes back to Waiting.
- Also decided while building, for the owner to check:
  - **Tabs Waiting, Approved and Rejected** with counts (`?show=`), the newest 100 of each,
    as the board's queue. Each row has its own buttons and a checkbox for "Approve
    selected", "Reject selected" and "Delete selected" (a confirm first), as the responses
    table. Up to 100 a request, a tab's worth.
  - **A delete's photos go by one `files.delete` job** in the same transaction, naming each
    photo (`avatars`, its project and testimonial ids). The jobs Worker builds the keys
    under the outbox row's workspace. A delete frees its places under the plan's cap.
  - **No migration**: `status` already allowed the three. Who approved and when is not kept.
  - Row buttons are named for screen readers by `aria-label` ("Approve the testimonial of
    Ada"), not hidden text, so the page's text is the name once.
- Change if: owners want a record of who approved, a way back to Waiting, or photos public
  sooner (an embed before slice 7).

## 2026-12-22: Phase 8 slice 2 (manual add and CSV import)

- Owner (as proposed, 2026-12-22):
  - **Added and imported ones wait as `pending`**, so the approval queue (slice 3) is the
    only way anything becomes public.
  - **A rating is required in a CSV**, exactly `1` to `5`: we never invent one, and the
    table keeps `rating` not null.
  - **Members may add and import**, as they may switch the collection form.
- Consent is recorded as `source` (form, manual, import) and `consent_by`, the user who
  ticked "I have their permission to publish", at `consent_at`. A check keeps `consent_by`
  set exactly when the source is not the form. No foreign key, so the record stays when
  the member leaves. Slice 6's social posts can record their permission tick the same way.
- Also decided while building, for the owner to check:
  - **Route handlers, not Server Actions**, because actions are capped at 1 MB (a photo
    with its fields; a CSV of up to 2 MB). They check the origin, as the builder's image
    upload does.
  - **An import is all or nothing**, both for bad rows (each named by its spreadsheet row,
    the first 20 shown) and for the plan's cap: a file larger than the room left is
    refused, and the message says how many fit.
  - **The CSV's caps: 2 MB and 1,000 rows** per import. They bound one request; the plan's
    cap still comes from `plans.ts`.
  - **Strict UTF-8**: a file in a legacy code page is refused with "save it as CSV UTF-8"
    rather than stored with broken letters.
  - **No photos or links from a CSV**: nothing in the file is fetched. Each shows initials.
  - **Retries are stored once**: the page makes a key per add or import, and row `i` gets
    `md5(<key>:<i>)` in the existing `submit_key` column (unique per project). A repeat is
    answered as stored.
  - **Not into a locked project**, as the form; the dashboard's other owner tools do not
    check the lock, but these add to the plan's count.
  - **Two `<details>` panels** ("Add a testimonial by hand", "Import from a CSV file"),
    as the feedback board's "Add an idea for a customer", rather than the dialogs I planned:
    less code, same pattern. Each form remounts after a success, so the permission box is
    ticked again for the next one.
  - Shared from slice 1 rather than copied: core `readMultipart`, `textFields` and
    `filePart` (moved from the pages handler), the field rules (`testimonialShape`), and
    the account's count under its lock (`testimonialsUsed`).
- Change if: owners need ratings to be optional (most tools' exports have them), photos
  from a CSV (as uploads, never URLs we fetch), or larger imports (then a queued job).

## 2026-12-22: Phase 8 slice 1 (testimonial collection form)

- Owner (as proposed, 2026-12-22):
  - **Off until the owner turns it on**: `project.testimonials_open`, default off, so an
    unused project cannot fill its plan with spam. Off, `/testimonial` is not found.
  - **Avatars do not count against file storage**: the testimonial cap bounds them (Free
    15 MB, Pro about 10 GB). PRODUCT's storage line covers uploads and signatures.
  - **Photo metadata is removed** before an avatar is stored (core `image-metadata.ts`,
    ours: no small maintained library runs in a Worker without decoding the image). EXIF
    (GPS, camera, time), XMP, IPTC and comments go; the image data is copied untouched. A
    JPEG keeps only its Orientation, written anew, so a turned phone photo is not shown on
    its side. A file that cannot be walked to its end is refused.
  - **Every testimonial counts toward the plan's cap**, waiting, approved or rejected,
    across the owner's workspaces; the owner deletes spam from slice 3 on.
- Also decided while building, for the owner to check:
  - **The form is at `/testimonial`** on the project's host (custom domains too);
    `testimonial` and `testimonials` are reserved form addresses (migration 0041 renames
    any form that had one, as 0032 did).
  - **One request**: the avatar is sent with the testimonial (multipart, 1 MB plus 32 KB
    at most), so no unattached file is ever left behind. It goes to R2 at
    `w/<workspace>/t/<project>/<testimonial>` before the row; a row not saved (closed, full,
    a repeat, an error) removes it again.
  - **A repeat is stored once**: the page makes a key per load (unique per project).
  - **Avatars are private in this slice**: the owner opens one by a five-minute signed link
    (`FILE_LINK_KEY`), served inline as an image from the pages host. Public serving comes
    with the walls (slice 7; owner, slice 3: no public page shows them before).
  - **Deleting a project or workspace removes its avatars** by a `files.delete` job
    (`projectIds` beside `formIds`); the projects are locked first, so a testimonial sent
    meanwhile fails its foreign key and removes its own avatar.
  - **The collection switch is open to members**, as the board's switches are.
  - **The dashboard lists the newest 100** with a count; search and filters are slice 4.
  - **No view counting** on the form yet, as the board's pages (Phase 9's checks).
- Change if: spam fills Free plans despite the switch (count only approved ones), or
  owners want photo metadata kept.

## 2026-12-22: Phase 7 exit gate

- Phase 7 (Acorn Feedback) is closed. Its one exit check, existing form embeds unchanged
  and tested, is met by the unchanged embed code and tests plus one new test with a form
  and the launcher on one page (PROGRESS). No app code changed.
- Change if: a customer reports a form embed behaving differently since the launcher.

## 2026-12-22: Phase 7 slice 10 (feedback webhooks)

- Owner (as proposed, 2026-12-22):
  - **Four events**: `feedback.idea.created`, `feedback.idea.status_changed`,
    `feedback.comment.created`, `feedback.post.published`, beside
    `form.response.created`.
  - **Each endpoint picks its events** ("Choose events", checkboxes). Endpoints made
    before this slice keep only form responses (the column's default), so no one's server
    gets new kinds of requests unasked; a new endpoint takes all five.
  - **A new idea is sent when it is submitted** (waiting for approval); approving it then
    sends a status change, pending to open. The owner's server learns of it first.
  - **Authors' names and emails are in the body** (it goes to the owner's own server, as
    an export does); a list of voters is never sent, only the count.
  - **Gone before sending is never sent**: a comment hidden or deleted, an idea deleted, a
    post deleted or taken back to a draft. Nothing already sent is recalled and there is
    no "hidden" event. The log says "Deleted before sending" (it said "Response deleted"),
    for responses too.
  - **The same plans as form webhooks** (Starter 1, Pro 5 endpoints); no new plan key.
  - **No choice per project**: the body names the project.
- Also decided while building, for the owner to check:
  - **Every status change is sent, once**, each with from and to: approve, decline,
    merge (the source, to declined), roadmap moves, and each idea a published post ships.
    Setting the status it already has sends nothing.
  - **A post is sent on its first publish only**: the update returns
    `published_at = now()`, true only when this publish set the date (`now()` is the
    transaction's start). Publishing again after a draft sends nothing.
  - **A comment is sent when it shows**: at once from a browser the board knows, or when
    its writer opens the email link (`confirmVoter`), one event per comment.
  - **Jobs are written in the change's transaction**, only while an active endpoint takes
    one of the events, up to 25 events a job (a post can ship 20 ideas). The plan is
    checked when sending, as for responses.
  - **The pages Worker enqueues these jobs at once**, not with the board's delayed rebuild
    (`VOTE_REBUILD_SECONDS`), so a new idea reaches the server within seconds.
  - **One delivery per endpoint, event, subject and time** (a unique key), so a job run
    twice adds nothing, while a second status change of the same idea is a new delivery.
  - **The body is read when sending**, as for responses: the idea as it is then (status,
    confirmed votes, category, author). Its `url` is the board page on the pages host,
    `null` while the idea is not public (waiting or declined). A post's body is its
    Markdown, with the ids of the ideas it shipped.
  - **The jobs Worker reads `PAGES_URL` only for feedback events**, so a bad value cannot
    stop form webhooks.
  - **A form's own Settings › Webhooks lists only endpoints that take form responses.**
  - **One migration (0040)**: `webhook_endpoint.events` (at least one known event, a
    check) and, on `webhook_delivery`, the response columns become nullable beside
    `subject_id`, `subject_at` and `detail`, with a check that a row is one kind or the
    other.
- Change if: owners want a hidden or deleted event, events per project, voter lists, the
  body as it was at the change rather than at sending, or more endpoints for feedback.

## 2026-12-22: Phase 7 slice 9 (launcher)

- Owner (as proposed, 2026-12-22):
  - **The drawer is read-only**: no voting or commenting in the frame. "Suggest an idea",
    "See all ideas", "All updates" and each title open the board in a new tab, where
    verification and cookies already work.
  - **Any site may frame `/embed/feedback`** (`frame-ancestors *`): it shows only what the
    public board shows, and the button is useful on any of the owner's sites.
  - **The dot keeps one date in the customer site's localStorage**
    (`papertwig-feedback-seen:<pages host>`), when the visitor last opened the drawer. It
    bends the loader's "no storage" rule; nothing about the visitor leaves their browser.
    Storage that is blocked or throws means the dot shows each visit until opened.
  - **Every plan has it**, Free included.
- Also decided while building, for the owner to check:
  - **The snippet**: `<div data-papertwig-feedback></div>` and the usual `/w.js`. One
    launcher a page; `data-papertwig-label` renames the button (default "What's new").
  - **The dot**: shown when the newest post is newer than the stored date, or with none
    stored; never with no posts. Opening sets it to the newest post's date.
  - **What the drawer shows**: the latest 5 posts (date, tags, the first 160 characters of
    text) and the top 5 open, planned or in-progress ideas by votes (then newest), with
    their status and votes. No comments, so a hidden comment is never in it.
  - **Nothing while the board is closed or locked**: `/embed/feedback/latest` answers 404
    and the button does not appear; `/embed/feedback` is not found.
  - **All from the KV copies**: opening it queries no database. The browser keeps the
    latest date 5 minutes, so a new post's dot can take that long.
  - **The frame is made on the first click**, so a page with the button loads no frame.
  - **Views**: opening the drawer counts none, nor do board pages (PRODUCT "Views" counts
    both). Left for Phase 9's checks.
- Change if: owners want voting in the drawer, to limit which sites show it, a different
  corner or colours, or visitors' dots to follow them across devices.

## 2026-12-22: Phase 7 slice 8 (weekly email digests)

- Owner (as proposed, 2026-12-22):
  - **Paid plans only** (`feedbackDigest`), like the shipped emails: Free's emails are
    for verification. The switch, "Weekly email to voters", is in Feedback › Settings for
    owner and members; on Free it is off with Upgrade, and one left on can be switched off.
  - **Mondays at 08:00 UTC, on the existing 08:00 trigger** (no new cron: Workers Free
    allows five an account), so the database wakes at an hour it already does.
  - **One unsubscribe for both** the weekly email and the shipped emails, per project;
    verification emails still go.
  - **No table of who was emailed**: the board keeps the week, a cursor (the last person
    emailed, in id order), the count sent and when the emails ran out. A retry is safe
    through the batch's idempotency key.
  - **Each email counts one**; when the month's run out the week stops and Settings says
    "Sent 28 Dec to 120 people, then this month's emails ran out"; the rest are skipped.
  - **The jobs Worker gets `PAGES_URL`** (owner, 2026-12-22, over saving the address on
    the board), the same value as the app's and the pages Worker's, for the emails' links.
  - **Five board columns**, not the three first planned (owner, 2026-12-22): the count and
    the stop time are needed to say how the last week went.
- Also decided while building, for the owner to check:
  - **Who follows an idea**: its confirmed author, and anyone with a confirmed vote or
    comment on it. No Follow button.
  - **What a week is**: the seven days before that Monday, 00:00 UTC. Posts count by their
    first publish; ideas by `status_changed_at` with a status of Planned, In progress or
    Shipped then.
  - **A new post goes to everyone who follows the board's ideas**; with no new post, only
    to those whose ideas moved. Nobody gets an empty email.
  - **Up to 5 posts and 10 ideas are named**, then "and N more" linking the changelog or
    the board.
  - **A closed board sends nothing**, even with the switch on.
  - **e2e checks the switch and the status line only**: no jobs Worker runs there, so the
    Monday run and the sending are checked by database and unit tests.
- Change if: owners want to pick the day, see or edit the email first, or a Follow button;
  or a week should include comments and new ideas.

## 2026-12-22: Phase 7 slice 7 (closing the loop)

- Owner (as proposed, 2026-12-22):
  - **Paid plans only** (`shippedEmails` in core `plans.ts`). Free can still link ideas
    and ship them; the editor says paid plans email the voters, with Upgrade.
  - **Publishing marks the linked ideas Shipped** (open, planned or in progress ones).
  - **A 10-minute wait** (`NOTICE_DELAY_S`) after going from draft to published; unpublishing
    in it sends nothing.
  - **One-click unsubscribe now, per project.** It stops update emails only; verification
    emails still go, as they are asked for each time.
  - **The jobs Worker gets the pages Worker's `VOTER_KEY`** (the same value) to sign the
    links, under a purpose of its own (`unsubscribe/<id>`), so a vote cookie's signature
    is never an unsubscribe token.
  - **One email per voter per post**, however many linked ideas they voted for or wrote;
    each takes one from the month's allowance. Who: confirmed voters with a confirmed vote
    on a linked idea, and the idea's confirmed author. Not customers the owner added
    (unconfirmed), unsubscribed voters, or people who only commented.
  - **When the allowance runs out, sending stops** and the post says "Emailed N of M:
    this month's emails ran out"; the rest are not sent later.
  - **Batches of 100** (one Resend batch call), the job requeueing itself for the next.
- Also decided while building, for the owner to check:
  - **The email's link opens a page that asks** ("Stop emails from Acme?"); only its
    button, or a mail client's one-click post, unsubscribes. Opening a link changes
    nothing, because mail scanners open links.
  - **The job waits by requeueing itself until `notify_after`**, not only by queue delay,
    so the outbox sweep re-sending it early is harmless.
  - **Up to 20 ideas a post**, and only the board's public ideas are saved.
  - **An idea linked after publishing emails only voters not yet emailed about that
    post**; nobody gets a second email for the same post.
  - **An address Resend refuses counts as done**: it is not retried, and its email is
    still counted.
  - **The links point at the post's own project**, read from the database by the app; the
    request's project address is used only to go back to the page.
- Change if: owners want to choose who is emailed, write the email themselves, or send
  later; or Free should get these emails.

## 2026-12-22: Phase 7 slice 6 (changelog)

- Owner (as proposed, 2026-12-22):
  - **A Changelog tab in Project › Feedback**, beside Ideas and Settings; owner and
    members write and publish.
  - **Markdown in a plain textarea with a Preview tab**, not `@mdxeditor/editor` (a large
    client bundle for a few posts a month). Images by https address only; no uploads.
  - **Three fixed tags**: New, Improved, Fixed; up to all three on a post.
  - **The address is suggested from the title**, editable while a draft, fixed once first
    published so links keep working. Editing a published post updates it in place; its
    date stays the first publish, also through unpublishing.
  - **Public pages**: `/changelog` (20 a page, tag filters), `/changelog/<slug>`, and RSS
    (newest 20).
  - **Rendered once, when the copy is built**, through an allow-list; never raw HTML.
  - **KV copy `changelog/<project>`**, the newest 200 posts; older ones stay in the
    dashboard only. Written only when a published post changes.
  - **`changelog_post.board_id`**, not `project_id` as ARCHITECTURE first had: posts live on
    the board, like ideas. No plan limit on posts.
  - **Nothing is emailed or sent on publishing yet** (slices 7 and 10).
- Also decided while building, for the owner to check:
  - **An image whose address is not https shows its description as text**, rather than an
    empty image.
  - **Headings in a post move down a level** (`#` becomes a second-level heading), since
    the page has the title.
  - **The Preview tab asks the server** (the same renderer as the public page, so what
    you see is what's published); it needs only a signed-in person and reads nothing.
  - **A locked board shows "isn't open"** on the changelog, and its post pages and feed are
    not found, as for the Ideas tab.
  - **The feed may be cached for 5 minutes** (`cache-control: public, max-age=300`).
  - **One shared `PostBody`** in `packages/ui` styles the text on the board and in the
    preview, with theme tokens; no typography plugin.
- Change if: owners want uploads in posts, their own tags, scheduled posts, or more than
  200 posts on the public page.

## 2026-12-22: Phase 7 slice 5 (roadmap)

- Owner (as proposed, 2026-12-22):
  - **The owner sets an idea's status** (Open, Planned, In progress, Shipped) on its
    dashboard page; Decline stays apart. Badges show on the board, the idea's page and the
    dashboard list; open ideas get none.
  - **A Roadmap tab at `/roadmap`**: Planned and In progress by votes, Shipped newest
    shipped first (50, then "Show all"). Tabs "Ideas · Roadmap" on both pages.
  - **Shipped ideas leave the Ideas tab**; similar ideas still show them as done
    ("Shipped · N votes"), so nobody suggests them again.
  - **Shipped ideas take no votes** (count kept); comments stay open.
  - **No roadmap switch**: it is on whenever the board is.
  - **A status change sends nothing yet**: voters hear through a changelog post (slice 7),
    webhooks come with slice 10.
- Also decided while building, for the owner to check:
  - **`idea.status_changed_at`** (migration 0036, nullable: no table rewrite) is set by
    every status change, including a merge's decline; ideas never changed use their
    created date. The snapshot carries `shippedAt` only on shipped ideas, so it stays
    `v: 3`.
  - **Planned, In progress and Shipped need an approved idea**: a waiting or declined one
    must be approved first (the database refuses otherwise).
  - **Taking back a vote on a shipped idea is refused too**, so the count stays as it was
    when it shipped.
  - The existing status action takes the new statuses; no new action.
- Change if: owners want the roadmap private, shipped ideas back on the Ideas tab, or
  voters emailed on every status change.

## 2026-12-22: Phase 7 slice 4b (the owner's comment tools)

- Owner (as proposed in slice 4's plan, 2026-12-22): the dashboard's idea page lists its
  comments with Hide / Show and Delete (asks first); a hidden comment leaves the board
  within about a minute (owner changes rebuild at once); each comment on the board has a
  Report link, and the owner sees "Reported (N)" and decides.
- Also decided while building, for the owner to check:
  - **Members can hide and delete comments too**, like the other moderation. Deleting
    ideas stays planned as the owner's alone; a comment is smaller, and removing spam is
    everyday work.
  - **Report needs no email or Turnstile**: it only adds to a count the owner sees and
    changes nothing public (no rebuild, no KV write). It shares the submit limit (10 a
    minute per address, keyed apart). A browser remembers what it reported, so the button
    stays "Reported"; a count raised by a determined person only asks the owner to look.
    It answers the same for a comment that doesn't show, so nothing is learnt from it.
  - **The dashboard's list says "N comments reported"** on an idea while those comments
    show, linking to its comments; hiding or deleting them clears it. No email to the
    owner: a report digest could come with slice 8's emails if wanted.
  - **A waiting comment can only be deleted**, not hidden: it shows nowhere yet.
  - The dashboard lists the newest 500 comments of an idea, as for voters.
  - `packages/db/src/feedback.ts` (331 lines) and the dashboard's feedback page (379) were
    over 300 before this slice and grew by a few lines; `comment-thread.tsx` is 310. Left
    as they are rather than split mid-slice.
- Change if: reports are abused to bother owners (then: one per voter, needing the
  cookie), or owners want an email when a comment is reported.

## 2026-12-22: Phase 7 slice 4a (idea pages and comments)

- Owner (as proposed, 2026-12-22):
  - **Each idea has a page on the board** (`/feedback/<idea id>`): the official reply
    pinned on top, then comments oldest first, then a comment box. The board links each
    title there and shows its comment count.
  - **A merged idea's link redirects** (308) to the idea it joined.
  - **Comments work like votes:** a remembered browser posts at once; any other gives an
    email and Turnstile, and the comment waits for the same emailed link. An unconfirmed
    comment is never shown and is deleted after 30 days. Name optional ("Someone"
    otherwise), plain text only, at most 1,000 characters.
  - **No approval queue for comments**; the owner hides or deletes them instead (4b).
  - **Two PRs:** 4a (pages, the redirect, posting, confirming) and 4b (hide, show, delete,
    a per-comment Report to the owner, the dashboard comments list).
  - **The Papertwig-wide "Report abuse" link waits for the launch checks**: it needs an
    abuse inbox address.
- Also decided while building, for the owner to check:
  - **A second KV copy per idea** (`comments/<slug>/<idea id>`, newest 500) instead of
    comments in the board's copy, so the board stays small; the board carries each idea's
    count, so an idea with none is never read. `idea.comments_due` marks which copies the
    next `board.snapshot` job writes (migration 0035).
  - **The snapshot stays `v: 3`**: `comments` and `merged` are optional fields, so copies
    built before still read.
  - **Others see a comment within about 5 minutes** (the vote rebuild's delay, so a burst
    is one KV write); the commenter sees theirs at once, kept in this browser's
    localStorage for 7 days.
  - **One emailed link for votes and comments.** The `board.verify_email` job carries a
    `kind` (vote by default, so jobs already queued still send) for the email's words;
    opening the link confirms the voter's waiting votes and comments and returns to the
    commented idea's page.
  - **The address limit is shared** with ideas and votes (SUBMIT_LIMIT, 10 a minute).
  - **Moved into 4a from 4b:** a merge moving comments (the merged idea's copy is
    deleted, the target's rewritten) and the 30-day cleanup, since 4a's comments needed
    both.
  - **The snapshot builder moved to `packages/db/src/board-build.ts`**, keeping
    `public-board.ts` under about 300 lines.
- Change if: comments need replies or editing, a board's ideas often pass 500 comments,
  or owners want comments approved first.

## 2026-12-18: Phase 7 slice 3 (owner tools)

- Owner (as proposed, 2026-12-18):
  - **Each idea has a dashboard page** (Project › Feedback › an idea): status, votes, who
    voted (name, address, counted or waiting), the reply, a vote for a customer, merging.
  - **One official reply per idea**, plain text up to 2,000 characters, shown on the board
    as "Reply from {project}" with the date it was last saved. Saving it empty removes it.
  - **Merge moves votes, each voter once**, and declines the merged idea, which shows in
    Declined as "Merged into X". No unmerge; the button asks a second time and says so.
    "Merge into this" sits beside each likely duplicate in the approval queue. The target
    must be on the board; a waiting idea can be merged, not merged into.
  - **Added for a customer:** a vote, or an idea that goes straight onto the board as open
    with them as its author and their vote counted. No email, and their voter stays
    unconfirmed (the hourly cleanup keeps it while it has a vote or an idea).
  - **Owner and members** can use all of these, like approving ideas.
- Also decided while building, for the owner to check:
  - **The snapshot stays `v: 3`**: the reply is optional, so copies built before still read
    and nothing needs rebuilding at deploy. ARCHITECTURE's planned `voter.added_by_owner`
    is dropped: an unconfirmed voter already gets no email unless they ask for a link.
  - **The redirect of a merged idea's link** waits for idea pages (slice 4); today ideas
    have no page of their own on the board. Comments moving with a merge, likewise.
  - **A visitor's vote locks its idea for key share** so a vote racing a merge waits and
    then finds the idea closed, instead of landing on the merged idea.
  - A merged idea can't be approved, replied to or merged again (`merged_into_id` only on a
    declined idea is a database check).
- Change if: owners want to undo merges (would need the moved votes recorded), or a reply
  thread (that is slice 4's comments).

## 2026-12-18: Phase 7 slice 2 (finding ideas)

- Owner (as proposed, 2026-12-18):
  - **The board opens sorted by Top** (most votes; ties to the newer idea). New and
    Trending are links (`?sort=new`, `?sort=trending`), kept with the category.
  - **Fifty ideas at a time**, with "Show more"; the search covers all of them.
  - **Similar ideas match titles only**, while a title is typed and in the approval queue.
  - **The approval queue compares a waiting idea with the ideas on the board only.**
  - **MiniSearch** (MIT, 7.2.0, about 5.6 kB gzipped, no dependencies) in `packages/core`.
- Also decided while building, for the owner to check:
  - **Trending without a daily job:** the snapshot (now `v: 3`) keeps each idea's votes per
    day for the last 7 days (UTC); the page drops the days passed since it was built. Any
    vote rebuilds the snapshot, so those days had none and the count is exact.
  - Search needs every word typed (a word's start or a small typo counts) and keeps the
    chosen order. Similar ideas need at least half of the title's meaningful words (common
    words like "add", "the", "please" are ignored) and show at most three, each with its
    Vote button, so a visitor can vote instead of posting a duplicate.
  - The vote's email box is no longer a `<form>` (a fieldset with its own button and
    Enter), so it can sit inside "Suggest an idea".
  - The search box keeps words typed before the page's script ran (a slow phone).
- Change if: boards outgrow 2,000 ideas on the page, or similar ideas miss or over-match
  in real use (tune the stop words or the half-the-words rule).

## 2026-12-18: Phase 7 slice 1b (confirmed voting)

- Owner (as proposed, 2026-12-18):
  - **A browser is remembered by a signed cookie** (`pt_voter`: the voter's id and an
    HMAC with a new secret, `VOTER_KEY`, pages Worker only; host-only, HttpOnly, a year).
    Rotating the key only forgets browsers; the votes are rows.
  - **Each vote is confirmed on its own** (`vote.confirmed_at`): a vote from a browser
    not remembered waits for a new emailed link, even when that address was confirmed
    before, since anyone could type it. ARCHITECTURE's "counted while the voter is
    confirmed" is replaced.
  - **No skip for a browser confirmed on the project's waitlist** for now (PRODUCT keeps
    it as later).
  - **Vote rebuilds wait `VOTE_REBUILD_SECONDS`** (pages config, 300, not secret): the job
    is sent with that delay, so a burst of votes is one KV write. 60 once on Workers Paid.
  - **Writing an idea does not vote for it.**
- Also decided while building, for the owner to check:
  - `VOTE_REBUILD_SECONDS` stops at 480: past the 10 minutes after which a waiting
    rebuild counts as lost, every vote would add another job.
  - The owner's and members' changes now always add a rebuild job, even while a vote's
    delayed one waits, so they still show at once (`queueBoardSnapshots(..., { force })`).
  - The page sends the state wanted (`vote: true | false`), never a toggle, so a retry or
    double click ends the same. Taking a vote back needs a remembered browser; without one
    the page says the browser no longer remembers the email.
  - Which ideas this browser voted for lives in its localStorage (no query per view);
    waiting votes turn into votes when the link is opened in the same browser. The
    counts on the board lag by up to `VOTE_REBUILD_SECONDS`, and the page says so after
    confirming.
  - The confirm page reads no database: a dead link is found when it posts.
  - A new link at most every 10 minutes per voter (the waitlist's wait); the link is
    live 7 days and works once. Over the email allowance nothing is sent and the votes
    wait, as waitlist signups do.
  - The hourly check run deletes votes waiting more than 30 days, and voters never
    confirmed in that time with no idea and no vote left (their ideas keep them).
  - Votes share the submit rate limit (10 a minute per address), keyed apart (`vote:`,
    `voter:`); a voter can need a pause after ten quick votes.
  - The dashboard shows each idea's confirmed votes; never who voted.
- Change if: KV writes or Neon hours run short (raise the delay), voters complain about
  confirming again in a new browser, or the rate limit gets in honest voters' way.

## 2026-12-18: Phase 7 slice 1a (board, ideas, approval queue)

- Owner (as proposed, 2026-12-18):
  - **The board is off until the owner opens it** (Project › Feedback, "Open feedback
    board"). Settings can close it again (its page is then not found; nothing is deleted)
    or stop new ideas.
  - **Rebuilds:** the owner's and members' changes rebuild the snapshot at once; votes
    (slice 1b) at most every 5 minutes on Cloudflare's free KV (1,000 writes a day), every
    minute once on Workers Paid at launch.
  - **No snapshot in KV:** the pages Worker reads the board from Postgres once and queues
    a rebuild, as a form reads its version when KV has no copy. This also lets the e2e
    tests run without the jobs Worker. The phase's "no Postgres query" check reads "only
    when the snapshot is missing".
  - **Members approve and decline ideas** and edit the board's settings; deleting ideas
    comes later and will be the owner's.
  - **`/feedback`, `/roadmap` and `/changelog` are reserved** for the board: no form may
    take them (core RESERVED_FORM_SLUGS). Migration 0032 renames any form that had one to
    `<slug>-form` (`<slug>-form-<first 8 of its id>` when that is taken in the project); its
    old link stops working (no paying customers yet).
- Also decided while building, for the owner to check:
  - A plan saved by a billing webhook or the regular check rebuilds every board of that
    account (the badge and project locks are in the snapshot); its jobs wait for the
    outbox sweep (the billing code has no queue binding at hand), so up to a check run.
    Deleting a project or workspace rebuilds the account's other boards too (a lock can
    lift).
  - The snapshot holds the 2,000 newest approved ideas at most (about 4 MB at the longest,
    KV allows 25 MiB); the dashboard lists 500 per group.
  - A filled honeypot is answered as success and nothing is stored (forms store it as
    spam; an idea has no spam list yet).
  - Two clicks on "Send idea" are stopped in the page; there is no idempotency key, so a
    retry after a lost reply can store the idea twice (the owner declines one).
- Not in 1a: the report-abuse link (none on public pages yet; Phase 7 slice 4 and the
  launch checks), votes, deleting ideas.
- Change if: KV writes or Neon hours run short (rebuild less often), or a board needs
  more than 2,000 public ideas.

## 2026-12-18: Phase 7 plan (Acorn Feedback)

- Owner (as proposed, with the search changed to both kinds of matching):
  - **One board per project**, on the project's pages host (`/feedback`, `/roadmap`,
    `/changelog`); categories instead of several boards.
  - **A vote counts once the voter confirms their email** by link; the browser is then
    remembered, so later votes are one click. Not counting at once: 200 typed addresses
    would otherwise top the board until a cleanup. One voter per inbox per project
    (canonical email, as waitlist referrals); one vote per voter per idea (unique key).
  - **Similar ideas and search do word and typo matching** ("theme" finds "themes",
    "drak" finds "dark") **in the visitor's browser** with MiniSearch (MIT, no
    dependencies, 7.2.0 of 2025-09; installed in slice 2), over the ideas already on the
    page. Not Postgres full-text search or `pg_trgm`: a query per key press would keep the
    database awake.
  - **Votes the owner adds** for a customer count at once; that address gets no email
    until its owner confirms it, so the board can't be used to email strangers.
  - **Merge** moves votes (each voter once) and comments, and redirects the merged idea's
    link; **no unmerge** (rare, and merges of merges make it hard).
  - **Public pages** show a name only if the person gave one, vote counts but no voters,
    never an email.
- **Database compute** (owner, 2026-12-18: Neon free plan, limited compute hours): board
  pages read only a KV snapshot, rebuilt at most once a minute after a change; vote counts
  others see may lag by up to a minute. No counter row updated per vote, which is also the
  phase's "no hot row" answer. No new frequent cron touches the database.
- Doc fixes: PRODUCT skipped a voter's confirmation if the email was confirmed on the same
  project's waitlist, which let anyone vote as that address; now only when the same
  browser confirmed it. ARCHITECTURE's `idea.vote_count` and `vote.voter_hash` are
  replaced by `voter` rows (emails are needed to tell voters an idea shipped) and counts
  from `vote`.
- Change if: customers want several boards, voter lists or unmerge; a board grows past
  what a snapshot and the browser search handle (thousands of ideas); or vote counts must
  be live. Forms could also move to snapshot-only reads to save compute hours (not in
  this phase).

## 2026-12-18: The jobs Worker lets the database sleep

- Found while planning Phase 7: the jobs Worker's minute task queried Postgres every
  minute (outbox sweep, waitlist positions, webhook sends; billing and domain checks every
  10 and 5). Neon's free plan gives 100 compute hours a project a month and sleeps only
  after 5 minutes without a query, so the database never slept: at the smallest size,
  about 180 hours a month, enough to suspend each project around the 16th.
- Owner (as proposed, 2026-12-18): the regular checks run every `CHECK_EVERY_MINUTES`, a
  setting in the jobs Worker's config, 60 for now, always in minute 7 with the analytics
  rollup. Lower it once revenue pays for more database time; no code change.
- Work people wait for moves to queue messages instead of polling: a response's webhook
  deliveries are sent as soon as the fan-out saves them, each retry gets a delayed
  wake-up at its time, a full run starts another; a waitlist confirm, leave or removal
  nudges positions a minute later (again a minute later while one still waits for its
  minute); a new domain, Check now or Reconnect is followed every 5 minutes for an hour.
- What gets slower, only when something fails: an outbox row whose queue send failed, a
  lost Dodo webhook (the billing check) or a lost queue message waits for the next check
  run (up to an hour, was 3 to 10 minutes); a live domain that breaks is noticed within
  an hour (was 5 minutes); abandoned uploads stay up to an hour longer. The first request
  after a quiet spell waits while Neon wakes (Neon says a few hundred milliseconds; not
  measured here).
- Queue use falls: the minute task's own messages go from about 18 an hour per
  environment to 2 (the Workers free plan includes 10,000 queue operations a day).
- Why: about 15 to 20 compute hours a month with no traffic instead of about 180, on the
  free plan, without a new host. Change if: revenue pays for Neon time (lower the setting),
  or the host changes to one without a compute meter.

## 2026-12-18: Phase 6b exit gate, how members are covered

- Members are covered by testing how the workspace is chosen, not by repeating every
  table's A/B test for a member. Every tenant query already takes a `workspaceId`
  (`tenant.test.ts`), each table already has a test that workspace A can't read or write
  B, and the dashboard gets its `workspaceId` only from `ensureWorkspace`, from the
  login's memberships (only `workspace.ts` makes one). So a member is safe for every
  table once his workspace is always one he belongs to, and what he may do there is
  checked by role (`owner-only.test.ts`).
- Why: one set of tests at the single point a member's access is decided, rather than a
  copy per table that would test the same code again.
- Change if: a route gets a workspace any other way (from the link, a header or an API
  key, as Phase 8b's MCP server will), or roles beyond owner and member arrive.

## 2026-12-17: Phase 6b slice 4, extra seats

- Owner (as proposed): extra seats are $10 a month or $100 a year each, a Dodo add-on on
  the same subscription in the plan's interval, sold on Starter and Pro, at most 20. More
  are charged for the rest of the period now on monthly as on yearly, and count once paid:
  unlike extra domains ($3, free until the renewal), adding and removing a $10 seat before
  each renewal would otherwise never be billed. Fewer apply at the renewal and remove
  nobody: past the seats, no new invites, and invites still waiting can't be accepted
  until there's room. Called "seats" on screen, matching "3 of 3 seats used"; the
  variables are `DODO_ADDON_SEAT_*` and the column `extra_seats` (the plan said "invite";
  renamed before anything existed, to match the screen).
- One PR: the add-on code now handles both extras by kind (`setExtras`, `previewExtras`),
  rather than a copy for seats. Every change to the subscription carries both kinds.
- Why: one subscription, one renewal date; the gap accepted for domains is not worth
  accepting at $10.
- Change if: people want seats on a different interval from the plan, or Dodo bills add-on
  proration differently from its preview (to check on preview).

## 2026-12-17: Phase 6b slice 3b, how an invite is accepted

- The invite page never takes an address from the visitor: its sign-in button emails a
  magic link to the invited address, which returns to the page; Join checks the signed-in
  address against the invite. Someone signed in as another address is told so and offered
  Log out, which comes back to the invite.
- Invite tokens reuse the waitlist's token helpers (32 random bytes, SHA-256 stored).
- A resend makes a new token and starts the 7 days again. An expired invite can be resent
  if a seat is free.
- Joining adds no workspace of the person's own; one is made if they later leave.
- Why: one rule for who may join (the address the owner typed), and no new auth code.
- Change if: invites by shareable link (no address), or roles beyond owner and member.

## 2026-12-17: Phase 6b slice 3, members and invites in two PRs

- Owner (as proposed): 3a the member role and Settings › People, 3b invites. Invite links
  carry a random token and `invitation` stores only its hash (a new `token_hash` column in
  3b). At most 20 invite emails per account a day and a resend at most once an hour, since
  invites email any address. Renaming the workspace is the owner's. A member doesn't see
  the Plan tab or Upgrade links.
- Moving responses to Spam and back stays open to members: it is reading and sorting,
  not deleting.
- Why: the security part lands first, reviewable on its own; a leaked database row cannot
  join a workspace; invites cannot be used to spam.
- Change if: members need their own roles beyond owner and member.

## 2026-12-17: Phase 6b slice 2, which workspace is open

- The open workspace is per login, kept in Better Auth's `session.active_organization_id`
  (the organization plugin's own column), not a cookie: it can only name a workspace the
  person belongs to, and nothing new is stored in the browser. Two devices can have
  different workspaces open.
- A new workspace counts against the maker's own plan, not the open workspace's: it is
  theirs, so a member of someone's Pro workspace on Free can still make only one.
- Why: smallest change that keeps the workspace id from the server, never from a request.
- Change if: links need to name a workspace (then a workspace part in the URL).

## 2026-12-17: Phase 6b plan (workspaces and invites)

- Owner (all as proposed):
  - **Members** create and edit projects and forms, publish and read responses. They never
    reach billing or the plan, export, deleting anything, invites, custom domains or
    webhooks (webhooks send data out, like export; domains touch DNS and paid extras).
  - **Invites** by email link: 7 days, once, only for the invited address; the owner can
    resend, cancel and remove; a member can leave. A person in two of the owner's
    workspaces counts once; a pending invite takes a seat; invite emails don't use the
    month's emails.
  - **After a downgrade** workspaces and people stay; nothing new past the limit.
  - **Extra invites** $10 a month or $100 a year each.
  - **Monthly usage per account:** a new `account_usage` table keyed by the owner, beside
    the workspace's own counters. Deleting a workspace doesn't give its month back, so a
    limit can't be reset by deleting and making a workspace. Things that exist (projects,
    webhooks, domains, files) are counted live, so deleting one frees its place.
- Why: the account pays, so its limits must not multiply with its workspaces.
- Change if: workspaces need their own budgets inside an account.

## 2026-12-17: Phase 6 exit gate, a provider change stays contained

- No change of provider is planned: Dodo stays. The exit gate asks that one would need
  only a new adapter and a plan for moving customers. Checked: everything Dodo's is in
  `packages/billing`, the variables and the route, except Dodo's webhook event names in
  core, now `packages/billing` `dodo-events.ts` (the interface's `webhookEndpoint` answers
  a neutral problem), and a `"dodo"` fallback in the app's webhook, removed. The
  processor's name on the Plan page is one constant. The plan is ARCHITECTURE.md
  "Changing the payment provider": both adapters side by side, people moved one at a
  time at renewal.
- Why: a provider can change its fees, its countries or its terms; the cost of moving
  should be known before it is needed.
- Change if: a provider change is planned. Then build the adapter choice per row first.

## 2026-12-17: Slice 4b (badge, response emails, views meter)

- Owner (all as proposed):
  - **The badge switch is per form**, the one already in Settings › Display, shown by
    default.
  - **Instant response emails** ("Email me on every response", per form) are at most 100
    per form per hour; past that the daily summary covers them. Like the summary, they
    name the form and link to the response, never the answers.
  - **Views are never blocked**: pages keep working past the plan's views, and the owner is
    warned by a dashboard banner and one email at 80% and at 100% each month.
  - **Monthly views are summed from `stats_daily`** (the hourly rollup behind Form ›
    Analytics), not counted again in `usage_counter`, so the meter and Analytics agree.
    ARCHITECTURE's "view caps (later, in `usage_counter`)" is changed to match.
- **A thank-you email to the person who responded** (owner, added to 4b), on Starter and
  Pro, off by default, in Settings › Emails:
  - It goes to the answer of one Email question (chosen automatically when the form has
    one, picked when it has more; none without one).
  - Waitlists don't get it: they already send a confirmation.
  - Fixed heading "Thanks for your response to <form>", the owner's optional message
    (plain text, 500 characters, no web addresses) and a footer saying why it came.
  - No copy of the answers: someone may type a stranger's address.
  - One per address per form per day. It shares the 100 per form per hour and counts
    against the month's emails; over the allowance it is skipped, not sent later.
  - Replies are not taken in V1 (no-reply sender), keeping the owner's address private.
- **No migration**: the three settings live in the form's definition with the others, so
  they go live when the form is published, and a downgrade to Free stops them without
  losing them (core `withPlan`). The 80% and 100% emails are sent once a month by giving
  their outbox row an id made from the workspace, month and level.
- **Why:** blocking a customer's live page during a traffic spike would hurt them most at
  the worst time; one count of views avoids two numbers that disagree; the thank-you email
  goes to an address any visitor types, so it carries nothing private, no links of the
  owner's and strict caps. **Change if:** customers ask to reply to thank-you emails (then
  a reply-to of the owner's choosing), to get answers in the instant email, or abuse of the
  views allowance needs a hard stop.

## 2026-12-16: An MCP server in V1, after Phase 8, on Starter and Pro

- Owner: customers bring their own AI (Claude, ChatGPT, Cursor); we run none. **What:**
  an MCP server as Phase 8b (`docs/phases/08b-mcp.md`), after all three tools exist and
  before launch, on Starter and Pro only. PRODUCT's "public API" in Not in V1 now reads "a
  public REST API and API keys"; MCP with OAuth sign-in is in. Proposed with it, to confirm
  when the phase is planned:
  - a separate `papertwig-mcp` Worker with its own off switch;
  - OAuth through Better Auth's MCP and CIMD plugins, one workspace per connection;
  - scopes read, responses, write and publish;
  - drafts by default, publishing confirmed in two steps;
  - no deletes, emails, webhooks, domains or billing through MCP;
  - visitor-written text returned in a marked field;
  - every write audited, connections revocable.
- **Why:** form, feedback and testimonial tools already ship MCP servers (Typeform, Tally,
  Jotform, Paperform, Canny, Featurebase, Senja), so customers expect it. Our business
  logic is in `packages/core` behind workspace-scoped repository functions, so tools reuse
  it with every limit. Paid plans only because Free accounts are the cheapest to abuse
  (AI-made forms at scale, phishing), because it is a reason to upgrade, and because Canny
  does the same. With no way to send data out through our tools, a prompt injection in a
  visitor's answer cannot use us to exfiltrate. **Change if:** the slice 0 spike shows
  Better Auth's MCP plugin or the MCP SDK v2 cannot run on Workers (then
  `@cloudflare/workers-oauth-provider`), Free users ask for it often enough to outweigh the
  abuse risk (then read-only on Free), or the MCP specification moves on from 2026-07-28.

## 2026-12-16: Preview gets its own custom hostnames zone, papertwigstg.page

- Owner: preview must handle custom domains like production, to verify them there.
  **What:** preview's customers' domains go through a separate zone, `papertwigstg.page`
  (registered by the owner at name.com for a year, on Cloudflare in the same account), with
  its own Cloudflare for SaaS setup, fallback origin, `customers.` CNAME target, `*/*` route
  to the preview pages Worker, and a token limited to that zone. Preview forms stay on
  `<project>--preview.papertwig.link`. **Why:** a zone has one `*/*` route and one custom
  hostname list. Sharing `papertwig.link` would send preview's custom domains to the
  production Worker (404) and let preview's token change production's hostnames; a route per
  hostname works only when the customer's record is DNS only (Cloudflare's hostname
  routing docs), so it would not test what production runs. A subdomain can't be its own
  zone below Enterprise. **Also:** `*/*` in a local build sends every request, static files
  included, to the Worker (the local runtime turns routes into local ones and `*/*`
  matches localhost), so the e2e build drops the pages routes (`PAPERTWIG_E2E_BUILD`);
  deploys keep them. **Change if:** the domain lapses (renew it, or move preview to another
  zone by changing `customHostnamesZone`).

## 2026-12-16: Extra custom domains, $3 a month or $25 a year (Phase 6 slice 6)

- Owner: Pro includes 5 custom domains; more cost $3 a month or $25 a year each (the
  first draft said $2, too little for Cloudflare for SaaS at $0.10 per hostname past 100,
  support and the certificate checks). **What:** a Dodo add-on on the same Pro
  subscription, one per interval, its quantity the number of extras; one bill, following
  the plan's interval (no monthly extras on a yearly plan, or the reverse). One more now:
  monthly free until the renewal (`do_not_bill`), yearly the prorated rest of the year,
  counted only once paid (`prevent_change` on a failed payment). One fewer waits for the
  renewal, so what was paid for keeps working. A switch between intervals moves the extras
  to the other add-on; a switch to Starter drops them, and the notice says so. Past the
  new allowance after a renewal, the newest domains pause (nothing deleted). **Why:** one
  subscription means one renewal date and one place to cancel; Dodo add-ons exist for
  this. Free extras until the renewal on monthly keeps the change simple for a $3 item;
  a year's prorated amount is worth charging now. **Known gap, accepted (owner,
  2026-12-16):** on monthly, adding one and removing it before the renewal is never
  billed, and repeating that each month keeps an extra domain free. Yearly has no gap
  (paid upfront). Nothing keeps a history of extras changes, so to spot it: in Dodo, a
  Pro monthly customer whose renewals never include the add-on although they had extras
  during the month; or this query a day or two before renewals, the same accounts
  showing up month after month:
  `select user_id, extra_domains, scheduled_extra_domains, current_period_end from
  subscription where plan_key = 'pro' and interval = 'monthly' and
  scheduled_extra_domains < extra_domains;`. The fix, for everyone at once, is to bill
  monthly like yearly (`prorated_immediately` in `setExtraDomains`, the rest of the month
  now). Capped (owner, 2026-12-17): at most 15 extras on Pro, its 20 projects minus the 5
  included (core `maxExtraDomains`), since each domain needs a project; this also stops
  anyone paying for extras no project can use, and limits the gap to 15 domains, at most
  $1.50 a month at Cloudflare past our first 100 hostnames. **Change if:** that pattern shows up, owners want extras on a
  different interval from the plan, or Dodo bills add-on proration differently from what
  the preview shows (to check on preview: not yet tried against Dodo).

## 2026-12-16: Custom domains through Cloudflare for SaaS (Phase 6 slice 6)

- Owner approved the plan. **What:** one subdomain per project (Starter 1, Pro 5), no apex
  domains (Enterprise only at Cloudflare). The customer proves the name with our own TXT
  record before anything is made at Cloudflare, then points a CNAME at
  `customers.papertwig.link`. The first account to prove a name keeps it; unproven claims
  expire after 3 days, so nobody can squat a name. Only the jobs Worker holds the
  Cloudflare token; the app queues `domain.check` and `domain.remove` outbox jobs. The jobs
  Worker checks domains not live every 5 minutes and live ones daily, and lists live hosts
  in KV for the pages Worker, whose production route becomes `*/*` on the zone. Both
  addresses keep working. A domain past the plan (oldest kept) or on a locked project is
  paused, not deleted; Reconnect brings it back. **Why:** Cloudflare for SaaS gives free
  certificates and needs no per-customer route; the TXT check stops one customer taking
  another's hostname at Cloudflare; keeping the token in one Worker keeps it off the
  request path. **Turnstile:** its widget runs only on hostnames listed for it, and the
  list can't grow per customer, so on a custom domain the widget runs in a frame from the
  project's `papertwig.link` host, which posts the token to the parent (origins checked
  both ways). **Change if:** customers need apex domains, or Turnstile allows any hostname.

## 2026-12-16: Projects past the plan's limit are locked (replaces "extra projects stay live")

- Owner: after a downgrade nothing is deleted, but the newer projects stop working as forms.
  **What:** the oldest projects up to the plan's limit (by creation time, then id) stay
  live; each newer one is locked. Its forms' pages say "This form isn't taking responses
  right now", the submit and upload routes refuse it (403, before Turnstile), and the
  events route counts no views. The dashboard still shows, exports and deletes everything,
  marks the project Locked, and says how to unlock it (upgrade, or delete an older
  project). Waitlist confirm and leave links keep working, and webhooks already follow the
  same oldest-first rule. Custom domains will too (slice 6). **How:** the lock is never
  stored: `isLocked(olderProjects, limit)` in core, with the count of older projects read in
  the same query as the public form, so upgrading or deleting unlocks at once.
  **Why:** a downgrade that kept every project live would make the limit meaningless, and
  deleting customer data on a plan change is not acceptable. Oldest first keeps the
  projects people have had longest, and it needs no choice screen.
  **Change if:** owners ask to choose which projects stay live.

## 2026-12-16: Billing check (Phase 6 slice 5)

- Owner approved the plan. **What:** every 10 minutes the jobs Worker reads a few
  subscriptions again from Dodo and saves them with the webhook's own lock-read-save, looks
  up customers whose checkout never produced a saved subscription, and once an hour checks
  our webhook endpoint at Dodo. It emails the owner (`ALERT_EMAIL`) when it fixed a row,
  found the endpoint missing, disabled or short of events, or could read nothing. **Why:**
  Dodo retries a failing webhook for about 38 hours and then stops without telling anyone,
  and its dashboard sends no email about failing endpoints; a plan that is wrong in our
  database is either revenue lost or a plan given away. Fixing through the same
  lock-read-save means the check can't make anything worse than a webhook could.
- **Where it runs:** in the jobs Worker, not the app. The app Worker's entry is vinext's
  fetch handler (no cron), and the Workers Free plan allows 5 cron triggers per account,
  4 already used by the jobs Workers (preview and production). The Dodo adapter and
  webhook code moved from `apps/app/lib/billing` to `packages/billing` so both Workers use
  one copy; the jobs Worker gets the six `DODO_*` values (not the webhook key).
- **As a queue message, not in the minute task:** the Free plan allows 50 outside requests
  per run and the minute task's customer webhooks may take 36; a check run makes up to 15.
- **How much:** 5 subscriptions (waiting upgrades first, then oldest checked) and 2
  customers per run, 720 and 288 a day: every subscription is seen at least daily until
  there are about 700. Ended ones are checked for a week (the grace week, refunds).
- **Drift is any save that changed our row** (`saveSubscription` now answers "unchanged"
  and writes nothing when the row already matches). A check can beat a webhook by seconds
  and report a false one; the email says so. Change if: those false alerts become common
  (then count drift only on rows unchanged by a webhook for an hour).
- **Alerts:** one email of each kind a day at most (Resend idempotency key
  `billing-alert:<kind>:<day>`); ids only, never names or emails. A run with some reads
  failing only logs; one with every read failing alerts (Dodo down or the key refused).
- The API key needs Webhooks: Read for the endpoint check (the test key had no such scope on
  2026-12-16: 403, logged until the owner adds it). Change if: Dodo adds delivery logs to
  its API; then failed deliveries can be alerted on directly.

## 2026-12-16: Plans while payments wait, and a week's grace (replaces "on hold is Free at once")

- **Why:** payments by Indian card or UPI after checkout are taken under an RBI e-mandate:
  the bank sends a pre-debit notice and debits about 48 hours later (Dodo's India docs). A
  checkout is instant because the customer approves it there. An upgrade's payment
  therefore waits about two days.
- **Upgrade** (owner): the new plan is given at once while its payment processes. Dodo moves
  the subscription only once the payment succeeds (`prevent_change`), so on success the plan
  stays and on failure it goes back to exactly the old plan and interval, with a notice.
  Given for 4 days at most if Dodo never answers (Dodo: within about 51 hours). Not Dodo's
  `apply_change` for upgrades: it can't be undone, and Dodo would renew at the new price.
- **Downgrade** (owner): at the period's end Dodo moves the plan whatever the payment does
  (`apply_change`), so a failed payment is retried at the lower price, never the plan the
  person asked to leave.
- **First checkout still processing:** its plan for 3 days; Free if it fails.
- **Failed payment** (owner): the plan stays 7 days from the first failure, whatever Dodo's
  status meanwhile (past due, on hold, or cancelled by Dodo), then Free; nothing is deleted.
  A cancel the person chose gets no grace: the plan ends with the period. Change if: Dodo's
  own retries prove shorter or longer than customers need.
- **Mandate limit** (owner): new checkouts register Indian-card mandates at ₹25,000
  (`mandate_min_amount_inr_paise`), not Dodo's ₹15,000, so monthly to Pro yearly (about
  ₹20,000) isn't refused. Existing subscribers keep theirs; a refused upgrade goes back.
- Schema: migration 0025 (owner approved). Dodo's `payment.*` events are now handled.

## 2026-12-16: Phase 6 slice 4a (switching plans, keeping a plan)

- **Slice 4 is split** (owner): 4a lets a subscriber switch plan or interval, undo a cancel or
  a waiting switch, and see what is set to happen; 4b brings the badge toggle, instant
  response emails, the views meter and notice, and a downgrade test.
- **Switching up charges now, switching down waits** for the period's end, as Dodo's
  proration works; monthly to yearly counts as up, yearly to monthly as down. A failed
  payment leaves the plan as it was (`prevent_change`). Change if: customers ask to move
  down at once with a credit.
- **On hold is Free at once, deleting nothing** (owner): Dodo's past_due retries are the
  grace. The page asks the owner to update their card in Manage billing. Change if: Dodo's
  retry window turns out too short for real customers.
- **Extra projects after a downgrade stay live** (owner); only adding more is blocked (4b
  checks it). **The badge shows by default on paid plans** and the owner switches it off (4b).
- **After a change the app reads the subscription again from Dodo** and saves it, under the
  webhook's lock, instead of waiting for the webhook, so the page is right at once.
- **Moving to Free is cancelling**, in Dodo's portal, keeping the plan to the period's end;
  the Plan page has no Switch to Free.
- Schema: `subscription` gains interval, cancel_at_period_end and the scheduled switch
  (migration 0024; owner approved).

## 2026-12-16: Phase 6 slice 3 (policy drafts, pricing page)

- **A public `/pricing` page and a plain home page now** (owner), not in Phase 12: Dodo
  Payments reviews the live site for prices with billing periods, the four policies, a
  contact address and a product description that matches its form. Phase 12 still designs
  the real home and pricing pages.
- **Pages show "Last updated", not a DRAFT banner** (owner): a banner could hold Dodo's
  review. That they are drafts is recorded here and in PROGRESS; the adviser's review stays
  in Phase 12.
- **Refunds** (owner): a full refund within 7 days of the first payment for a plan, or of a
  yearly renewal; monthly renewals and unused time aren't refunded. Cancel any time and keep
  the plan to the end of the paid period: "Allow Immediate Cancellation" is off in Dodo's live
  mode (owner); test mode keeps it on for trying things on preview. Dodo issues refunds as
  merchant of record.
- **Seller:** an independent developer in India (owner), Indian law. A legal name and city go
  in `SELLER` (`(site)/legal.tsx`) when the owner gives them. Accounts are for people 18 and
  over (owner).
- **Checkout asks for the terms** (`require_terms_acceptance`): Dodo keeps the acceptance on
  the payment, which helps against chargebacks. Dodo refuses such a session while the brand
  has no policy links, so the owner sets them before this deploys.
- Written in our own words; no other site's policy text is copied (AGENTS.md). Basecamp's
  open policies are CC BY 4.0, which is not on our licence list. Not legal advice.

## 2026-12-16: Billing on in production; the deploy switch removed

- `PAPERTWIG_BILLING=off` only left the Dodo secrets out of the config so a deploy wouldn't
  require them; a Worker that already had them kept receiving them, so it never turned
  billing off. The production Worker has the seven live values (2026-12-16), so the switch
  went: every deployed app Worker declares and has them.
- Production billing is on in live mode (owner). Live payments fail until Dodo approves the
  account, which the owner does just before launch (Phase 12); until then only
  `SIGNUP_EMAILS` (the owner) can sign in there, and testing happens on preview. Change if:
  sign-ups open before approval; then the live secrets come off the production Worker.

## 2026-12-16: Production deploys with billing off until live Dodo values

- `cf deploy` fails while any declared secret is unset; there is no optional secret. The
  deploy workflow sets `PAPERTWIG_BILLING=off` for production, and the app's config then
  declares no Dodo secrets, so a fix or a legal page can ship before Dodo approves live mode.
  Preview and local builds leave it unset (on). Change when: the production Worker has the
  seven live values; then set it to `on` in `deploy.yml` (or remove the switch).

## 2026-12-16: Phase 6 slice 2 (billing webhooks)

- **Read the subscription again for every event** (owner). Under an advisory lock per
  subscription, in the event's transaction, so the order events arrive in never matters and
  two events cannot write an older state last. Replaces ARCHITECTURE's "compare timestamps,
  refetch when equal". Cost: one Dodo API call per event; if Dodo is down the event answers
  500 and is retried. Change if: Dodo's API limits bite at our volume.
- **Past due keeps the plan** (owner): Dodo is still retrying the renewal inside its grace
  window. On hold, after it, is Free until slice 4 decides grace. Change if: slice 4.
- **Refunds and disputes mirror Dodo** (owner): we read the subscription of the payment and
  store whatever Dodo says; no downgrade of our own. Both are logged as warnings to notice.
  Change if: disputes need an action from us.
- **Starter to Pro for someone already subscribed** waits for slice 4 (owner; Dodo's change
  plan API, prorated); until then the Plan page says moving between paid plans opens soon.
- **The webhook key is apart from the six billing values**: without it checkout still works
  and webhooks get 503, so Dodo retries until it is set. The signature check is our own call
  to `standardwebhooks` (core `webhook-verify.ts`), not the SDK's `unwrap`, which skips the
  check when no headers are passed.
- **`billing_event` keeps no body**: only the delivery id, type and time; the body names
  the customer and their email. Events that change no plan are not recorded.

## 2026-12-16: Phase order, launch last

- **New order** (owner): 6 billing and domains, 6b workspaces and invites, 7 Acorn
  Feedback, 8 Dandelion Testimonials, 9 UI, checks and docs, 10 templates, 11 pricing
  check, 12 launch. All three tools launch together. Old numbers in earlier entries and
  in PROGRESS history: old 7 (launch) is 12, old 7b is split into 9 (UI, checks, docs)
  and 10 (templates), old 8 (Feedback) is 7, old 9 (Testimonials) is 8. Change if: the
  owner wants to launch sooner with fewer tools.
- **No paying-user gates before launch** (owner: "ignore that 20 user thing"). Feedback no
  longer waits for 20 paying users or interviews with five; the "30% use two tools" gate is
  gone because every tool ships at launch. The churn gate for new tools stays, after launch.
- **Legal pages drafted in Phase 6** (owner), slice 3, because Dodo may ask for policy links
  before approving the account; launch makes them final after the owner's review.
- **Feedback and Testimonials scope** (owner), with Canny and Senja as product references
  only. Feedback adds categories, sort and search, similar ideas while typing, merging
  duplicates, one official reply per idea, ideas and votes added for customers, and an
  email to voters when a linked changelog post ships. Testimonials adds tags, search and
  filters, testimonials from form responses with consent, several walls and widgets with
  chosen sets, a single-testimonial embed and review markup. Later the same day the owner
  added comments on ideas and weekly email digests (off until switched on per board) to
  Feedback, and social posts (X, Reddit, LinkedIn) to Testimonials: added by hand with a
  link to the source and shown in the platform's style, never fetched or scraped. The card
  uses a small platform icon, colours and layout but no copy of the platform's interface
  (AGENTS.md forbids copying logos; licence and brand rules checked in Phase 8), and the
  owner ticks that they have permission to show the post, recorded as consent. Still
  out: private boards, AI, video hosting, importing from other platforms.
- **Landing pages move to launch** (owner): `/feedback` and `/testimonials` are built with
  the home, pricing, `/forms` and `/waitlist` pages in Phase 12.

## 2026-12-16: Fewer e2e runs, 2 workers

- **Playwright runs 2 workers** (owner). With Playwright's default (half the cores, 4 here)
  two full runs timed out at random under load (144/147, 138/147; load average up to 28 on
  8 cores; every failing spec passed alone). With 2: 146/147 in 7.0 min against 8.7.
  Change if: CI or a faster machine is steady with more.
- **During a slice, `pnpm e2e:quick` plus the specs it touches** (owner). The full suite
  (147 tests) runs once before a pull request and at each phase's exit gate; CI still runs
  it on every pull request. Why: a full run per change cost 9 minutes and chasing timeouts.
  Change if: a bug the full suite would have caught reaches a pull request.
- **Pruned only duplicates** (owner approved removals): `form-submit.spec` lost its cap and
  honeypot tests (form-responses.spec, submission.db.test.ts and response-digest.db.test.ts
  cover both), `projects.spec` its taken-address step (project.db.test.ts), and the sign-in
  and not-found size checks the sizes a smaller one in the same layout already covers
  (147 to 141 tests). The rest are user flows or authorisation checks, so pruning saves
  little; the time comes back from `pnpm e2e:quick` and 2 workers. Change if: a test turns
  out to repeat a unit or database test.

## 2026-12-16: Phase 6 slice 1 (billing interface, Dodo checkout and portal)

- **The account pays, not the workspace** (owner). `subscription` and `billing_customer`
  are keyed by user; a workspace's plan is its owner's subscription's while active,
  otherwise Free (core `planOf`). Plan limits cover all of a person's workspaces together
  (owner: "shared across account"). New limits in `plans.ts` and PRODUCT.md: workspaces
  1/3/5 and invites 0/3/5 (people in total across the account's workspaces), extra invites
  $10 each a month on Starter and Pro. More workspaces and invites are not built: every
  account still has one workspace and no invites, so nothing enforces those numbers yet and
  the Plan page does not show them. Shared usage across workspaces (usage counters are per
  workspace today) arrives with that feature. PRODUCT.md's "Not in V1" still lists team
  roles; invited people would need some role. This replaces REUSE.md's "we bill workspaces
  rather than users". Change if: teams want to pay per workspace.
- **Plan page** (owner): Free, Starter and Pro compared side by side like a pricing page; the
  current plan marked, plans below it greyed, Upgrade on plans above it, none on Pro.
  Monthly or Annual, Annual chosen first. Every number comes from `plans.ts`. Every other
  Upgrade (sidebar, Projects, Webhooks) now leads there; the "Paid plans are coming soon"
  dialog (2026-12-15) is gone. Only the workspace's owner buys from its Plan page, because
  the workspace has the owner's plan.
- **Everyone on Free** (owner): the 2026-12-15 rule "every workspace on Starter until
  billing" ends. The `subscription` table came into slice 1 (owner chose this over keeping
  Starter or rewriting the e2e tests for Free): with one plan for everyone the e2e tests of
  paid features would have had to go. They now put the signed-in person on Starter through
  SQL (`e2e/form-helpers.ts` `subscribe`), as the webhooks will. Reading the plan is now a
  database read, so the pages and jobs Workers' plan lookups are async. Grace after a failed
  payment (`on_hold`) gives Free until slice 3 decides. Change if: slice 3 adds grace. The
  next production deploy puts every production workspace on Free; the owner decides before
  deploying.
- **Manage billing in slice 1** (owner, option A): the person's Dodo customer is made just
  before their first checkout and kept in `billing_customer`, so the portal can open before
  any webhook. Two checkouts at once may make two Dodo customers; the first saved is kept
  and the other is never used. Dodo's customer and checkout carry `user_id` in metadata.
- Deleting a workspace leaves its owner's subscription; the next workspace they get has the
  same plan. (An earlier draft refused deleting a billed workspace; not needed now.)
- `dodopayments` 2.66.0 (owner; the spike had 2.63.1), in `apps/app` only. The adapter
  takes the SDK behind a three-call seam (`DodoApi`) so tests use a fake; 10 s timeout and
  one retry, since a button waits on it.
- Billing settings are all or none (`lib/billing/config.ts`): none turns billing off (the
  Plan page says paid plans are not on sale, Upgrade disabled); some is logged by name and
  also off; a `dodo_live_` key in test mode or a `dodo_test_` key in live mode is refused.
  Preview's config fixes `test_mode`. Product ids are config, not secret, set like
  `PAGES_URL` because the local build and production share a build mode.
- No second checkout while the person's subscription can still charge (pending, active,
  on_hold, paused): moving between paid plans is slice 2's (Dodo's change-plan, with the
  upgrade and downgrade webhook tests). In slice 1 nobody can be in that state except
  through SQL.
- Links from Dodo are followed only if https on `dodopayments.com` or a subdomain (checkout
  on `test.checkout.dodopayments.com`, portal on `test.customer.dodopayments.com` in test
  mode). Failures are logged with the operation, HTTP status and error name only, never
  Dodo's message, which can repeat the customer's email.
- Change if: a second processor (a new adapter behind `BillingProvider`), or plan changes
  move into Dodo's portal.

## 2026-12-16: Loader rollback tested on preview; Phase 5 closes

- Test: the pages app built from `main` (db97959) with one temporary, uncommitted change
  to the loader (a CSS variable `--pt-build: rollback-test` on the frame), deployed to
  `papertwig-pages-preview` with the message "rollback test, not from main". `/w.js` then
  named `/w/0c91f235fad8.js` (the old `6c4f01d8168e.js` answered 404). A customer-style
  page on localhost embedding from `rollbacktest--preview.papertwig.link` ran the marked
  loader.
- Rollback with `cf workers deployments create` (COMMANDS, Roll back) to version
  `0c80fd4e` at 02:43 UTC: within 8 s `/w.js` named the old file, the test file answered
  404 and a fresh browser ran the old loader. A browser that had loaded the page just before
  kept the test loader from its own cache until the stub's 5 minutes ran out, then ran
  the old one. The host page worked throughout. `/w.js` is not cached at Cloudflare's edge
  (no cache status header), so only browsers lag.
- So a loader rollback reaches new visitors at once and returning ones within 5 minutes,
  as ARCHITECTURE expects. The 404 gap DECISIONS 2026-12-13 describes (a cached stub naming
  a file the Worker no longer has) did not show: the browser had both files cached.
- Phase 5's exit gate is met (with the docs site, PR #59). Next is Phase 6, which needs the
  owner's approved processor account.
- Would change: rollbacks needing all Workers at once, or the 5-minute lag mattering.

## 2026-12-16: Customer docs on docs.papertwig.com, built with Starlight (Phase 5 exit gate)

- Owner: the docs are their own site, `docs.papertwig.com`, laid out like other companies'
  docs (sidebar of sections, "On this page", search), not loose pages inside the app.
  `apps/docs` is Starlight 0.43.3 on Astro 7.5.1 (MIT): static HTML, Pagefind search,
  served by an assets-only Worker (`papertwig-docs[-preview]`) with no bindings or secrets.
  Why Starlight: it has that layout out of the box and builds plain files. Fumadocs shares
  our Base UI and Tailwind but is built for Next.js, and running it on vinext is unproven;
  pages inside the app would need a sidebar, search and mobile menu built by hand; hosted
  tools (Mintlify, GitBook) cost money and carry their branding.
- Astro 7.5.2 (one day old) was refused by pnpm's release-age rule, and pnpm wrote an
  exception into `pnpm-workspace.yaml` by itself; the exception was removed and 7.5.1
  pinned instead. Starlight 0.43.3 pins `@astrojs/markdown-satteri` 0.4.10 while its MDX
  plugin asks for 0.5 as a peer: pnpm warns, the build and every page work. Change when a
  Starlight release lines them up.
- Look: light only, like the app. Starlight's colour variables point at our tokens, which
  moved from `theme.css` to `packages/ui/tokens.css` (same values; `theme.css` imports
  it) so the docs read the same file instead of a copy. The contrast and no-raw-hex tests
  read it too, and the no-raw-hex scan now covers `apps/docs/src`. The theme switch is
  removed and every visitor gets the light theme. Inter and Bricolage Grotesque as in the
  app; the wordmark with a "Docs" tag.
- Content now: Introduction, Embed a form, Allowed sites, Receive webhooks, Verify
  signatures. More pages arrive with their features, never as empty pages. The code on the
  webhook pages lives in `apps/docs/src/snippets` and is shown as it is: tests check that
  the example body is exactly what we send for that response, and that both verify
  examples (with the `standardwebhooks` library and with Node's crypto) accept our own
  signature and refuse a changed body, another secret, another id or an old timestamp.
- The dashboard links to the docs from the Share tab ("How embedding works") and from
  Webhooks › Headers and retries ("How to check signatures, with code"), always to the
  production docs (`packages/core/src/docs-links.ts`; a test checks the pages exist).
- Deploys: `astro build`, then `cf deploy dist --mode <mode>`, after app, pages and jobs;
  the smoke check asks for two pages and a 404. Production attaches `docs.papertwig.com`
  through `domains`, as the app does with `papertwig.com`.
- Would change: docs that need live data or sign-in (then a Worker entrypoint), or a
  Starlight release that drops what we use.

## 2026-12-16: Phase 5b closes; the rest of the UI, templates and open checks go to Phase 7b

- Owner: the UI is not finished, but leave it as it is; more changes may come, so a new
  phase after Phase 7 (launch) takes the UI, templates and checks. Phase 5b's open items
  (waitlist as the project's site, pictures on any page of the form, the waitlist email
  in the new look) and Phase 5 slice 8 (templates) move there.
- Phase 7b also lists every check left open: real emails, real services, real phones and
  browsers, a screen reader, and criteria left unticked in Phases 4 and 5. Phase 5's exit
  gate keeps its two items (loader rollback, docs page) and comes next.
- `docs/HOW-IT-WORKS.md` describes what the app does today (emails, timings, what each
  screen does) so the owner can check it by hand; it changes with behaviour.
- Would change: the owner wanting UI or templates before launch.

## 2026-12-15: Account, and a New form without templates (Phase 5b, item 7)

- Owner: the page is **Account** (tab, breadcrumb, ⌘K), not "Account settings"; the email
  row says "You have signed in with this address." The sidebar's account link shows the
  person's name (the email until they set one), truncated, with "Account:" for screen
  readers and the full name and email on hover.
- Every enabled button gets the pointer, from one base rule in `theme.css`. Why: Tailwind
  4 dropped `cursor: pointer` on buttons, so Log out and every other button showed the
  arrow; one rule fixes them all instead of a class on each. Sidebar rows fade their
  hover fill in over 150ms.
- Owner: no waitlist in Forms. "New form" asks for one thing, Name (focused on open),
  and shows the link it will get (`acme.papertwig.link/contact-us`) and a live preview
  of the form's page, laid out like New project. The owner found the first, one-column
  version too plain and its wording unclear ("In test."), so it says "Part of the …
  project" and explains the link. Enter creates it. Then (owner, 2026-12-16): still too
  much text, so it is only the title, Name and Link on the left; the draft note moved
  into the preview. Outer corners now match the preview inside them (`rounded-xl`) on
  project cards, New project, New form and the first-project card. The
  Forms empty state has one "New form" button in place of the Blank form and Waitlist
  cards. Templates come back before Phase 6 (owner). Why the address: a form's slug is
  set from its name once and never changes, so the dialog is the only place to see it.
  It is worked out with the server's own rule: `freeSlug` moved from `packages/db` to
  core, so `-2` shows when the name is taken in the project.
- A waitlist is still a form of kind `waitlist` (PRODUCT.md unchanged). It is started
  from the project's Overview ("New waitlist"), which becomes "Open waitlist" once the
  project has one: one waitlist per project (owner), shown in the UI only for now. The
  server does not refuse a second one yet; that comes with the waitlist as the project's
  site. Waitlists still show in the Forms list, tagged "Waitlist", until then.
- Would change: the owner's templates (back in the dialog), or the waitlist moving out
  of Forms entirely.
- Webhooks page (owner: did not fit, too much text). Each webhook is one header row (the
  address, its state and which forms; Choose forms, Turn off, and a ⋯ menu with New
  secret… and Delete…) over its log. The log keeps its 50 lines but shows about five,
  scrolling inside a focusable box; one line per delivery, the response id on hover.
  Headers and the delivery rules fold into one closed "Headers and retries" section
  (a native `<details>`). Shorter copy throughout.
## 2026-12-16: End-to-end tests on three runners; docs-only changes skip the slow jobs

- Owner: CI took 6 to 7 minutes. The browser tests were 5.3 of them (145 tests on 2
  workers, plus about 50 s building the apps); lint, types, unit tests and build take
  1.3 minutes, database tests 1. Now Playwright's `--shard` splits the test files over
  three runners. Each still builds the apps and runs the sign-in setup.
- The ruleset on `main` requires a check named "End-to-end tests", so the shards are
  "End-to-end tests (1/3)" and so on, and a last job with the old name passes only when
  every shard passed (or all were skipped for docs).
- A "What changed" job skips the database and browser tests when only `docs/` or
  Markdown files changed. Not `paths-ignore`: a required check that never starts blocks
  the merge, a skipped one counts as passed. Lint, types, unit tests and build always run.
- Not chosen: more workers on one runner (tests already time out under load locally);
  one build shared by the shards (artifact upload and download for about 50 s saved).
- Would change: shards growing uneven (Playwright splits by file), or a paid plan's
  bigger runners.

## 2026-12-15: Plants instead of birds (Phase 5b, item 6)

- Owner: the three tools are named after plants. Magpie Forms becomes **Pitcher Forms**
  (a pitcher plant catches what falls in), Owl Board becomes **Acorn Feedback** (small
  ideas grow into oaks) and Parrot Wall becomes **Dandelion Testimonials** (its seeds
  spread, like word of mouth). Each name pairs the plant with the tool's plain word, as
  the sidebar labels do. Replaces "Three tools, three birds" (2026-12-02). Code, tables
  and routes keep their plain words, so nothing in the database or URLs changes.
- Considered: Sage, Bamboo, Sprout and Thyme for the board; Ivy, Laurel, Bouquet and
  Sunflower for testimonials, with Wall, Field or Meadow as the second word. Bamboo
  risks being confused with BambooHR, and Sprout with Sprout Social; Ivy and Laurel need
  explaining. Trademarks and domains for the chosen names are not checked yet.
- The bird drawings, the WebP files made from them and the flat bird marks are deleted
  (owner). In their place, `PlantMark`: line drawings made from the owner's three
  references, one SVG per plant for every size (12px tool tiles to 256px); from 48px up
  the lines stay about 3px wide. This removes the `Bird` component, its `next/image` use and the
  `cwebp` step.
- Their colours are new fixed artwork tokens (`--plant-leaf`, `--plant-clay`,
  `--plant-acorn`, `--plant-acorn-light`, `--plant-dandelion`). Why: the theme's only
  green is `--success`, which DESIGN.md keeps for success messages. The marks are
  decorative and always sit next to the tool's name, so they carry no text contrast.
- Tool colours stay blue, yellow and pink. Old entries below keep the bird names as
  history; `docs/design/landing-reference.html` still draws birds and stays as it was.
- Would change: a trademark conflict on a name, or the owner's own artwork for the marks.

## 2026-12-15: Page names only in the top bar; Papertwig and workspace in the sidebar (Phase 5b, item 5)

- Owner: the page's name was in the top bar and again as the body's title; now only the
  top bar has it. Its last crumb is the page's one h1. Main actions (New waitlist, Visit
  site, New form) moved to the top bar's right (owner chose this over a toolbar row in
  the body), so each page draws its own top bar (`PageFrame`), loading and error states
  included. Short notes under the old titles went ("For everyone in this workspace.",
  "Only you see these."); the projects count moved to the top bar. Replaces "each page's
  header holds its h1 and actions" (2026-12-15, below).
- Owner: the sidebar button belongs in the sidebar. It is at the right of the sidebar's
  header; the top bar shows "Show sidebar" only while the sidebar is hidden (focus moves
  between the two), and the menu button under 1024px, where the sidebar is off-screen.
- The sidebar's header starts with the Papertwig mark (to all projects), then "/" and the
  workspace. The workspace's picture is a DiceBear "Sprouts" avatar (owner; artwork CC0
  1.0, already in `@dicebear/styles`, no new dependency), seeded by the workspace id so
  a rename keeps it and drawn on the server like the account's picture.

## 2026-12-15: Dashboard shell with projects in the sidebar (Phase 5b, item 5)

- Owner's sidebar design (Papertwig sidebar files, 2026-12-15), in our tokens: workspace
  menu, Search ⌘K, Projects as a tree, the responses meter with Upgrade, Account settings
  and Log out. Everything a project holds moves under its address:
  `/dashboard/projects/<slug>` (Overview), `/forms`, `/feedback`, `/testimonials`,
  `/settings`. Why: owner, clicking a project did nothing and forms showed no project.
  This replaces "Left out ...: search, project switcher" (2026-12-12) and the top bar
  holding each page's h1 (2026-12-12): the top bar now shows a breadcrumb, and each page's
  header holds its h1 and actions.
- `/dashboard`, `/dashboard/forms`, `/feedback` and `/testimonials` redirect to the same
  page of the project this browser opened last (cookie `recent_projects`, up to ten ids,
  path `/dashboard`), else the oldest; with no project, to Projects. The builder's back
  arrow uses `/dashboard/forms?form=<id>` to find the form's project. A new project opens
  on its Overview. "New form" has no project picker: it goes in the page's project.
- Those redirects are route handlers (`route.ts`), not pages: a page's `redirect()` came
  after the loading boundary had streamed the shell, so it answered 200 and redirected in
  the browser (an extra hop; tests that navigated meanwhile were aborted). For the same
  reason the loading skeleton moved from `(app)/loading.tsx` to each section (project
  pages, projects list, Settings, Account), below `projects/[slug]/layout.tsx`, which
  checks the project: another workspace's address answers 404, not a 200 saying "not
  found". vinext, like Next.js, sets the status only for what is thrown above every
  loading boundary.
- Home's greeting is gone; its summaries (responses in a range, busiest form, latest
  activity, tools) are each project's Overview, counted for that project only.
- Stars (owner): table `project_star` (workspace, user, project; migration 0021), per
  person, with a composite key to the project in the same workspace; it goes with the
  project or the person. Any member can star. Past five projects the sidebar shows
  Starred and Recent (only projects this browser opened) up to five, then "N more".
- Workspace menu placeholders (owner): Invite people and New workspace open a "coming
  soon" dialog, like Upgrade. Switch workspace lists the one workspace. Change if: invites
  and more workspaces are built (after billing).
- Responses meter: green, orange (`orange-600`) from 70%, red when the month is used up
  (owner), with "This month’s responses are used up." under it.
- The icon-only collapsed sidebar is gone (a tree does not fit 64px): on desktop the
  button hides the sidebar and the choice is remembered; under 1024px it opens over the
  page. Profile moved from Settings to Account settings (`/dashboard/account`); Settings
  is the workspace's.
- ⌘K search is our own combobox on the Dialog we have (projects, forms, pages; filtered in
  the browser from what the layout already loads). No library: a short list needs none.
- Every workspace is on Starter until billing (owner, 2026-12-15: to try every feature
  before deciding what each plan holds). `workspace.ts` is still the one place. Free's
  limits stay covered by the db and unit tests, which pass the plan in; the e2e tests
  that checked Free's gates (webhooks, QR designer, password, one project) now check
  Starter's. Change if:
  billing starts (Phase 6). The next production deploy would give every workspace
  Starter too; the owner decides before deploying.

## 2026-12-15: Settings and Projects redesign (Phase 5b, item 4)

- Owner's references (Settings v3: tabs and grouped rows; Projects: empty, at the limit,
  several). Settings has three tabs, each its own route with `aria-current`: General, Plan
  and usage (`/dashboard/settings/plan`, new) and Webhooks. Rows sit in grouped cards
  (`settings/rows.tsx`); names save on Enter or on leaving the field (no Save button), with
  "Saving…" and "Saved" beside it. Profile and Workspace sit side by side when there is room.
- Projects are cards with a preview of the project's site (its address in a browser
  window), not a table. No projects: one card to create the first, with a live preview.
  The address fills itself from the name until it is typed (`suggestProjectSlug` in core).
  Deleting a project asks for its name to be typed.
- Upgrade placeholders (owner, 2026-12-15): an Upgrade button on Plan and usage, on the
  projects page at the limit and on Webhooks for Free. It opens "Paid plans are coming
  soon"; nothing is charged. This replaces "At the limit the projects page ... offers no
  upgrade button" (2026-12-07) and "upgrade" in the list left out on 2026-12-12. Change
  if: billing exists (Phase 6); then the button goes to checkout.

## 2026-12-15: Webhooks per form (Phase 5b, item 3)

- Owner asked why webhooks sit in the workspace's Settings, not a form's. They stay a
  workspace thing: the plan counts webhooks per workspace (`plans.ts` `webhooks`), one
  endpoint can serve many forms, and Owl Board events will use the same endpoints later.
  Owner approved, 2026-12-14: each webhook sends **all forms** (the default, forms added
  later too) or **only those chosen**; each form's Settings gets a Webhooks section.
- Schema: `webhook_endpoint.all_forms` (default true, so every existing endpoint keeps
  sending everything) and a tenant table `webhook_endpoint_form` (workspace, endpoint,
  form), with composite foreign keys to the endpoint and the form in the same workspace,
  both on delete cascade. Migration 0020.
- The plan's limit is unchanged: the oldest active endpoints within it send, whatever forms
  they chose; of those, a response goes to the ones that receive its form. The submit
  path writes the `webhook.fanout` job only when an active endpoint receives the form;
  the job reads the response's form from the submission row, so jobs already queued need
  no new payload.
- In a form's Settings, turning an all-forms webhook off for this form switches it to
  every other form the workspace has now. Forms added later are then left out, and the
  hint under the switch says so. Change if: owners expect new forms to keep sending; then
  store left-out forms instead.
- Choosing forms is not plan-gated (like turning a webhook off, it only narrows what is
  sent), so a downgraded or Free workspace can still change it. Owner only, as for every
  webhook change.

## 2026-12-14: Sign-in email (Phase 5b, item 2)

- The sign-in email follows the owner's design (`docs/design/ui-refresh/signin-email.html`):
  the logo, "Sign in to Papertwig", one ink button, "Expires in 10 minutes", the link in a
  box to paste, "Didn't ask for this link?" and a footer naming the recipient. Subject "Sign
  in to Papertwig", inbox preview "Your one-time sign-in link." No "works once" line (owner:
  the preview line says one-time).
- Hand-written HTML with tables and inline styles, still no react-email (no new dependency
  for one template). Change if: more than a few emails need this layout; then share a shell
  or move to react-email.
- Exception to "theme tokens only": `packages/email` copies hex values from `theme.css`
  (email clients cannot read CSS variables), each marked with its token. Fonts are the
  system's, not Bricolage or the design's Inter Tight and JetBrains Mono: Gmail ignores web
  fonts.
- The logo and clock are PNGs (Gmail shows no SVG) attached inside the email and shown with
  `cid:` links, made from `packages/ui/src/wordmark.ts` by `pnpm --filter @papertwig/email
  images` into `src/images.ts`. First they were files the app served, but an email sent
  from `vite dev` pointed at localhost and showed no images (owner). Inside the email they
  show wherever it was sent from; each email is about 15 KB bigger. Alt text "Papertwig".
  Change if: a client shows them as separate attachments; then host them on the app again.
- The logo next to the sender's name in inbox lists (BIMI) is not done: it needs DMARC set
  to quarantine or reject and, for Gmail and Apple Mail, a paid mark certificate. Owner: not
  paying for it.
- Footer address `support@papertwig.com` (owner). Cloudflare Email Routing forwards it to
  the owner's inbox, like `privacy@papertwig.com` (rule added by the owner, 2026-12-14; the
  catch-all stays off, so other addresses bounce).
- Sign-in page fixes (owner): the "Link sent" pill above "Check your inbox" is gone (it
  looked machine-made; the green tick on the tile and the button already say it). The
  address is one unit, so it moves to the next line whole instead of breaking at a hyphen
  or mid-word. "Open it on this device within 10 minutes" became "It expires in 10
  minutes": the link works on any device and signs in the one that opens it.
- The waitlist confirmation and response summary emails stay plain for now (owner does
  them later). `MAGIC_LINK_MINUTES` moves to core `sign-in.ts` so the app and the jobs
  Worker share it.

## 2026-12-14: Templates after Phase 5b

- Phase 5 slice 8 (templates gallery) moves to after Phase 5b (UI improvements and styling),
  with the Phase 5 exit gate after it (owner). Why: the gallery is mostly cards and copy,
  and building it before the restyle would mean styling it twice. A plan was drafted (six
  templates in the "New form" dialog, no waitlist variants) but not approved; revisit it
  then. Change if: a launch page needs templates before Phase 5b ends.

## 2026-12-14: Sign-in restyle (Phase 5b, item 1)

- The owner's sign-in design (`docs/design/ui-refresh/signin-v2.html`, states in
  `signin-v2-states.html`) replaces `signin.html` and `signin-check-email.html`.
- "Check your inbox" is a state of the same card, not a page (owner: no separate page). The
  card posts with fetch and shows the address from the form or this tab's sessionStorage;
  the URL only gets `?sent=1`. Why: the address must stay out of URLs and logs. Without
  JavaScript the post still works and lands on `/sign-in?sent=1`, which says "your inbox".
  Change if: people want to bookmark or share the sent state.
- The green "Link sent" button shows for 750 ms before the card turns (owner kept it).
- Title font stays Bricolage Grotesque, not the design's Inter Tight (no new dependency,
  one display font). The design's shape (52px fields and buttons, 12px corners, a 28px
  card with soft shadows) applies to the sign-in page only; the app's quiet 8px controls
  are unchanged. Change if: the owner wants the new shape everywhere (then in `Button` and
  `Input`).
- Motion: a one-time entrance when the page opens, state changes (fades, the tick, the
  green button) and one short shake on an error, all off for reduced motion. The design's
  endlessly floating sheets are left out (DESIGN.md: nothing loops). Owner agreed.
- Green: new `--success` (#15803d, 5.0:1 on white) and `--success-soft`, only for success
  (a valid address, "Link sent"). `--live` stays a dot.
- Words: "Email" (was "Work email"), placeholder "papertwig@gmail.com", fine print "By
  continuing, you agree to the Terms and Privacy Policy." as plain text with no links
  (owner: no Terms page yet). Change if: the legal pages land (Phase 7); then link them.
- Fits the window: under 860px of height the tile shrinks, under 700px it is left out.
  Why: the owner's laptop window (about 966×644) scrolled.
- Sending errors (invalid, too many, could not send) show under the field; a failed link or
  Google sign-in shows above the form, as before.

## 2026-12-14: Phase 5 slice 7 (form analytics)

- Owner approved the plan. Events are Analytics Engine data points with IDs only (form,
  workspace, kind, question); the jobs Worker rolls them into `stats_daily`, one row per
  form and UTC day, so raw events never reach Postgres. Drop-off per question is "saw it"
  minus "went on", which holds with logic jumps. Completion rate is completions out of
  starts, not views: views include people who only glance. Change if: owners ask for the
  rate out of views (both numbers are on the page).
- No new cron: the rollup runs inside the existing minute task at minute 7 of each hour,
  re-reading yesterday and today (UTC) and replacing those rows, so late points land and a
  failed run is mended by the next. Why: a second cron schedule is one more thing to keep
  in step for little gain. Change if: the minute task gets slow or the window must grow.
- The jobs Worker reads Analytics Engine through the `analyticsSql` binding, not an API
  token: no new secret, nothing to rotate. It is remote-only, so locally the rollup logs a
  `stats.rollup` error and the e2e tests insert `stats_daily` rows with SQL. At most 5
  pages of 10,000 rows a run (`ROLLUP_MAX_PAGES`): the minute task shares the Free plan's
  50 subrequests a run with webhook sends. If cut short, the last form and day are dropped
  rather than saved half-counted, and a warning is logged. Change if: Workers Paid (more
  subrequests) or forms outgrow 50,000 rows a day.
- Browser events go to `POST /api/events` and the owner's cookie is set by `GET /api/self`
  on the pages host (`/api/` so no form slug can clash). The route always answers 204,
  checks origin and the host's live form, keeps only the live version's question IDs and is
  rate-limited per IP (120 a minute). Completions are written by the submit route itself
  after an accepted, non-spam, non-duplicate response, not by the browser.
- The owner's own visits: the dashboard's "Open the form" links go through
  `/dashboard/forms/<id>/open`, which signs a 5-minute link for the pages host; the pages
  host sets `pt_self` (HMAC of the workspace ID, host-only, HttpOnly, Lax, a year) and
  redirects to the clean form URL. Events and completions from a browser with that cookie
  are not counted. A separate secret, `SELF_VISIT_KEY` (app and pages), not
  `FILE_LINK_KEY`: different purposes, rotated apart. Not covered: an owner who types the
  address or opens it in another browser, and embeds on the owner's own site (a
  third-party frame does not send a Lax cookie). Change if: owners report their own
  visits in the numbers (then a "this is me" switch on the Analytics tab).
- The builder's preview sends nothing (the renderer reports only when not editing).
- Waitlists get the Analytics tab too: they are forms, and the plan said "forms" without
  ruling them out.
- Analytics Engine points cannot be deleted; they hold IDs only and expire after 3 months.
  Deleting a form, project or workspace deletes its `stats_daily` rows.
- Free plan: Analytics Engine takes 100,000 points a day across the account; each question
  seen and passed is a point, so a 10-question form costs about 23 points a completed
  visit. Usage counters for views (`usage_counter`) are not written yet: nothing reads
  them until plan limits on views exist. Change if: view caps are added (Phase 6).

## 2026-12-14: jobs dev server fix

- The jobs Worker's `vite dev` failed to start ("Failed to load url .../packages/core/src/
  index.ts"), likely since Phase 3 slice 9 (2026-12-10): its `cloudflare.config.ts`
  imported `RESPONSE_DIGEST_CRON` from core, and the Cloudflare plugin denies serving every
  file a config imports, so the Worker could not load core. No test starts the jobs dev
  server, so nothing caught it. The config now writes the schedule out; `config.test.ts`
  keeps it equal to core's and allows the config only platform's `resources` and
  `worker-name` and `cf/config`. Not a binding: more code for one string. Change if: the
  Worker needs more of the config's values (then pass them as text bindings).

## 2026-12-14: Phase 5 slice 6 (themes, fonts and logo)

- Owner approved the plan: themes, colours, fonts and a logo on every plan, Free included
  (`plans.ts` gains nothing). The logo moved into this slice from Phase 5b (owner); pictures
  on any page of the form stay in Phase 5b.
- Stored in the form's definition (`settings.theme`), not a column: it is versioned like the
  rest of the form, so the live page changes only when the owner publishes, and no migration
  is needed. Change if: owners expect a theme shared by many forms (then a workspace theme).
- Two colours chosen, the rest worked out (core `themeColours`), rather than refusing
  colours that would fail: every background and button colour gives text at 4.5:1 or more
  (fast-check over 3,000 random pairs, every preset, the hardest mid greys). The button
  colour may move a little so its text reads at rest and on hover; the builder says so. Where
  the button colour is too faint as text, links use the text colour. Change if: owners want
  exact colours even when unreadable (they would not get them).
- Text is ink when it reads, else black or white: on mid tones ink (`#0b0b0c`) reaches only
  about 4.43:1 where black reaches 4.58:1.
- The error red has no soft red fills on a themed page (no destructive button or badge on
  the form; a ui test checks): on mid-grey backgrounds no red reads on its own 10% tint.
- Fonts: Inter (default) plus DM Sans, Space Grotesk, Nunito, Lora, Playfair Display and
  Fraunces (`@fontsource-variable`, OFL-1.1, owner approved). All are declared in
  `form-fonts.css` (about 1.7 KB gzipped of CSS on the pages and app); a browser fetches only
  the font the text uses (e2e checks the requests). Change if: the CSS grows with many more
  fonts (then one stylesheet per font).
- Presets: Midnight, Forest, Sand, Lilac and Default (no theme). Picking one sets its two
  colours and font; changing one afterwards leaves no preset selected.
- With no theme the form keeps theme.css's tokens exactly. Known: in the builder the preview
  sits inside `data-tool="forms"`, so an unthemed preview's selected scale buttons are blue
  while the live page's are ink (as before this slice); a theme sets them on both.
- Not themed: the waitlist's verify page (it does not load the form), the loader's loading
  screen and the area past the page on overscroll (the body stays cream).

## 2026-12-14: Phase 5 slice 5 (QR codes)

- Owner approved: a plain QR code on every plan (the phase asks for one per published
  form); designing it (presets, shapes, colours, caption, logo) on Starter and up, a new
  `qrStyle` paid feature. Forms and waitlists alike (both use the builder's Share tab).
  Not built: picture-style codes that blend a photo in (built 2026-12-25), gradients, scan counts.
- Our own SVG renderer on `qrcode`'s encoder (`lib/core/qrcode.js`, typed from
  `@types/qrcode`), not `qr-code-styling`: it needs the browser's DOM, so it cannot run in
  core or be unit tested, and does not check contrast. The main `qrcode` entry loads file
  renderers that need Node's `fs`, so we import the encoder only.
- Contrast floor 7:1 (WCAG AAA), not the 4.5:1 in the approved plan: in the e2e decoder
  sweep (jsqr), grey dots at 4.5:1 failed at some sizes (1200, 1800, 2048 px) once the grid
  was denser; every pair at 7:1 passed (grey at 7.0:1, every shape, 300 to 2400 px, and 40
  random colour pairs just above 7:1, with and without a logo). Dots must also be darker
  than the background. Timing, alignment and format modules stay square in every style:
  drawn as dots, the round styles failed at large sizes. Change if: a stronger decoder
  test shows a lower floor is safe, or owners ask for light-on-dark codes.
- The design applies at once and is not versioned (like the password): it changes no
  page, only what the owner downloads. A logo is one of the form's pictures (upload
  purpose `picture`, checked on save). The builder reads it from the pages host, which
  now sends `Access-Control-Allow-Origin: <APP_URL>` on pictures only; the app still
  serves no customer content. Change if: custom domains (Phase 6) change a form's link,
  as printed codes then point at the old one (slugs are fixed, so today they never do).
- Follow-up, not this slice (owner, 2026-12-14): a wide logo and pictures placed on any
  page of the form, for slice 6 (themes) or Phase 5b; the upload path is the same. (Slice 6
  took the logo, wide ones included; pictures on any page stay in Phase 5b.)

## 2026-12-14: Phase 5 slice 4 (outgoing webhooks)

- Owner approved the plan: follow `plans.ts`, so Free (every workspace until Phase 6) has
  no webhooks; adding one is refused and the e2e tests set endpoints up through SQL. One
  endpoint per workspace receives every form's and waitlist's responses; the body names
  the form. Change if: owners ask to pick forms per endpoint. (Changed 2026-12-15: webhooks
  per form, above.)
- Retries come from the jobs Worker's minute task, not the queue: queue retries are 30 s
  apart five times (about three minutes), too short for "exponential backoff". The
  outbox still carries the side effect (`webhook.fanout`, written in the submit
  transaction); its job only adds delivery rows. Waits 1, 5, 30 min, 2 h, 8 h; a first
  try can wait up to a minute. Change if: owners need faster first sends (then enqueue
  the delivery ids from the fanout job).
- The submit path pays nothing on plans without webhooks (no key, no query), and one
  indexed query otherwise. The check lives in `public-submission.ts` so the pages Worker
  never loads the signing code.
- Private addresses: refused on save and before each send (core `webhookUrl`: https, port
  443, no credentials or fragment, no special-use names, not our own domains, IP literals
  must be public, IPv6 only global unicast), then every A and AAAA answer from DNS over
  HTTPS must be public, and `redirect: "manual"` makes any 3xx a failure. Known gap: DNS
  rebinding between the lookup and the send; requests leave from Cloudflare's network,
  which has no route to our own private network (we have none). DNS over HTTPS by
  `fetch`, not `node:dns`: plain, testable with a fake fetch, and not dependent on
  workerd's Node compatibility. Change if: Cloudflare offers resolved-address pinning.
- Each run sends at most 12 (two lookups and a send each, under the Free plan's 50
  requests per run) and holds them two minutes; a run that dies counts the try. An
  outcome is recorded only if the row is still the same pending try, so a replay or a
  later run is never overwritten.
- The body is built when sent, from the response as it is then: a deleted response or
  one moved to Spam is `gone` and not sent; bodies and replies are never stored or
  logged (the URL neither: it may carry a token). Replay keeps the `webhook-id` so
  receivers can drop a repeat.
- Secrets are sealed with a new key, `WEBHOOK_ENCRYPTION_KEY` (app seals, jobs unseals;
  core `seal.ts`, bound to the endpoint id), read apart from the other secrets so a
  missing key breaks only webhooks. A new secret replaces the old at once (no overlap).
  Change if: owners need a grace period (Standard Webhooks allows several signatures).
- Not in this slice: a "send test event" button, Owl Board events, file links in the
  body, turning endpoints off after repeated failures, rotating the key, webhooks in the
  workspace's JSON export. The docs page on verifying is the phase's exit gate.

## 2026-12-14: Phase 5 slice 3 (streamed CSV exports)

- Responses get a CSV export (PRODUCT.md listed it; only the waitlist had one), and both
  exports stream in batches of 500 on a database connection that lives as long as the
  download (platform `streamFromDb`; `withDb` ends its client when its function returns).
  Why: a whole form in one string would not fit a Worker's 128 MB at Pro's volumes.
- Responses: the Inbox only (owner approved), oldest first, every response once. Spam is
  the owner's to look at first; responses past the plan's cap stay hidden (PRODUCT.md).
  The button shows on the unsearched Inbox only, so nobody expects a filtered file.
  Change if: owners ask for Spam or search results as CSV.
- Columns span versions: the live version's questions, then questions only older
  versions asked, newest label, marked "(removed)", then hidden fields. Answers match by
  question id, so a renamed question keeps one column. One column per question, the text
  the response's page shows ("Part: text; …" for address, contact, matrix). Files by
  name, never by link (links expire; the file lives on). Calculated scores are not stored
  with responses, so they are not exported. Change if: owners want address parts or
  contact fields as separate columns.
- The waitlist export now streams in joining order, not the list's order: the positions
  job may re-rank during a download, and a cursor on places could skip or repeat people.
  The Place column still sorts it. Referrers' emails and friends' counts are read per
  batch on the existing referrer index.
- The responses cursor carries the time as Postgres prints it, not a JS Date: Dates keep
  milliseconds and Postgres keeps microseconds, so rows in the same millisecond would
  repeat (a database test proves it). No snapshot: a response deleted during a download
  is skipped, one arriving may appear. Change if: owners need exact point-in-time files
  (then one REPEATABLE READ transaction, if Hyperdrive allows it held that long).
- A failure part way errors the stream (the browser marks the download failed) rather
  than ending it, and is logged with the form id and count only.
- Migration 0016: index `upload (workspace_id, submission_id)` where attached, so each
  batch finds its files without scanning the form's. Plain `CREATE INDEX` (a short write
  lock on `upload`; small tables today). Change if: `upload` is large when this runs on
  production (then `CONCURRENTLY`, outside drizzle's transaction).
- CPU: 1.7 s per 100,000 responses (24 MB) measured locally (about 17 µs each, reading
  included). Workers Paid allows 30 s by default (up to 5 min with `limits.cpu_ms`); Free
  allows 10 ms, so on Free (today, owner: Paid before launch) only a few hundred responses
  export before Cloudflare stops the request (error 1102). The one-request waitlist export
  had the same ceiling. Change if: Paid is not in place by launch (then exports built in
  steps that each stay under the limit, into R2, and a link to the file).

## 2026-12-13: Phase 5 slice 2 (badge and signup attribution)

- The badge is the "Made with **papertwig**" (lowercase wordmark) already in the corner of
  the form renderer and its ending, from the owner's mockups; it is now a link. PRODUCT.md
  said "Powered by Papertwig"; the owner's design wins and PRODUCT.md now says so. The
  password, closed and full screens show it in the same corner. The builder's preview
  shows it as text, not a link.
- Shown on every plan for now. Hiding it is Phase 6 (billing enforcement lists "badge
  removal"), only for plans with `badgeRemovable` in `plans.ts`; the builder's switches
  say "Paid plans can hide it once billing arrives." Every workspace is Free today, so no
  paid customer sees a badge they cannot hide. Change if: billing ships before the switch.
- The link: `APP_URL/?utm_source=badge&utm_medium=form`, `target="_blank"` (an embedded
  form never navigates its frame), `rel="nofollow noopener noreferrer"`. No referrer: the
  form's address can carry prefilled answers and `?ref=` codes. No workspace or form is
  named in the link, so we cannot tell which customer's form a signup came from. Change
  if: we reward customers for signups (then a per-project code in the link).
- Attribution without a cookie: the landing page turns `utm_source=badge` into
  `/sign-in?from=badge`, both sign-in forms carry `from`, and the routes set Better Auth's
  `newUserCallbackURL` to `/sign-in/welcome?from=badge`. Better Auth uses it only for a
  user it has just created (magic link and Google alike), so an existing user signing in
  through the badge is not counted. Welcome writes `user.signup_source` (migration 0015)
  for the signed-in user's own row, once, only within an hour of creating the account,
  then goes to `/dashboard`. The source travels in the URL, so a link opened on another
  device still counts. Known gap: anyone can send a new user to the welcome link and tag
  their own new account; that changes only our own counts. Not counted: someone who reads
  the landing page and signs up later from a plain visit.
- No click counting: badge clicks are page views on papertwig.com (Cloudflare Web
  Analytics there); Analytics Engine arrives with form analytics (slice 7).
- The pages Worker needs `APP_URL` (not secret, same value as the jobs Worker's). Missing
  or not a bare https origin (http only for localhost), every form page answers 500 and
  logs `pages.env`, like `PAGES_URL`: set it on the preview Worker before merging.

## 2026-12-13: A UI phase before billing (Phase 5b)

- New Phase 5b, UI improvements, between Phase 5 (distribution) and Phase 6 (billing and
  custom domains) (owner). It has no slices planned up front: the owner names each
  improvement as it comes, and each is planned and approved on its own
  (`docs/phases/05b-ui-improvements.md`). Change if: the owner merges it into another phase.

## 2026-12-13: Waitlist link confirms on opening (reverses Phase 4 slice 2's button)

- Opening the confirmation link in a browser confirms (owner: "confirm on clicking the
  link in email itself", like other services). The page posts its existing form to
  `/verify/confirm` once its script runs, with the same Origin check and rate limit; the
  owner chose this over confirming on the GET itself. Why: a GET that confirms would
  confirm for every mail scanner that opens links (Outlook Safe Links, Mimecast,
  Proofpoint), so anyone could sign up someone's work email and have it confirm itself and
  count as a referral; scanners that only fetch the page do not run it. Known gap: scanners
  that run pages in a sandbox can still confirm. Without JavaScript the button stays.
- One try only: a failed confirm returns `status=failed` (the page then waits for the
  button), and "busy" never posts again by itself, so the page cannot loop.
- Someone who did not sign up and opens the link now confirms it; they leave from the
  status page ("Leave the waitlist"). The confirm page's "Didn't sign up? Remove this
  email" shows only when the page does not confirm by itself (no JavaScript).
- Change if: sandboxing scanners confirm real numbers of fake sign-ups (then a short
  delay or a check that a person is there before posting), or owners want the button back.

## 2026-12-13: Phase 5 slice 1 (embed loader)

- The loader is served by the pages Worker on each project's own host: stable `/w.js`
  (a stub, `max-age=300`) loads `/w/<first 12 hex of SHA-256>.js` (`immutable`, a year).
  The loader finds the pages origin from its own script tag, so the snippet holds only the
  form's slug. Why: one deploy carries stub and file, so a Worker rollback (DECISIONS
  2026-12-08, `cf workers deployments create`) is the pointer change ARCHITECTURE asks for,
  with no extra storage. Cost: for up to five minutes after a deploy or rollback, a cached
  stub may name a file the live Worker no longer has; the embed does not show, the host
  page is unaffected. Change if: that gap matters (then keep the previous build's file).
- The widget is built by a Vite plugin in `apps/pages/vite.config.ts` through the widget's
  own config (which fails the build above 5 KB gzip). Why: deploys call `cf build` per app,
  not `pnpm build`, so a separate build step would be skipped there.
- Allowed sites per form (owner): Settings › Access, "Allowed sites for embedding", up to
  10, stored in the form's versioned settings (`settings.embedSites`, no migration; live
  from the next publish like every setting). Empty means any site (`frame-ancestors *`);
  otherwise `/embed/<form>` sends `frame-ancestors` with only those sites, and browsers
  refuse it elsewhere. Entries: `example.com`, `*.example.com`, an optional port, stored as
  typed and read as `https://…`; plain `http://` only for `localhost` (testing). Each entry
  becomes part of a header, so core `embedSiteSource` accepts only one plain site (no `;`,
  quotes, spaces, paths, IP addresses or `*.com`), on save (Zod) and again when the header
  is built, since the pages read path does not re-run the schema. Free on every plan.
- The policy is set by the pages proxy, because a page cannot set its own headers: for
  `/embed/<slug>` only, it loads the live form (one Postgres query, KV snapshot) before
  the page loads it again. Unknown forms, a failed read or a stored list of the wrong
  shape give `'none'`: an error never opens a form to every site. X-Frame-Options is
  dropped there (it cannot name sites); every other pages path still forbids framing.
  Risk accepted when the list is empty: any site can frame a public form, which it could
  link to anyway; submit keeps its Origin, Turnstile and rate-limit checks.
  Change if: the extra lookup shows in embed load times (then a KV key per form).
- Messages: the frame posts only its height and, on Escape, "close", to `*` (they carry
  nothing about the visitor). The loader acts only on its own iframe's messages from the
  pages origin in the exact shape (`apps/widget/src/messages.ts`); the frame listens to
  nothing. The popup is a native `<dialog>` (focus trap, Escape, top layer) in an open
  shadow root (a closed one protects nothing from a host page's scripts and hides the
  dialog from tests); the loader's few colours are plain values because the theme tokens do
  not exist on a customer's page.
- Embedded forms cannot rely on this site's cookies (`SameSite=Lax`; browsers also block
  third-party cookies): a password form shows "Open this form" (new tab) instead of the
  prompt, and "one response per browser" applies only on the hosted page. A redirect
  ending becomes a "Continue to" link with `target="_top"`, since browsers block a frame
  moving its parent without a click. Change if: owners need these inside embeds (then
  partitioned cookies, `SameSite=None; Partitioned`).

## 2026-12-13: Phase 4 exit gate (zone rate-limiting rule on papertwig.link)

- A Cloudflare rate-limiting rule on the `papertwig.link` zone, "Pages POST flood" (owner,
  dashboard): URI path in `/submit`, `/verify/confirm`, `/verify/leave`, `/unlock`,
  `/uploads`; more than 8 requests in 10 s from one IP blocks that IP for 10 s (the free
  plan allows one rule, path only, 10 s periods). It covers preview and production hosts.
  Why: the abuse test found the Workers rate limiting binding (`SUBMIT_LIMIT`, 10 a
  minute) refused nothing in over 100 requests on preview and production, although the
  deployed binding settings and the code are right. The rule blocks at the edge, before
  the Worker. Tested: 30 parallel confirm POSTs gave 15 redirects and 15 Cloudflare 429s.
  A blocked join shows the form's "not sent" message (non-JSON reply) and a retry is
  safe; blocked confirm and leave posts show Cloudflare's block page for 10 s.
- The binding stays in the code: harmless, and it may start working. Change if: the
  binding is shown to limit, the rule proves too blunt (then a Postgres-backed counter
  like the app's `rate_limit` table, as a planned slice), or the plan changes.

## 2026-12-13: Phase 4 slice 7 (dogfood: privacy, leaving, production)

- Production now, with preview (owner, reverses "later" of 2026-12-07): the app on the
  apex `papertwig.com` (custom domain in the app's config, as ARCHITECTURE planned), forms
  on `*.papertwig.link/*` (Cloudflare picks the most specific route, so preview's
  `*--preview.papertwig.link/*` keeps preview hosts; checked after deploy). Google client
  "Papertwig production", redirect `https://papertwig.com/api/auth/callback/google`.
- Production sign-up only for the addresses in the app's `SIGNUP_EMAILS` secret (owner).
  Why: a public dashboard would let anyone host forms on papertwig.link with no terms or
  abuse handling yet. An existing account still signs in; a new address off the list gets
  no link and the same answer; Google sign-up off the list fails (the same user hook; not
  tested through Google itself). Declared for production
  only; blank in `secrets/.env` and CI, which means anyone. Change when: Phase 7 terms and
  abuse handling. Preview stays open (already public; noted as a known gap).
- Email from `Papertwig <hello@mail.papertwig.com>` on preview and production: the
  subdomain `mail.papertwig.com` verified in Resend (EU region, eu-west-1; DKIM, SPF and
  return-path CNAMEs added through Cloudflare; DMARC `p=none` on `_dmarc.papertwig.com`),
  open and click tracking off (tracking rewrites the confirm link). `vite dev` keeps
  `onboarding@resend.dev`. The Resend key pasted in chat on 2026-12-02 was rotated (owner).
- Leaving: self-serve from the person's link plus a contact address (owner chose the
  recommendation). The link page asks first (`?leave=1`), the button posts (a mail scanner
  removes nobody). It deletes the response like the owner's Remove; written out in the
  public module rather than calling `dropSubmissions`, which takes a signed-in WorkspaceId
  that only workspace.ts may make. Works on live and confirmed links; an expired
  unconfirmed link cannot (the contact address covers it). No migration.
- A per-form "Privacy notice link" (https only), shown under the public form, so every
  customer's waitlist can point at its own notice. Papertwig's short notice at the app's
  `/privacy` (wording for the owner to approve in the PR), contact `privacy@papertwig.com`
  (Cloudflare Email Routing to the owner's inbox, which the owner sets up). Phase 7 replaces it with full legal pages.
- Invocation logs (visitor IPs, 7 days) stay on and are disclosed in the notice; the
  Cloudflare Web Analytics beacon on papertwig.link is turned off (a dashboard setting,
  owner), so customers' pages carry no script of ours. It is on for papertwig.com, our own
  site (owner's choice), and the notice says so: cookieless, no IP kept. Closes the
  2026-12-04 "decide again" note.

## 2026-12-13: Phase 4 slice 6 (waitlist owner view)

- A Waitlist tab in the form's top bar, on waitlist forms only (between Share and
  Responses): counts (joined, confirmed, to confirm), the top 10 referrers, and everyone in
  the order they get in (placed entries by place, then the rest by join number), 50 a page.
  Paged by a join-number cursor, like the Inbox. No new table, index or migration. Owner
  approved the plan.
- Remove deletes the response the person joined with; the cascade takes the entry. Why: it
  takes their answers too, and lets them join again with the same email. The existing
  trigger moves the positions version, so the job re-ranks; their friends stay, with no
  referrer, and the referral they gave someone stops counting. Works on a response in Spam
  or past the plan's cap too. Known gap: a confirmation email already queued for that
  person still goes out, and its link reads as dead.
- Who may see, remove and export: same as Responses (any workspace member; only owners
  exist today). Change if: roles arrive (then `canManageWorkspace` for export and remove).
- CSV: `papaparse` 5.7.1 (MIT, approved) with `@types/papaparse` 5.5.2 (types only, dev),
  in `packages/core` only (`waitlist-owner.ts`, its own subpath, so neither the pages nor
  the jobs Worker carries it; ~9 KB gzipped in the app Worker). Formula rule
  `^[=+\-@\t\r]` (the 2026-12-04 note). Columns: email, status, place, joined, confirmed
  (UTC), ref code, referred by (email), counted, to confirm, then one per question of the
  live version (the draft before the first publish), leaving out the email question. UTF-8
  with a byte order mark (Excel), CRLF. Built in one request: 10,000 entries read in about
  80 ms; streamed exports for large forms stay in Phase 5 slice 3.
- No self-joins of `waitlist_entry` in these queries. On a freshly filled table (no
  statistics yet) Postgres planned a referrer self-join as a nested loop: 22 s for the
  leaderboard and 17 s for the export on 10,000 entries, 38 ms once analysed. Now friends
  are counted on the referrer index alone and joined up in code: 47 ms and 82 ms without
  statistics. Leaderboard ties go to the earlier entry id (UUIDv7, the time of joining)
  rather than the join number, which would need the join again.
- Not now (plan): changing the boost from the UI, search and filters, bulk remove.

## 2026-12-13: Phase 4 slice 5 (waitlist status page)

- The confirmation email's link is also the person's status link (owner chose option A).
  Before confirming it shows the "Confirm my email" button, as before; afterwards the same
  link shows their place, own link, share buttons and referrals, with no expiry. Confirming
  no longer clears the token (migration 0014 drops `waitlist_entry_verified_clears_token`);
  it still confirms only within 7 days, and a new link for an unconfirmed entry still
  replaces the old. Why: the email is the bookmark, so nobody loses their page and nothing
  more is sent. Option B (a new link shown once after confirming) left no way back. Change
  if: people ask for their link again (then a "send my link" email on a repeat join).
- Known gaps: a forwarded or leaked email shows that person's place and code, nothing they
  can change and never the email address. Entries confirmed before migration 0014 (local
  and preview only) have no status link. A lost email has no recovery yet.
- The link's query name is `token`, not `t` (owner approved). Docs conflict found while
  planning: the logging decision (2026-12-04) says "Never put secrets in query strings", but
  slice 2's link carried its token as `?t=`, which Cloudflare's invocation logs do not
  blank. The status link lives for good, so it now uses the name Cloudflare blanks
  (`token`). Old `?t=` links (local and preview only, 7 days) read as dead. Not yet checked
  in a deployed Worker's logs that the value is blanked.
- What the page shows: position, or "working out your place" until the positions job runs;
  counted referrals and the places they moved you; friends who joined but have not
  confirmed (refused referrals show in neither); the boost line (dropped at boost 0). No
  total and no "how far through the list" bar: counting the list on each view is ruled out
  (ARCHITECTURE, Waitlist position), and storing a total is a schema change for later.
- Share: X, LinkedIn, Facebook (the ending's links), plus WhatsApp and email, and the
  phone's own share sheet (`navigator.share`) where the browser has one. Plain links, no
  network scripts; the words are fixed with the form's name on one line, cut to 80. The
  form's thank-you screen is unchanged: it never shows a personal link, so a repeat join
  still cannot fish for someone's code.
- An unpublished form keeps the person's place on the page and drops the link to share.

## 2026-12-12: Phase 4 slice 4 (waitlist positions)

- Owner approved the plan with the recommended answers. Only confirmed entries have a
  position; `join_seq` is taken at join, so someone who confirms late keeps their place
  in line. Why: unconfirmed and bot sign-ups should not push real people back. Change if:
  owners want to show a place before the email is confirmed.
- `referral_boost` is stored per waitlist now (default 5, 0 to 100, core
  `waitlist-position.ts`), with no setting in the UI until slice 6. Why: PRODUCT.md makes
  it configurable, and the job should read it from day one. Change if: owners need more
  than 100.
- A new `waitlist` table (one row per waitlist form) holds the counter, the boost and the
  job's bookkeeping, not columns on `form`. Why: waitlist-only data lives in its own table
  (2026-12-02, Three tools, three birds), and joins would otherwise lock the form row that
  builder saves use.
- Debounce by version numbers (`positions_version` against `positions_queued_version`),
  not by a "changed at" time. Why: with times, a confirm that commits just after its
  waitlist was queued could carry a time before the queueing and never be picked up.
- Ranking happens in core (`rankEntries`) on the entries the job reads, not in one SQL
  window query as planned. Why: on a freshly filled table (10,000 entries, no planner
  statistics yet) the window query became nested loops and took 30.7 s; reading the
  entries and writing only changed positions joined on the primary key took 327 ms, and
  30 ms when nothing changed. It also keeps the rule in one place. Change if: a waitlist
  grows past what one job can read (around a few hundred thousand entries).
- Known gaps: a `waitlist.positions` job that fails for good (dead-letter) leaves
  positions as they were until the waitlist next changes. A delete that crosses a
  recalculation can deadlock with it; Postgres stops one and the job retries. Responses
  moved to Spam keep their entries and places (the owner view, slice 6, removes entries).

## 2026-12-12: Phase 4 slice 3 (waitlist referrals)

- Owner approved the plan with the recommended answers. Disposable domains only stop a
  referral from counting; they still join and confirm. Entries stay one per typed email
  (`a+1@` and `a+2@` are two entries); plus tags and Gmail dots fold only for counting
  (`email_canonical`). Why: an owner's list should hold whatever people typed; the rules
  are there to stop gaming the queue, not to refuse sign-ups. Change if: owners want
  disposable addresses refused at the form.
- A referral counts when the invitee confirms, unless their inbox is the referrer's, or
  their domain is disposable, or that inbox already counted on this waitlist (a partial
  unique index, so concurrent confirms cannot double it). The referrer need not be
  confirmed. Counts are not stored: slice 4's job works them out from
  `referral_counted_at`, so deletions cannot leave a stale number.
- Disposable list: `mailchecker` 6.0.21 (MIT, July 2026, ~56,000 domains), replacing
  REUSE.md's `disposable-email-domains` (last published 2022, 2.5 MB). The maintained
  `disposable-email-domains-js` is CC0-1.0, which AGENTS.md allows for artwork only. The
  list also has privacy relays (duck.com, simplelogin.com, anonaddy.com): those invitees
  do not count, since each relay gives unlimited addresses. It adds ~320 KB gzipped to
  the pages Worker's confirm route only. Change if: the Worker nears its size limit, or
  owners complain about relays.
- Ref codes: 10 characters of Crockford base32, lower case (50 bits), unique across all
  waitlists, read in any case. A bad, unknown or other form's code is ignored, and the
  reply never differs. A repeat join keeps the first referrer.
- Known gaps (for the phase's abuse test): catch-all domains (`anything@own-domain`),
  many real inboxes, and one person on two providers all still count. There is no IP or
  device check. A `?ref=` is not kept across visits (no cookie). Nobody can see their own
  link until the slice 5 status page.


- Publish rule: a waitlist needs a required email question with no show-if rule that no
  jump can skip; any such question counts, the first is used. Owner chose this over
  "the template's own question only". Why: owners may rebuild the form; the rule is
  what the join needs. Change if: owners want two email questions with one chosen.
- The link opens a page with a "Confirm my email" button; the button confirms (owner's
  choice). Why: mail scanners open links, and a GET that confirms would confirm for
  them. Change if: people drop off between the page and the button.
- One entry per form and email (trimmed, lower case; no plus-address folding until
  slice 3's anti-abuse rules). A repeat join stores no response, counts nothing and
  answers 201 like a first join (acceptance: the reply does not reveal a listed email).
  Its idempotency key points at the first response, so a retry after a lost reply is
  answered without a new Turnstile token. An unconfirmed entry gets a new link at most
  every 10 minutes; a confirmed one gets nothing. Links last 7 days; a new link replaces
  the old one.
- Only the token's SHA-256 is stored; the link travels sealed in the outbox. The pages
  Worker now holds `OUTBOX_KEY` (same value as app and jobs) and a producer binding to
  the outbox queue: it writes the job, the jobs Worker sends it.
- Confirmation emails come from the workspace's monthly email allowance (`plans.ts`),
  taken in the job's transaction. Over it, nothing is sent and the entry stays
  unconfirmed; joining again after the cooldown asks for a new link, nothing retries by
  itself next month (known gap). Spam
  and `over_quota` responses get no entry (known gap: an owner who upgrades does not
  get those joins back as entries). Both gaps closed 2026-12-24 (Phase 9 slice 5).
- The confirm page sends `Referrer-Policy: strict-origin` (meta): never the token, but
  the button's post still carries an Origin for the same-origin check; `no-referrer`
  made Chrome send `Origin: null`.

## 2026-12-12: Plain names in the sidebar, bird names in the top bar

- Sidebar: Forms, Feedback, Testimonials, then Projects and Settings (also the collapsed
  rail's tooltips). Top bar: the page's one h1, the tool's tile and bird name ("Magpie
  Forms", "Owl Board", "Parrot Wall"), or Projects or Settings. Home has no title there;
  its greeting stays the h1. The big heading under the bar is gone from every dashboard
  page; each page keeps its note, description and main action. Home's tool cards and
  the tab titles keep the bird names. The builder is unchanged.
- `nav.ts`: each item has `label` (sidebar) and `title` (top bar, Home, tab);
  `titleFor(pathname)` picks the item. The dashboard error page's heading is an h2
  where the top bar names the page, so a page never has two h1s.
- Replaces the rule "bird names in the UI and copy" (AGENTS.md, PRODUCT.md, DESIGN.md
  updated). Departs from the ui-refresh mockups (bird names in the sidebar, big title on
  the page). Why: the owner asked; plain names say what each tool does, and the bird
  name heading the bar keeps the brand. Change if: people miss the bird names when
  scanning the sidebar.

## 2026-12-12: Phase 4 slice 1 (Waitlist template)

- One template for now: "Waitlist" (form kind `waitlist`). Email first (required), then
  name (optional); one ending, "You're on the waitlist!", with confetti and the
  existing X, LinkedIn and Facebook share links. Owner chose email first and one
  template. Why: every waitlist works the same way (verification, referrals, position);
  only the extra questions differ, and the owner adds those in the builder. More
  templates, waitlist variants included, belong to Phase 5 slice 8 (gallery); each is
  one entry in `core/form-templates.ts`. Change if: owners keep rebuilding the same
  variant.
- The ending is a placeholder for the slice 5 status page (position, referrals, own
  link, more share networks). It promises nothing the product does not do yet. The
  owner asked for "a proper thank-you page"; that is slice 5, since it needs ref codes
  and positions (slices 3 and 4).
- The email question is not protected in this slice: an owner can delete it or change
  its type, and the form still publishes as a plain form. Slice 2 adds a publish check
  ("A waitlist needs one required email question"), since slice 2 is the first to rely
  on it. A waitlist published before slice 2 collects plain responses (no dedupe, no
  verification); only local and preview have any.
- The kind is set at creation from the checked template and never changes; saving a
  draft does not touch it. The create action takes the template name only (Zod enum);
  the kind and draft come from core.
- Forms page: with no form yet, the empty state's Blank form and Waitlist cards are the
  way to start and the header "New form" is hidden (departs from the forms-empty
  mockup, owner asked: three controls did the same thing). "New" in the top bar stays
  (it is on every page); its `?new=1` opens the dialog from the Blank form card. Once a
  form exists, "New form" is back and its dialog starts with a Blank form | Waitlist
  choice (native radios, so arrow keys work). The suggested name ("Waitlist") swaps
  with the choice unless the owner typed their own. List rows tag waitlists.
- Card text says "Email and name, ready to share" (mockup: "Name and email"), to match
  the question order.

## 2026-12-12: Arrow keys move between questions

- In the visitor's form (and the Preview dialog), in steps and sections: down and right
  go on, checked like OK, and never submit from the last page; up and left go back.
  Controls that use the arrows keep them: radios (they pick the option, as before),
  dropdowns, the slider, long text, date and other popups. A one-line text box gives up
  only up and down, as left and right move its cursor. Modifier keys are left alone.
  The keys work whether or not the corner arrows are shown.
- In the builder's preview the arrows walk the question list, answers unchecked, and the
  list and settings follow. The corner arrows and OK there now move the selection too
  (they used to move only the preview).
- The form takes focus (not a tab stop) when the stage is clicked, so the arrows reach
  it. No page-wide key listener: arrows elsewhere in the builder still scroll its panels.
- Why: the owner asked for it. Change if: visitors need the arrows to scroll a long
  sections page (Space and Page Down still do).

## 2026-12-12: Logic tab matched to the mockups

- The Logic map is our own HTML and SVG (`logic-layout.ts`, `logic-map.tsx`):
  questions in a column, endings in a row, grey next steps, blue jumps on the right,
  dashed red backward jumps on the left, zoom 40 to 150% and drag to pan. Cards are
  buttons that pick the question. `@xyflow/react` is removed (supersedes the Phase 3
  slice 4 choice above). Why: the mockups' fixed column layout needs no graph library,
  and the builder loses an 84.5 KB gzip chunk. Change if: free-form node placement is
  wanted.
- A question's rules show in three places, all views of the same `rules` list
  (`form-logic-view.ts` in core): cards (rules with conditions: Go to, when, Also), "All
  other cases go to" (the first rule with a jump and no conditions) and "On answer"
  (rules with calculations only). A new card goes before the fallback. walk() is
  unchanged. A card after the fallback is flagged "Never jumps".
- Cards move with Move up and Move down in their ⋯ menu instead of the mockup's drag
  grip. Why: smaller, keyboard friendly, and a rule list is at most 10 long.
- The mockup's "ends with" check is not added; text conditions keep is, is not,
  contains, does not contain and answered. Why: no such operator in the schema; adding
  one is a schema change outside this slice.
- A condition on the question's own answer does not name it ("when is A friend told me");
  any other names its source first. A card always keeps one condition, so it never
  turns into the fallback by accident.
- A calculation's value is a number by default; a menu beside the number box picks an
  answer, a variable or an operation, whose parts go under the line (still menus, never
  typed). The words follow the operation: "Add 10 to score", "Multiply score by 2".
- The List view shows the same logic in words, with "Edit" (opens the Map's panel) and
  "Delete rule" per row, and a table of variables and the rules that change them.

## 2026-12-12: Builder matched to the mockups

- Tablets (768 to 1279px) keep the panel open under the preview, in two columns, with a
  bar to step through questions and a drawer for the lists. Phones (under 768px) get
  chips, a full-height preview and a short panel that Edit raises. Replaces the earlier
  bottom sheet. Why: the owner's mockups. Change if: tablet users need the lists open
  beside the preview.
- The visitor's button says OK (Submit on the last question); with navigation arrows on,
  the corner arrows replace the Back button. Choice radios and checkboxes are invisible
  and cover their whole row. Why: the mockups' look, and a tap anywhere on the row hits
  the real input, so assistive tech and tests see the same target.
- Where the mockups and our rules differ, the rules win: switch tracks when off and the
  quiet text are darker than drawn (3:1 and 4.5:1 contrast); chips are 32px with a
  fine pointer and 44px with a coarse one; panel rows are 44px under 768px. Plan tags
  name the cheapest plan that has the feature (STARTER), not always PRO. Choice rows
  keep up and down buttons beside the drag handle for keyboard reordering. The "Type @
  to recall" hint says `{{q:id}}` until there is an @ picker.
- The Description switch keeps an empty description (`help: ""`) so its line shows in the
  preview to type into; off removes it. Changing a question's type keeps its title,
  description, required, section, button, conditions and rules (`changeType`).
- Workspace settings use the full width, like the other dashboard pages (owner).

## 2026-12-12: Builder refresh (owner's second handoff) and form settings

- The builder is full screen: dashboard routes split into route groups, `(app)` with the
  sidebar shell and `(builder)` for a form's builder and responses. URLs are unchanged.
  The dashboard's 1080px cap is gone; pages use the full width (owner: "use the max
  screen possible"). Change if: vinext drops route groups.
- Tabs Build, Logic, Settings and Share switch in place (`?tab=` follows with
  `history.replaceState`), so autosave never loses an edit to a navigation. Responses is
  its own page under the same bar. Logic moved out of the question panel into its own tab
  (map plus rule editor); the question panel links to it.
- The preview is the public `FormRenderer` with an `editing` prop (titles edited in
  place, the selected question or ending brought into view). A question the answers so
  far skip is shown alone with a note, so it can still be edited.
- Phone and tablet (below 1280px): question chips over the preview and an Edit button
  that opens a bottom sheet (lists and settings in two columns on tablets, settings only
  on phones). The choice is made in the browser; the server renders the wide layout.
- Paid list (owner accepted the recommendation): Starter and up for redirect after
  submitting, a password, the link's share image and favicon (`plans.ts`
  `PAID_FEATURES`). Removing the badge, instant emails and the responder email come with
  their phases. A paid feature on a Free plan is refused at publish and dropped at render
  (`withPlan`), so a downgrade never shows it for free. Every workspace is Free until
  billing, so the password is only reachable through the database for now (e2e does so).
- Form settings live in the definition (`settings`) and take effect on publish, like
  every other change. The password is the exception: a hash on the form row (migration
  0010), applied at once, never in a version, so it can be changed or removed without a
  republish. PBKDF2-SHA256 at 100,000 iterations (the Workers maximum); the unlock cookie
  is an HMAC of the form id keyed by the hash, so a new password ends old unlocks. The
  questions are never sent until the password is right. Change if: Workers allow more
  iterations, or owners want per-visitor passwords.
- One response per person is a browser cookie (no IP, device or account is kept), so a
  private window can answer again; the settings say so. The response cap counts non-spam
  responses inside the store's transaction, under a row lock on the form. Closing by date
  uses the server's clock. A retry of an already stored response still succeeds after the
  form closes.
- Pictures for ending covers, the share image and the favicon reuse option pictures
  (purpose `picture`, public on the project's host by an unguessable id, owner checked at
  publish). They stay public by URL when a form has a password; the questions do not.
- Not built, and why: "Anonymous responses" (nothing identifying is stored already; an
  info line says so); Language (dropped by the owner). Placeholders with "Coming soon"
  for Design and themes, the loading screen and badge (Phase 5), emails (Phase 6), verify
  email (Phase 4), embed and QR code (Phase 5).
- The default ending is the first one; "Make default" moves an ending to the top. No
  separate flag, so the walker needs no change.
- Only business emails refuses about 40 free providers (`email-domains.ts`), on the
  client and the server alike. Change if: owners ask for a custom block list.
- Confetti is hand-written (36 spans and one keyframe), hidden for reduced motion; no
  dependency. Share buttons are plain links to X, LinkedIn and Facebook, no scripts.

## 2026-12-12: UI refresh (owner's handoff), before the Phase 3 exit gate

- Owner approved a UI refresh track from the handoff in `docs/design/ui-refresh/` (stored
  with the owner's email replaced by a placeholder) and `docs/design/brand/`, run before
  the Phase 3 exit gate, one screen a slice: tokens and brand, shell, home, sign-in, 404,
  forms list, projects, settings. Change if: the exit gate turns up work that cannot wait.
- The handoff replaces DESIGN.md's quiet volume (now the component default: 8px
  controls, 12px cards, 1px edges, no hard shadows, pale tool tints only behind icons) and
  the logo everywhere. The landing reference stays the loud volume, opting in with
  explicit pieces. Change if: marketing should follow the quiet look too.
- Only parts backed by a real feature are built; the rest (search, activity, other tools'
  data, billing) waits for its phase, with no sample numbers (AGENTS.md).
- Colours that fail our checks were moved to the nearest passing value: text greys
  `#8a867c` and `#9a968c` to `#6e6a62` (4.5:1 on cream, white, sidebar and muted fills),
  input edges `#ddd7c8` (1.4:1) to `#8f897b` (3:1, WCAG 1.4.11). Card edges and dividers
  keep the handoff's light values (decorative). Change if: the owner accepts lower
  contrast, which would also mean relaxing `contrast.test.ts`.
- Tool icons: the handoff asks for the owner's asset files but none came with it; the
  existing `BirdMark` shapes are used on the tints until they do.
- The public form renderer is not restyled beyond the control shapes it inherits from
  the shared components (customer-facing, not in the handoff): its choice boxes keep 2px
  edges. Change if: the owner wants public forms in the quiet look too.

## 2026-12-12: UI refresh slices 2 to 8

- No Home row in the sidebar: the workspace mark goes home, as in the handoff. Counts
  only where there is data (forms, projects).
- The tablet rail is chosen in the browser after hydration, so a tablet can see the full
  sidebar for a moment on first load. Change if: that flash is noticed.
- Google's "G" keeps Google's four colours, as their branding rules require; they live
  in `theme.css` as `--google-*`, as do the 404 artwork colours (`--torn-*`), so
  components still hold no raw hex.
- "Send it again" reads the address this tab sent from sessionStorage; the address never
  goes into a URL (request logs). Without it the link goes back to the sign-in form.
- No Terms and Privacy line on sign-in until those pages exist.
- The pages host's 404 uses the same page with the wordmark unlinked; "Back to home" goes
  to that host's root (the project's), not to Papertwig.
- Left out until their features exist: search, project switcher, "View all", "Needs
  you", upgrade and "See plans", the Waitlist template card, photo upload, the "linked to
  Google" badge. The forms list no longer shows a question count (not in the handoff);
  placeholder tools have no disabled action button.

## 2026-12-10: Phase 3 slice 9 (email alert)

- Owner chose: the response email is a daily summary, as PRODUCT.md "Emails" says, sent at
  08:00 UTC to every plan and not counted against the email allowance. No instant alerts
  yet: PRODUCT.md gives those to paid plans only, and every workspace is Free until
  billing (Phase 6 slice 3 adds them, counted). The phase's "grouped when many arrive
  together" is the summary itself. A first build sent a grouped alert about a minute after
  each burst; the owner corrected it to the summary before anything was pushed. Change if:
  owners need their own time zone (one fixed UTC time now).
- How: at 08:00 UTC (a second cron trigger on the jobs Worker) one sealed
  `workspace.response_digest` outbox row per workspace with waiting responses, skipping a
  workspace whose earlier row has not run yet; ids to the queue in batches of 100, the
  sweeper sending any that fail. Each job takes every accepted response of its workspace
  not yet in a summary, so a missed or failed day rolls into the next summary and a second
  job finds nothing. Submit writes no outbox row, so the pages Worker needs no queue and no
  `OUTBOX_KEY`.
- Each response is marked (`submission.alerted_at`, migration 0009, backfilled with
  `created_at` so nothing old is reported) rather than keeping a "last summarised" time:
  a response whose transaction commits late with an earlier `created_at` would be skipped
  by a time cursor. The marks are made inside a savepoint, so a failed email, temporary or
  permanent, puts them back. Spam and over_quota responses are marked at insert and never
  reported, so a honeypot response restored from Spam is not either; an accepted one moved
  to Spam and back before the summary still is.
- Recipients: members with role `owner` and a verified email, read when the job runs (no
  address in the outbox payload). One send per owner, idempotency key
  `response-digest/<job>/<user>`. Resend's `invalid_idempotent_request` (key used with
  another body, after a retry that took more responses or a rename) counts as sent;
  `concurrent_idempotent_requests` is retried. An owner whose address is refused is
  skipped if another owner got the email; if nobody did, the job fails permanently and the
  responses wait for the next day.
- The email lists each form (name escaped, one line of at most 60 characters) with its
  count and a link to its responses, at most 20 forms then "and N more forms" linking the
  dashboard; no answers. No setting to turn it off and no unsubscribe link yet. Change if:
  owners ask to turn it off.
- The jobs Worker gets `APP_URL` (not secret) for the links.

## 2026-12-10: Phase 3 slice 8 (inbox)

- Owner chose (plan approval): a deleted response's files are detached (submission set to
  null) and left to the existing unattached-file sweep, which deletes rows and R2 objects
  of answer files over a day old; no new job. So a deleted response's files can stay in
  R2 for up to a day (at most ten minutes for files uploaded over a day before the
  delete). The owner's `/dashboard/files/<id>` link still opens a detached file until it
  is swept, if they kept its id. Change if: privacy requests need files gone at once
  (add a `files.delete` payload by file id).
- Owner chose: no double counting. Migration `0008_submission_counted` adds
  `submission.counted` (backfilled from status; check: only `spam` may be uncounted).
  Restoring an uncounted response counts it this month and, past the cap, stores it as
  `over_quota` like a new response; restoring a counted one does not count again; marking
  as spam never uncounts. Why: restoring must count (otherwise filling your own honeypot
  bypasses the cap), and moving back and forth must not overcharge.
- Owner agreed: no `@tanstack/react-table` or `nuqs` (both in REUSE.md). Paging and search
  run on the server and the search box is a plain GET form, so the shadcn `table` markup
  is enough. Change if: column picking, client sorting or resizing are wanted.
- Pages are keyset (newest first, by `(created_at, id)`), 50 a page, cursor = the last
  response's id, resolved by a subquery so the timestamp's precision never matters. A
  cursor that is gone gives an empty page with "Back to newest".
- Search is ILIKE over the text values of answers and hidden fields (`jsonb_each_text`),
  with `%`, `_` and `\` escaped; no index yet (one form's rows are scanned). Choice answers
  match their option ids, not labels. Change if: a form's search is slow (trigram index)
  or owners search by option label.
- `over_quota` responses are only counted on the inbox ("N responses are hidden"): not
  listed, opened, moved or deleted. Showing them after an upgrade waits for billing (built
  2026-12-24, Phase 9 slice 5).
- Deleting does not give usage back (it counts responses received) and takes the
  response's idempotency key with it, so a very late retry of that same fill would be
  stored again.
- The table's columns are the first three questions of the live version; the detail page
  uses the version the visitor answered. Answers that do not match their question show as
  plain text rather than failing the page.

## 2026-12-09: Phase 3 slice 7 (submit)

- Owner chose (plan approval): a filled honeypot is stored as `spam`, not counted, and the
  visitor sees success; responses are rate limited at 10 a minute per address (Workers
  rate limiting, namespace apart from uploads; address never stored); no Turnstile library
  (`@marsidev/react-turnstile` is in REUSE.md, but the spike's explicit render does the
  same in ~60 lines with no dependency).
- No outbox row on submit yet. ARCHITECTURE.md puts one in the submit transaction, but no
  topic consumes it until the email alert (slice 9), so slice 9 adds topic and row
  together (owner). Change if: something else needs a side effect per response sooner.
- `submission` is keyed `(workspace_id, created_at, id)` for later partitioning, so
  `upload` gained `submission_created_at` and a composite foreign key to it (ON DELETE NO
  ACTION: the inbox's delete, slice 8, must remove files first; deleting a form still
  cascades both). `submission_key` is keyed `(form_id, idempotency_key)` and points at the
  submission the same way (owner approved the plan).
- One transaction per response: usage counter (unless spam), submission, idempotency key
  with ON CONFLICT DO NOTHING (no row back means a duplicate: everything rolls back and the
  visitor sees success), then the uploads are attached with one UPDATE limited to this
  workspace, form, purpose `answer`, the same question and no submission yet. Fewer rows
  than ids, or more bytes than the plan's `submissionFileBytes`, rolls back. Ten
  concurrent submits with one key store and count one (database test).
- Over the plan's monthly responses the response is stored as `over_quota` and counted;
  the counter's new total decides (PRODUCT.md acceptance example). The visitor sees success.
- The response is checked against, and points at, the version the page showed, if it is
  a version of the published form on that host (`findSubmitTarget`); not only the live
  one. Why: a republish while someone fills the form must not lose their answers. The
  schema is read from Postgres (one query with the lookup), not KV.
- Order in the handler: host, Origin, query, rate limit, body (96 KB cap), version,
  `checkSubmission`, idempotency key lookup, Turnstile, honeypot, store. The key is looked
  up before Turnstile because tokens work once: a retry after a lost reply would otherwise
  fail. Siteverify's own `idempotency_key` is not used (a fresh token after a reset would
  meet the first token's cached result). The page resets the widget after any failed send.
- Turnstile's hostname must equal the request host, except with Cloudflare's three
  documented test secrets, which always answer `example.com`. A widget for `papertwig.link`
  covers its subdomains (Cloudflare docs, hostname management). Custom domains (Phase 6)
  will need their hostnames on a widget, at most 10 per widget on the free plan.
- The server's ending is not sent back: the renderer shows the ending from the same
  `walk()` the server runs, so the `Submit` type did not change.
- `submit` joined the reserved form slugs (the route `/submit` would hide such a form).
- `TURNSTILE_SITE_KEY` is public but set like `PAGES_URL` (text with the test key in dev,
  otherwise secrets/.env locally and `cf` deployed), because it differs per environment.

## 2026-12-08: Phase 3 slice 6 (uploads)

- Caps (owner): a drawn signature up to 512 KB, a picture-choice image up to 2 MB (both in
  `form-rules.ts`, the same on every plan), visitors' uploads 20 a minute per address
  (Workers rate limiting binding in the pages config). The address is the rate limiter's
  key at the edge only, never stored, so no `IP_HASH_SECRET` yet (owner). Change if: the
  key must be stored or logged; then hash it.
- `upload.submission_id` has no foreign key until Submit (slice 7) creates `submission`
  (owner). Added in slice 7, with `submission_created_at` (see slice 7).
- File types are decided by our own byte checks (`core/file-sniff.ts`; REUSE.md lists
  upload checks as ours), not a library: PNG, JPEG, GIF, WebP, PDF, Word 97-2003 (any
  Compound File), DOCX (a ZIP whose central directory has `[Content_Types].xml` and
  `word/document.xml`), ODT (stored `mimetype` entry first), RTF, and UTF-8 text with no
  control characters whose first visible character is not `<`. Everything else is
  refused, so SVG, HTML and XML never get in. The served name keeps the visitor's name but
  takes the extension of what the bytes are (`invoice.pdf.exe` that is a PNG is served as
  `invoice.pdf.png`). Change if: owners need other formats.
- A file is read whole into memory (at most 25 MB, under the 128 MB Worker limit), stored
  in R2, then recorded; if the row cannot be recorded (storage full, form deleted, database
  error) the object is deleted. Why: no row ever points at a missing object. Cost: a
  Worker that dies between the two leaves an object with no row; not swept. The pages
  upload route holds its database connection while the body arrives. Change if: uploads
  must be larger (then direct uploads by signed link, DECISIONS "Uploads go to R2").
- Storage is the sum of `size` over the workspace's rows, checked under a per-workspace
  advisory lock (`pg_advisory_xact_lock`), so uploads arriving together cannot overshoot
  (database test with six at once; it fails without the lock). Change if: the sum gets
  slow; then keep a running total.
- Visitors' files open only by a five-minute link: `/dashboard/files/<id>` checks the
  owner's workspace and answers 303 to `<project host>/files/<id>?expires=&sig=` (HMAC-SHA256
  over id and expiry with `FILE_LINK_KEY`). They are served as attachments with `nosniff`,
  CSP `default-src 'none'; frame-ancestors 'none'; sandbox`, `no-referrer` and
  `private, no-store`. The pages proxy leaves CSP and referrer policy on `/files/*` to the
  route (it was replacing them; caught by e2e).
- Picture-choice images are public on their own project's host (any other host 404s),
  inline, same sandbox and `nosniff`, cached an hour. They are uploaded through the app
  (`/api/forms/<id>/images`, a route because Server Actions are capped at 1 MB), which
  checks the request's `Origin` and the session's workspace.
- Picture options may be saved without a picture (a draft); `FormDefinition` lists
  "Add a picture to option N", so the builder flags it and publish refuses it. Publish
  also refuses a picture that is not one of the form's own uploaded pictures. Why: the
  owner adds an option before its picture; a published form shows only its owner's
  images. Picture choice is back in Add question.
- Cleanup: every ten minutes the jobs cron deletes up to 200 answer files left unattached
  for a day: rows deleted, R2 objects deleted, then commit, so a failure keeps the rows
  for the next run and Submit cannot attach a file that is being deleted. Pictures are
  not swept: they stay until their form is deleted, even if no option uses them any more.
  Change if: unused pictures add up.
- Deleting a form, project or workspace adds a `files.delete` job (forms with files only)
  that deletes each form's R2 prefix under the job row's workspace. Delete results now
  carry `jobIds` (KV copies and files) instead of one `jobId`.
- The tenant guard has a named list of global indexes; `upload_unattached_idx` (the
  cleanup sweep across workspaces) is the only one.
- App, pages and jobs share one local state folder (`persistState`, `.cloudflare/state`
  at the repo root), so local R2 and KV behave as one account. Why: the dashboard stores a
  picture that the pages Worker serves.
- R2 buckets `papertwig-uploads[-preview]` were created with cf once the owner enabled R2
  (the first try failed with 10042, "Please enable R2 through the Cloudflare Dashboard").
  Location hint `weur`, next to the Frankfurt Workers.
- Picture cards take their columns from the form's width, not the viewport (CSS grid
  auto-fill, cards 10 to 12rem; the cap is on each card because auto-fill counts columns
  by a fixed maximum). Why: the builder's preview is a narrow column on a wide screen, so
  viewport breakpoints gave it three 81 px cards. Container queries would also work but
  need a container on every place the renderer is used.

## 2026-12-08: CI installs Chromium without system packages

- The e2e job caches Playwright's browser per Playwright version and drops `--with-deps`.
  Why: the apt step took 18 seconds on one run and 8 minutes on the next; the Ubuntu
  runner image already has the libraries Chromium needs. Change if: a run fails on a
  missing library; then install only that package.

## 2026-12-08: Phase 3 slice 5 (publish)

- Addresses (owner): production forms at `<project>.papertwig.link`, preview forms at
  `<project>--preview.papertwig.link`, dashboards on `papertwig.com` (production) and
  `workers.dev` (preview). Why: preview needs per-project hosts, which `workers.dev`
  cannot give; one label deep keeps the free certificate; a project slug never has `--`,
  so the two can never clash; preview pages are a different site from the preview
  dashboard (the security review's concern). `bhavesh-budharaju.in` is only for testing
  custom domains in Phase 6. Change if: a routing conflict between the two
  `papertwig.link` routes shows up; then preview takes `*.papertwig.link` until launch.
- One setting, `PAGES_URL` (`https://{project}.papertwig.link`), not a domain plus a
  suffix as planned. It is a secret binding outside `vite dev`, like `BETTER_AUTH_URL`,
  though not secret. Why: the local build and production share a build mode, so a
  per-mode text value cannot tell the local build (:4302) from production. App and pages
  read it; `projectHost` and `PAGES_DOMAIN` are gone from core.
- KV is keyed by version id, not by host and slug as `ARCHITECTURE.md` said (updated).
  Every view asks Postgres which version is live (one query, which the Phase 0 host
  lookup cost anyway), then reads the version from KV. Why: publish, unpublish and
  delete show at once; a copy is never stale; a freed project slug can never serve the
  old project's form. Cost: one query per view even when KV has the copy. Change if:
  the public page budget cannot take the query; then cache host and slug in KV with a
  short TTL.
- The snapshot job reads the live version with the form row locked (FOR SHARE) inside
  the outbox transaction, and deletes lock the forms (FOR UPDATE) first, so a KV copy
  cannot outlive its form. Outbox handlers now receive that transaction. Workspace
  delete removes outbox rows before locking forms, the job's lock order, to avoid a
  deadlock.
- Publish locks the form, then reads the live version in a second statement. Why: read
  in the locking statement, a publish that waited saw a stale joined row and made a
  duplicate version (caught by the concurrent-publish test).
- Publishing an unchanged draft makes no new version. The pages Worker checks a version's
  shape only lightly (layout and a questions array) on each view, not with the full Zod
  schema: every version passed `publishProblems` at publish, and Zod's logic checks on
  every view would cost CPU the Free plan lacks. Its read path imports no Zod.
- Reserved form paths: `api`, `embed`, `files`, `uploads`, `w` (a form named "API" gets
  `api-form`). Pages Worker placed in Frankfurt like app and jobs, since every view
  queries Postgres. The live page says "not taking responses yet" on submit until slice 7.

## 2026-12-08: Phase 3 slice 4 (form builder)

- Allow and flag (owner): the builder saves any draft that has the right shape
  (`FormDraft`: fields, unique ids, 256 KB), even when its logic is broken, for example
  after a move turns a jump backwards. `formProblems` lists what is wrong, and publish
  (slice 5) requires the full `FormDefinition`. Why: refusing a move would leave the
  owner stuck halfway through a rearrangement. Change if: owners publish less because
  of it.
- Autosave uses optimistic concurrency: `draft_revision` must match, or the save is
  refused and the tab stops with a Reload button. Nothing is merged. Why: two tabs
  silently overwriting each other loses work without anyone noticing.
- `form` points at `project(workspace_id, id)` with a composite foreign key (a new unique
  key on `project`). The database then refuses a form in another workspace's project,
  even if a repository check is missed.
- Forms are not limited per plan (owner); question count, size and logic caps come from
  `FORM_LIMITS`. Forms are in the workspace export.
- Dependencies (owner approved): dnd-kit (core, sortable, utilities) for drag and keyboard
  reorder with announcements, and `@xyflow/react` for the read-only logic map, loaded
  only when the map opens. The map numbers jumps ("Jump 1"), and a text list next to it
  gives every path in full, so it can be read without the drawing.
- Picture choice is left out of Add question until uploads (slice 6). Existing picture
  choice questions keep their pictures.
- Deleting a question, ending, variable or hidden field removes every reference to it.
  A rule whose conditions all go is dropped, not made unconditional.
- Another workspace's form id shows "Page not found" with status 200 (soft 404): the
  dashboard's loading boundary has already streamed. Same as Next.js. No data leaks
  (e2e checks); the action returns `not_found`.
- e2e: the dev server counts as ready only when `/dev/form` answers, so its first
  compile is not charged to a test's 30 s.

## 2026-12-08: Phase 3 slice 3 (form renderer)

- The renderer lives in `packages/ui/src/form` and imports core only through Zod-free
  subpaths (`form-check`, `form-flow`, `form-logic`, `form-recall`, `form-rules`); type
  imports from the root are fine. `form-imports.test.ts` follows the import graph and
  fails if Zod is reachable. Why: ARCHITECTURE.md bans Zod in client code.
- Browser checks are a Zod-free copy (`form-check.ts`) of `buildAnswerValidator`, with
  Zod 4's own email, UUID and date patterns. A property test holds the two to the same
  verdict, so they cannot drift silently. The server stays the authority. Change if: Zod
  ships a small browser build we accept.
- Native radio inputs instead of Base UI's RadioGroup (single choice, picture choice,
  matrix, rating, opinion scale, NPS). A RadioGroup mounted after hydration (every step
  after the first) gave every radio tabindex -1, so Tab skipped the question; the first
  arrow key did nothing. Native radios get Tab, arrows and Space from the browser and work
  before hydration. The shadcn radio-group component is not added. Checkboxes stay on
  Base UI (not affected). Change if: a Base UI release fixes it.
- Ranking uses up and down buttons, not drag and drop (owner, plan); moves are announced,
  and "Keep this order" answers with the order shown.
- Submit stays disabled until the page hydrates: before that, Enter made the browser
  reload the page and lose the visitor's typing (seen in e2e).
- Phone: a country picker (guessed from the browser language after hydration) plus the
  number; libphonenumber-js turns it into E.164. Its "is this a real number" check is not
  used, so the browser never refuses what the server accepts.
- Date: shadcn calendar in a popover, years as a dropdown (owner chose it over the native
  input). Signature: drawn, or a typed name drawn on the pad, so it works by keyboard;
  saved as a PNG through the upload prop. File `accept` lists PNG, JPEG, GIF, WebP, PDF and
  office documents as a hint only; slice 6 decides by the file's bytes.
- Country list: libphonenumber-js's 245 codes, named with `Intl.DisplayNames` in English.
- Matrix rows stack (one group per row) so seven columns fit a 390 px screen.

## 2026-12-08: Phase 3 slice 2 (form logic)

- Calculations are a JSON expression tree the builder makes from menus, never typed
  formulas (owner, option A). Operators: add, subtract, multiply, divide, min, max,
  round. Why: nothing to parse, nothing to mistype, no `eval`. A typed formula box could
  later compile to the same tree in the builder. Change if: owners ask for formulas.
- Third layout `sections`: pages of questions, as in Google Forms (owner). Every question
  is in a section, a section's questions sit together in section order, and a jump in
  this layout lands on a section's first question. The walker is the same for all
  layouts. Why: owners want static (single, sections) and dynamic (steps) forms.
- Caps (owner): 10 rules per question, 10 conditions per group, 10 calculations per rule
  (same as conditions, not asked separately), 20 variables, 10 endings, 20 hidden
  fields, 20 sections, expression depth 8 and 50 nodes, hidden value 200 characters.
- Jumps go to a later question or an ending; conditions, calculations and recall use
  earlier questions, and a question's own rules may also use its own answer. This
  corrects the 2026-12-08 scope note ("jumps and references point to later questions"),
  which conflicted with the phase file.
- Walk: a question whose `showIf` fails is skipped and its rules do not run; on a shown
  question every matching rule's calculations apply in order and the first matching
  jump wins. With no jump to an ending, the first ending shows. Why: deterministic and
  one step per question at most.
- Conditions on a missing answer are false, except `not_answered`. Text compares without
  case after trimming. Conditions are one group (all or any), not nested. Why: simple to
  build and read; nesting can come later.
- Variables are numbers only. Missing or non-number answers count as 0; division by zero
  gives 0; results stay within the safe-integer range. Quiz scoring is a variable plus
  rules. Why: no NaN or Infinity can reach storage or the page.
- Recall `{{q:id}}`, `{{h:id}}` works in question labels, help and endings; `{{v:id}}`
  only in endings (a variable's value mid-form depends on where the visitor is). Matrix,
  file and signature answers cannot be recalled. Recall returns plain text; the renderer
  escapes it. Section titles do not recall.
- Questions, hidden fields and variables share one id namespace; sections and endings
  each have their own.
- Server: `checkSubmission` walks with only the answers valid for their own question, so
  a bad value cannot pick the path, then validates against that path. Hidden values from
  the client must be text of at most 200 characters without control characters (the
  renderer's `hiddenFromLink` cleans the link); keys the form lacks are dropped.

## 2026-12-08: Phase 3 slice 1 (form schema)

- `fast-check` 4.11.0 as a dev dependency of core, for property tests (owner). MIT, one
  dependency, nothing ships. Change if: it slows the test run noticeably.
- Input caps (owner): 100 questions; 50 options, 250 for dropdowns, 15 for ranking;
  matrix 20 rows by 7 columns; label 300, help 1,000, option 200, short answer 500, long
  answer 10,000, address or contact part 200; 5 files per question; definition 256 KB
  and answers 64 KB as JSON; slider at most 1,000 steps. Plan upload sizes use MB =
  2^20 bytes.
- Ids of questions, options, rows and columns: 1-32 of `a-z 0-9 _ -`, starting with a
  letter or digit, and never a name `Object.prototype` has (`constructor`). Why: they
  become answer keys; this rules out prototype tricks.
- Answers: strings are trimmed; blank text, null, empty lists and all-blank objects
  count as no answer. Answers to questions not shown are dropped, not refused (the
  client may hold an old value); an answer to a question the form lacks is refused.
  Text may not contain U+0000 (Postgres jsonb cannot store it).
- Phone answers are stored in E.164 (`+` and 7-15 digits) after removing spaces, dots,
  dashes and brackets. No per-country check yet (`libphonenumber-js` can come with the
  renderer). Email uses Zod's `z.email()`, which refuses rare RFC forms on purpose.
- Address and contact: each shown part is optional or required; required parts apply
  once any part is filled, and the question's own `required` decides whether it may be
  left blank. A required matrix needs every row; an optional one takes any rows.
  Ranking places every option (owner).
- Picture-choice images, file and signature answers are upload ids (UUIDs); the schema
  checks only their shape. Slice 6 checks they exist, Submit that they belong to the form.
- A draft may have no questions; publish (slice 5) refuses an empty form and checks file
  sizes against the workspace's plan. The schema allows files up to the largest plan's
  `fileBytes`.

## 2026-12-08: Magpie Forms V1 scope (owner)

- V1 forms grow to every question type in `PRODUCT.md` (phone, number, date, address,
  contact, picture choice, opinion scale, NPS, slider, ranking, matrix, file upload,
  signature), full logic (multi-condition show/hide, forward jumps, hidden fields,
  answer recall, variables, calculations, quiz scoring, endings, flowchart view), form
  analytics (starts, completions, drop-off), themes and fonts, more templates and QR
  codes. Replaces "one show/hide rule per question" (2026-12-03). Why: the owner wants a
  Typeform-class product at launch; a feasibility check rated these easy or medium on
  our stack. Cost: Phases 3 and 5 grow, so launch moves later.
- Later, decided after launch: payments inside forms, video and audio questions,
  sentiment and topic analysis, native integrations. Why: payments may need a processor
  that pays out to customers (unconfirmed); video costs money per minute and invites
  abuse; AI adds cost, a subprocessor and sends answers to a model provider.
- Show/hide moves from Phase 5 into Phase 3 (logic slice). Why: `ARCHITECTURE.md`'s submit
  flow already applied it in Phase 3, and published versions cannot change shape later.
- Logic only moves forward: jumps point to later questions (references look back; see
  slice 2 above). Why: every
  path ends, which keeps the server walk simple and bounded. Change if: owners need
  loops.
- Uploads go to Cloudflare R2 through the Worker binding, not AWS S3 (owner). Why: no
  egress fees, no access keys, same account; R2 speaks the S3 API, so moving to S3 later
  changes only the platform wrapper. Change if: files need to be larger than a Worker
  request allows, then direct uploads by signed link (adds R2 access keys).
- Signature is a drawn image, not a legally binding e-signature. Why: that needs consent
  wording, an audit trail and legal review.
- Upload limits per plan (owner): storage 1 / 10 / 100 GB, largest file 10 / 25 / 25 MB,
  files per submission 25 / 100 / 100 MB (Free / Starter / Pro), all in `plans.ts`. Why:
  10 MB fits phone photos and documents; the per-submission cap stops several file
  questions piling up; storage stops slow filling. R2 at about $0.015 per GB-month
  (unverified) makes a full Pro workspace about $1.50 a month.
- Input caps that are the same on every plan (questions per form, options, text lengths,
  matrix size, definition and answer totals) live as named constants in
  `packages/core/src/form-rules.ts`, not `plans.ts`. Why: they guard input, they are not
  what a plan sells. AGENTS.md's "plan limits come from plans.ts" still holds.

## 2026-12-07: Phase 2 security review (exit gate)

Review found no high findings; the owner approved fixing all of them.

- Every app response carries `Content-Security-Policy: frame-ancestors 'none';
  base-uri 'self'; object-src 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy:
  strict-origin-when-cross-origin` and `nosniff`, set in `apps/app/proxy.ts`. No
  `form-action`: Chrome applies it to the redirect after a form post, which would block the
  `/sign-in/google` hop to Google. No `script-src` yet: vinext writes inline RSC scripts,
  so it needs nonces. Change if: a nonce path through vinext is proven (before any
  user-written HTML or markdown reaches the app). HSTS is not sent by the Worker:
  `workers.dev` is HSTS-preloaded, and the production domain gets it at the zone.
  The pages app gets its own headers in Phase 3, where embed routes must allow framing.
- At most 3 sign-in emails per address per 15 minutes, from any IP (on top of Better
  Auth's 5 per minute per IP). Counted in Better Auth's `rate_limit` table under an HMAC
  of the lower-cased address (keyed with `BETTER_AUTH_SECRET`; never the address), in one
  upsert, so parallel requests cannot pass it; no migration. Over the limit the answer is
  the same and no email is sent, so it says nothing about the address; the check-email
  page states the limit. Change if: real people hit it, or abuse needs a daily cap.
- A user's name and image are checked by Better Auth database hooks as well as our form,
  because its `/update-user` endpoint accepted any value (a 1 MB name, an object, an
  `http:` or `javascript:` image). Updates: name as `UpdateProfileInput`, image null or an
  https URL up to 2,048 characters, else 400. New users: a Google name is trimmed and cut
  to 60 characters, a non-https image dropped; a name sent with a magic-link request is
  ignored, since whoever asks for a link need not own the inbox.
- Vite 8.3.0 to 8.3.8 (patch; fixes dev-server advisories, MIT). Remaining `pnpm audit`
  items are dev tools only (esbuild through drizzle-kit, ws through miniflare, fflate
  through @vercel/og); wait for upstream.
- Preview shares a site between app and pages: `workers.dev` is a public suffix, so
  `papertwig-app-preview.<sub>.workers.dev` and `papertwig-pages-preview.<sub>.workers.dev`
  are the same site and SameSite=Lax does not separate them. Harmless while pages has no
  customer content (Origin checks hold). Before Phase 3 serves customer content on
  preview, give preview pages a separate registrable domain (for example a host under
  `papertwig.link`).
- Accepted as they are: Server Actions let a request without Origin through (the cookie is
  SameSite=Lax); a magic link sent to someone else signs them in to the sender's account
  (inherent to links); Better Auth's `list-sessions` returns session tokens to the page,
  which the CSP and React's escaping guard.

## 2026-12-07: settings (Phase 2 slice 5)

- Deleting a workspace keeps the user's account (owner). The next dashboard visit makes a
  new empty "My workspace". Account deletion is not built yet. The person must type the
  workspace's current name, and the server checks it again. Project addresses are free
  at once, as with project delete.
- Deletion is one transaction: the workspace's outbox rows first (no foreign key, sealed
  payloads are customer data), then `organization`, which cascades to members,
  invitations, projects and usage. No extra lock: a project create running at the same
  time waits on the organization row and then fails its foreign key check (database
  test). Every later phase that keeps workspace data outside these tables (KV snapshots,
  custom domains, Analytics Engine, billing) must add its cleanup to `deleteWorkspace` or
  to an outbox job it starts.
- Export is one GET route (`/dashboard/settings/export`) and one button: everything as a
  single JSON file (owner, after trying JSON plus a CSV per table: fewer options). It
  runs synchronously while the data is small; move it to an outbox job with an emailed
  link when responses make it large (Phase 3 or later). It leaves out sessions, sign-in
  accounts, rate limits and the outbox. A GET is safe here: another site can start a
  download but cannot read it; `no-store` keeps it out of caches. The per-table CSV and
  `papaparse` were removed with it. When CSV comes back (Phase 3 responses), papaparse's
  built-in formula rule (`^[=+\-@\t\r].*$`) misses a value with a line break after the
  sign; pass `^[=+\-@\t\r]` instead.
- Profile name changes go through Better Auth's `auth.api.updateUser` with our Zod check
  in front, so its hooks run. Only the name is sent. Better Auth's own
  `/api/auth/update-user` endpoint was already live and also accepts `image`; we show an
  image only if it is an https URL, with no referrer.
- Avatars (owner): DiceBear "Thumbs" for accounts without an https image, using
  `@dicebear/core` 11 and `@dicebear/styles` 11 (code MIT, Thumbs artwork CC0 1.0).
  Drawn on the server from the user id (never the email, which would end up in the SVG).
  Nothing is fetched from DiceBear's API, so no visitor data reaches a third party. We
  use the `lite` entry (no schema validator, about 15 kB gzip in the Worker), which is
  safe only because the style comes from the pinned package and the seed is ours. The
  owner allowed CC0 for artwork; added to AGENTS.md. The v9 `@dicebear/thumbs` package
  is not used, because it needs core 9.
- Rename, export and delete require `canManageWorkspace(role)` (owner only). Every member
  is an owner until invites exist, but a future "member" role cannot delete by default.
- `buttonVariants` now merges its classes (cn), as `Button` already did. Before, an
  outline link kept the base's transparent border (the error, 404 and check-email pages
  had the same bug; their outline links now show a border).

## 2026-12-07: entitlements (Phase 2 slice 4)

- Limits (owner, after `docs/research/limits-and-costs.md`): see PRODUCT.md "Plans".
  Responses, views and testimonials cost us close to nothing, so their caps are generous
  and exist for abuse and upgrades. Email is the cost that grows, so it has its own
  allowance: Free gets a daily digest plus 100 verification emails; Starter 5,000, Pro
  20,000, plus $5 per 5,000 more (Phase 6). Every plan gets a daily digest instead of an
  email per response. Over the email allowance, signups are kept but stay unverified.
  Extra domains ($2) on Pro only; Pro keeps 5. Months are calendar months in UTC.
  Change if: Phase 3 measurements of CPU and bytes per event differ much from the
  estimates, or the email bill grows faster than paying customers.
- Prices and limits live only in `packages/core/src/plans.ts`, not in env variables
  (owner asked). Why: one typed source read by every Worker, reviewed and tested like
  code; an env value would be per Worker, untyped and could drift. A unit test pins the
  numbers to PRODUCT.md.
- `can(plan, action, used)` is pure; the caller counts and holds the lock. Only
  `project.create` is enforced now (inside `createProject`, under a per-workspace advisory
  lock); the other actions are checked when their features exist.
- Every workspace is Free until subscriptions exist (Phase 6); `workspace.ts` is the one
  place that sets the plan. A workspace already over a limit keeps what it has and
  cannot add more.
- `usage_counter` and `addUsage` exist before anything adds to them (the phase asked for
  usage counters here); Phase 3 submissions and emails are the first writers.
- At the limit the projects page says so and offers no upgrade button; billing is
  Phase 6.

## 2026-12-07: tenant guard (Phase 2 slice 3)

- The guard is a branded `WorkspaceId` type, a unit test over the schema and the
  repository sources, and a Biome import fence on `apps/` (ARCHITECTURE.md, "Tenant
  guard"). No new runtime code: `withWorkspace` stays the one authorisation helper. Why:
  slice 2 already scoped every query; what was missing was a way for the next tables to
  fail loudly when they skip it. Owner approved the plan, including the source check.
- The source check reads files with regular expressions, so it is brittle by design: it
  fails closed (modules and tables are tenant unless named, with a reason, in
  `tenant.test.ts`; a stale exemption fails too) and bans exported arrow functions in
  repositories so they cannot slip past. Change if: it gets in the way; then move to the
  TypeScript compiler API.
- Tests may cast to `WorkspaceId` (to try an unknown workspace); app and package code may
  not, except `workspace.ts`.
- `insertOutbox` takes `WorkspaceId | null`; `outbox` stays a global table (system topics
  have no workspace, and jobs read rows by id).
- Not done: Postgres row-level security as a second layer; roles (`requireRole`), since
  only owners exist. Change if: invites arrive, or a review finds a query path the three
  checks miss.

## 2026-12-07: workspaces and projects (Phase 2 slice 2)

- Workspaces are written by our own `ensureWorkspace`, not the Better Auth organization
  plugin (owner). Why: the plugin exposes create, invite and member endpoints to every
  signed-in user, and invites are "not now". Rows match the plugin's (`organization`,
  `member` with role `owner`), so it can be enabled later without moving data. Change
  if: invites or roles are brought into scope.
- The workspace is created on the first dashboard request (layout and every action call
  `withWorkspace`), not in a Better Auth hook. Why: Better Auth runs `after` hooks after
  its transaction commits, so a failure there would leave a user with no workspace;
  creating on demand repairs that case. A per-user advisory lock stops two first
  requests from making two workspaces. One workspace per user; the oldest membership wins.
- Project slug: 3-40 characters, `a-z0-9` in groups joined by single hyphens (no `xn--`),
  stored lower case, reserved: www, app, api, admin, mail, docs, blog, status, auth,
  login, dashboard, billing, support, help, abuse, security, cdn, static, assets,
  papertwig. Set at creation and never changed. The database repeats the format and
  length rule; reserved words are checked in core only. Owner approved.
- A deleted project's slug is free at once. Risk: someone else can take it and serve
  content at links that pointed to the old project. Nothing is public yet. Change if:
  Phase 3 publishes pages; then add a cooldown before a slug can be reused.
- No limit on projects per workspace yet. AGENTS.md puts limits only in `plans.ts`,
  which is slice 4.
- Projects list is a plain list on a flat card, not the shadcn data table DESIGN.md asks
  for. Why: at most 20 rows and no sorting or filtering; the table needs
  `@tanstack/react-table`. Change if: the list needs sorting, filtering or paging.
- Server Actions rely on vinext's CSRF check (Origin must equal Host; a missing Origin
  is let through, as in Next.js). The session cookie is SameSite=Lax, so a cross-site
  post carries no session anyway. An e2e test checks the 403.

## 2026-12-05: sign-in (Phase 2 slice 1)

- Our own sign-in form, not Better Auth UI (owner). Why: `@better-auth-ui/react` 1.7.34 is
  MIT in its repo but ships no licence file, and needs `@better-auth/passkey`,
  `@better-auth/api-key`, `@better-auth/agent-auth`, TanStack Query and more as required
  peers for features we do not use. One page from our shadcn parts. No react-email yet:
  the email is plain HTML and text. Change if: account screens grow (settings, invites).
- Sign-in and sign-out are plain HTML form posts to route handlers (`/sign-in/email`,
  `/sign-in/google`, `/sign-out`) that call `auth.handler` and pass on its cookies in a 303.
  Why: works without JavaScript, keeps Better Auth's rate limits, and copies the OAuth
  state and session cookies without `nextCookies()` (which imports `next/headers` from
  Better Auth's side; untried on vinext). Each handler checks `Origin` equals
  `BETTER_AUTH_URL` first, because Better Auth checks Origin only on requests that carry
  cookies.
- Better Auth's origin and CSRF checks are set explicitly (`disableOriginCheck: false`,
  `disableCSRFCheck: false`). Why: it turns them off under `NODE_ENV=test`, so without this
  the tests passed for the wrong reason (found while writing them).
- No user row without a verified email (`databaseHooks.user.create.before`). Why: a Google
  account with an unverified address could otherwise create a user in someone else's
  name, whom the real owner would later be signed in to by magic link. Linking a Google
  sign-in to an existing user also needs Google's `email_verified` and a verified local
  user (Better Auth defaults, written out). Google tokens are encrypted at rest
  (`encryptOAuthTokens`); we only use Google to prove identity.
- Rate limits are Better Auth's: 5 link requests and verifies per IP per minute, 3 per
  10 s on other `/sign-in/*`, stored in Postgres. A per-address limit was added after the
  Phase 2 security review (see that entry).
- `BETTER_AUTH_URL` is a secret on deployed Workers (as ARCHITECTURE lists it) and for the
  local build (`secrets/.env`, :4301 for e2e). Under `vite dev` it is a text binding,
  `http://localhost:5173`, in the app's config. Why: dev and the e2e build run on
  different ports, and one env file cannot hold both.
- One local env file, `secrets/.env`, plus `secrets/.env.example`; replaces the
  per-Worker folders of 2026-12-03 (owner). Why: the same values (`OUTBOX_KEY`, Resend,
  database URLs) were spread over several files. Safe because the Cloudflare plugin fills
  only the secrets a Worker's config declares; other names in the file never reach it. It
  also holds the owner's copies of preview and production values, which nothing reads.
  Change if: a Worker needs a different local value under the same name.
- The outbox moved from the spike into `packages/db/outbox.ts` and `apps/jobs` unchanged
  in design (DECISIONS 2026-12-02), plus: a payload that cannot be unsealed is permanent
  (`permanent:unsealable`), not retried. Why: retrying cannot fix a key mismatch. Cost: a
  wrong `OUTBOX_KEY` on one Worker drops sign-in emails until fixed.
- Bindings: platform holds the typed helpers (`withDb`, resource names), but each app has
  one file that imports `cloudflare:workers` (`apps/app/lib/server.ts`,
  `apps/jobs/src/index.ts`). Why: the runtime types exist only inside each app (generated
  by `cf workers types`), so platform cannot import that module and still typecheck.
  Change if: platform gets the Workers types.
- The e2e tests run the dashboard on the production build, signed in once by a Playwright
  setup project; the session is saved under `e2e/.auth/` (git-ignored). The tests send
  their own `cf-connecting-ip` to avoid the per-IP limit; workerd keeps it locally,
  Cloudflare replaces it.
- No session cookie cache: every `getSession` reads Postgres. Change if: dashboard latency
  needs it.

## 2026-12-04: observability (Phase 1 slice 6)

- Request ID is Cloudflare's `cf-ray` (format-checked: 16 hex digits, the `-MRS` style
  suffix optional because a Worker receives it without one), else a random UUID locally.
  `proxy.ts` in app and pages sets it as `x-request-id` on the request and the response;
  a client's own `x-request-id` is replaced and never logged. Why: `cf-ray` is already on
  each Workers Logs invocation entry, so our lines and Cloudflare's join on one value.
- `onRequestError` reads only `cf-ray`, because vinext passes it the raw incoming headers,
  not the ones `proxy.ts` sets. Locally its error lines therefore carry no ID.
- Logs are one JSON object per line (`log` in `packages/platform`): primitive values only,
  strings cut at 200 characters, keys like email, token, secret, password, cookie,
  authorization and answer redacted. Request errors log the route pattern, error class
  name and digest; never the message, stack or path (query strings can hold tokens).
- Built Workers set `VINEXT_QUIET=1` (a plain text var in `cloudflare.config.ts`, not a
  secret): without it vinext prints every request error's message and stack. `vite dev`
  leaves it off so local stack traces stay. Change if: vinext changes this switch.
- Workers Logs on for app and pages (jobs already had it), default sampling. Pricing since
  1 December 2026: Free plan 0.5 GB/day then ingestion stops; Paid 50 GB per cycle included,
  then $0.25/GB. Change if: volume nears the allowance; lower `headSamplingRate`.
- Health route is `GET /api/health` on app and pages: `{"status":"ok"}`, `no-store`, no
  version, environment or database state. `/api/*` on the pages host is reserved for our
  routes. Change if: a database binding arrives (Phase 2); add a readiness check then.
- Cloudflare's invocation logs stay on (owner). They keep visitor IPs and query values
  other than names Cloudflare redacts (`token`, `email`) for seven days. Why: request
  context and per-route CPU while the product is new; before launch only the owner and
  agents visit. Never put secrets in query strings. Change if: before launch, decide again
  with the privacy policy (disclose short-term IP logging, or set
  `observability.logs.invocationLogs: false`).
- No Sentry yet (`docs/REUSE.md` lists it as optional). Change if: Workers Logs is not
  enough to find production errors.

## 2026-12-04: CI and environments (Phase 1 slice 5)

- CI is GitHub Actions on the public repo (free); the repo goes private at launch (owner;
  another repo already uses about 1,800 of the 2,000 private minutes). Actions pinned by
  commit SHA. CI holds no secrets, so fork pull requests are safe to run.
- `pnpm/action-setup` plus `actions/setup-node`, not the newer `pnpm/setup`: the plan named
  them and they read `packageManager` and `.nvmrc`.
- The CI Postgres service uses `trust` with no password: GitGuardian flagged
  `POSTGRES_PASSWORD: postgres` as a generic password (false positive; owner resolved it).
- Preview and production are separate Workers named by build mode (`workerName` in
  `packages/platform`); unknown modes throw. Why: `cloudflare.config.ts` has no
  environment blocks, and `cf deploy --prebuilt` refuses a build made for another mode.
- Preview deploys after CI passes on a push to `main` (`workflow_run`); production is
  started by hand and waits for the owner's approval in its GitHub environment. Neither
  runs for pull requests.
- Remote migrations (`db:migrate:remote`) are a separate script from local `db:migrate`;
  each target is pinned to its Neon endpoint ID, so a `DATABASE_URL` in the wrong GitHub
  environment is refused. Change if: databases move; update `REMOTE_TARGETS`.
- Migrations run before the new code is deployed and must stay compatible with the old
  code. Change if: we need a migration that cannot be made backwards compatible.
- Production waits for the owner in the GitHub environment (required reviewer, self-review
  allowed). Environment reviewers are free only on public repos: when the repo goes private
  on GitHub Free, the approval step disappears. Change if: the repo goes private; then
  upgrade to GitHub Pro or replace the gate (for example a manual `confirm` input).
- Rollback is `cf workers deployments create` per Worker (tried on preview); no rollback
  script yet. Change if: rollbacks become frequent or need all three Workers at once.

## 2026-12-04: Database region and Worker placement (Phase 1 slice 5, step 0)

- **Neon region: Frankfurt (`aws-eu-central-1`)** (owner), for both preview and production.
  Measured in `spikes/03-region` (README has the table). Closes the "region not chosen"
  item from Phase 0 exit, which was planned for slice 2 but not done there.
- **Workers that query Postgres use targeted placement** next to the database
  (`placement: { region: "aws:eu-central-1" }` in `cloudflare.config.ts`), added when a
  Worker first gets its Hyperdrive binding. Why: per query 24 ms (Frankfurt, Worker in
  Marseille) or 144 ms (Singapore) became about 5 ms; Smart Placement would need traffic
  to learn first.
- Why Frankfurt: with placement on, every region ran queries in about 5 ms, so the region
  only sets the hop from a visitor's Cloudflare entry point to the Worker. From the owner's
  connection (entering at MRS) Frankfurt was fastest (round trip p50 190-209 ms against
  270-284 US East and 324-330 Singapore), and it sits between US, European and Indian
  founders. Measured from one connection only; not a measurement of customers.
- Change if: sign-ups show most customers in one other region (likely US East), at launch
  at the latest; moving is a dump and restore plus a Hyperdrive edit. Recheck for
  `apps/pages` in Phase 3: placement moves the whole Worker, and public pages are served
  worldwide from KV.

## 2026-12-04: App shell

- **Dashboard lives under `/dashboard`** (`/dashboard/forms`, `/feedback`, `/testimonials`,
  `/settings`) (owner). Why: DESIGN.md gives `/forms`, `/feedback` and `/testimonials` to
  the public tool landing pages in the same app. Change if: the app and marketing split
  onto separate hosts.
- **`/dashboard` is a 404 in production until Phase 2** (owner): there is no sign-in yet,
  so the layout calls `notFound()` like `/dev/ui`. Phase 2 replaces it with the session
  check. Because of this, `pnpm e2e` also runs the app's dev server (:5173) for the shell
  tests; the production build is only checked for the 404.
- shadcn `sidebar` and `sheet` (base-nova) copied by hand from `shadcn view`, not `shadcn
  add`, so the CLI could not overwrite our restyled button, input and tooltip. The sidebar
  is trimmed to the parts we use and styled with existing tokens (no `--sidebar-*` tokens
  added). No new dependencies.
- The sidebar remembers collapsed or open in a `sidebar_state` cookie (`true`/`false`,
  `Path=/`, `SameSite=Lax`, 7 days, app host only); anything but `false` means open.
- Error pages never show `error.message`, only the digest. Links styled as buttons use
  `buttonVariants` on a plain link: Base UI's `Button` with `nativeButton={false}` gives
  the link `role="button"`.
- Page titles use a root template (`%s · Papertwig`): vinext did not apply a template set
  in `dashboard/layout.tsx` to `dashboard/page.tsx`.

## 2026-12-03: Design direction from the owner's landing design

- The owner's landing design (`docs/design/landing-reference.html`) replaces "warm, calm"
  as the direction (owner). Kept: tilt, five colours, three fonts, two shadow styles, a
  long page, the marquee. Rebuilt as components in `packages/ui`, never pasted.
- **One kit, two volumes** (owner chose A): same tokens everywhere; marketing and tool
  pages loud (tilt, full-colour sections, stickers), dashboard quiet (straight). Why:
  people read tables in the dashboard for hours. Change if: the quiet volume feels flat
  once real dashboard pages exist.
- **Each tool owns one colour family** (owner): Forms blue, Board yellow, Wall pink, each
  a 50 to 900 OKLCH scale anchored on the landing colour. `data-tool` switches six
  `--tool-*` tokens; shared pages stay ink. Main buttons stay ink in every tool (yellow
  and pink buttons would need dark text, so the three would not match). Orange is
  marketing only. Code names follow the routes: `forms`, `feedback`, `testimonials`.
- Focus ring is ink with a paper halo (`ring-offset`), replacing the green ring; the
  green `--brand` token and the sage, sand and lilac tints are gone.
- Fonts (owner approved, all OFL-1.1, 5.3.0): Bricolage Grotesque (display), Instrument
  Serif (accent), Inter (body). Geist removed; Newsreader never added.
- **Logo and bird marks**: the landing's twig logo and flat bird marks are the owner's
  designs and become the logos for the nav, landing and tool pages, tool switcher and
  favicons (owner). The hand-drawn sketches are only for in-app moments such as empty
  states (owner). Supersedes "no logo yet, do not draw one" in the old DESIGN.md.
- Light only is enforced: `dark:` is pinned to a `.dark` class we never set and the 29
  shadcn `dark:` classes are removed; a test bans new ones. Why: on a Mac in dark mode the
  inputs turned grey (owner saw it). Change if: dark mode is planned (not in V1).
- Bird marks: beaks that stick out past the ink body get a 2px ink outline so they read on
  paper and white, not only on the coloured badge (owner saw the parrot and magpie beaks
  vanish).
- Logo is open: the owner rejected the twig mark and three candidates (A twig, B paper and
  twig, C sticker). The twig `LogoMark` stays as a placeholder until the owner decides.
- Form branching beyond one show/hide rule per question stays out of V1; the owner will
  revisit it later.
- `docs/design/` is excluded from Biome: the reference is a bundled export, not our code.
- Proposed, owner to confirm in Phase 2: "Start free" always goes to sign-up; tool pages
  add `?start=<tool or template>` so the person lands in that tool after sign-in; the
  home page leads to the first-run picker.

## 2026-12-03: Phase 1 slice 3 (design system)

- shadcn on Base UI (`base-nova` style) lives in `packages/ui`; apps import
  `@papertwig/ui/components/<name>`, `/bird`, `/theme.css`. Run `shadcn add` from
  `packages/ui` (its `components.json`), then review the diff.
- `cn` 0.5.2 (shadcn's own) instead of `clsx` + `tailwind-merge`, because current shadcn
  components import it (owner). `shadcn` 4.23.1 is a dev dependency of `packages/ui` only
  for `shadcn/tailwind.css` (state variants such as `data-open`), read at build time.
- shadcn added `next-themes`; removed (light only), the toaster is fixed to light.
- `lucide-react` 1.86.0, not 1.87.0: pnpm's one-day `minimumReleaseAge` rejected 1.87.0
  and `pnpm add` wrote a `minimumReleaseAgeExclude` entry. Reverted; never add exclusions
  to get a newer version. Wait a day instead.
- Birds: WebP made once with `cwebp` (256 and 512 px long side, `-q 85`) from
  `assets/illustrations/*.png`, served through `next/image` with `unoptimized` (owner chose
  this over the Cloudflare Images binding). Why: vinext's `/_next/image` needs the Images
  binding on Workers. Change if: customer uploads need resizing.
- Newsreader not installed; added with the marketing pages (owner). Geist only.
  Superseded the same day by the design direction above (Inter, Bricolage, Instrument).
- Contrast fixes to shadcn defaults (tokens unchanged): destructive hover `/20` -> `/15`
  (4.47 -> 4.85:1), inactive tab text `foreground/60` -> `muted-foreground` (4.26 ->
  5.71:1), focus ring `ring-ring/50` -> `ring-ring` (2.16 -> 5.72:1). `--radius-xl` is
  16px so cards and dialogs match DESIGN.md. Tokens, ring and radii later replaced by
  the design direction above; the contrast checks stay.
- `contrast.test.ts` checks every token pair, every tinted text, fill and ring class
  used in `packages/ui/src/components`, and bans raw hex outside `theme.css`.
- `/dev/ui` calls `notFound()` when `NODE_ENV` is `production`; an e2e test checks the
  built app answers 404. Its code is still in the production bundle (unreachable).
  Change if: bundle size matters; then exclude the route at build time.
- Type scale from DESIGN.md as Tailwind tokens: `text-title`, `text-display(-sm)`,
  `text-h2(-sm)`, `text-lead`.

## 2026-12-03: Phase 1 slice 2 (local data)

- Local env per Worker in `secrets/<worker>/` (`app`, `pages`, `jobs`, `scripts`):
  `.env.example` committed with names only (a test enforces empty values), `.env`
  git-ignored. No `.dev.vars`, no `.env.local`. Apps set Vite `envDir` there; scripts use
  Node's `process.loadEnvFile`, so no `dotenv`. Replaces the single `.env.example` in
  `ARCHITECTURE.md` (owner).
- First migration is the Better Auth tables (owner chose A), hand-kept in Drizzle from the
  Phase 0 CLI output; all timestamps `timestamptz`, IDs stay uuidv7 `text` (closes the
  slice 1 revisit). Relations left out until Better Auth is wired in Phase 2.
- Migrations applied by our script (drizzle-orm migrator), not `drizzle-kit migrate`, so
  the local-host guard runs first. `drizzle-kit` only generates. Production migrations get
  their own path in slice 5.
- Database tests are `*.db.test.ts`, run by `pnpm test:db` against a throwaway database;
  `pnpm test` stays Docker-free. Change if: CI (slice 5) runs Postgres for every job.
- Docker Postgres on host port 5434, bound to 127.0.0.1 (5433 is the spike's).
- Generated `packages/db/drizzle/` is excluded from Biome (never hand-edited).

## 2026-12-03: Phase 1 slice 1 (workspace)

- Full `ARCHITECTURE.md` layout now, empty packages as stubs with a README (owner). Why:
  the owner wanted the structure visible from the start. Stubs export nothing.
- Plain pnpm workspaces (`pnpm -r`), no Turborepo. Change if: builds get slow enough
  that caching matters.
- Each app's `typecheck` first runs `cf workers types` and (Next apps) `vinext typegen`,
  so a fresh clone can typecheck before any build. Generated files stay in `.gitignore`.
- Biome leaves out Markdown (`!**/*.md`). Why: Biome 2.6 formats Markdown and would
  rewrite every doc's tables; reformatting docs is not this slice's job. Change if: the
  owner wants docs formatted.
- `biome migrate` (2.6.9) turned `"recommended": true` into `"preset": "none"`, which
  switches lint off. Set to `"preset": "recommended"` by hand, plus `noExplicitAny` and
  `noNonNullAssertion` as errors (AGENTS.md bans both). Recheck after any `biome migrate`.
- Fixed ports: dev 5173 (app), 5174 (pages), 5175 (jobs); preview 4301, 4302; workerd
  inspector 9241-9243 in dev, off in preview, so `pnpm e2e` runs while `pnpm dev` does.
- `apps/jobs` has only a `fetch` handler (404). Queue and scheduled handlers come with
  the outbox; empty ones now would be unused code.
- No unit test for the Next apps yet: they hold only a placeholder page, covered by the
  Playwright smoke test (home 200 and heading, unknown path 404).

## 2026-12-03: Hosting costs until launch

- Keep Neon (free plan) and Resend (free plan) until launch (owner). Why: both cost $0
  while there is no traffic, and switching later is cheap (Postgres dump and restore plus a
  Hyperdrive config; email already goes through one send function and the outbox).
- Revisit at launch: production database on Neon, DigitalOcean managed Postgres or AWS RDS
  (Mumbai), chosen by where customers are and by cost; email on Amazon SES (about $0.10
  per 1,000) instead of Resend Pro ($20/month). The owner has $100 AWS credits expiring
  December 2027. Do not run the business on another person's student credits.

## 2026-12-03: Phase 0 exit

- Stay on vinext (owner). Why: all eight slices passed on it; no open advisories against
  our versions (GitHub advisories checked 2026-12-03: GHSA-8969-277p-8rrm and
  GHSA-2956-r8mj-w5c4, both fixed below our floor). Known rough edges: build warnings from
  inside vinext, one unexplained slow first Server Action after the first deploy, and a
  foreign-Origin sign-in rejected with 404 rather than 403. Change if: a blocker appears;
  then OpenNext, as ARCHITECTURE.md describes.
- Database host: Neon (Postgres 18) through Hyperdrive. Region not chosen (owner unsure
  where customers will be). Phase 1 slice 2 measures query round trips from Workers to two
  or three Neon regions and picks one, with Smart Placement tried alongside. Why it
  matters: each query is one round trip (~150 ms Marseille to Singapore today), and the
  submit budget is 800 ms at p95.
- Exact versions proven in Phase 0 (pin these in `apps/`): vinext 1.4.7,
  @vinext/cloudflare 1.5.0, @vitejs/plugin-rsc 0.5.41, @vitejs/plugin-react 6.3.0,
  vite 8.3.0, @cloudflare/vite-plugin 2.0.0-rc.8, cf 1.0.0-rc.7, react and react-dom
  19.3.1, react-server-dom-webpack 19.3.1, typescript 6.0.3, tailwindcss and
  @tailwindcss/postcss 4.3.5, better-auth 1.7.29, resend 6.41.0, drizzle-orm 0.45.4,
  drizzle-kit 0.31.11, pg 8.23.1, zod 4.6.7, uuidv7 1.2.1, dodopayments 2.63.1,
  standardwebhooks 1.3.0, @types/node 26.6.11, @types/react 19.3.3, @types/react-dom
  19.3.0, @types/pg 8.23.1. Node 24.23.0, pnpm 12.25.1. Not yet installed (Phase 1+):
  shadcn, Base UI, Biome, Vitest, Playwright, react-hook-form, react-email.

## 2026-12-03: Phase 0 slice 8 (budgets)

- The 150 KB JavaScript limit for public forms is dropped (owner). Why: the product aims
  for rich, customisable forms in the Typeform class, and React plus vinext alone take
  about 145 KiB. LCP under 2.5 s and submit p95 under 800 ms stay. We still record the
  gzipped size (first-party scripts the page loads; Turnstile and Cloudflare's beacon
  listed separately). Change if: the owner finds forms feel slow.
- Client components never import a module that builds a Zod schema. Shared constants go
  in files with no imports (`lib/topics.ts`). Why: one shared import put Zod in the
  browser and cost 22 KiB gzipped (form chunk 23.3 KB -> 1.0 KB).
- The host lookup stays in Postgres for now. Slice 6's "change if" is not triggered:
  LCP is 966 ms against 2.5 s. It costs one round trip per view (about 150 ms here,
  because requests from India run in Marseille and Neon is in Singapore). Revisit
  together with Worker placement and the database region in Phase 1.
- Lighthouse is run as `pnpm dlx lighthouse@13.6.0`, not installed. Why: 13.7.0 was one
  day old; we keep the two-week rule for tools too.

## 2026-12-03: Phase 0 slice 7 (billing probe)

- Dodo stays the processor; apply to Creem as the second. Why: Dodo pays out to India,
  takes UPI and signs with Standard Webhooks; Creem is about 1 to 2 points cheaper on
  international subscriptions (vendor pages, not re-checked). Stripe is invite-only in
  India. Change if: Dodo rejects the application or fees matter more than UPI.
- Probe now, full billing in Phase 6. Slice 7 proves only raw-body verification and
  once-only processing on vinext/Workers; plans, portal and enforcement wait.
- `standardwebhooks` pinned to 1.3.0, not 1.4.x. Why: 1.4.0 and 1.4.1 were a day old and
  pnpm wanted a `minimumReleaseAgeExclude` entry; we keep the policy instead. The
  verify path is the same (1.4.x only made the ed25519 import lazy). Change if: needed.
- The workspace travels as `metadata.workspace_id` on the checkout and is trusted only
  after the signature is verified and the workspace exists; otherwise the event is stored
  and acknowledged (`unknown_workspace`) and nothing else changes.
- Order: a subscription change applies only if the event's `timestamp` is newer than the
  last applied one (same timestamp counts as stale). Status values are Dodo's enum; an
  unknown status is a 400 so it shows up rather than being guessed.

## 2026-12-03: Phase 0 slice 6 (host routing)

- Domains: `papertwig.com` is `{APP_DOMAIN}`; `papertwig.link` is `{PAGES_DOMAIN}`. Both
  bought by the owner on Cloudflare Registrar. Supersedes "Domains bought later" (slice 0
  entry): slice 6 can now be tested deployed. Name check: owner found only "papertwigs",
  a floral shop on Etsy; no formal trademark search done.
- A subdomain resolves to its project through Postgres (`spike_project.slug`, globally
  unique), not a KV host map. Owner's choice. Why: matches the `project` table in
  ARCHITECTURE.md; costs one query per page view. Change if: slice 8 shows the public page
  budget cannot take it; then cache the host lookup in KV.
- Pages hosts are one label deep (`<project>.papertwig.link`). Why: Cloudflare's free
  certificate covers one level; deeper names need a paid certificate.
- Reserved subdomains: www, app, api, admin, mail, docs, blog, status; `xn--` labels are
  refused (lookalikes). The spike serves both hosts from one Worker; `proxy.ts` keeps the
  app's routes off pages hosts and public pages off the app host. In apps/, the separate
  `apps/pages` Worker replaces that gate.

## 2026-12-02: Phase 0 slice 5 (edge pieces)

- The spike proves the KV snapshot path only; no Postgres fallback on a KV miss. Why: no
  `form_version` table yet, and a plain Postgres read was proven in slice 2. Change if:
  Phase 3 publish, where the fallback is built as `ARCHITECTURE.md` describes.
- Turnstile widget rendered explicitly from a React effect, not by class name. Why:
  implicit rendering raced hydration when deployed. Phase 3 may use
  `@marsidev/react-turnstile`, which renders the same way.
- Analytics Engine queried from the owner's machine with a read-only token for the spike.
  Change if: the `analytics-sql` Worker binding works for the Phase 1 rollup job.

## 2026-12-02: Phase 0 slice 4 (async)

- Outbox payloads are sealed with AES-256-GCM (WebCrypto) under `OUTBOX_KEY`, with the row
  id as additional data, and set to null once processed. Why: the sign-in payload holds a
  live magic link, and tokens are otherwise stored hashed. Owner chose this over keeping
  the email in the request. Not done: key rotation (one key; rotating it strands unsent
  rows). Change if: we need rotation; then store a key id per row.
- `outbox.workspace_id` is nullable only for system topics (`auth.*`), enforced by a check
  constraint. Owner approved. Why: a sign-in email has no workspace. Update
  ARCHITECTURE.md's data model note when the real schema is written (Phase 1).
- `outbox.workspace_id` is `text`, to match Better Auth's `organization.id`.
- Delivery is at least once. The consumer processes a row under `SELECT ... FOR UPDATE`, so
  two deliveries never run a job at the same time, and handlers are idempotent by job id
  (Resend `idempotencyKey`, kept 24 hours by Resend). The row lock is held during the
  side effect (about 1 s for an email). Change if: lock waits show up under load; then
  claim with a lease column instead.
- Email 4xx other than 429 is permanent: the job is marked processed with
  `permanent:<code>` and not retried. This includes a wrong Resend key, so a bad deploy
  drops sign-in emails rather than retrying them (links expire in 10 minutes anyway).
- Queue: up to 5 retries 30 s apart, then the dead-letter queue. The cron sweeper (every
  minute) re-enqueues unprocessed rows older than 2 minutes with fewer than 6 attempts,
  50 per run. Duplicate messages are harmless.
- The jobs Worker is `spikes/02-jobs` (no fetch handler, no workers.dev URL), built with
  the Cloudflare Vite plugin, which is how `cf` builds a plain Worker. It imports spike
  01's modules by relative path; `withDb` moved to `db/connect.ts` so both Workers can
  use it. In `apps/` this becomes `apps/jobs` on `packages/core` and `packages/platform`.
- `spike_effect` is a spike-only table that stands in for an external side effect in the
  forced-failure test. Drop it when Phase 0 closes.

## 2026-12-02: Phase 0 slice 3 (auth)

- Better Auth 1.7.29 (magic link + organization) and resend 6.41.0 added; owner approved.
- Magic-link email is sent inside the request in Phase 0 only. This breaks the outbox
  rule on purpose; owner approved. It moves to the outbox in slice 4.
- Better Auth is built per request (`createAuth(db, config)`), because the `pg` client
  lives for one request. Config is passed in so checks run outside workerd.
- Rate limits are stored in Postgres (`rate_limit` table). Why: the default memory store
  is per isolate, so it does little on Workers. Change if: Postgres load matters; then
  use the Workers Rate Limiting binding as a custom store.
- The sign-in Server Action calls `auth.handler`, not `auth.api`. Why: Better Auth applies
  rate limits and origin checks only in the HTTP handler.
- Magic-link tokens stored hashed; links expire in 10 minutes; cookies always `Secure`;
  client IP from `cf-connecting-ip`; telemetry off.
- IDs: uuidv7 strings in `text` columns, as the Better Auth CLI (`auth@1.7.29`, run once
  with `pnpm dlx`, owner approved) generated them. The CLI writes timestamps without
  time zone. Revisit both in Phase 1 slice 2 when the real schema is written.
- Better Auth UI and react-email are deferred to Phase 2. A plain form is enough to
  prove the flow.

## 2026-12-02: Phase 0 slice 2 (database)

- Slice 2 extends `spikes/01-hello-workers` instead of a new spike folder. Why: owner
  asked; avoids duplicate scaffold. Worker name kept, so the URL did not change.
- Hyperdrive caching is turned off after creation with `cf hyperdrive edit
  --caching-disabled true`; `cf hyperdrive create` (cf 1.0.0-rc.7) has no caching
  option. Change if: `cf` adds the option at create time.
- Hyperdrive and migrations use Neon's direct host, not the `-pooler` host. Why:
  Hyperdrive pools itself; migrations need a session connection.
- Worker reads bindings with `import { env, waitUntil } from "cloudflare:workers"`;
  one `pg` client per request, closed with `waitUntil(client.end())`.
- Tenant isolation is shown by `db/checks.ts` (a plain Node script, per the spike
  waiver) rather than Vitest.

## 2026-12-02: Phase 0 spike checks

- Spikes in `spikes/` need `typecheck`, `build` and a smoke script, not
  `pnpm check` (Biome) or `pnpm test` (Vitest). Why: throwaway code; adding the
  tooling there is wasted. Change if: spike code is moved into `apps/` (then the
  full definition of done applies).
- Spike 01 scaffolded with `create-vinext-app@1.1.0`, no data cache, CDN cache,
  image optimisation or prerendering. pnpm build scripts allowed for `workerd` only.
- `vinext-cloudflare deploy --preview` sets the config mode only; it deploys to the
  Worker's normal workers.dev URL. Separate preview URLs are still to be worked out.

## 2026-12-02: Version floor for vinext, and Node

- vinext does not install the `next` package, so the old "Next.js 16.4.5 or later"
  rule had nothing to apply to. The floor is now vinext 1.2.0, `@vitejs/plugin-rsc`
  0.5.37 and `@vinext/cloudflare` 1.1.1, from vinext's two published advisories
  (GHSA-8969-277p-8rrm, GHSA-2956-r8mj-w5c4). Not checked: whether vinext has its own
  versions of the Next.js November 2026 issues. Change if: vinext publishes new
  advisories (check each phase).
- Local Node is 24.23.0 (Homebrew `node@24`). Why: `cf@1.0.0-rc.7` needs 24.22 or
  later; staying on the 24 LTS line was the smallest change. Change if: `cf` raises it.

## 2026-12-02: Phase 0 setup

- Package manager stays pnpm, as written. Bun was considered and dropped.
- Cloudflare config uses the `cf` CLI and `cloudflare.config.ts`, the vinext
  default. Why: current Cloudflare path. Change if: the release candidate blocks
  us; then use the legacy Wrangler setup.
- Test database: Neon free tier. Change if: limits or latency hurt; the app only
  sees Hyperdrive, so moving host is a connection-string change.
- Email: Resend free account; onboarding sender is enough for Phase 0.
- Domains bought later. Slice 6 is tested locally only until then.
- Voter hashes use a stable secret; only IP hashes rotate.
- The audit PDF stays out of git (private).

## 2026-12-02: Three tools, three birds

- V1 is three tools: Magpie Forms, Owl Board, Parrot Wall. A waitlist is a template of
  Magpie Forms (form kind `waitlist`). The changelog is a tab of Owl Board. Why: the
  owner asked for three simple tools (like Youform, Canny, Senja); separate waitlist and
  changelog tools added names, pages and phases for no new buyer. Change if: customers
  ask for the waitlist or changelog on its own.
- Referrals stay, as part of the waitlist template (Phase 4). They are the main
  differentiator in the audit. Skipping them is allowed; record it here.
- Heron and Lark dropped. Only Magpie, Owl and Parrot have artwork.
- Waitlist stays a template, not a separate tool, with its own `/waitlist` landing page.
  Why: it shares the form engine (questions, publishing, spam checks, alerts, embed), so a
  separate tool would duplicate a dashboard, plan limits and a name for the same data.
  Only verification, referrals and queue position are waitlist-specific, and they live in
  their own table and phase. The risk is that people search "waitlist", not "form
  builder"; the `/waitlist` page fixes that by opening Magpie Forms with the template
  already chosen. Because it is its own form kind, it can be promoted to a standalone
  tool later without a rebuild. Change if: customers keep asking for the waitlist alone,
  or it brings most signups.

## 2026-12-02: Starting stack

- Next.js on Cloudflare Workers through vinext. Why: Cloudflare recommends it for
  new Next.js apps and hosting cost stays low. Change if: Phase 0 finds a blocker.
- Two Next.js apps (app and public pages). Why: customer content must live on a
  separate domain. Change if: public page budget cannot be met.
- Embeds are iframes from the pages app. Why: one renderer, strong isolation.
  The audit suggested lazy modules in Shadow DOM; iframes replace that for content,
  and Shadow DOM is used only for the launcher button.
  Change if: customers need content indexed on their own site.
- Postgres with Drizzle through Hyperdrive. Local Docker Postgres for development;
  production host (Supabase or Neon) decided in Phase 0.
- Own billing tables and a provider interface. Why: processor risk.
