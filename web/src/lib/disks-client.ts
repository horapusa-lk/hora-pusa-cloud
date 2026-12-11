/** Next free disk slot (scsi1, scsi2…; slot 0 is normally the system disk) or mount point (mp0, mp1…). Browser-safe copy of the server helper. */
export function freeDiskKey(cfg: Record<string, unknown>, bus: string): string {
  for (let i = bus === 'mp' ? 0 : 1; i < 31; i++) if (!(`${bus}${i}` in cfg)) return `${bus}${i}`;
  throw new Error('This guest already has the maximum number of disks');
}
