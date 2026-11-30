// FLYAWAY — centralised flight status mapping.
//
// Provider-agnostic: each provider supplies raw status text (and optionally its own code table);
// this module maps it to one of FLYAWAY's categories. Nothing is ever inferred from the clock:
// a flight is never "Departed" because its scheduled time has passed, nor "Delayed" because an
// estimate differs from the schedule. Only an explicit provider status produces a category.
//
// OAG note: OAG Flight Info returns a free-text `statusDetails[].state` when the subscription
// includes Status content. The exact vocabulary has not been verified against a live response,
// so matching is deliberately tolerant and anything unrecognised becomes UNKNOWN (with the raw
// value preserved for display/audit).

export type FlightStatusCode =
  | 'SCHEDULED' | 'BOARDING' | 'DEPARTED' | 'IN_FLIGHT' | 'LANDED'
  | 'DELAYED' | 'CANCELLED' | 'DIVERTED' | 'UNKNOWN';

export type StatusSource = 'provider' | 'none';

export interface FlightStatus {
  status: FlightStatusCode;
  label: string;
  /** 'provider' = explicit status from the data provider; 'none' = provider sent no status. */
  source: StatusSource;
  provider: string | null;
  /** Provider's own text, preserved verbatim. */
  raw: string | null;
  /** Provider timestamp for this status, if supplied. Never filled with the fetch time. */
  updatedAt: string | null;
}

export const STATUS_LABELS: Record<FlightStatusCode, string> = {
  SCHEDULED: 'Scheduled', BOARDING: 'Boarding', DEPARTED: 'Departed', IN_FLIGHT: 'In flight',
  LANDED: 'Landed', DELAYED: 'Delayed', CANCELLED: 'Cancelled', DIVERTED: 'Diverted', UNKNOWN: 'Unknown',
};

export type StatusTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'muted';
export const STATUS_TONE: Record<FlightStatusCode, StatusTone> = {
  SCHEDULED: 'neutral', BOARDING: 'ok', DEPARTED: 'ok', IN_FLIGHT: 'ok', LANDED: 'ok',
  DELAYED: 'warn', CANCELLED: 'bad', DIVERTED: 'bad', UNKNOWN: 'muted',
};

/** Ordered rules: the first match wins, so specific/negative states come before generic ones. */
const RULES: [RegExp, FlightStatusCode][] = [
  [/cancel|^cx$|^cnl$/i, 'CANCELLED'],
  [/divert|^dv$/i, 'DIVERTED'],
  [/delay|^dl$|late/i, 'DELAYED'],
  [/board|gate ?open|final call/i, 'BOARDING'],
  [/in[\s_-]?(air|flight)|airborne|en[\s_-]?route|active/i, 'IN_FLIGHT'],
  [/landed|arrived|^arr$|^ln$|in[\s_-]?gate|on[\s_-]?blocks?/i, 'LANDED'],
  [/departed|^dep$|off[\s_-]?blocks?|out[\s_-]?gate|taxi|took off|take ?off/i, 'DEPARTED'],
  [/schedul|on[\s_-]?time|^sch$|^ns$|not departed|planned/i, 'SCHEDULED'],
];

export function mapStatus(
  raw: string | null | undefined,
  opts: { provider?: string; updatedAt?: string | null; overrides?: Record<string, FlightStatusCode> } = {},
): FlightStatus {
  const provider = opts.provider ?? null;
  const updatedAt = opts.updatedAt ?? null;
  const text = raw?.trim();
  if (!text) return { status: 'UNKNOWN', label: STATUS_LABELS.UNKNOWN, source: 'none', provider, raw: null, updatedAt };
  const code = opts.overrides?.[text.toLowerCase()] ?? RULES.find(([re]) => re.test(text))?.[1] ?? 'UNKNOWN';
  return { status: code, label: STATUS_LABELS[code], source: 'provider', provider, raw: text, updatedAt };
}
