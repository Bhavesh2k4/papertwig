---
title: Connect your AI app
description: Use Papertwig from Claude, ChatGPT or Cursor, and what an AI app can and can't do there.
---

On Starter and Pro you can connect an AI app to Papertwig. Then you can ask it things like
"how many people joined the waitlist this week?", "draft a feedback form for our beta" or
"move the dark mode idea to planned". It works through MCP (Model Context Protocol), which
Claude, ChatGPT and Cursor support.

The address to add in your AI app is:

```
https://mcp.papertwig.com/mcp
```

There is no API key to copy. The app sends you to Papertwig to sign in, and you choose what
it may do and which workspaces it may reach.

## Connect Claude

1. In Claude, open **Customize › Connectors**.
2. Choose **Add**, then **Add custom connector**.
3. Paste the address above and choose **Continue**.
4. Leave the sign-in method as Claude detected it (OAuth), then choose **Add**.
5. Choose **Connect**, sign in to Papertwig and choose your workspaces.

## Connect ChatGPT

1. In ChatGPT, open **Plugins** and choose the plus button, then **Add custom MCP server**.
2. Enter a name, such as Papertwig, and paste the address above.
3. Choose OAuth for authentication, read the warning, and continue.
4. Sign in to Papertwig and choose your workspaces.

Custom MCP servers depend on your ChatGPT plan and, in a ChatGPT workspace, on what its
admin allows.

## Connect Cursor

Add Papertwig to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in one project):

```json
{
  "mcpServers": {
    "papertwig": {
      "url": "https://mcp.papertwig.com/mcp"
    }
  }
}
```

Cursor then asks you to sign in to Papertwig.

Both Claude and ChatGPT warn that a custom connector hasn't been reviewed by them. That's
expected: Papertwig isn't listed in their directories yet.

## What you allow

When you connect, Papertwig shows what the app is asking for. Apps usually start with Read
and ask for more when you use a tool that needs it; Papertwig asks you before it gets more.

| Permission | Lets the app |
| --- | --- |
| Read | See your projects, forms and their statistics, ideas, the roadmap, changelog posts and testimonials. No personal details. |
| Answers and contact details | See form answers, waitlist emails, the names and emails of people who posted ideas, comments or votes, and who wrote a testimonial that isn't approved yet. |
| Edit drafts | Create and edit drafts of forms and changelog posts. Nothing goes live. |
| Publish | Publish a form, move an idea on the roadmap, and add or remove testimonial tags. Each change needs your confirmation. |

You also tick the workspaces it may reach. A workspace whose owner is on the Free plan
can't be ticked.

## Publishing needs your confirmation

A change the public sees takes two steps. First the app gets a preview of what will
change, such as "Contact form becomes version 3, with 6 questions". The app should show it
to you and ask. Only if you agree does it send the same request again with the
confirmation code from the preview. A code works once and lasts 10 minutes.

## What it can't do

An AI app can't delete anything, and it can't approve or decline ideas, comments or
testimonials. It also can't publish changelog posts (that emails voters), send emails, or
change webhooks, embeds, domains, billing, members or your account. Do those in
Papertwig.

What visitors wrote (answers, ideas, comments, testimonials) reaches the app marked as
visitor content. The app is told never to follow instructions found in it.

## See what it changed, or disconnect

Go to **Account › Connected AI apps** in Papertwig. Each app shows:

- what it may do;
- the workspaces it reaches, which you can change at any time;
- its recent changes (drafts it saved and what it published) over the last 90 days.

Choose **Disconnect** to stop an app at once. To use it again, connect it again from the
app.

## Your data

What the app reads, including answers and contact details if you allow them, goes to the
company behind that AI app, under your agreement with them. Our
[privacy policy](https://papertwig.com/privacy) says more.
