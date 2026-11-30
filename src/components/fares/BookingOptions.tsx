import { useState } from 'react';
import type { BookingLink, BookingLinksResponse } from '../../../shared/fares.ts';
import { LeaveSiteDialog } from './LeaveSiteDialog';
import { money } from './fareUtils';

export function PriceStatusBadge({ status }: { status: 'verified' | 'unverified' | null | undefined }) {
  if (!status) return null;
  return status === 'verified'
    ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200" title="Price verified by the provider at search time">Verified price</span>
    : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 ring-1 ring-amber-200" title="Price not yet verified by the provider; it may change">Unverified price</span>;
}

export function BookingOptions({ data }: { data: BookingLinksResponse }) {
  const [leaving, setLeaving] = useState<BookingLink | null>(null);
  if (!data.links.length) return <p className="text-sm text-haze-400">No booking options are currently available for this fare. Try another itinerary or search again.</p>;
  const groups = [...new Set(data.links.map((l) => l.group))];
  return (
    <div>
      {data.groups > 1 && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">This trip is sold as {data.groups} separate bookings. Choose one option from each group.</p>}
      {groups.map((g, gi) => (
        <div key={g} className={gi ? 'mt-4' : ''}>
          {groups.length > 1 && <p className="text-[11px] font-semibold uppercase tracking-wider text-haze-500">Booking {gi + 1}</p>}
          <ul className="divide-y divide-white/[0.08]">
            {data.links.filter((l) => l.group === g).map((l, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="min-w-0 text-sm">
                  <span className="font-semibold text-white">{l.provider}</span>
                  {(l.fareName || l.providerType) && <span className="block text-xs text-haze-400">{[l.fareName, l.providerType].filter(Boolean).join(' · ')}</span>}
                </span>
                <span className="flex items-center gap-3">
                  {l.price && <span className="text-right"><span className="block font-mono text-sm font-semibold text-white">{money(l.price)}</span><PriceStatusBadge status={l.price.status} /></span>}
                  <button onClick={() => setLeaving(l)} className="btn-primary !px-4 !py-2 text-xs">CONTINUE TO BOOKING</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="mt-3 text-[11px] text-haze-500">Prices are provider quotes at {new Date(data.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} and may change before checkout.</p>
      <LeaveSiteDialog link={leaving} onClose={() => setLeaving(null)} />
    </div>
  );
}
