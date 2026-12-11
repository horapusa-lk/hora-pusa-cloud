import { NextRequest } from 'next/server';
import { guard, ok } from '@/lib/api';
import { HttpError, need } from '@/lib/authz';
import { CATALOG, CloudOS, WinOS, winProblems } from '@/lib/catalog';
import { fastestStorage } from '@/lib/fast';
import { buildTemplate, buildWindowsTemplate, cloneFromTemplate, cloneWindows, listFastTemplates } from '@/lib/fast';
import { getJob, startJob } from '@/lib/jobs';
import { assertQuota } from '@/lib/quotas';
import { addExtraDisks, validDiskGb } from '@/lib/disks';
import { getNode, pve, waitTask } from '@/lib/pve';
import { isoDir, safeName } from '@/lib/hostfs';
import { sh, sshExec } from '@/lib/ssh';
import { autounattend } from '@/lib/unattend';
import { audit } from '@/lib/users';
import { addSystemForward, fwdEnabled, fwdHost } from '@/lib/forwards';
import { tagGuest } from '@/lib/owner';
import { allocVmid, Ctx, DIR_TYPES, ensureFile, ensureSnippets, genPassword, guestDns, kickBoot, netStr, releaseVmid, secondNic } from '@/lib/vmcommon';

export const dynamic = 'force-dynamic';

