/// <reference types="vitest" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Dev/preview only: serve the same handlers Vercel runs from api/*.ts, so `npm run dev`
 * works without the Vercel CLI. Server env (OAG_API_KEY) is read from .env.local and stays server-side.
 */
function localApi(): Plugin {
  const routes: Record<string, string> = { '/api/flights/search': 'searchHandler', '/api/flights': 'searchHandler', '/api/flights/details': 'detailHandler', '/api/flights/status': 'statusHandler', '/api/flight': 'detailHandler',
    '/api/tracking/aircraft': 'aircraftHandler', '/api/tracking/flight': 'flightHandler', '/api/tracking/track': 'trackHandler',
    '/api/fares/search': 'fareSearchHandler', '/api/fares/booking-links': 'bookingLinksHandler',
    '/api/fares/one-way': 'oneWayHandler', '/api/fares/round-trip': 'roundTripHandler', '/api/fares/price-details': 'priceDetailsHandler', '/api/airports': 'airportsHandler' };
  type Srv = { middlewares: { use: (fn: (req: import('http').IncomingMessage, res: import('http').ServerResponse, next: () => void) => void) => unknown } };
  // Must return void: a returned function would be treated by Vite as a post-middleware hook.
  const mount = (server: Srv): void => {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split('?')[0] ?? '';
      const name = routes[path] ?? (/^\/api\/tracking\/aircraft\/[^/]+$/.test(path) ? 'aircraftByIdHandler' : undefined);
      if (!name) return next();
      const handlers = { ...(await import('./server/handlers.ts')), ...(await import('./server/tracking/handlers.ts')), ...(await import('./server/fares/handlers.ts')) };
      const response: Response = await (handlers as unknown as Record<string, (r: Request) => Promise<Response>>)[name](
        new Request(`http://localhost${req.url}`, { method: req.method, headers: req.headers as Record<string, string> }),
      );
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await response.text());
    });
  };
  return { name: 'flyaway-local-api', configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of ['OAG_API_KEY', 'RATE_LIMIT_PER_MINUTE', 'OAG_CACHE_TTL_SECONDS', 'OAG_TIMEOUT_MS', 'OAG_STATUS_CACHE_SECONDS', 'TRACKING_PROVIDER', 'OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET', 'TRACKING_CACHE_SECONDS', 'TRACKING_TIMEOUT_MS', 'TRACKING_RATE_LIMIT_PER_MINUTE', 'IGNAV_API_KEY', 'FARES_CACHE_SECONDS', 'FARES_TIMEOUT_MS', 'FARES_RATE_LIMIT_PER_MINUTE']) if (env[k] && !process.env[k]) process.env[k] = env[k];
  return {
    plugins: [react(), localApi()],
    test: { include: ['src/**/*.test.ts', 'shared/**/*.test.ts', 'server/**/*.test.ts'] },
  };
});
