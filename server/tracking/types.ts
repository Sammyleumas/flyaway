import type { AircraftPosition, BBox, ProviderInfo, TrackPoint } from '../../shared/tracking.ts';

export interface ProviderPage { aircraft: AircraftPosition[]; providerTime: string | null; discarded: number }

/** Implement this to add another tracking provider without touching the frontend. */
export interface TrackingProvider {
  info: ProviderInfo;
  /** Hosts this provider may contact. Enforced by safeFetch. */
  allowedHosts: string[];
  inBounds(b: BBox, fetchImpl?: typeof fetch): Promise<ProviderPage>;
  byIcao24(hex: string[], fetchImpl?: typeof fetch): Promise<ProviderPage>;
  /** Callsign lookup. Providers without a callsign filter may scan a global snapshot. */
  byCallsign(callsigns: string[], fetchImpl?: typeof fetch): Promise<ProviderPage>;
  track?(icao24: string, fetchImpl?: typeof fetch): Promise<TrackPoint[]>;
}

export type ProviderErrorCode = 'unauthorized' | 'rate_limited' | 'timeout' | 'upstream_unavailable' | 'upstream_error' | 'invalid_response' | 'not_found' | 'not_configured';
// Explicit fields (no TS parameter properties) so the module also runs under Node's type-stripping loader.
export class ProviderError extends Error {
  code: ProviderErrorCode; retryAfter?: string; upstreamStatus?: number;
  constructor(code: ProviderErrorCode, retryAfter?: string, upstreamStatus?: number) {
    super(code); this.code = code; this.retryAfter = retryAfter; this.upstreamStatus = upstreamStatus;
  }
}
