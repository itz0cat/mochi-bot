const http = require('http');
const crypto = require('crypto');
const V = require('./verification');

function getStateSecret() {
  const s = process.env.STATE_SECRET || process.env.CLIENT_SECRET;
  if (!s) throw new Error('STATE_SECRET or CLIENT_SECRET must be set for OAuth2');
  return s;
}

function signState(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getStateSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyState(state) {
  if (!state || !state.includes('.')) return null;
  const [data, sig] = state.split('.');
  const expected = crypto.createHmac('sha256', getStateSecret()).update(data).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.ts || Date.now() - parsed.ts > 15 * 60_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function htmlPage(title, heading, message, ok = true) {
  const accent = ok ? '#a8e6cf' : '#ff9aa2';
  const icon = ok ? '✓' : '!';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #141218; color: #f6f3f8; font-family: system-ui, -apple-system, sans-serif; }
    .card { max-width: 440px; width: 90%; background: #1e1b24; border: 2px solid ${accent}; border-radius: 18px; padding: 32px; text-align: center; box-shadow: 6px 6px 0 ${accent}; }
    .badge { width: 56px; height: 56px; margin: 0 auto 16px; border-radius: 50%; background: ${accent}; color: #141218; font-size: 28px; font-weight: 800; display: grid; place-items: center; }
    h1 { margin: 0 0 10px; font-size: 22px; }
    p { margin: 0; color: #c9c2d1; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${icon}</div>
    <h1>${heading}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`;
}

let server = null;

function start(client) {
  if (server) return server;
  if (!process.env.CLIENT_SECRET || !(process.env.STATE_SECRET || process.env.CLIENT_SECRET)) {
    console.warn('[oauth] Disabled: CLIENT_SECRET / STATE_SECRET not configured in .env');
    return null;
  }
  const port = V.getPort();

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

      if (url.pathname === '/' || url.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, bot: client.user?.tag || 'Kat' }));
      }

      if (url.pathname === '/verify/start') {
        const guildId = url.searchParams.get('guild');
        if (!guildId) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('Missing Server', 'Missing Server ID', 'Please click the Verify button inside the Discord server.', false));
        }
        const clientId = process.env.CLIENT_ID;
        const clientSecret = process.env.CLIENT_SECRET;
        if (!clientId || !clientSecret) {
          res.writeHead(500, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('Not Configured', 'OAuth2 Not Configured', 'Bot owner needs to set CLIENT_ID and CLIENT_SECRET.', false));
        }
        const state = signState({ guildId, ts: Date.now() });
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: V.getRedirectUri(),
          response_type: 'code',
          scope: 'identify email guilds.join',
          state,
        });
        res.writeHead(302, { Location: `https://discord.com/api/oauth2/authorize?${params.toString()}` });
        return res.end();
      }

      if (url.pathname === '/verify/callback') {
        const oauthErr = url.searchParams.get('error');
        if (oauthErr) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('Verification Cancelled', 'Authorization Cancelled', `Discord returned: <b>${oauthErr}</b>. Please return to Discord and click Verify again.`, false));
        }
        const code = url.searchParams.get('code');
        const stateRaw = url.searchParams.get('state');
        const state = verifyState(stateRaw);
        if (!code || !state?.guildId) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('Invalid Request', 'Verification Failed', 'Invalid or expired OAuth2 state. Please click Verify in Discord again.', false));
        }

        const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: process.env.CLIENT_ID,
            client_secret: process.env.CLIENT_SECRET,
            grant_type: 'authorization_code',
            code,
            redirect_uri: V.getRedirectUri(),
          }),
        });
        const tokens = await tokenRes.json().catch(() => null);
        if (!tokenRes.ok || !tokens?.access_token) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('OAuth Error', 'Could Not Verify', 'Discord rejected the authorization code. Please try again.', false));
        }

        const meRes = await fetch('https://discord.com/api/v10/users/@me', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        const user = await meRes.json().catch(() => null);
        if (!meRes.ok || !user?.id) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          return res.end(htmlPage('Profile Error', 'Could Not Read Profile', 'Failed to fetch your Discord profile.', false));
        }

        const result = await V.grantAccess(client, state.guildId, user, tokens);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        return res.end(htmlPage(
          'Verified!',
          `Verified in ${result.guildName}`,
          `Welcome <b>${user.username}</b>! Your access has been granted${result.grantedRole ? ` (<b>${result.grantedRole}</b>)` : ''}. You can now return to Discord.`,
          true
        ));
      }

      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
    } catch (err) {
      console.error('[oauthServer]', err);
      res.writeHead(500, { 'Content-Type': 'text/html' });
      res.end(htmlPage('Server Error', 'Something went wrong', err.message || 'Internal error', false));
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[oauth] Verification server listening on port ${port}`);
  });
  server.on('error', (err) => {
    console.error('[oauth] Server error:', err.message);
  });

  return server;
}

module.exports = { start };
