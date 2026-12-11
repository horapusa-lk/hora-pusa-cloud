#!/usr/bin/env node
/**
 * A tiny FAKE Proxmox VE API with made-up machines. It lets you try Hora Pusa Cloud (and take screenshots of it)
 * without a real server, and helps when developing the UI. It answers just enough of /api2/json for the pages to look alive;
 * actions (start, stop, create, delete…) are accepted but do nothing.
 *
 *   node tools/demo-pve/server.cjs            # listens on https://127.0.0.1:18006
 *   PVE_HOST=127.0.0.1 PVE_PORT=18006 PVE_TOKEN_ID=demo@pam!demo PVE_TOKEN_SECRET=demo ... (see tools/demo-pve/README.md)
 *
 * Nothing here is real data. Do not point it at anything you care about; it has no security.
 */
const https = require('node:https');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = Number(process.env.DEMO_PORT || 18006);
const NODE = 'pve1';
const GIB = 2 ** 30;
const NOW = Math.floor(Date.now() / 1000);
const DAY = 86400;

// deterministic pseudo-random numbers so graphs look the same every run
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

const G = (vmid, type, name, status, cores, memGb, diskGb, tags, extra = {}) => ({
  vmid, type, name, status, cores, mem: memGb * GIB, disk: diskGb * GIB, tags, template: 0, uptimeDays: status === 'running' ? 3 + (vmid % 17) : 0, ...extra,
});
const guests = [
  G(100, 'lxc', 'web-server', 'running', 2, 2, 20, 'web;hpc-owner-admin', { ip: '192.168.1.50', os: 'ubuntu', load: 0.06 }),
  G(101, 'qemu', 'win11-desktop', 'running', 4, 8, 80, 'windows;hpc-owner-admin;hpc-vm', { ip: '192.168.1.51', os: 'win11', load: 0.22 }),
  G(102, 'qemu', 'kali-lab', 'running', 2, 4, 40, 'security;hpc-owner-admin;hpc-vm', { ip: '192.168.1.52', os: 'l26', load: 0.04 }),
  G(103, 'lxc', 'nextcloud', 'running', 2, 4, 100, 'files;hpc-owner-admin', { ip: '192.168.1.53', os: 'debian', load: 0.1 }),
  G(104, 'qemu', 'home-assistant', 'running', 2, 2, 32, 'home;hpc-owner-admin;hpc-vm', { ip: '192.168.1.54', os: 'l26', load: 0.03 }),
  G(105, 'qemu', 'build-agent', 'stopped', 4, 8, 60, 'ci;hpc-owner-admin;hpc-vm', { os: 'l26' }),
  G(106, 'lxc', 'database', 'running', 2, 8, 50, 'db;hpc-owner-admin', { ip: '192.168.1.56', os: 'debian', load: 0.15 }),
  G(9000, 'qemu', 'tpl-ubuntu-2604', 'stopped', 2, 2, 10, 'hpc-template;hpc-os-ubuntu-2604', { template: 1, os: 'l26' }),
  G(9001, 'qemu', 'tpl-win11-pro', 'stopped', 4, 6, 64, 'hpc-template;hpc-os-win11-pro', { template: 1, os: 'win11' }),
];
const byId = (id) => guests.find((g) => g.vmid === Number(id));

