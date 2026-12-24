---
title: Allowed sites
description: Choose which sites can show your form embedded.
---

By default, any site can embed a published form. That is usually fine: anyone could link
to it anyway. To allow only your own sites, open the form's **Settings › Access** and, under
**Embedding**, pick **Only these websites** and list them, one per line. The list takes effect
the next time you publish.

Browsers then refuse to show the form inside any other site. The form's own page on your
project's address keeps working everywhere.

## What you can enter

| Entry | Allows |
| --- | --- |
| `example.com` | `https://example.com` |
| `*.example.com` | every subdomain of `example.com`, such as `https://www.example.com` |
| `example.com:8443` | `https://example.com:8443` |
| `localhost:3000` | `http://localhost:3000`, for testing on your own computer |

- Enter sites only: no paths, IP addresses or wildcards like `*.com`.
- `https://` is assumed. Plain `http://` works only for `localhost`.
- You can list up to 10 sites.

To list both `example.com` and its subdomains, enter both lines.
