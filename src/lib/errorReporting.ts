// Sends sanitised frontend error reports to /api/telemetry (max 5 per page load; no personal data, no query strings).
let sent = 0;
export function reportError(message: string, component = 'app') {
  if (sent >= 5 || typeof window === 'undefined') return;
  sent++;
  try {
    const body = JSON.stringify({ message: message.slice(0, 300), component: component.slice(0, 80), path: location.pathname.slice(0, 120) });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/telemetry', new Blob([body], { type: 'application/json' }));
    else void fetch('/api/telemetry', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
  } catch { /* never throw from the reporter */ }
}
export function installGlobalErrorReporting() {
  window.addEventListener('error', (e) => reportError(`${e.message}`, 'window'));
  window.addEventListener('unhandledrejection', (e) => reportError(`Unhandled rejection: ${String((e.reason as Error)?.message ?? e.reason)}`, 'promise'));
}