const resources = () => [
  { id: `node/${NODE}`, type: 'node', node: NODE, status: 'online', cpu: 0.12, maxcpu: 16, mem: 27 * GIB, maxmem: 64 * GIB, uptime: 12 * DAY },
  ...guests.map((g) => ({
    id: `${g.type}/${g.vmid}`, type: g.type, vmid: g.vmid, name: g.name, node: NODE, status: g.status, template: g.template, tags: g.tags,
    cpu: g.status === 'running' ? (g.load || 0.05) : 0, maxcpu: g.cores, mem: g.status === 'running' ? Math.round(g.mem * (0.35 + (g.vmid % 5) / 12)) : 0, maxmem: g.mem,
    disk: g.status === 'running' ? Math.round(g.disk * 0.3) : 0, maxdisk: g.disk, uptime: g.uptimeDays * DAY, netin: 123456789, netout: 23456789,
  })),
  { id: 'storage/pve1/local', type: 'storage', storage: 'local', node: NODE, status: 'available', disk: 41 * GIB, maxdisk: 100 * GIB },
  { id: 'storage/pve1/local-lvm', type: 'storage', storage: 'local-lvm', node: NODE, status: 'available', disk: 212 * GIB, maxdisk: 500 * GIB },
  { id: 'storage/pve1/backup-usb', type: 'storage', storage: 'backup-usb', node: NODE, status: 'available', disk: 640 * GIB, maxdisk: 2000 * GIB },
];

const series = (base, amp, n = 70) => Array.from({ length: n }, (_, i) => Math.max(0, base + amp * (Math.sin(i / 5) * 0.6 + (rnd() - 0.5))));
const rrd = (kind, g) => {
  const n = 70;
  const cpu = series(g ? (g.load || 0.05) : 0.12, g ? 0.08 : 0.1, n);
  const net = series(180000, 150000, n);
  return Array.from({ length: n }, (_, i) => {
    const time = NOW - (n - i) * 60;
    if (g) return { time, cpu: cpu[i], mem: g.mem * (0.35 + (g.vmid % 5) / 12), maxmem: g.mem, netin: net[i], netout: net[i] / 3, diskread: net[i] / 2, diskwrite: net[i] / 4, maxcpu: g.cores };
    return { time, cpu: cpu[i], iowait: 0.01 + rnd() * 0.02, memused: (24 + rnd() * 4) * GIB, memtotal: 64 * GIB, netin: net[i], netout: net[i] / 2, loadavg: cpu[i] * 6, roottotal: 100 * GIB, rootused: 41 * GIB, swapused: 0, swaptotal: 8 * GIB };
  });
};

const storages = [
  { storage: 'local', type: 'dir', content: 'iso,vztmpl,backup,snippets,import', active: 1, enabled: 1, shared: 0, total: 100 * GIB, used: 41 * GIB, avail: 59 * GIB, used_fraction: 0.41 },
  { storage: 'local-lvm', type: 'lvmthin', content: 'images,rootdir', active: 1, enabled: 1, shared: 0, total: 500 * GIB, used: 212 * GIB, avail: 288 * GIB, used_fraction: 0.424 },
  { storage: 'backup-usb', type: 'dir', content: 'backup', active: 1, enabled: 1, shared: 0, total: 2000 * GIB, used: 640 * GIB, avail: 1360 * GIB, used_fraction: 0.32 },
];
const storageCfg = { local: { path: '/var/lib/vz', type: 'dir', content: 'iso,vztmpl,backup,snippets,import' }, 'local-lvm': { type: 'lvmthin', content: 'images,rootdir' }, 'backup-usb': { path: '/mnt/backup-usb', type: 'dir', content: 'backup' } };

const content = (storage, kind) => {
  if (kind === 'iso') return storage === 'local' ? [
    { volid: 'local:iso/ubuntu-24.04.2-live-server-amd64.iso', format: 'iso', size: 3.1 * GIB, ctime: NOW - 40 * DAY, content: 'iso' },
    { volid: 'local:iso/Win11_25H2_English_x64.iso', format: 'iso', size: 7.9 * GIB, ctime: NOW - 20 * DAY, content: 'iso' },
    { volid: 'local:iso/virtio-win.iso', format: 'iso', size: 0.84 * GIB, ctime: NOW - 60 * DAY, content: 'iso' },
  ] : [];
  if (kind === 'backup' || !kind) {
    if (storage !== 'backup-usb') return [];
    const mk = (vmid, type, ageDays, protectedFlag = 0) => ({ volid: `backup-usb:backup/vzdump-${type}-${vmid}-2026_12_${String(10 - Math.floor(ageDays)).padStart(2, '0')}-02_00_01.vma.zst`, vmid, format: 'vma.zst', size: (2 + (vmid % 7)) * GIB, ctime: NOW - ageDays * DAY, content: 'backup', protected: protectedFlag });
    return [mk(100, 'lxc', 1), mk(100, 'lxc', 2), mk(101, 'qemu', 1, 1), mk(101, 'qemu', 8), mk(103, 'lxc', 1), mk(103, 'lxc', 2), mk(106, 'lxc', 12), mk(102, 'qemu', 30)];
  }
  return [];
};

