import net from 'node:net';
import { CloudOS, WinOS } from './catalog';
import { scanIps } from './ips';
import { loadState } from './store';
import { fileExists, isoDir } from './hostfs';
import { autounattend, sealFiles, TPL_USER } from './unattend';
import { sh, sshExec } from './ssh';
import { getNode, pve, waitTask } from './pve';
import { Ctx, DIR_TYPES, ensureFile, ensureSnippets, genPassword, guestDns, kickBoot, netStr, secondNic, sleep } from './vmcommon';

/**
 * "Fast mode": per latest Linux distro we keep ONE ready-made template (guest agent installed, cloud-init cleaned).
 * New VMs are clones of it – seconds instead of minutes. Templates are tagged so the app can find them.
 */
export const TPL_TAG = 'hpc-template';
export const osTag = (osId: string) => `hpc-os-${osId}`;
const building = new Set<string>();

export type FastTemplate = { osId: string; vmid: number; name: string; node: string; storage?: string; sizeGb: number; virtio?: boolean };

export async function listFastTemplates(): Promise<FastTemplate[]> {
  const res = await pve<any[]>('GET', '/cluster/resources?type=vm');
  const out: FastTemplate[] = [];
  for (const r of res) {
    const tags = String(r.tags || '').split(/[;,]/);
    if (r.template !== 1 || !tags.includes(TPL_TAG)) continue;
    const os = tags.find((t) => t.startsWith('hpc-os-'))?.slice(7);
    if (os) out.push({ osId: os, vmid: r.vmid, name: r.name, node: r.node, sizeGb: Math.round((r.maxdisk || 0) / 2 ** 30), virtio: tags.includes('hpc-virtio') });
  }
  return out.sort((a, b) => b.vmid - a.vmid);
}

const reservedIds = new Set<number>();
async function freeTemplateId() {
  const used = new Set((await pve<any[]>('GET', '/cluster/resources?type=vm')).map((r) => r.vmid));
  for (let i = 9000; i < 9100; i++) if (!used.has(i) && !reservedIds.has(i)) { reservedIds.add(i); return i; }
  throw new Error('No free template ID in 9000–9099');
}

