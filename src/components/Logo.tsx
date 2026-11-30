export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#0F1D38" />
      <path d="M6 20.5 26 9l-6.5 15-3.2-6.2L6 20.5Z" fill="#2F7BFF" />
      <path d="m16.3 17.8 9.7-8.8-6.5 15z" fill="#3DD6E6" />
    </svg>
  );
}
export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[15px] font-extrabold tracking-[0.28em] text-white">FLYAWAY</span>
    </span>
  );
}
