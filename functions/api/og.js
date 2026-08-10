/**
 * GET /api/og
 *
 * Generates a 1200×630 Open Graph PNG for the site, embedding the book
 * cover fetched from the same origin. Cached at the edge for 24 hours.
 *
 * Requires @resvg/resvg-wasm (npm install @resvg/resvg-wasm).
 * The WASM binary is fetched from unpkg on first cold start; Cloudflare
 * caches the upstream response so subsequent calls are local.
 */

import { initWasm, Resvg } from '@resvg/resvg-wasm';

const TTL = 86400; // 24 h
let wasmReady = null;

function ensureWasm() {
  if (!wasmReady) {
    wasmReady = initWasm(
      fetch('https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm')
    );
  }
  return wasmReady;
}

function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildSvg(coverDataUrl) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
  <defs>
    <radialGradient id="glow" cx="950" cy="630" r="560" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A83232" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#A83232" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <!-- Background -->
  <rect width="1200" height="630" fill="#121619"/>
  <rect width="1200" height="630" fill="url(#glow)"/>

  <!-- Left ember accent bar -->
  <rect x="80" y="80" width="36" height="2" fill="#A83232"/>

  <!-- Eyebrow -->
  <text x="126" y="93" font-family="'Courier New',Courier,monospace" font-size="12" letter-spacing="5" fill="#9DA8B0">MYSTERY · CRIME · SUSPENSE</text>

  <!-- Author name -->
  <text x="80" y="220" font-family="Georgia,'Times New Roman',serif" font-size="88" font-weight="400" fill="#F4F4F0" letter-spacing="-3">J. Edward</text>
  <text x="80" y="322" font-family="Georgia,'Times New Roman',serif" font-size="88" font-weight="400" font-style="italic" fill="#F4F4F0" letter-spacing="-3">Hunter</text>

  <!-- Ember rule -->
  <rect x="80" y="352" width="90" height="2" fill="#A83232"/>

  <!-- Tagline -->
  <text x="80" y="400" font-family="Georgia,'Times New Roman',serif" font-size="22" fill="#9DA8B0">Stories from the desert of</text>
  <text x="80" y="432" font-family="Georgia,'Times New Roman',serif" font-size="22" fill="#9DA8B0">Southern Arizona</text>

  <!-- Book label -->
  <text x="80" y="530" font-family="'Courier New',Courier,monospace" font-size="11" letter-spacing="4" fill="#5E6B74">DEBUT COLLECTION</text>
  <text x="80" y="554" font-family="Georgia,'Times New Roman',serif" font-size="20" font-style="italic" fill="#9DA8B0">Leaving Arizona</text>
  <text x="80" y="575" font-family="'Courier New',Courier,monospace" font-size="11" letter-spacing="2" fill="#5E6B74">Rhythm &amp; Bones Press · 2020</text>

  <!-- Vertical divider -->
  <rect x="730" y="60" width="1" height="510" fill="#2A343B"/>

  <!-- Book cover -->
  <image x="800" y="75" width="316" height="474" href="${coverDataUrl}" preserveAspectRatio="xMidYMid meet"/>

</svg>`;
}

export async function onRequestGet(context) {
  const { request, waitUntil } = context;
  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).origin + '/api/og');

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  try {
    const origin = new URL(request.url).origin;

    const [, coverRes] = await Promise.all([
      ensureWasm(),
      fetch(`${origin}/leaving-arizona.png`),
    ]);

    if (!coverRes.ok) throw new Error('Cover image unavailable');

    const coverBuf = await coverRes.arrayBuffer();
    const coverDataUrl = `data:image/png;base64,${bufferToBase64(coverBuf)}`;

    const resvg = new Resvg(buildSvg(coverDataUrl), {
      fitTo: { mode: 'original' },
    });
    const png = resvg.render().asPng();

    const response = new Response(png, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': `public, max-age=${TTL}, stale-while-revalidate=604800`,
      },
    });

    waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch (err) {
    return new Response('OG image unavailable', {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}
