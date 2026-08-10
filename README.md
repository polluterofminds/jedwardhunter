# jedwardhunter.com

Author portfolio and brand hub. A static site plus one serverless function,
deployed as a single Cloudflare Pages project.

---

## Running it locally

### The quick way — no install

The site is a single self-contained HTML file. Open it directly:

```
open public/index.html
```

Everything works: all five pages, navigation, the hero animation, the contact
form styling. The only thing that won't is the live Substack feed — `/api/dispatch`
doesn't exist when you're opening a file off disk, so the three dispatch cards
fall back to the versions hardcoded in the HTML. That's the intended failure
behaviour, not a bug, and it's exactly what a visitor sees if Substack is down.

Use this when you're working on design, copy, or layout.

### The full way — with the live feed

You need [Node.js](https://nodejs.org) 18 or newer. Check with `node --version`.

```bash
cd jedwardhunter
npm install
npm run dev
```

Then open **http://localhost:8788**.

That runs Wrangler, Cloudflare's local emulator. It serves `public/` as static
files *and* runs `functions/api/dispatch.js` as a real endpoint, the same way
Cloudflare will in production. The dispatch cards now pull live from Substack.

Use this when you're touching anything to do with the feed, the redirects, or
the headers.

To confirm the feed is working, visit **http://localhost:8788/api/dispatch**
directly. You should see a JSON array of your recent posts. If you get an
error there, the cards on the homepage are showing the fallback.

Stop the server with `Ctrl+C`.

### Making changes

There's no build step and no compilation. Edit `public/index.html`, save,
refresh the browser. All the CSS and JavaScript live in that one file — the
design tokens (colours, typefaces, spacing) are the `:root` block at the very
top, so most visual changes start there.

Wrangler reloads the Function automatically when you edit `dispatch.js`.

---

## What's in here

```
public/
  index.html      the entire site — all five pages, hash-routed
  _redirects      preserves old Substack post URLs after the DNS move
  _headers        security headers
functions/
  api/
    dispatch.js   fetches the Substack RSS feed
package.json      dev + deploy scripts
```

## How it fits together

`public/` is flat files served from Cloudflare's CDN. There's no backend to
run and no build to wait for.

The one dynamic piece is `/api/dispatch`. Cloudflare Pages turns any file in
`functions/` into a route automatically — same repo, same `git push`, no
separate deploy. It exists for one reason: Substack serves its RSS feed
without a CORS header, so the browser can't read it directly. The Function
fetches it server-side and returns JSON from our own origin, cached an hour
at the edge.

The three dispatch cards are hardcoded in `index.html` and replaced at runtime
only if that fetch succeeds. **If the Function fails, isn't deployed, or
Substack goes down, the section still renders.** The site doesn't depend on
the Function to be correct — only to be current.

One local caveat: the Workers cache API is a no-op in Wrangler, so locally
every request hits Substack. In production it's cached.

---

## Deploying

1. Push to GitHub.
2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect the repo.
3. **Build command:** leave empty. **Build output directory:** `public`.
4. Deploy, then test on the `*.pages.dev` URL before touching DNS.

Or from the terminal: `npm run deploy`.

## DNS cutover

The newsletter is moving from `www.jedwardhunter.com` to
`newsletter.jedwardhunter.com`. Two things matter:

- `dispatch.js` reads from `jedwardhunter.substack.com/feed`, the canonical
  origin, not the custom domain. It works throughout propagation and after.
- `_redirects` forwards `/p/*` to the newsletter subdomain. Posts shared
  before the move — including links from other writers' newsletters — would
  otherwise 404 here. **Verify these on the pages.dev URL before pointing the
  apex domain.**

## Before launch

- [ ] Replace placeholder story and essay titles in the Books index
- [ ] Add cover art (replaces the CSS mock in `.cover-slot`)
- [ ] Add author portrait (replaces the gradient plate in `.portrait`)
- [ ] Point retail buttons at real store URLs
- [ ] Swap the Dispatch signup box for the Substack embed
- [ ] Wire the contact form to a handler — Cloudflare Pages has no form
      handling built in, so use Web3Forms, Formspree, or a second Function
- [ ] Add an Open Graph image and uncomment the `og:image` meta tag
