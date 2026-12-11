// Shared (client + server) OS catalog. URLs were checked to resolve; vendors rotate them occasionally,
// so every URL can be overridden in the wizard.
export type CloudOS = { latest?: boolean; id: string; label: string; family: 'linux'; mode: 'cloud'; url: string; file: string; user: string; minDisk: number; ostype: string };
export type WinOS = { fast?: boolean; virtio?: string; id: string; label: string; family: 'windows'; mode: 'windows'; url?: string; file?: string; ostype: string; imageIndex: number; key?: string; minDisk: number; minRam: number; note?: string; local?: boolean };
export type IsoOS = { id: string; label: string; family: 'other'; mode: 'iso'; url?: string; file?: string; ostype: string; minDisk: number };
export type OS = CloudOS | WinOS | IsoOS;

const cloud = (id: string, label: string, url: string, user: string, ostype = 'l26', minDisk = 10): CloudOS => ({ id, label, family: 'linux', mode: 'cloud', url, file: url.split('/').pop()!.replace(/\.img$/, '.qcow2'), user, minDisk, ostype });
const latest = (...a: Parameters<typeof cloud>): CloudOS => ({ ...cloud(...a), latest: true });
const win = (id: string, label: string, o: Partial<WinOS> & { ostype: string }): WinOS => ({ id, label, family: 'windows', mode: 'windows', imageIndex: 1, minDisk: 50, minRam: 4096, ...o });
const fw = (n: number) => `https://go.microsoft.com/fwlink/p/?LinkID=${n}&clcid=0x409&culture=en-us&country=US`;

export type Distro = { id: string; name: string; family: 'linux' | 'windows' | 'other'; icon: string; color: string; blurb: string; versions: OS[] };

