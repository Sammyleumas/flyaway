import { useEffect } from 'react';
import { browserPollerDeps, createPoller } from '../lib/poller';
import { runAlertChecks, runReminders } from '../lib/monitor';
import { migrateV1 } from '../lib/userData';

/**
 * While FLYAWAY is open and visible: deliver due reminders every minute and run due price-alert checks
 * (each alert at most once per the user's interval). Pauses when the tab is hidden; stops when closed.
 */
export function useBackgroundMonitor() {
  useEffect(() => {
    migrateV1();
    const p = createPoller(async () => { runReminders(); await runAlertChecks(); }, 60_000, browserPollerDeps());
    const t = window.setTimeout(() => p.start(), 3000); // don't compete with the first page load
    return () => { window.clearTimeout(t); p.stop(); };
  }, []);
}