const tasks = [
  ['vzdump', '', 'OK', 3600 * 9], ['qmstart', '101', 'OK', 3600 * 30], ['vzdump', '', 'OK', 3600 * 33], ['qmsnapshot', '101', 'OK', 3600 * 50], ['qmclone', '9000', 'OK', 3600 * 70],
  ['vzcreate', '106', 'OK', 3600 * 90], ['download', '', 'OK', 3600 * 95], ['qmstop', '105', 'OK', 3600 * 120], ['aptupdate', '', 'OK', 3600 * 140],
].map(([type, id, status, ago], i) => ({ upid: `UPID:${NODE}:0000${i}A1B:00F${i}:6B0${i}:${type}:${id}:admin@pam:`, node: NODE, pid: 1000 + i, pstart: 1, starttime: NOW - ago, endtime: NOW - ago + 40, type, id, user: 'admin@pam', status }));

const cfgOf = (g) => {
  const common = { tags: g.tags, onboot: 1, digest: 'demo', description: g.vmid === 101 ? 'Daily-driver Windows desktop.\nRDP only from the home network.' : '' };
  if (g.type === 'lxc') return { ...common, hostname: g.name, cores: g.cores, memory: g.mem / MIB(), swap: 512, ostype: g.os, unprivileged: 1, rootfs: `local-lvm:vm-${g.vmid}-disk-0,size=${g.disk / GIB}G`, net0: `name=eth0,bridge=vmbr0,hwaddr=BC:24:11:00:00:${String(g.vmid % 100).padStart(2, '0')},ip=dhcp,type=veth`, arch: 'amd64' };
  return { ...common, name: g.name, cores: g.cores, sockets: 1, memory: g.mem / MIB(), cpu: 'host', ostype: g.os, machine: 'q35', bios: g.os === 'win11' ? 'ovmf' : 'seabios', scsihw: 'virtio-scsi-single', scsi0: `local-lvm:vm-${g.vmid}-disk-0,discard=on,iothread=1,size=${g.disk / GIB}G`, boot: 'order=scsi0', agent: 'enabled=1', net0: `virtio=BC:24:11:AA:BB:${String(g.vmid % 100).padStart(2, '0')},bridge=vmbr0`, ...(g.vmid === 102 ? { scsi2: 'local-lvm:vm-102-disk-1,discard=on,iothread=1,size=100G' } : {}) };
};
function MIB() { return 1024 * 1024; }

const current = (g) => ({ status: g.status, name: g.name, vmid: g.vmid, uptime: g.uptimeDays * DAY, cpu: g.status === 'running' ? (g.load || 0.05) : 0, cpus: g.cores, mem: g.status === 'running' ? Math.round(g.mem * (0.35 + (g.vmid % 5) / 12)) : 0, maxmem: g.mem, disk: Math.round(g.disk * 0.3), maxdisk: g.disk, netin: 8123456789, netout: 1234567890, ...(g.type === 'qemu' ? { qmpstatus: g.status === 'running' ? 'running' : 'stopped', cpus: g.cores } : {}), tags: g.tags });