export const DISTROS: Distro[] = [
  { id: 'ubuntu', name: 'Ubuntu', family: 'linux', icon: 'ubuntu', color: '#E95420', blurb: 'Most popular server & desktop Linux', versions: [
    latest('ubuntu-2604', '26.04 LTS', 'https://cloud-images.ubuntu.com/resolute/current/resolute-server-cloudimg-amd64.img', 'ubuntu'),
  ] },
  { id: 'debian', name: 'Debian', family: 'linux', icon: 'debian', color: '#A81D33', blurb: 'Rock-solid and minimal', versions: [
    latest('debian-13', '13', 'https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2', 'debian'),
  ] },
  { id: 'rocky', name: 'Rocky Linux', family: 'linux', icon: 'rocky', color: '#10B981', blurb: 'RHEL-compatible, community built', versions: [
    latest('rocky-9', '9 (newest this CPU can run)', 'https://dl.rockylinux.org/pub/rocky/9/images/x86_64/Rocky-9-GenericCloud-Base.latest.x86_64.qcow2', 'rocky'),
  ] },
  { id: 'alma', name: 'AlmaLinux', family: 'linux', icon: 'alma', color: '#2B8FD6', blurb: 'RHEL-compatible, binary compatible', versions: [
    latest('alma-9', '9 (newest this CPU can run)', 'https://repo.almalinux.org/almalinux/9/cloud/x86_64/images/AlmaLinux-9-GenericCloud-latest.x86_64.qcow2', 'almalinux'),
  ] },
  { id: 'fedora', name: 'Fedora', family: 'linux', icon: 'fedora', color: '#51A2DA', blurb: 'Cutting-edge, upstream of RHEL', versions: [
    latest('fedora-43', '43', 'https://download.fedoraproject.org/pub/fedora/linux/releases/43/Cloud/x86_64/images/Fedora-Cloud-Base-Generic-43-1.6.x86_64.qcow2', 'fedora'),
  ] },
  { id: 'centos', name: 'CentOS Stream', family: 'linux', icon: 'centos', color: '#9C5BE0', blurb: 'Rolling preview of the next RHEL', versions: [
    latest('centos-9', 'Stream 9 (newest this CPU can run)', 'https://cloud.centos.org/centos/9-stream/x86_64/images/CentOS-Stream-GenericCloud-9-latest.x86_64.qcow2', 'cloud-user'),
  ] },
  { id: 'kali', name: 'Kali Linux', family: 'linux', icon: 'linux', color: '#367BF0', blurb: 'Security and penetration-testing toolkit', versions: [
    { ...latest('kali-2026-3', '2026.3', 'https://kali.download/cloud-images/kali-2026.3/kali-linux-2026.3-cloud-genericcloud-amd64.tar.xz', 'kali', 'l26', 25), file: 'kali-linux-2026.3-cloud-genericcloud-amd64.raw' },
  ] },
  { id: 'arch', name: 'Arch Linux', family: 'linux', icon: 'arch', color: '#1793D1', blurb: 'Rolling release, build it your way', versions: [
    latest('arch-latest', 'Rolling (latest)', 'https://geo.mirror.pkgbuild.com/images/latest/Arch-Linux-x86_64-cloudimg.qcow2', 'arch'),
  ] },
  { id: 'custom-linux', name: 'Other Linux', family: 'linux', icon: 'linux', color: '#F5B301', blurb: 'Any cloud-init image by URL', versions: [
    cloud('custom-cloud', 'Custom cloud image URL', '', 'user'),
  ] },
  { id: 'win10', name: 'Windows 10', family: 'windows', icon: 'windows', color: '#0078D4', blurb: 'Evaluation or your own ISO', versions: [
    win('win10-ltsc', 'Enterprise LTSC 2021 (evaluation)', { ostype: 'win10', minDisk: 40, url: fw(2195404), fast: true, virtio: 'w10', file: 'win10-ltsc-eval.iso', note: '90-day evaluation, no product key needed.' }),
  ] },
  { id: 'win11', name: 'Windows 11', family: 'windows', icon: 'windows', color: '#2563EB', blurb: 'TPM 2.0 + UEFI added automatically', versions: [
    win('win11-pro', 'Pro', { ostype: 'win11', imageIndex: 6, key: 'VK7JG-NPHTM-C97JM-9MPGT-3V66T', minDisk: 64, url: 'https://www.microsoft.com/software-download/windows11', fast: true, local: true, virtio: 'w11', file: 'win11-pro.iso', note: 'Built from the multi-edition Windows 11 ISO uploaded to the host as win11-pro.iso (image 6 = Pro). Installed with the generic Pro setup key from Microsoft, so it is not activated until you enter your own Pro key.' }),
    win('win11-ent', 'Enterprise (evaluation)', { ostype: 'win11', minDisk: 64, url: fw(2334167), fast: true, virtio: 'w11', file: 'win11-enterprise-eval.iso', note: '90-day evaluation.' }),
  ] },
  { id: 'winserver', name: 'Windows Server', family: 'windows', icon: 'windows', color: '#0EA5E9', blurb: 'Datacenter-class Windows', versions: [
    win('win-2025', '2025 (evaluation)', { ostype: 'win11', imageIndex: 2, url: fw(2293312), fast: true, virtio: '2k25', file: 'winserver2025-eval.iso', note: 'Image index 2 = Standard with Desktop Experience.' }),
    win('win-2022', '2022 (evaluation)', { ostype: 'win11', imageIndex: 2, url: fw(2195280), fast: true, virtio: '2k22', file: 'winserver2022-eval.iso', note: 'Image index 2 = Standard with Desktop Experience.' }),
  ] },
];

export const CATALOG: OS[] = DISTROS.flatMap((d) => d.versions);

/** Smallest machine Windows will be allowed to run on (Windows 11 officially needs 2 cores, 4 GB RAM and 64 GB; the rest are kept to the same floor for usable performance). */
export const winMin = (os: WinOS) => ({ cores: 2, ram: Math.max(os.minRam || 4096, 4096), disk: os.minDisk });
export function winProblems(os: WinOS, v: { cores: number; memory: number; diskGb: number }): string[] {
  const m = winMin(os);
  return [Number(v.cores) < m.cores && `at least ${m.cores} CPU cores`, Number(v.memory) < m.ram && `at least ${m.ram / 1024} GB RAM`, Number(v.diskGb) < m.disk && `at least ${m.disk} GB disk`].filter(Boolean) as string[];
}

export const WIN_TIMEZONES = ['UTC', 'Sri Lanka Standard Time', 'W. Europe Standard Time', 'GMT Standard Time', 'Eastern Standard Time', 'Pacific Standard Time', 'Central Europe Standard Time', 'E. Europe Standard Time'];
