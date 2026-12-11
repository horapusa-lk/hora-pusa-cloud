import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DIR, 'state.json');

export type IpRecord = { vmid: number; name: string; type: string; ip: string | null; ips: string[]; mac?: string; via: string; checked: number; lastFound?: number; changedAt?: number; previous?: string | null; running: boolean };
export type State = { ips: Record<string, IpRecord>; host: { configured: string; detected: string | null; checked: number; lastFound?: number; changedAt?: number; previous?: string | null } | null };

export function loadState(): State {
  try {
    return { ips: {}, host: null, ...JSON.parse(readFileSync(FILE, 'utf8')) };
  } catch {
    return { ips: {}, host: null };
  }
}
export function saveState(s: State) {
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(FILE + '.tmp', JSON.stringify(s, null, 1));
    renameSync(FILE + '.tmp', FILE);
  } catch (e) {
    console.error('could not persist state (is the /data volume writable?)', e);
  }
}
