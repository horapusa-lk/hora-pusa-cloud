// Shared by server (enforcement) and client (checkbox UI, menu filtering).
export const PERMS = [
  { key: 'dashboard.view', group: 'Overview', label: 'See the dashboard, graphs and server IP' },
  { key: 'guests.view', group: 'VMs & containers', label: 'See VMs and containers (list, details, IPs)' },
  { key: 'guests.power', group: 'VMs & containers', label: 'Start / shutdown / reboot / stop' },
  { key: 'guests.console', group: 'VMs & containers', label: 'Open the console' },
  { key: 'guests.create', group: 'VMs & containers', label: 'Create VMs and containers' },
  { key: 'guests.edit', group: 'VMs & containers', label: 'Edit hardware, snapshots, clone, mount ISO' },
  { key: 'guests.delete', group: 'VMs & containers', label: 'Delete VMs, containers and snapshots' },
  { key: 'storage.view', group: 'Storage', label: 'See storage and ISO lists' },
  { key: 'storage.manage', group: 'Storage', label: 'Download ISOs / delete files' },
  { key: 'backups.manage', group: 'Backups', label: 'See, create, restore and schedule backups' },
  { key: 'network.view', group: 'Network', label: 'See network and speed limits' },
  { key: 'node.view', group: 'Host', label: 'See host details, disks, services, updates' },
  { key: 'node.manage', group: 'Host', label: 'Restart services, reboot or shut down the host' },
  { key: 'tasks.view', group: 'Logs', label: 'See tasks and system logs' },
  { key: 'access.manage', group: 'Proxmox users', label: 'Manage Proxmox users and permissions' },
  { key: 'ilo.view', group: 'iLO hardware', label: 'See iLO status, health, sensors and logs' },
  { key: 'ilo.power', group: 'iLO hardware', label: 'Power on / off / reset the physical server' },
  { key: 'ilo.manage', group: 'iLO hardware', label: 'UID light, clear iLO log, virtual media' },
] as const;
export type Perm = (typeof PERMS)[number]['key'];
export const ALL_PERMS: string[] = PERMS.map((p) => p.key);

export const PRESETS: Record<string, { label: string; perms: string[] }> = {
  viewer: { label: 'Read-only', perms: ['dashboard.view', 'guests.view', 'storage.view', 'network.view', 'node.view', 'tasks.view', 'ilo.view'] },
  operator: { label: 'Operator', perms: ['dashboard.view', 'guests.view', 'guests.power', 'guests.console', 'storage.view', 'network.view', 'node.view', 'tasks.view', 'ilo.view'] },
  builder: { label: 'VM builder', perms: ['dashboard.view', 'guests.view', 'guests.power', 'guests.console', 'guests.create', 'guests.edit', 'storage.view', 'storage.manage', 'network.view', 'tasks.view'] },
  all: { label: 'Everything (except admin management)', perms: ALL_PERMS },
};

/** Which permission(s) unlock a menu page. */
export const PAGE_PERMS: Record<string, string[]> = {
  '/': ['dashboard.view'], '/guests': ['guests.view'], '/create': ['guests.create'], '/storage': ['storage.view', 'storage.manage'], '/backups': ['backups.manage'],
  '/network': ['network.view'], '/node': ['node.view'], '/tasks': ['tasks.view'], '/access': ['access.manage'], '/ilo': ['ilo.view'], '/settings': ['dashboard.view', 'node.view', 'ilo.view'],
};
