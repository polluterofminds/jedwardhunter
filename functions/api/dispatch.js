/**
 * GET /api/dispatch
 *
 * Returns the latest Substack posts as JSON for the homepage and
 * /dispatch card grids.
 *
 * WHY THIS EXISTS
 * Substack publishes RSS, but serves it without an Access-Control-Allow-Origin
 * header. A browser on jedwardhunter.com is therefore blocked from reading the
 * feed directly. Server-to-server requests aren't subject to CORS, so this
 * Function fetches it, trims it to the four fields the cards need, and returns
 * JSON from our own origin.
 *
 * WHY THE SUBSTACK.COM URL
 * jedwardhunter.substack.com is the canonical origin and never changes, even
 * as the custom domain moves from www to newsletter. Pointing at the custom
 * domain would make this break during DNS propagation.
 *
 * Cloudflare Pages picks this file up automatically from /functions/api/.
 * No config, no build step, no separate deploy.
 */

const FEED_URL = 'https://jedwardhunter.substack.com/feed';
const LIMIT = 6;
const TTL = 3600; // 1 hour at the edge

/**
 * Substack's feed is flat and predictable, so a full XML parser would be
 * more dependency than this needs.
 */
function parseFeed(xml) {
  const items = xml.split('<item>').slice(1);

  return items.slice(0, LIMIT).map((item) => {
    const pick = (tag) => {
      const m = item.match(
        new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`)
      );
      return m ? m[1].trim() : '';
    };

    const strip = (html) =>
      html
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#8217;/g, '\u2019')
        .replace(/&#8216;/g, '\u2018')
        .replace(/&#8220;/g, '\u201C')
        .replace(/&#8221;/g, '\u201D')
        .replace(/&#8230;/g, '\u2026')
        .replace(/\s+/g, ' ')
        .trim();

    // Prefer the subtitle Substack puts in <description>; otherwise take the
    // opening of the post body and cut at a sentence boundary.
    let excerpt = strip(pick('description'));
    if (!excerpt) {
      const body = strip(pick('content:encoded'));
      excerpt = body.slice(0, 180);
      const stop = excerpt.lastIndexOf('. ');
      if (stop > 80) excerpt = excerpt.slice(0, stop + 1);
      else if (body.length > 180) excerpt += '\u2026';
    }

    return {
      title: strip(pick('title')),
      link: pick('link'),
      date: pick('pubDate'),
      excerpt,
    };
  });
}

export async function onRequestGet(context) {
  const { request, waitUntil } = context;
  const cache = caches.default;

  // Key on a clean URL so query strings can't fragment the cache.
  const cacheKey = new Request(new URL(request.url).origin + '/api/dispatch');

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const upstream = await fetch(FEED_URL, {
      headers: { 'User-Agent': 'jedwardhunter.com feed reader' },
      cf: { cacheTtl: TTL, cacheEverything: true },
    });

    if (!upstream.ok) throw new Error(`Feed responded ${upstream.status}`);

    const posts = parseFeed(await upstream.text());
    if (!posts.length) throw new Error('Feed parsed to zero items');

    const response = new Response(JSON.stringify(posts), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        // Serve the stale copy for a day while revalidating, so a Substack
        // outage never blanks the section.
        'Cache-Control': `public, max-age=${TTL}, stale-while-revalidate=86400`,
      },
    });

    waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (err) {
    // The page keeps its static cards when this fails, so returning an honest
    // error is safe and makes the failure visible in logs.
    return new Response(JSON.stringify({ error: 'Feed unavailable' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