async function createLinux(ctx: Ctx, b: any, os: CloudOS, vmid: number, node: string) {
  const importStorage = b.importStorage || 'local';
  const file = b.imageFile || os.file;
  if (!safeName(file)) throw new Error('Invalid image file name');
  await ensureFile(ctx, 'import', importStorage, file, b.url || os.url);
  const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(b.storage)}`);
  const fmt = DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
  const user = b.ciUser || os.user;
  const password = b.password || genPassword();
  const ip = b.ip && b.ip !== 'dhcp' ? `ip=${b.ip}${b.gw ? `,gw=${b.gw}` : ''}` : 'ip=dhcp';
  const params: Record<string, unknown> = {
    vmid, name: b.name, memory: b.memory, cores: b.cores, sockets: 1, cpu: 'host', ostype: os.ostype, machine: 'q35', bios: 'seabios', scsihw: 'virtio-scsi-single',
    scsi0: `${b.storage}:0,import-from=${importStorage}:import/${file},discard=on,iothread=1${fmt}`,
    scsi1: `${b.storage}:cloudinit`, boot: 'order=scsi0', net0: netStr('virtio', b), ...secondNic(b, 'virtio', 'cloud'), serial0: 'socket', vga: 'serial0', agent: 'enabled=1',
    ciuser: user, cipassword: password, ipconfig0: ip, onboot: b.onboot ? 1 : 0, ciupgrade: b.upgrade ? 1 : 0,
    nameserver: b.dns || (await guestDns(b.bridge)),
    ...(b.sshKeys ? { sshkeys: encodeURIComponent(String(b.sshKeys).trim() + '\n').replace(/%20/g, '%20') } : {}),
  };
  if (b.guestAgentSnippet !== false) {
    const snipStorage = b.snippetStorage || 'local';
    const dir = await ensureSnippets(snipStorage);
    const yaml = `#cloud-config\npackage_update: true\npackages:\n  - qemu-guest-agent\nruncmd:\n  - systemctl enable --now qemu-guest-agent || systemctl start qemu-guest-agent\nssh_pwauth: true\n`;
    const w = await sshExec(`mkdir -p ${sh(dir)} && cat > ${sh(`${dir}/pm-vendor-${vmid}.yaml`)}`, yaml);
    if (w.code !== 0) throw new Error(w.stderr);
    params.cicustom = `vendor=${snipStorage}:snippets/pm-vendor-${vmid}.yaml`;
  }
  await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu`, params), 600_000);
  if (Number(b.diskGb) > 0) {
    // right after the import the disk can still be locked; retry a few times
    for (let attempt = 1; ; attempt++) {
      try {
        await new Promise((r) => setTimeout(r, 3000));
        const r = await pve<string | null>('PUT', `/nodes/${node}/qemu/${vmid}/resize`, { disk: 'scsi0', size: `${b.diskGb}G` });
        if (typeof r === 'string' && r.startsWith('UPID:')) await waitTask(node, r, 600_000);
        break;
      } catch (e) {
        if (attempt >= 4) throw e;
      }
    }
  }
  return { user, password, protocol: 'ssh/console' };
}

async function createWindows(ctx: Ctx, b: any, os: WinOS, vmid: number, node: string) {
  if (b.isoSource === 'download') { const st = b.isoStorage || 'local'; await ensureFile(ctx, 'iso', st, b.file, b.url); b.isoVolid = `${st}:iso/${b.file}`; }
  const isoVolid: string = b.isoVolid;
  if (!isoVolid || !/^[\w.-]+:iso\/[\w.+-]+$/.test(isoVolid)) throw new Error('Select the Windows ISO');
  const [isoStorage] = isoVolid.split(':');
  const user = b.adminUser || 'rdpadmin';
  const password = b.password || genPassword();
  const computerName = (b.name as string).replace(/[^A-Za-z0-9-]/g, '').slice(0, 15).toUpperCase() || 'WINVM';
  const xml = autounattend({ computerName, user, password, imageIndex: Number(b.imageIndex) || os.imageIndex, productKey: b.productKey ?? os.key, timezone: b.timezone || 'UTC' });
  const dir = await isoDir(isoStorage);
  const isoName = `unattend-${vmid}.iso`;
  const tmp = `/var/tmp/pm-unattend-${vmid}`;
  const mk = await sshExec(`set -e; rm -rf ${tmp}; mkdir -p ${tmp}; cat > ${tmp}/autounattend.xml; genisoimage -quiet -J -r -V UNATTEND -o ${sh(`${dir}/${isoName}`)} ${tmp}; rm -rf ${tmp}`, xml);
  if (mk.code !== 0) throw new Error(`Could not build answer ISO: ${mk.stderr}`);
  const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(b.storage)}`);
  const fmt = DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
  const params: Record<string, unknown> = {
    vmid, name: b.name, memory: b.memory, cores: b.cores, sockets: 1, cpu: 'host', ostype: os.ostype, machine: 'q35', bios: 'ovmf', scsihw: 'virtio-scsi-single',
    efidisk0: `${b.storage}:1,efitype=4m,pre-enrolled-keys=0`, tpmstate0: `${b.storage}:1,version=v2.0`,
    sata0: `${b.storage}:${b.diskGb},discard=on${fmt}`, ide0: `${isoVolid},media=cdrom`, ide2: `${isoStorage}:iso/${isoName},media=cdrom`,
    boot: 'order=sata0;ide0', net0: netStr('e1000', b), ...secondNic(b, 'e1000'), vga: 'std', agent: 0, onboot: b.onboot ? 1 : 0,
    description: b.saveNotes === false ? undefined : `Created by Hora Pusa Cloud\nWindows login: ${user} / ${password}\nRDP enabled (port 3389). Delete these notes when no longer needed.`,
  };
  await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu`, params), 600_000);
  return { user, password, protocol: 'rdp', extraStart: true };
}

async function createLxc(ctx: Ctx, b: any, node: string) {
  if (b.tplUrl) { const tplStore = b.tplStorage || 'local'; await ensureFile(ctx, 'vztmpl', tplStore, b.tplFile, b.tplUrl); b.template = `${tplStore}:vztmpl/${b.tplFile}`; }
  ctx.log('Creating the container…');
  if (!/^[\w.-]+:vztmpl\/[\w.+-]+$/.test(b.template || '')) throw new Error('Select a container template');
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(b.name || '')) throw new Error('Name: letters, digits and hyphens only');
  const vmid = Number(b.vmid) || (await allocVmid());
  const password = b.password || genPassword();
  const ip = b.ip && b.ip !== 'dhcp' ? `ip=${b.ip}${b.gw ? `,gw=${b.gw}` : ''}` : 'ip=dhcp';
  const params: Record<string, unknown> = {
    vmid, hostname: b.name, ostemplate: b.template, password, cores: Number(b.cores), memory: Number(b.memory), swap: Number(b.swap ?? 512),
    rootfs: `${b.storage}:${Number(b.diskGb)}`, net0: `name=eth0,bridge=${b.bridge || 'vmbr0'},${ip}${Number(b.rateMbit) > 0 ? `,rate=${(Number(b.rateMbit) / 8).toFixed(2)}` : ''}${b.vlan ? `,tag=${Number(b.vlan)}` : ''}`,
    ...secondNic(b, '', 'lxc'), unprivileged: b.unprivileged === false ? 0 : 1, features: 'nesting=1', onboot: b.onboot ? 1 : 0, start: 0,
    ...(b.sshKeys ? { 'ssh-public-keys': String(b.sshKeys).trim() } : {}), nameserver: b.dns || (await guestDns(b.bridge)),
  };
  await waitTask(node, await pve<string>('POST', `/nodes/${node}/lxc`, params), 300_000);
  await addExtraDisks(node, 'lxc', vmid, b.storage, extraDisks(b), (s) => ctx.log(s));
  let started = false;
  if (b.start !== false) { await pve('POST', `/nodes/${node}/lxc/${vmid}/status/start`); started = true; }
  return { vmid, type: 'lxc', started, credentials: { user: 'root', password, protocol: 'ssh/console' } };
}

/** Gives a new guest its public SSH/RDP port on the optional relay. A relay problem must never fail the VM creation. */
async function publish(ctx: Ctx, type: 'qemu' | 'lxc', vmid: number, kind: 'ssh' | 'rdp', owner: string) {
  if (!fwdEnabled()) return null;
  try {
    const f = (await addSystemForward(type, vmid, kind, owner))[0];
    ctx.log(`Public ${kind.toUpperCase()} port ${fwdHost()}:${f.pub}`);
    return { host: fwdHost(), port: f.pub, kind };
  } catch (e) {
    ctx.log(`Public access could not be set up: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

