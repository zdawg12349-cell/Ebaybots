import { cx } from '../format';

/** BotBay wordmark: a friendly robot head + two-tone name. Original branding. */
export function Logo({ className, size = 30 }: { className?: string; size?: number }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 select-none', className)} role="img" aria-label="BotBay">
      <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden>
        <rect width="64" height="64" rx="16" fill="#0e9a87" />
        <line x1="32" y1="9" x2="32" y2="17" stroke="#13203b" strokeWidth="3" />
        <circle cx="32" cy="8" r="4" fill="#ff6b35" />
        <rect x="12" y="17" width="40" height="34" rx="10" fill="#fff" />
        <circle cx="24" cy="32" r="5" fill="#13203b" />
        <circle cx="40" cy="32" r="5" fill="#13203b" />
        <path d="M24 42 Q32 47 40 42" stroke="#13203b" strokeWidth="3" fill="none" strokeLinecap="round" />
      </svg>
      <span className="text-[1.6rem] leading-none font-black tracking-tight" style={{ fontSize: size * 0.88 }}>
        <span className="text-bb-ink dark:text-white">bot</span>
        <span className="text-bb-teal">bay</span>
      </span>
    </span>
  );
}