/** Boots a throw-away VM from the cloud image, installs the guest agent, cleans it and converts it into a template. */
export async function buildTemplate(ctx: Ctx, os: CloudOS, storage: string): Promise<FastTemplate> {
  if (building.has(os.id)) throw new Error(`A template for ${os.id} is already being built`);
  building.add(os.id);
  const node = await getNode();
  let vmid = 0;
  try {
    if ((await listFastTemplates()).some((t) => t.osId === os.id)) throw new Error('A template for this OS already exists');
    await ensureFile(ctx, 'import', 'local', os.file, os.url);
    vmid = await freeTemplateId();
    const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(storage)}`);
    const fmt = DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
    const dir = await ensureSnippets('local');
    const yaml = `#cloud-config
package_update: true
package_upgrade: false
packages:
  - qemu-guest-agent
write_files:
  - path: /etc/cloud/cloud.cfg.d/99-hpc.cfg
    content: |
      ssh_pwauth: true
      package_upgrade: false
  - path: /etc/ssh/sshd_config.d/00-hpc.conf
    content: |
      PasswordAuthentication yes
  - path: /etc/NetworkManager/conf.d/99-hpc-dns.conf
    content: |
      [connection]
      ipv4.ignore-auto-dns=yes
      ipv6.ignore-auto-dns=yes
runcmd:
  - systemctl enable --now qemu-guest-agent || systemctl start qemu-guest-agent
  - [ systemd-run, --on-active=30, --unit=hpc-seal, sh, -c, "cloud-init clean --logs --seed; truncate -s 0 /etc/machine-id; rm -f /etc/ssh/ssh_host_*; sync; poweroff" ]
`;
    const w = await sshExec(`mkdir -p ${sh(dir)} && cat > ${sh(`${dir}/hpc-tpl-${vmid}.yaml`)}`, yaml);
    if (w.code !== 0) throw new Error(w.stderr);
    ctx.log(`Building the fast template (VM ${vmid}) – this happens once per OS`);
    await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu`, {
      vmid, name: `tpl-${os.id}`, memory: 2048, cores: 2, sockets: 1, cpu: 'host', ostype: os.ostype, machine: 'q35', bios: 'seabios', scsihw: 'virtio-scsi-single',
      scsi0: `${storage}:0,import-from=local:import/${os.file},discard=on,iothread=1${fmt}`, scsi1: `${storage}:cloudinit`, boot: 'order=scsi0',
      net0: netStr('virtio', {}), serial0: 'socket', vga: 'serial0', agent: 'enabled=1', ciuser: os.user, cipassword: genPassword(), ipconfig0: 'ip=dhcp', ciupgrade: 0, nameserver: await guestDns(),
      cicustom: `vendor=local:snippets/hpc-tpl-${vmid}.yaml`, tags: `${TPL_TAG};${osTag(os.id)}`, description: `Hora Pusa Cloud fast template for ${os.id}. Do not start; clone it.`,
    }), 600_000);
    await sleep(3000);
    for (let a = 1; ; a++) { try { const r = await pve<string | null>('PUT', `/nodes/${node}/qemu/${vmid}/resize`, { disk: 'scsi0', size: `${Math.max(os.minDisk, 10)}G` }); if (typeof r === 'string' && r.startsWith('UPID:')) await waitTask(node, r, 300_000); break; } catch (e) { if (a >= 4) throw e; await sleep(3000); } }
    ctx.log('Booting it once to install the guest agent…');
    await pve('POST', `/nodes/${node}/qemu/${vmid}/status/start`);
    const t0 = Date.now();
    let agentSeen = false;
    let fails = 0;
    for (;;) {
      await sleep(3000);
      let st: { status: string };
      try { st = await pve<{ status: string }>('GET', `/nodes/${node}/qemu/${vmid}/status/current`); fails = 0; } catch (e) { if (++fails > 30) throw e; continue; }
      if (st.status === 'stopped') break;
      if (!agentSeen) { try { await pve('POST', `/nodes/${node}/qemu/${vmid}/agent/ping`); agentSeen = true; ctx.log('Guest agent is up – the image cleans itself and shuts down…'); } catch {} }
      if (Date.now() - t0 > 10 * 60_000) throw new Error('The template VM did not finish its first-boot setup in 10 minutes');
    }
    if (!agentSeen) throw new Error('The guest agent never answered, so VMs from this template would lack IP detection');
    await pve('PUT', `/nodes/${node}/qemu/${vmid}/config`, { delete: 'cicustom' });
    await sshExec(`rm -f ${sh(`${dir}/hpc-tpl-${vmid}.yaml`)}`).catch(() => {});
    await pve('POST', `/nodes/${node}/qemu/${vmid}/template`);
    ctx.log(`Template ready (VM ${vmid}) – new ${os.id} machines are now clones`);
    return { osId: os.id, vmid, name: `tpl-${os.id}`, node, storage, sizeGb: Math.max(os.minDisk, 10) };
  } catch (e) {
    if (vmid) { // do not leave a half-built template behind
      await pve('POST', `/nodes/${node}/qemu/${vmid}/status/stop`).catch(() => {});
      await sleep(3000);
      await pve('DELETE', `/nodes/${node}/qemu/${vmid}`, { purge: 1, 'destroy-unreferenced-disks': 1 }).catch(() => {});
    }
    throw e;
  } finally { building.delete(os.id); reservedIds.delete(vmid); }
}

