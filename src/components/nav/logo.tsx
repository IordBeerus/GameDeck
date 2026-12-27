export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="gdg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#66c0f4" />
          <stop offset="1" stopColor="#1a44c2" />
        </linearGradient>
      </defs>
      <rect x="6" y="3" width="20" height="26" rx="3" fill="#1b2838" stroke="url(#gdg)" strokeWidth="2" transform="rotate(-10 16 16)" />
      <rect x="6" y="3" width="20" height="26" rx="3" fill="url(#gdg)" opacity=".9" />
      <path d="M13 10.5v11l9-5.5z" fill="#fff" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark />
      <span className="font-[family-name:var(--font-display)] text-[19px] font-bold tracking-[0.06em] text-white">
        GAME<span className="text-gd-link">DECK</span>
      </span>
    </span>
  );
}
