---
title: Embed a form
description: Show a Pitcher Forms form inside your own site, in the page or as a button that opens it.
---

You can show any published form on your own site. Copy the code from the form's
**Share** tab, under **Embed**, and paste it into your page's HTML.

## In the page

The form sits where you put the `div` and grows or shrinks to fit its content:

```html
<div data-papertwig-form="contact"></div>
<script src="https://pitcher-forms.papertwig.link/w.js" async></script>
```

## As a button that opens it

Clicking the button opens the form in a dialog over your page. Escape or the close button
closes it.

```html
<button type="button" data-papertwig-popup="contact">Contact us</button>
<script src="https://pitcher-forms.papertwig.link/w.js" async></script>
```

In both, `contact` is the form's path and `pitcher-forms.papertwig.link` is your project's
address. The Share tab fills these in for you.

## Good to know

- **One script per page is enough.** It finds every `data-papertwig-form` and
  `data-papertwig-popup` element, including ones added later by React or another
  single-page app.
- **Give the form a name for screen readers** with `data-papertwig-title="Contact form"`
  on either element. Without it, the frame is called "Form".
- **A broken or blocked script never breaks your page.** If it cannot load, the form
  does not show and the rest of your page works as before.
- **Only published forms show.** An unpublished or deleted form shows a "not found" message in its place.
- **To limit which sites can show the form,** list them in
  [Allowed sites](/forms/allowed-sites/).

## If your site sets a Content Security Policy

Allow your project's address for scripts and frames, for example:

```text
script-src https://pitcher-forms.papertwig.link;
frame-src https://pitcher-forms.papertwig.link;
```

Pages that send `Cross-Origin-Embedder-Policy` cannot show embedded forms: the browser
blocks them. Link to the form instead.

## What works differently inside an embed

Browsers limit what a form inside another site can do, so a few things change:

- **Password-protected forms** show an **Open this form** button, which opens the form in
  a new tab.
- **One response per browser** applies only on the form's own page, not in embeds.
- **A form that ends by sending people to another page** shows a **Continue to** link
  instead, because browsers do not let a frame move its page without a click.