/** Extra disks asked for in the wizard (sizes in GB), validated. */
const extraDisks = (b: any): number[] => {
  const list = (Array.isArray(b.extraDisks) ? b.extraDisks : []).map(Number);
  if (list.length > 8 || list.some((n: number) => !validDiskGb(n))) throw new Error('Extra disks: up to 8, each 1–65536 GB');
  return list;
};

async function runCreate(ctx: Ctx, b: any, owner: string) {
  const node = await getNode();
  if (b.kind === 'lxc') { const r = await createLxc(ctx, b, node); await tagGuest('lxc', r.vmid, owner); return { ...r, publicAccess: await publish(ctx, 'lxc', r.vmid, 'ssh', owner) }; }
  const os = CATALOG.find((o) => o.id === b.osId);
  if (!os) throw new Error('Unknown OS');
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(b.name || '')) throw new Error('Name: letters, digits and hyphens only');
  b.memory = Number(b.memory); b.cores = Number(b.cores); b.diskGb = Number(b.diskGb);
  if (!(b.memory >= 256) || !(b.cores >= 1) || !(b.diskGb >= 1)) throw new Error('Invalid RAM / cores / disk size');
  const vmid = Number(b.vmid) || (await allocVmid());
  try {
  let cred: any = {};
  let fast = false;
  if (os.mode === 'cloud') {
    const wantFast = b.fast !== false && !!(os as CloudOS).latest && os.id !== 'custom-cloud';
    let tpl = wantFast ? (await listFastTemplates()).find((t) => t.osId === os.id) : undefined;
    if (wantFast && !tpl) tpl = await buildTemplate(ctx, os as CloudOS, b.storage);
    if (tpl) { cred = await cloneFromTemplate(ctx, tpl, os as CloudOS, b, vmid); fast = true; }
    else { ctx.log('Creating the VM…'); cred = await createLinux(ctx, b, os as CloudOS, vmid, node); }
  } else if (os.mode === 'windows') {
    const w = os as WinOS;
    const small = winProblems(w, b);
    if (small.length) throw new Error(`Windows needs ${small.join(', ')}`);
    Object.assign(b, { isoSource: 'download', file: w.file, url: w.url, imageIndex: w.imageIndex, productKey: w.key ?? '' });
    const wantFast = (b.fast !== false || !!w.local) && !!w.fast && b.isoSource === 'download' && b.file === w.file && (b.productKey || '') === (w.key ?? '') && Number(b.imageIndex) === w.imageIndex;
    let tpl = wantFast ? (await listFastTemplates()).find((t) => t.osId === w.id) : undefined;
    if (wantFast && !tpl) tpl = await buildWindowsTemplate(ctx, w, await fastestStorage());
    if (tpl) { cred = await cloneWindows(ctx, tpl, w, b, vmid); fast = true; }
    else { ctx.log('Building the answer ISO and creating the VM…'); cred = await createWindows(ctx, b, w, vmid, node); }
  }
  else {
    if (b.isoSource === 'download') { const st = b.isoStorage || 'local'; await ensureFile(ctx, 'iso', st, b.file, b.url); b.isoVolid = `${st}:iso/${b.file}`; }
    if (!/^[\w.-]+:iso\/[\w.+-]+$/.test(b.isoVolid || '')) throw new Error('Select an ISO');
    const st = await pve<{ type: string }>('GET', `/storage/${encodeURIComponent(b.storage)}`);
    const fmt = DIR_TYPES.includes(st.type) ? ',format=qcow2' : '';
    ctx.log('Creating the VM…');
    await waitTask(node, await pve<string>('POST', `/nodes/${node}/qemu`, {
      vmid, name: b.name, memory: b.memory, cores: b.cores, cpu: 'host', ostype: os.ostype, machine: 'q35', bios: b.uefi ? 'ovmf' : 'seabios', scsihw: 'virtio-scsi-single',
      ...(b.uefi ? { efidisk0: `${b.storage}:1,efitype=4m,pre-enrolled-keys=0` } : {}),
      scsi0: `${b.storage}:${b.diskGb},discard=on,iothread=1${fmt}`, ide2: `${b.isoVolid},media=cdrom`, boot: 'order=ide2;scsi0', net0: netStr('virtio', b), ...secondNic(b, 'virtio'), agent: 'enabled=1', onboot: b.onboot ? 1 : 0,
    }), 300_000);
  }
  await tagGuest('qemu', vmid, owner);
  await addExtraDisks(node, 'qemu', vmid, b.storage, extraDisks(b), (s) => ctx.log(s));
  const publicAccess = await publish(ctx, 'qemu', vmid, os.mode === 'windows' ? 'rdp' : 'ssh', owner);
  let started = false;
  if (b.start !== false) {
    ctx.log('Starting…');
    await pve('POST', `/nodes/${node}/qemu/${vmid}/status/start`);
    started = true;
    if (cred.extraStart) kickBoot(node, vmid);
    cred.afterStart?.();
  }
  return { vmid, started, fast, publicAccess, credentials: cred.password ? { user: cred.user, password: cred.password, protocol: cred.protocol } : null };
  } finally { releaseVmid(vmid); }
}

