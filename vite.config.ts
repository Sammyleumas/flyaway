/// <reference types="vitest" />
import { existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Dev/preview only: serve the same modules Vercel deploys from api/**.ts (file-system routing, incl. [param]
 * segments), so local runs exercise exactly the production handlers. Server env stays server-side.
 */
function localApi(): Plugin {
  const root = join(process.cwd(), 'api');
  const files: string[] = [];
  const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(join(d, e.name)); else if (e.name.endsWith('.ts')) files.push(join(d, e.name)); } };
  if (existsSync(root)) walk(root);
  const table = files.map((f) => {
    const route = '/api/' + relative(root, f).replace(/\\/g, '/').replace(/\.ts$/, '');
    const re = new RegExp('^' + route.replace(/\[[^/]+\]/g, '[^/]+') + '$');
    return { re, f, dynamic: route.includes('[') };
  }).sort((a, b) => Number(a.dynamic) - Number(b.dynamic));
  type Srv = { middlewares: { use: (fn: (req: import('http').IncomingMessage, res: import('http').ServerResponse, next: () => void) => void) => unknown } };
  // Must return void: a returned function would be treated by Vite as a post-middleware hook.
  const mount = (server: Srv): void => {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split('?')[0] ?? '';
      const hit = table.find((t) => t.re.test(path));
      if (!hit) return next();
      let mod: Record<string, (r: Request) => Promise<Response>>;
      try { mod = await import(/* @vite-ignore */ hit.f); }
      catch (e) { console.error('[flyaway-local-api] failed to load', hit.f, e); res.statusCode = 500; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: 'API module failed to load (see server log)', code: 'upstream_error' })); return; }
      const fn = mod[req.method ?? 'GET'];
      if (!fn) { res.statusCode = 405; res.end(); return; }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      if (!headers.has('x-forwarded-for')) headers.set('x-forwarded-for', req.socket.remoteAddress ?? 'local');
      const response = await fn(new Request(`http://localhost${req.url}`, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  };
  return { name: 'flyaway-local-api', configureServer: mount, configurePreviewServer: mount };
}

const SERVER_ENV = ['OAG_API_KEY', 'RATE_LIMIT_PER_MINUTE', 'OAG_CACHE_TTL_SECONDS', 'OAG_TIMEOUT_MS', 'OAG_STATUS_CACHE_SECONDS', 'TRACKING_PROVIDER', 'OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET',
  'TRACKING_CACHE_SECONDS', 'TRACKING_TIMEOUT_MS', 'TRACKING_RATE_LIMIT_PER_MINUTE', 'IGNAV_API_KEY', 'FARES_CACHE_SECONDS', 'FARES_TIMEOUT_MS', 'FARES_RATE_LIMIT_PER_MINUTE',
  'CRON_SECRET', 'ADMIN_API_TOKEN', 'ADMIN_ALLOW_PRODUCTION', 'MAINTENANCE_MODE', 'MAINTENANCE_MESSAGE', 'DEFAULT_CURRENCY', 'TELEMETRY_BUFFER_SIZE'];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of SERVER_ENV) if (env[k] && !process.env[k]) process.env[k] = env[k];
  return {
    plugins: [react(), localApi()],
    test: { include: ['src/**/*.test.ts', 'shared/**/*.test.ts', 'server/**/*.test.ts'] },
  };
});
