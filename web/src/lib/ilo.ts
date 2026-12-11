import http from 'node:http';
import { XMLParser } from 'fast-xml-parser';

/**
 * iLO 3 (fw 1.94) only speaks TLS 1.0/1.1 with RC4/3DES, which modern OpenSSL refuses.
 * A tiny gateway container (socat on an old OpenSSL) bridges plain HTTP -> that legacy TLS.
 */
const GATEWAY = process.env.ILO_GATEWAY || 'http://ilo-gateway:8080';
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', textNodeName: '#text', parseAttributeValue: false, parseTagValue: false, trimValues: true });

export type RibclResult = { ok: boolean; errors: string[]; data: any };

function post(body: string, timeout = 40_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = new URL(GATEWAY + '/ribcl');
    const req = http.request(
      { host: url.hostname, port: url.port, path: url.pathname, method: 'POST', headers: { 'Content-Type': 'text/xml', 'Content-Length': Buffer.byteLength(body), Connection: 'close' }, timeout },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => (res.statusCode && res.statusCode >= 400 ? reject(new Error(`iLO gateway HTTP ${res.statusCode}`)) : resolve(d)));
      },
    );
    req.on('timeout', () => req.destroy(new Error('iLO request timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Compact `<X VALUE="y"/>` nodes into plain values so the JSON is easy to render. */
function normalize(n: any): any {
  if (Array.isArray(n)) return n.map(normalize);
  if (n && typeof n === 'object') {
    const keys = Object.keys(n);
    if (keys.length && keys.every((k) => k === 'VALUE' || k === 'UNIT') && 'VALUE' in n) return n.UNIT ? `${n.VALUE} ${n.UNIT}` : n.VALUE;
    const o: any = {};
    for (const k of keys) o[k] = normalize(n[k]);
    return o;
  }
  return n;
}

export async function ribcl(inner: string, timeout = 40_000): Promise<RibclResult> {
  const user = process.env.ILO_USER || 'Administrator';
  const pass = process.env.ILO_PASSWORD || '';
  const xml = `<?xml version="1.0"?>\r\n<RIBCL VERSION="2.0"><LOGIN USER_LOGIN="${esc(user)}" PASSWORD="${esc(pass)}">${inner}</LOGIN></RIBCL>\r\n`;
  const raw = await post(xml, timeout);
  const docs = raw.split(/(?=<\?xml)/).filter((s) => s.includes('<RIBCL'));
  const errors: string[] = [];
  const data: any = {};
  for (const d of docs) {
    const j = parser.parse(d.replace(/^<\?xml[^>]*\?>/, ''));
    const root = j.RIBCL || {};
    const resps = Array.isArray(root.RESPONSE) ? root.RESPONSE : root.RESPONSE ? [root.RESPONSE] : [];
    for (const r of resps) if (r.STATUS && r.STATUS !== '0x0000') errors.push(`${r.MESSAGE} (${r.STATUS})`);
    for (const [k, v] of Object.entries(root)) {
      if (k === 'RESPONSE' || k === 'VERSION') continue;
      data[k] = normalize(v);
    }
  }
  return { ok: errors.length === 0, errors, data };
}

const server = (cmd: string, mode = 'read') => `<SERVER_INFO MODE="${mode}">${cmd}</SERVER_INFO>`;
const rib = (cmd: string, mode = 'read') => `<RIB_INFO MODE="${mode}">${cmd}</RIB_INFO>`;
const user = (cmd: string, mode = 'read') => `<USER_INFO MODE="${mode}">${cmd}</USER_INFO>`;

export const iloQueries: Record<string, string> = {
  power: server('<GET_HOST_POWER_STATUS/>'),
  powerSaver: server('<GET_HOST_POWER_SAVER_STATUS/>'),
  powerReadings: server('<GET_POWER_READINGS/>'),
  health: server('<GET_EMBEDDED_HEALTH/>'),
  uid: server('<GET_UID_STATUS/>'),
  serverName: server('<GET_SERVER_NAME/>'),
  product: server('<GET_PRODUCT_NAME/>'),
  oneTimeBoot: server('<GET_ONE_TIME_BOOT/>'),
  fw: rib('<GET_FW_VERSION/>'),
  network: rib('<GET_NETWORK_SETTINGS/>'),
  events: rib('<GET_EVENT_LOG/>'),
  vm: rib('<GET_VM_STATUS DEVICE="CDROM"/>'),
  users: user(`<GET_ALL_USERS/>`),
  licenses: rib('<GET_ALL_LICENSES/>'),
  hostdata: server('<GET_HOST_DATA/>'),
  postmode: server('<GET_SERVER_AUTO_PWR/>'),
};

export const iloActions: Record<string, (p: any) => string> = {
  powerOn: () => server('<SET_HOST_POWER HOST_POWER="Y"/>', 'write'),
  powerOff: () => server('<HOLD_PWR_BTN/>', 'write'),
  press: () => server('<PRESS_PWR_BTN/>', 'write'),
  reset: () => server('<RESET_SERVER/>', 'write'),
  coldBoot: () => server('<COLD_BOOT_SERVER/>', 'write'),
  warmBoot: () => server('<WARM_BOOT_SERVER/>', 'write'),
  uidOn: () => server('<UID_CONTROL UID="Yes"/>', 'write'),
  uidOff: () => server('<UID_CONTROL UID="No"/>', 'write'),
  oneTimeBoot: (p) => server(`<SET_ONE_TIME_BOOT value="${esc(String(p.device))}"/>`, 'write'),
  clearEvents: () => rib('<CLEAR_EVENTLOG/>', 'write'),
  vmInsert: (p) => rib(`<INSERT_VIRTUAL_MEDIA DEVICE="CDROM" IMAGE_URL="${esc(String(p.url))}"/><SET_VM_STATUS DEVICE="CDROM"><VM_BOOT_OPTION VALUE="${p.boot ? 'BOOT_ONCE' : 'NO_BOOT'}"/></SET_VM_STATUS>`, 'write'),
  vmEject: () => rib('<EJECT_VIRTUAL_MEDIA DEVICE="CDROM"/>', 'write'),
};
