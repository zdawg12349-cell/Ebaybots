import type { Bot } from './botGen';

const cache = new Map<string, string>();

/** A unique little robot-face avatar for every bot, as an SVG data URL. */
export function botAvatarUrl(bot: Pick<Bot, 'id' | 'avatar'>): string {
  const hit = cache.get(bot.id);
  if (hit) return hit;
  const { hue, head, eyes, antenna, mouth, bg } = bot.avatar;
  const main = `hsl(${hue} 62% 58%)`;
  const dark = `hsl(${hue} 55% 30%)`;
  const light = `hsl(${(hue + 40) % 360} 80% 90%)`;
  const bgFill = [`hsl(${(hue + 180) % 360} 45% 92%)`, `hsl(${(hue + 200) % 360} 30% 22%)`, `hsl(${(hue + 120) % 360} 60% 88%)`, '#f4f1ea'][bg];
  const headShape = [
    `<rect x="18" y="26" width="64" height="54" rx="14" fill="${main}" stroke="${dark}" stroke-width="3"/>`,
    `<circle cx="50" cy="54" r="31" fill="${main}" stroke="${dark}" stroke-width="3"/>`,
    `<path d="M50 22 L80 38 L80 70 L50 86 L20 70 L20 38 Z" fill="${main}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`,
    `<rect x="22" y="24" width="56" height="58" rx="26" fill="${main}" stroke="${dark}" stroke-width="3"/>`,
  ][head];
  const ant = [
    `<line x1="50" y1="26" x2="50" y2="12" stroke="${dark}" stroke-width="3"/><circle cx="50" cy="10" r="5" fill="#ff6a3d" stroke="${dark}" stroke-width="2"/>`,
    `<line x1="36" y1="28" x2="30" y2="14" stroke="${dark}" stroke-width="3"/><line x1="64" y1="28" x2="70" y2="14" stroke="${dark}" stroke-width="3"/><circle cx="30" cy="12" r="4" fill="${light}" stroke="${dark}" stroke-width="2"/><circle cx="70" cy="12" r="4" fill="${light}" stroke="${dark}" stroke-width="2"/>`,
    `<rect x="44" y="14" width="12" height="12" rx="3" fill="${dark}"/>`,
    '',
  ][antenna];
  const ey = [
    `<circle cx="38" cy="50" r="7" fill="${light}" stroke="${dark}" stroke-width="2.5"/><circle cx="62" cy="50" r="7" fill="${light}" stroke="${dark}" stroke-width="2.5"/><circle cx="39" cy="51" r="3" fill="${dark}"/><circle cx="63" cy="51" r="3" fill="${dark}"/>`,
    `<rect x="30" y="44" width="40" height="12" rx="6" fill="${dark}"/><rect x="34" y="47" width="10" height="6" rx="3" fill="#7ff5e6"/><rect x="56" y="47" width="10" height="6" rx="3" fill="#7ff5e6"/>`,
    `<path d="M31 52 Q38 43 45 52" stroke="${dark}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M55 52 Q62 43 69 52" stroke="${dark}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    `<rect x="32" y="44" width="12" height="12" rx="2" fill="${light}" stroke="${dark}" stroke-width="2.5"/><rect x="56" y="44" width="12" height="12" rx="2" fill="${light}" stroke="${dark}" stroke-width="2.5"/><rect x="36" y="48" width="4" height="4" fill="${dark}"/><rect x="60" y="48" width="4" height="4" fill="${dark}"/>`,
    `<circle cx="50" cy="50" r="10" fill="${light}" stroke="${dark}" stroke-width="2.5"/><circle cx="50" cy="50" r="4.5" fill="#ff6a3d"/>`,
  ][eyes];
  const mo = [
    `<path d="M38 66 Q50 75 62 66" stroke="${dark}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    `<rect x="38" y="64" width="24" height="7" rx="2" fill="${dark}"/><line x1="44" y1="64" x2="44" y2="71" stroke="${light}" stroke-width="1.5"/><line x1="50" y1="64" x2="50" y2="71" stroke="${light}" stroke-width="1.5"/><line x1="56" y1="64" x2="56" y2="71" stroke="${light}" stroke-width="1.5"/>`,
    `<line x1="40" y1="68" x2="60" y2="68" stroke="${dark}" stroke-width="3" stroke-linecap="round"/>`,
    `<circle cx="50" cy="68" r="4.5" fill="${dark}"/>`,
    `<path d="M38 66 L44 70 L50 66 L56 70 L62 66" stroke="${dark}" stroke-width="2.5" fill="none" stroke-linejoin="round"/>`,
  ][mouth];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bgFill}"/>${ant}${headShape}<circle cx="22" cy="54" r="5" fill="${dark}"/><circle cx="78" cy="54" r="5" fill="${dark}"/>${ey}${mo}</svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  cache.set(bot.id, url);
  return url;
}
