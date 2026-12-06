import { getBot, type Bot } from '../../bots/botGen';
import { botAvatarUrl } from '../../bots/avatar';
import { useGame } from '../../store/game';
import { ME } from '../../sim/auction';
import { cx } from '../format';

export function BotAvatar({ bot, size = 40, className }: { bot: Bot | undefined; size?: number; className?: string }) {
  if (!bot) return <span className={cx('inline-block rounded-full bg-surface-3', className)} style={{ width: size, height: size }} />;
  return <img src={botAvatarUrl(bot)} alt="" width={size} height={size} className={cx('shrink-0 rounded-full', className)} style={{ width: size, height: size }} />;
}

export function MyAvatar({ size = 40, className }: { size?: number; className?: string }) {
  const p = useGame((s) => s.profile);
  return (
    <span
      className={cx('inline-grid shrink-0 place-items-center rounded-full font-bold text-white', className)}
      style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${p.avatarHue} 70% 45%), hsl(${(p.avatarHue + 50) % 360} 70% 55%))`, fontSize: size * 0.42 }}
      aria-hidden
    >
      {(p.displayName || p.username).slice(0, 1).toUpperCase()}
    </span>
  );
}

export function UserAvatar({ id, size = 40, className }: { id: string; size?: number; className?: string }) {
  if (id === ME) return <MyAvatar size={size} className={className} />;
  if (id === 'botbay')
    return (
      <span className={cx('inline-grid shrink-0 place-items-center rounded-full bg-bb-teal-600 text-white', className)} style={{ width: size, height: size }} aria-hidden>
        <svg viewBox="0 0 64 64" width={size * 0.7} height={size * 0.7}>
          <rect x="12" y="17" width="40" height="34" rx="10" fill="#fff" />
          <circle cx="24" cy="32" r="5" fill="#13203b" />
          <circle cx="40" cy="32" r="5" fill="#13203b" />
          <path d="M24 42 Q32 47 40 42" stroke="#13203b" strokeWidth="3" fill="none" strokeLinecap="round" />
        </svg>
      </span>
    );
  return <BotAvatar bot={getBot(id)} size={size} className={className} />;
}

export function userHandle(id: string): string {
  if (id === ME) return useGame.getState().profile.username;
  if (id === 'botbay') return 'BotBay Customer Support';
  return getBot(id)?.handle ?? id;
}