/** Clones a template into a new, configured VM (linked clone when staying on the same storage → near instant). */
export async function cloneFromTemplate(ctx: Ctx, tpl: FastTemplate, os: CloudOS, b: any, vmid: number) {
  const node = tpl.node;
  const tcfg = await pve<Record<string, string>>('GET', `/nodes/${node}/qemu/${tpl.vmid}/config`);
  const tplStorage = String(tcfg.scsi0 || '').split(':')[0];
  const linked = !b.fullClone && (b.storageAuto || !b.storage || b.storage === tplStorage);
  ctx.log(linked ? 'Cloning the template (linked clone – instant)…' : 'Cloning the template (full copy)…');
  await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu/${tpl.vmid}/clone`, { newid: vmid, name: b.name, full: linked ? 0 : 1, ...(linked ? {} : { storage: b.storage || tplStorage }) }), 600_000);
  const user = b.ciUser || os.user;
  const password = b.password || genPassword();
  const ip = b.ip && b.ip !== 'dhcp' ? `ip=${b.ip}${b.gw ? `,gw=${b.gw}` : ''}` : 'ip=dhcp';
  await pve('PUT', `/nodes/${node}/qemu/${vmid}/config`, {
    cores: b.cores, memory: b.memory, net0: netStr('virtio', b), ...secondNic(b, 'virtio', 'cloud'), ciuser: user, cipassword: password, ipconfig0: ip, onboot: b.onboot ? 1 : 0, ciupgrade: b.upgrade ? 1 : 0,
    description: `Created by Hora Pusa Cloud (clone of the ${os.id} template)`, tags: 'hpc-vm',
    nameserver: b.dns || (await guestDns(b.bridge)),
    ...(b.sshKeys ? { sshkeys: encodeURIComponent(String(b.sshKeys).trim() + '\n') } : {}),
  });
  if (Number(b.diskGb) > (Number(tpl.sizeGb) || 10)) { // templates are built with a 10 GB disk; some report no size
    ctx.log(`Growing the disk to ${b.diskGb} GB…`);
    for (let a = 1; ; a++) { try { const r = await pve<string | null>('PUT', `/nodes/${node}/qemu/${vmid}/resize`, { disk: 'scsi0', size: `${b.diskGb}G` }); if (typeof r === 'string' && r.startsWith('UPID:')) await waitTask(node, r, 300_000); break; } catch (e) { if (a >= 4) throw e; await sleep(2000); } }
  }
  return { user, password, protocol: 'ssh/console' };
}

/** Preferred home for templates: thin-LVM / ZFS (SSD-style, instant linked clones) first, then the roomiest directory storage. */
export async function fastestStorage(): Promise<string> {
  const node = await getNode();
  const st = (await pve<any[]>('GET', `/nodes/${node}/storage`)).filter((x) => x.active && (x.content || '').split(',').includes('images'));
  const pick = st.filter((x) => ['lvmthin', 'zfspool'].includes(x.type)).sort((a, b) => b.avail - a.avail)[0] || [...st].sort((a, b) => b.avail - a.avail)[0];
  if (!pick) throw new Error('No storage can hold VM disks');
  return pick.storage;
}

/* ---------- Windows ---------- */

/** Writes several small text files into a new ISO (volume label `label`) on the Proxmox host. */
async function makeIso(path: string, label: string, files: Record<string, string>) {
  const tmp = `/var/tmp/hpc-iso-${Math.random().toString(36).slice(2, 8)}`;
  const writes = Object.entries(files).map(([n, c]) => `echo ${sh(Buffer.from(c, 'utf8').toString('base64'))} | base64 -d > ${sh(`${tmp}/${n}`)}`).join('; ');
  const r = await sshExec(`set -e; rm -rf ${tmp}; mkdir -p ${tmp}; ${writes}; genisoimage -quiet -J -r -V ${label} -o ${sh(path)} ${tmp}; rm -rf ${tmp}`);
  if (r.code !== 0) throw new Error(`Could not build ISO: ${r.stderr}`);
}

/** Is this directory storage backed by an SSD? (a spinning disk makes Windows installs much slower) */
async function isSsd(path: string): Promise<boolean> {
  const r = await sshExec(`lsblk -no ROTA "$(df --output=source ${sh(path)} | tail -1)" 2>/dev/null | head -1`);
  return r.stdout.trim() === '0';
}

/** Where an ISO should live: an SSD storage with room (or already holding it) first, otherwise wherever it already is, otherwise the roomiest. */
async function isoStorageFor(file: string): Promise<string> {
  const node = await getNode();
  const sts = (await pve<any[]>('GET', `/nodes/${node}/storage`)).filter((x) => x.active && DIR_TYPES.includes(x.type) && (x.content || '').split(',').includes('iso'));
  const info = await Promise.all(sts.map(async (s) => {
    const cfg = await pve<{ path?: string }>('GET', `/storage/${encodeURIComponent(s.storage)}`).catch(() => ({} as { path?: string }));
    return { ...s, ssd: cfg.path ? await isSsd(cfg.path).catch(() => false) : false, has: await fileExists(s.storage, 'iso', file) };
  }));
  const pick = info.find((s) => s.ssd && s.has) || [...info].filter((s) => s.ssd && s.avail > 40 * 2 ** 30).sort((a, b) => b.avail - a.avail)[0] || info.find((s) => s.has) || [...info].sort((a, b) => b.avail - a.avail)[0];
  if (!pick) throw new Error('No storage can hold ISO images');
  return pick.storage;
}

/** Installs Windows unattended once, sysprep-seals it, and converts it into a template (~15-25 min, once per Windows version). */
export const VIRTIO_URL = 'https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso';

export async function buildWindowsTemplate(ctx: Ctx, os: WinOS, storage: string, replace = false): Promise<FastTemplate> {
  if (building.has(os.id)) throw new Error(`A template for ${os.id} is already being built`);
  building.add(os.id);
  const node = await getNode();
  let vmid = 0;
  let answer = '';
  try {
    const old = (await listFastTemplates()).filter((t) => t.osId === os.id);
    if (old.length && !replace) throw new Error('A template for this OS already exists');
    if (!os.url || !os.file || !os.virtio) throw new Error('This Windows version has no download URL');
    const isoStore = await isoStorageFor(os.file);
    if (os.local) { if (!(await fileExists(isoStore, 'iso', os.file))) throw new Error(`Upload ${os.file} to a Proxmox ISO storage first (this edition has no download link)`); } // the ISO is the user's own
    else await ensureFile(ctx, 'iso', isoStore, os.file, os.url);
    const virtioStore = await isoStorageFor('virtio-win.iso');
    await ensureFile(ctx, 'iso', virtioStore, 'virtio-win.iso', VIRTIO_URL);
    vmid = await freeTemplateId();
    const password = genPassword();
    const dir = await isoDir(isoStore);
    const name = `hpc-answer-${vmid}.iso`;
    answer = `${dir}/${name}`;
    ctx.log('Building the answer ISO…');
    await makeIso(answer, 'UNATTEND', {
      'autounattend.xml': autounattend({ computerName: 'WINTEMPLATE', user: TPL_USER, password, imageIndex: os.imageIndex, productKey: os.key, timezone: 'UTC', seal: true, virtio: os.virtio }),
      ...sealFiles('UTC', os.virtio),
    });
    const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(storage)}`);
    const fmt = DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
    ctx.log(`Installing Windows into a template (VM ${vmid}) – this happens once per Windows version`);
    await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu`, {
      vmid, name: `tpl-${os.id}`, memory: 6144, cores: 4, sockets: 1, cpu: 'host', ostype: os.ostype, machine: 'q35', bios: 'ovmf', scsihw: 'virtio-scsi-single',
      efidisk0: `${storage}:1,efitype=4m,pre-enrolled-keys=0`, tpmstate0: `${storage}:1,version=v2.0`,
      scsi0: `${storage}:${os.minDisk},discard=on,iothread=1${fmt}`, ide0: `${isoStore}:iso/${os.file},media=cdrom`, ide2: `${isoStore}:iso/${name},media=cdrom`, sata1: `${virtioStore}:iso/virtio-win.iso,media=cdrom`,
      boot: 'order=scsi0;ide0', net0: `${netStr('e1000', {})},link_down=1`, vga: 'std', agent: 0,
      tags: `${TPL_TAG};${osTag(os.id)};hpc-virtio`, description: `Hora Pusa Cloud fast template for ${os.id} (sysprepped, VirtIO disk + network). Do not start; clone it.`,
    }), 600_000);
    await pve('POST', `/nodes/${node}/qemu/${vmid}/status/start`);
    kickBoot(node, vmid);
    ctx.log('Windows is installing unattended and will seal itself with sysprep…');
    const t0 = Date.now();
    let fails = 0;
    for (;;) {
      await sleep(5000);
      let s: { status: string };
      try { s = await pve<{ status: string }>('GET', `/nodes/${node}/qemu/${vmid}/status/current`); fails = 0; } catch (e) { if (++fails > 60) throw e; continue; } // a busy host can drop a request; keep waiting
      if (s.status === 'stopped' && Date.now() - t0 > 4 * 60_000) break;
      if (Date.now() - t0 > 150 * 60_000) throw new Error('Windows did not finish installing and sealing within 150 minutes (sysprep may have failed – check the VM console)');
    }
    await pve('PUT', `/nodes/${node}/qemu/${vmid}/config`, { delete: 'ide0,ide2,sata1', boot: 'order=scsi0', net0: netStr('virtio', {}) });
    await sshExec(`rm -f ${sh(answer)}`).catch(() => {});
    await pve('POST', `/nodes/${node}/qemu/${vmid}/template`);
    for (const o of old) { ctx.log(`Removing the previous ${os.id} template (VM ${o.vmid})…`); await pve('DELETE', `/nodes/${node}/qemu/${o.vmid}`, { purge: 1, 'destroy-unreferenced-disks': 1 }).catch((e) => ctx.log(`Could not remove VM ${o.vmid}: ${e instanceof Error ? e.message : e}`)); }
    ctx.log(`Template ready (VM ${vmid}) – new ${os.id} machines are now clones`);
    return { osId: os.id, vmid, name: `tpl-${os.id}`, node, storage, sizeGb: os.minDisk, virtio: true };
  } catch (e) {
    if (vmid) {
      await pve('POST', `/nodes/${node}/qemu/${vmid}/status/stop`).catch(() => {});
      await sleep(3000);
      await pve('DELETE', `/nodes/${node}/qemu/${vmid}`, { purge: 1, 'destroy-unreferenced-disks': 1 }).catch(() => {});
    }
    if (answer) await sshExec(`rm -f ${sh(answer)}`).catch(() => {});
    throw e;
  } finally { building.delete(os.id); reservedIds.delete(vmid); }
}

/**
 * Writes the computer name, timezone and admin password straight into the cloned (still powered-off) Windows disk, so the
 * first boot applies them during Windows' own setup and needs no extra reboot. Works on LVM/ZFS volumes; returns false otherwise.
 */
async function presetWindowsDisk(volid: string, a: { user: string; name: string; password: string; tz: string }): Promise<boolean> {
  if (!/^[A-Za-z0-9._+=@#-]{1,64}$/.test(a.password) || !/^[A-Za-z0-9-]{1,15}$/.test(a.name) || !/^[A-Za-z0-9 .()+-]{1,60}$/.test(a.tz) || a.user !== TPL_USER) return false;
  const py = `import json,re,sys
