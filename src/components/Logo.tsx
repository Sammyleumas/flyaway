// Official FLYAWAY logo mark (public/flyaway-logo-*.png).
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <img
      src="/flyaway-logo-192.png"
      srcSet="/flyaway-logo-64.png 64w, /flyaway-logo-192.png 192w, /flyaway-logo-512.png 512w"
      sizes="64px"
      alt=""
      aria-hidden
      className={`${className} shrink-0 object-contain`}
      decoding="async"
    />
  );
}
export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="text-[15px] font-extrabold tracking-[0.28em] text-white">FLYAWAY</span>
    </span>
  );
}
