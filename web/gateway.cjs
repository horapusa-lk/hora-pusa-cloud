/* Public entrypoint of the container. Serves the Next.js app (child on 127.0.0.1:3001) and, on the SAME port,
   the noVNC WebSocket bridge at /console — so a single reverse-proxy route (Cloudflare Tunnel) is enough. */
const http = require('node:http');
const { WebSocketServer, WebSocket, createWebSocketStream } = require('ws');

const PUBLIC_PORT = Number(process.env.PORT || 3000);
const INNER_PORT = 3001;
process.env.PORT = String(INNER_PORT);
process.env.HOSTNAME = '127.0.0.1';
require('./server.js'); // Next.js standalone server

const PVE_HOST = process.env.PVE_HOST;
const PVE_PORT = process.env.PVE_PORT || 8006;
if (process.env.NODE_ENV === 'production' && (process.env.SESSION_SECRET || '').length < 32) {
  console.error('FATAL: SESSION_SECRET must be set to a random string of at least 32 characters (generate one with: openssl rand -hex 32).');
  process.exit(1);
}
const secret = new TextEncoder().encode(process.env.SESSION_SECRET || 'insecure-dev-secret-change-me');
let jose;
const verify = async (token) => {
  if (!token) return null;
  try { jose ||= await import('jose'); const { payload } = await jose.jwtVerify(token, secret); return payload.user; } catch { return null; }
};
// the bridge must honour per-user permissions, so ask the app (same container) – it knows the user store
const checkPerm = (cookie, vmid) => new Promise((resolve) => {
  const r = http.request({ host: '127.0.0.1', port: INNER_PORT, path: `/api/console/allowed?vmid=${vmid}`, headers: { cookie }, timeout: 5000 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
  r.on('error', () => resolve(false)); r.on('timeout', () => { r.destroy(); resolve(false); }); r.end();
});

const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });
const server = http.createServer((req, res) => {
  const p = http.request({ host: '127.0.0.1', port: INNER_PORT, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('upstream not ready'); });
  req.pipe(p);
});

server.on('upgrade', async (req, socket, head) => {
  try {
    const url = new URL(req.url, 'http://x');
    const cookie = req.headers.cookie || '';
    const token = /(?:^|;\s*)pm_session=([^;]+)/.exec(cookie)?.[1];
    const type = url.searchParams.get('type') === 'lxc' ? 'lxc' : 'qemu';
    const vmid = Number(url.searchParams.get('vmid'));
    const port = url.searchParams.get('port') || '';
    const ticket = url.searchParams.get('ticket') || '';
    if (url.pathname !== '/console' || !(await verify(token)) || !(await checkPerm(cookie, vmid))) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
    if (!Number.isInteger(vmid) || !/^\d+$/.test(port) || !ticket) { socket.write('HTTP/1.1 400 Bad Request\r\n\r\n'); return socket.destroy(); }
    const node = process.env.PVE_NODE || (await (await fetch(`http://127.0.0.1:${INNER_PORT}/api/info`, { headers: { cookie } })).json()).node;
    wss.handleUpgrade(req, socket, head, (ws) => {
      const upstream = new WebSocket(`wss://${PVE_HOST}:${PVE_PORT}/api2/json/nodes/${node}/${type}/${vmid}/vncwebsocket?port=${port}&vncticket=${encodeURIComponent(ticket)}`, ['binary'], {
        rejectUnauthorized: false, headers: { Authorization: `PVEAPIToken=${process.env.PVE_TOKEN_ID}=${process.env.PVE_TOKEN_SECRET}` },
      });
      const a = createWebSocketStream(ws), b = createWebSocketStream(upstream);
      a.pipe(b); b.pipe(a);
      const close = () => { a.destroy(); b.destroy(); try { ws.terminate(); } catch {} try { upstream.terminate(); } catch {} };
      a.on('error', close); b.on('error', close); a.on('close', close); b.on('close', close);
    });
  } catch { try { socket.write('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {} socket.destroy(); }
});

server.listen(PUBLIC_PORT, '0.0.0.0', () => console.log(`Hora Pusa Cloud gateway listening on :${PUBLIC_PORT}`));
