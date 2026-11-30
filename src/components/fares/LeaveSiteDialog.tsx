import { useEffect, useRef } from 'react';
import { isSafeBookingUrl, type BookingLink } from '../../../shared/fares.ts';
import { money } from './fareUtils';

/** Confirms the user is leaving FLYAWAY, then opens the provider's URL exactly as supplied. */
export function LeaveSiteDialog({ link, onClose }: { link: BookingLink | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (link && !d.open) d.showModal(); if (!link && d.open) d.close(); }, [link]);
  if (!link) return <dialog ref={ref} />;
  const safe = isSafeBookingUrl(link.url);
  let host = ''; try { host = new URL(link.url).hostname; } catch { /* invalid */ }
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose} aria-labelledby="leave-title"
      className="w-[min(92vw,28rem)] rounded-2xl border border-white/[0.1] bg-night-900 p-0 text-haze-100 shadow-2xl backdrop:bg-navy-950/60 backdrop:backdrop-blur-sm">
      <div className="p-6">
        <p className="eyebrow">Leaving FLYAWAY</p>
        <h2 id="leave-title" className="mt-2 text-lg font-extrabold text-white">Continue to {link.provider}</h2>
        <p className="mt-2 text-sm text-haze-300">You'll complete your booking on <span className="font-mono font-semibold text-white">{host || 'the provider site'}</span>. FLYAWAY doesn't sell tickets or take payment.</p>
        <ul className="mt-4 space-y-1.5 text-xs text-haze-400">
          {link.price && <li>• Quoted price: <span className="font-semibold text-white">{money(link.price)}</span>{link.price.status === 'unverified' ? ' (unverified)' : ''}. The final price is confirmed by the provider and may change.</li>}
          <li>• Check passenger names, baggage, fare rules and refund conditions before paying.</li>
        </ul>
        {!safe && <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">This link failed FLYAWAY's safety check and can't be opened.</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="btn-ghost !py-2.5">Stay on FLYAWAY</button>
          {safe && <a href={link.url} target="_blank" rel="noopener noreferrer nofollow" onClick={onClose} className="btn-primary !py-2.5">Continue to booking ↗</a>}
        </div>
      </div>
    </dialog>
  );
}
