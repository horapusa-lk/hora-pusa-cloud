import { pve, getNode } from './pve';
import { sh, sshExec } from './ssh';

export type DlKind = 'iso' | 'import' | 'vztmpl';
const SUBDIR: Record<DlKind, string> = { iso: 'template/iso', import: 'import', vztmpl: 'template/cache' };
export const DL_DIR = '/var/tmp/pm-dl';

export const safeName = (n: string) => /^[A-Za-z0-9][A-Za-z0-9._+-]{0,150}$/.test(n);

export async function storageDir(storage: string, kind: DlKind) {
  const s = await pve<{ path?: string; type: string; content?: string }>('GET', `/storage/${encodeURIComponent(storage)}`);
  if (!s.path) throw new Error(`Storage ${storage} is not a directory storage (type ${s.type}); pick a directory storage such as local`);
  if (!(s.content || '').split(',').includes(kind)) throw new Error(`Storage ${storage} does not allow content type "${kind}"`);
  return { path: `${s.path}/${SUBDIR[kind]}`, type: s.type };
}

export async function fileExists(storage: string, kind: DlKind, file: string) {
  const { path } = await storageDir(storage, kind);
  const r = await sshExec(`test -s ${sh(`${path}/${file}`)} && echo yes || echo no`);
  return r.stdout.trim() === 'yes';
}

/** Starts a background aria2c download ON the Proxmox host (never through this app / the laptop). */
export async function startDownload(o: { storage: string; kind: DlKind; url: string; file: string }) {
  if (!safeName(o.file)) throw new Error('Invalid file name (letters, digits, . _ - + only)');
  if (!/^https?:\/\//i.test(o.url)) throw new Error('URL must start with http:// or https://');
  const { path } = await storageDir(o.storage, o.kind);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const meta = JSON.stringify({ id, url: o.url, storage: o.storage, kind: o.kind, file: o.file, dir: path, started: Date.now() });
  // Some vendors ship the disk image inside a .tar.xz (Kali): unpack disk.raw straight into a sparse file so the 25 GB of zeros are never written.
  const unpack = o.kind === 'import' && /\.raw$/.test(o.file) && /\.tar\.xz(\?|$)/i.test(o.url);
  const part = sh(path + '/' + o.file + '.part');
  const raw = sh(path + '/' + o.file + '.raw-part');
  const log = `${DL_DIR}/${id}.log`;
  const check = unpack
    ? `elif ! tar -xJOf ${part} disk.raw 2>>${log} | dd of=${raw} bs=4M conv=sparse status=none 2>>${log} || [ "$(stat -c %s ${raw} 2>/dev/null || echo 0)" -lt 1000000000 ]; then rc=99; echo "Could not unpack disk.raw from the downloaded archive" >> ${log}; rm -f ${part} ${raw};
  else rm -f ${part}; mv ${raw} ${part};`
    : `elif [ ${sh(o.kind)} = import ] && ! qemu-img info ${part} >/dev/null 2>&1; then rc=98; echo "Downloaded file is not a valid disk image" >> ${log}; rm -f ${part};`;
  const runner = `#!/bin/sh
aria2c --console-log-level=warn --summary-interval=1 --max-connection-per-server=16 --split=16 --min-split-size=1M --file-allocation=none --allow-overwrite=true --auto-file-renaming=false -U "Mozilla/5.0 (X11; Linux x86_64)" -d ${sh(path)} -o ${sh(o.file + '.part')} ${sh(o.url)} > ${log} 2>&1
rc=$?
if [ $rc -eq 0 ]; then
  if head -c 64 ${part} | grep -qi -E '<!doctype|<html'; then rc=97; echo "Downloaded file is a web page, not the image (the server blocked the download)" >> ${log}; rm -f ${part};
  ${check} fi
fi
if [ $rc -eq 0 ]; then mv ${part} ${sh(path + '/' + o.file)}; fi
echo $rc > ${DL_DIR}/${id}.rc
`;
  const r1 = await sshExec(`mkdir -p ${DL_DIR} ${sh(path)} && cat > ${DL_DIR}/${id}.meta && echo ok`, meta);
  if (r1.stdout.trim() !== 'ok') throw new Error(r1.stderr || 'failed to prepare download');
  const r2 = await sshExec(`cat > ${DL_DIR}/${id}.sh && (nohup sh ${DL_DIR}/${id}.sh > /dev/null 2>&1 & echo $! > ${DL_DIR}/${id}.pid)`, runner);
  if (r2.code !== 0) throw new Error(r2.stderr || 'failed to start download');
  return id;
}

export type DlJob = { id: string; url: string; file: string; storage: string; kind: string; started: number; state: 'running' | 'done' | 'failed'; rc?: number; percent?: number; done?: string; total?: string; speed?: string; eta?: string; tail?: string };

export async function listDownloads(): Promise<DlJob[]> {
  const cmd = `cd ${DL_DIR} 2>/dev/null || exit 0; for m in *.meta; do [ -f "$m" ] || continue; id="\${m%.meta}"; echo "@@$id"; cat "$m"; echo; echo "##rc=$(cat "$id.rc" 2>/dev/null)"; echo "##prog=$(tail -c 1500 "$id.log" 2>/dev/null | tr '\\r' '\\n' | grep '^\\[#' | tail -1)"; echo "##tail=$(tail -c 300 "$id.log" 2>/dev/null | tr '\\r\\n' '  ')"; done`;
  const r = await sshExec(cmd);
  const jobs: DlJob[] = [];
  for (const block of r.stdout.split('@@').slice(1)) {
    const lines = block.split('\n');
    try {
      const meta = JSON.parse(lines[1]);
      const rcLine = lines.find((l) => l.startsWith('##rc=')) || '';
      const prog = (lines.find((l) => l.startsWith('##prog=')) || '').slice(7);
      const tail = (lines.find((l) => l.startsWith('##tail=')) || '').slice(7);
      const rcStr = rcLine.slice(5).trim();
      const job: DlJob = { ...meta, state: rcStr === '' ? 'running' : rcStr === '0' ? 'done' : 'failed', tail };
      if (rcStr !== '') job.rc = Number(rcStr);
      const m = prog.match(/\[#\w+\s+([\d.]+\w+)\/([\d.]+\w+)\((\d+)%\)(?:.*?DL:([\d.]+\w+))?(?:.*?ETA:(\S+?))?\]/);
      if (m) Object.assign(job, { done: m[1], total: m[2], percent: Number(m[3]), speed: m[4], eta: m[5] });
      if (job.state === 'done') job.percent = 100;
      jobs.push(job);
    } catch {}
  }
  return jobs.sort((a, b) => b.started - a.started);
}

export async function removeDownload(id: string) {
  if (!/^[a-z0-9]+$/.test(id)) throw new Error('bad id');
  await sshExec(`cd ${DL_DIR} && if [ -f ${id}.pid ] && [ ! -f ${id}.rc ]; then pkill -P $(cat ${id}.pid) 2>/dev/null; kill $(cat ${id}.pid) 2>/dev/null; pkill -f 'aria2c.*${id}' 2>/dev/null; fi; rm -f ${id}.meta ${id}.log ${id}.pid ${id}.rc ${id}.sh`);
}

export async function isoDir(storage: string) {
  return (await storageDir(storage, 'iso')).path;
}
export { getNode };