a=json.load(sys.stdin)
p=sys.argv[1]
x=open(p,encoding='utf-8').read()
x=x.replace('<ComputerName>*</ComputerName>','<ComputerName>'+a['name']+'</ComputerName>')
x=re.sub(r'<TimeZone>[^<]*</TimeZone>','<TimeZone>'+a['tz']+'</TimeZone>',x)
cmd='cmd /c net user '+a['user']+' &quot;'+a['password']+'&quot; /expires:never'
dep='<component name="Microsoft-Windows-Deployment" processorArchitecture="amd64" publicKeyToken="31bf3856ad364e35" language="neutral" versionScope="nonSxS"><RunSynchronous><RunSynchronousCommand wcm:action="add"><Order>1</Order><Path>'+cmd+'</Path></RunSynchronousCommand></RunSynchronous></component>'
x=x.replace('<settings pass="specialize">','<settings pass="specialize">'+dep,1)
open(p,'w',encoding='utf-8').write(x)
`;
  const script = `set -e
DEV=$(pvesm path ${sh(volid)}) || exit 3
case "$DEV" in /dev/*) ;; *) exit 3;; esac
LV=$(basename "$DEV"); VG=$(basename "$(dirname "$DEV")")
lvchange -ay -K "$VG/$LV" >/dev/null 2>&1 || true
MNT=/mnt/hpc-preset-$$
LOOP=$(losetup -fP --show "$DEV")
cleanup() { umount "$MNT" 2>/dev/null; rmdir "$MNT" 2>/dev/null; losetup -d "$LOOP" 2>/dev/null; }
trap cleanup EXIT
mkdir -p "$MNT"
sleep 1
OK=0
for P in "$LOOP"p3 "$LOOP"p2 "$LOOP"p4; do
  [ -b "$P" ] || continue
  if mount -t ntfs3 "$P" "$MNT" 2>/dev/null; then
    if [ -f "$MNT/Windows/Panther/unattend.xml" ]; then echo ${sh(Buffer.from(py).toString('base64'))} | base64 -d > /tmp/hpc-preset.py; python3 /tmp/hpc-preset.py "$MNT/Windows/Panther/unattend.xml"; rm -f /tmp/hpc-preset.py; OK=1; sync; break; fi
    umount "$MNT"
  fi
done
[ "$OK" = 1 ] || exit 4
`;
  const r = await sshExec(script, JSON.stringify({ user: a.user, name: a.name.toUpperCase(), password: a.password, tz: a.tz }));
  return r.code === 0;
}

/** Clones a sealed Windows template; a tiny config CD tells the first boot the disk size (and is a fallback for name/password). */
export async function cloneWindows(ctx: Ctx, tpl: FastTemplate, os: WinOS, b: any, vmid: number) {
  const node = tpl.node;
  const tcfg = await pve<Record<string, string>>('GET', `/nodes/${node}/qemu/${tpl.vmid}/config`);
  const diskKey = tcfg.scsi0 ? 'scsi0' : 'sata0';
  const tplStorage = String(tcfg[diskKey] || '').split(':')[0];
  const virtio = String(tcfg.tags || '').includes('hpc-virtio');
  const linked = !b.fullClone && (b.storageAuto || !b.storage || b.storage === tplStorage);
  ctx.log(linked ? 'Cloning the template (linked clone – instant)…' : 'Cloning the template (full copy)…');
  await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu/${tpl.vmid}/clone`, { newid: vmid, name: b.name, full: linked ? 0 : 1, ...(linked ? {} : { storage: b.storage || tplStorage }) }), 900_000);
  const user = b.adminUser || TPL_USER;
  const password = b.password || genPassword();
  const computerName = (b.name as string).replace(/[^A-Za-z0-9-]/g, '').slice(0, 15).toUpperCase() || 'WINVM';
  const cfgName = `hpc-config-${vmid}.iso`;
  const isoStore = 'local';
  await makeIso(`${await isoDir(isoStore)}/${cfgName}`, 'HPCCFG', { 'hpc-config.json': JSON.stringify({ id: `${vmid}-${Date.now()}`, user, password, computerName, timezone: b.timezone || 'UTC' }) });
  // the first boot is CPU-heavy (Windows' own setup), so it gets at least 4 cores; the requested count is restored once it is up
  const wantCores = Number(b.cores) || 2;
  const bootCores = Math.max(wantCores, 4);
  await pve('PUT', `/nodes/${node}/qemu/${vmid}/config`, {
    cores: bootCores, memory: b.memory, net0: netStr(virtio ? 'virtio' : 'e1000', b), ...secondNic(b, virtio ? 'virtio' : 'e1000'), onboot: b.onboot ? 1 : 0, ide2: `${isoStore}:iso/${cfgName},media=cdrom`, tags: 'hpc-vm',
    description: b.saveNotes === false ? `Created by Hora Pusa Cloud (clone of the ${os.id} template)` : `Created by Hora Pusa Cloud (clone of the ${os.id} template)\nWindows login: ${user} / ${password}\nRDP enabled (port 3389). Delete these notes when no longer needed.`,
  });
  if (Number(b.diskGb) > (Number(tpl.sizeGb) || os.minDisk)) {
    ctx.log(`Growing the disk to ${b.diskGb} GB…`);
    for (let a = 1; ; a++) { try { const r = await pve<string | null>('PUT', `/nodes/${node}/qemu/${vmid}/resize`, { disk: diskKey, size: `${b.diskGb}G` }); if (typeof r === 'string' && r.startsWith('UPID:')) await waitTask(node, r, 300_000); break; } catch (e) { if (a >= 4) throw e; await sleep(2000); } }
  }
  const cfg = await pve<Record<string, string>>('GET', `/nodes/${node}/qemu/${vmid}/config`);
  const volid = String(cfg[diskKey] || '').split(',')[0];
  let preset = false;
  try { preset = await presetWindowsDisk(volid, { user, name: computerName, password, tz: b.timezone || 'UTC' }); } catch {}
  ctx.log(preset ? 'Name and password are written into the disk – no extra reboot needed' : 'Name and password will be applied at first boot (one extra reboot)');
  const afterStart = () => { // give the cores back once Windows has finished its first boot
    if (bootCores === wantCores) return;
    (async () => {
      const t0 = Date.now();
      while (Date.now() - t0 < 15 * 60_000) {
        await sleep(20_000);
        try {
          await scanIps(vmid);
          const r = loadState().ips[vmid];
          if (r?.ip && r.lastFound && Date.now() - r.lastFound < 60_000 && (await portOpen(r.ip, 3389))) break;
        } catch {}
      }
      await sleep(30_000);
      await pve('PUT', `/nodes/${node}/qemu/${vmid}/config`, { cores: wantCores }).catch(() => {});
    })();
  };
  return { user, password, protocol: 'rdp', afterStart };
}

function portOpen(host: string, port: number): Promise<boolean> {
  return new Promise((res) => {
    const sock = net.connect({ host, port, timeout: 3000 });
    sock.on('connect', () => { sock.destroy(); res(true); });
    sock.on('timeout', () => { sock.destroy(); res(false); });
    sock.on('error', () => res(false));
  });
}
