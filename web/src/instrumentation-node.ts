import { startIloWarmer } from './lib/ilocache';
import { startForwardWatcher } from './lib/forwards';
import { scanIps } from './lib/ips';
import { startAlertWatcher } from './lib/alerts';
import { startSnapshotScheduler } from './lib/snapsched';

/** Re-detects guest IP addresses every 5 minutes (they can change with DHCP) and stores them. */
export function startIpWatcher() {
  startIloWarmer();
  startForwardWatcher();
  startAlertWatcher();
  startSnapshotScheduler();
  const tick = () => scanIps().catch(() => {});
  setTimeout(tick, 15_000);
  setInterval(tick, 5 * 60_000);
}