/** POST starts a background job and returns its id; GET ?job=ID reports progress. (Long work must not hold an HTTP request open.) */
export const POST = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.create');
    const b = await req.json();
    const cores = Number(b.cores), mem = Number(b.memory);
    const extras = (Array.isArray(b.extraDisks) ? b.extraDisks : []).map(Number);
    if (extras.length > 8 || extras.some((n: number) => !validDiskGb(n))) throw new HttpError('Extra disks: up to 8, each 1–65536 GB', 400);
    const disk = Number(b.diskGb) + extras.reduce((a: number, n: number) => a + n, 0);
    await assertQuota(user, { vms: 1, cores: cores * (b.kind === 'lxc' ? 1 : Number(b.sockets || 1)), memGb: mem / 1024, diskGb: disk });
    audit(user.username, 'create guest', `${b.kind === 'lxc' ? 'lxc' : b.osId} ${b.name}`);
    const job = startJob(user.username, `create ${b.name}`, (ctx) => runCreate(ctx, b, user.username));
    return ok({ jobId: job.id });
  });

export const GET = (req: NextRequest) =>
  guard(async () => {
    const user = await need(req, 'guests.create');
    const j = getJob(req.nextUrl.searchParams.get('job') || '');
    if (!j || (j.user !== user.username && user.role !== 'super')) throw new HttpError('Unknown job', 404);
    return ok(j);
  });