function handle(method, p, q) {
  let m;
  if (p === '/cluster/resources') return q.type === 'vm' ? resources().filter((r) => r.type === 'qemu' || r.type === 'lxc') : resources();
  if (p === '/cluster/nextid') return '107';
  if (p === '/cluster/tasks') return tasks;
  if (p === '/cluster/backup') return method === 'GET' ? [{ id: 'backup-demo01', type: 'vzdump', schedule: 'daily', starttime: '02:00', storage: 'backup-usb', vmid: '100,101,103', mode: 'snapshot', compress: 'zstd', enabled: 1, 'prune-backups': 'keep-last=3,keep-weekly=4' }] : null;
  if (p === '/nodes') return [{ node: NODE, status: 'online', cpu: 0.12, maxcpu: 16, mem: 27 * GIB, maxmem: 64 * GIB, uptime: 12 * DAY }];
  if ((m = p.match(/^\/nodes\/[^/]+(\/.*)?$/)) && (m[1] === undefined)) return { node: NODE };
  const sub = (p.match(/^\/nodes\/[^/]+(\/.*)$/) || [])[1];
  if (sub === '/status') return method === 'GET' ? { cpu: 0.12, wait: 0.01, uptime: 12 * DAY, loadavg: ['0.41', '0.38', '0.36'], memory: { used: 27 * GIB, total: 64 * GIB, free: 37 * GIB }, swap: { used: 0, total: 8 * GIB, free: 8 * GIB }, rootfs: { used: 41 * GIB, total: 100 * GIB, avail: 59 * GIB }, kversion: 'Linux 6.17.2-1-pve #1 SMP PREEMPT_DYNAMIC', pveversion: 'pve-manager/9.1.4/demo', cpuinfo: { model: 'AMD Ryzen 7 5700G with Radeon Graphics', cpus: 16, cores: 8, sockets: 1, mhz: '3800' } } : null;
  if (sub === '/rrddata') return rrd('node');
  if (sub === '/storage') return storages.filter((s) => !q.content || s.content.split(',').includes(q.content));
  if ((m = sub && sub.match(/^\/storage\/([^/]+)\/content$/))) return content(m[1], q.content);
  if (sub === '/tasks') return tasks;
  if ((m = sub && sub.match(/^\/tasks\/([^/]+)\/status$/))) return { status: 'stopped', exitstatus: 'OK' };
  if ((m = sub && sub.match(/^\/tasks\/([^/]+)\/log$/))) return [{ n: 1, t: 'INFO: starting task (demo)' }, { n: 2, t: 'INFO: Finished' }, { n: 3, t: 'TASK OK' }];
  if (sub === '/network') return [
    { iface: 'nic0', type: 'eth', active: 1, method: 'manual' },
    { iface: 'nic1', type: 'eth', active: 1, method: 'manual' },
    { iface: 'vmbr0', type: 'bridge', active: 1, method: 'static', cidr: '192.168.1.10/24', gateway: '192.168.1.1', bridge_ports: 'nic0', autostart: 1, comments: 'LAN' },
    { iface: 'vmbr1', type: 'bridge', active: 1, method: 'manual', bridge_ports: 'nic1', autostart: 1, comments: 'Second uplink' },
  ];
  if (sub === '/dns') return { dns1: '192.168.1.1', search: 'lan' };
  if (sub === '/disks/list') return [
    { devpath: '/dev/nvme0n1', model: 'Demo NVMe 1TB', serial: 'DEMO0001', size: 1000204886016, type: 'nvme', health: 'PASSED', wearout: 94, used: 'LVM' },
    { devpath: '/dev/sda', model: 'Demo USB HDD 2TB', serial: 'DEMO0002', size: 2000398934016, type: 'hdd', health: 'PASSED', wearout: 'N/A', used: 'ext4' },
  ];
  if (sub === '/apt/update') return method === 'GET' ? [{ Package: 'pve-manager', OldVersion: '9.1.2', Version: '9.1.4', Title: 'Proxmox VE Manager' }, { Package: 'proxmox-kernel-6.17', OldVersion: '6.17.1-1', Version: '6.17.2-1', Title: 'Proxmox Kernel' }, { Package: 'libssl3', OldVersion: '3.5.1-1', Version: '3.5.2-1', Title: 'Secure Sockets Layer toolkit' }] : null;
  if (sub === '/services') return ['pveproxy', 'pvedaemon', 'pvestatd', 'pve-cluster', 'corosync', 'chrony', 'sshd', 'cron'].map((s) => ({ service: s, name: s, state: s === 'corosync' ? 'dead' : 'running', desc: `${s} service`, 'active-state': 'active' }));
  if (sub === '/aplinfo') return [];
  if ((m = sub && sub.match(/^\/(qemu|lxc)$/))) return guests.filter((g) => g.type === m[1]).map((g) => ({ vmid: g.vmid, name: g.name, status: g.status, tags: g.tags, cpus: g.cores, maxmem: g.mem, maxdisk: g.disk, template: g.template }));
  if ((m = sub && sub.match(/^\/(qemu|lxc)\/(\d+)(\/.*)?$/))) {
    const g = byId(m[2]);
    if (!g) return null;
    const r = m[3] || '';
    if (r === '/status/current') return current(g);
    if (r === '/config') return method === 'GET' ? cfgOf(g) : null;
    if (r === '/pending') return [];
    if (r === '/rrddata') return rrd('guest', g);
    if (r === '/snapshot') return method === 'GET' ? [{ name: 'before-update', description: 'Before the December update', snaptime: NOW - 6 * DAY, parent: undefined }, { name: 'auto-20261209-0200', description: 'Automatic snapshot (Hora Pusa Cloud)', snaptime: NOW - DAY, parent: 'before-update' }, { name: 'current', description: 'You are here!', parent: 'auto-20261209-0200' }] : 'UPID:pve1:demo';
    if (r === '/agent/network-get-interfaces') return g.ip ? { result: [{ name: 'lo', 'ip-addresses': [{ 'ip-address': '127.0.0.1', 'ip-address-type': 'ipv4' }] }, { name: 'eth0', 'hardware-address': 'bc:24:11:aa:bb:01', 'ip-addresses': [{ 'ip-address': g.ip, 'ip-address-type': 'ipv4', prefix: 24 }] }] } : null;
    if (r === '/interfaces') return g.ip ? [{ name: 'eth0', hwaddr: 'bc:24:11:00:00:01', inet: `${g.ip}/24` }] : [];
    if (method !== 'GET') return 'UPID:pve1:00000000:00000000:00000000:demo:' + g.vmid + ':admin@pam:';
    return [];
  }
  if (p === '/access/users') return [{ userid: 'root@pam', enable: 1, comment: 'Demo superuser' }, { userid: 'alice@pve', enable: 1, firstname: 'Alice', lastname: 'Demo', email: 'alice@example.com' }];
  if (p === '/access/roles') return [{ roleid: 'Administrator', privs: 'Sys.Audit,VM.Allocate' }, { roleid: 'PVEVMUser', privs: 'VM.Console,VM.PowerMgmt' }];
  if (p === '/access/groups') return [];
  if (p === '/access/acl') return [{ path: '/', roleid: 'Administrator', type: 'user', ugid: 'root@pam', propagate: 1 }];
  if (p.startsWith('/storage/')) return storageCfg[p.split('/')[2]] || {};
  if (p === '/storage') return storages;
  return method === 'GET' ? [] : null;
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'demo-pve-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'), '-days', '2', '-subj', '/CN=demo-pve'], { stdio: 'ignore' });
https.createServer({ key: readFileSync(path.join(dir, 'k.pem')), cert: readFileSync(path.join(dir, 'c.pem')) }, (req, res) => {
  const u = new URL(req.url, 'https://x');
  const p = u.pathname.replace(/^\/api2\/json/, '');
  let data = null;
  try { data = handle(req.method, p, Object.fromEntries(u.searchParams)); } catch (e) { console.error(e); }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ data }));
}).listen(PORT, '127.0.0.1', () => console.log(`Demo Proxmox API (fake data) on https://127.0.0.1:${PORT}`));
