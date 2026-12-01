// Untangle API proxy (Cloudflare Worker).
// The real API keys live here as Cloudflare secrets (OPENAI_KEY, CLAUDE_KEY),
// never in the app's code, so the app can be public on GitHub safely.
//
// Routes:
//   POST /transcribe  -> OpenAI audio transcription (multipart form, passed through)
//   POST /claude      -> Anthropic Messages API (JSON, passed through)
//   GET  /            -> health check

const MAX_TOKENS_CAP = 4000;

export default {
  async fetch(req, env) {
    // Which site sent this? Use Origin; some browsers/privacy settings drop it, so fall back to Referer.
    let origin = req.headers.get('Origin') || '';
    if (!origin || origin === 'null') {
      try { origin = new URL(req.headers.get('Referer') || '').origin; } catch { origin = ''; }
    }
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    // Block only when a request names a site that isn't ours. Other websites' pages always identify themselves.
    const okOrigin = !origin || allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const cors = {
      'Access-Control-Allow-Origin': origin && okOrigin ? origin : '*',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, 'content-type': 'application/json' } });

    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    const path = new URL(req.url).pathname;
    if (req.method === 'GET' && path === '/') return json({ ok: true, openai: !!env.OPENAI_KEY, claude: !!env.CLAUDE_KEY });
    if (!okOrigin) return json({ error: { message: `This site (${origin || 'unknown'}) is not allowed to use the Untangle API.` } }, 403);
    if (req.method !== 'POST') return json({ error: { message: 'Not found' } }, 404);

    let upstream;
    if (path === '/transcribe') {
      if (!env.OPENAI_KEY) return json({ error: { message: 'OPENAI_KEY is not set on the server.' } }, 500);
      upstream = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.OPENAI_KEY}`, 'content-type': req.headers.get('content-type') },
        body: req.body,
      });
    } else if (path === '/claude') {
      if (!env.CLAUDE_KEY) return json({ error: { message: 'CLAUDE_KEY is not set on the server.' } }, 500);
      const body = await req.json().catch(() => null);
      if (!body) return json({ error: { message: 'Bad request body.' } }, 400);
      body.max_tokens = Math.min(Number(body.max_tokens) || 1500, MAX_TOKENS_CAP);
      delete body.stream;
      upstream = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.CLAUDE_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      });
    } else {
      return json({ error: { message: 'Not found' } }, 404);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { ...cors, 'content-type': upstream.headers.get('content-type') || 'application/json' },
    });
  },
};
