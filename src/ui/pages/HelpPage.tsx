import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Accessibility,
  Award,
  BadgeCheck,
  Bot,
  ChevronRight,
  CreditCard,
  Gavel,
  HandCoins,
  Info,
  Keyboard,
  LifeBuoy,
  ListTree,
  Lock,
  PackageOpen,
  Receipt,
  RotateCcw,
  ScanFace,
  Search,
  SendHorizontal,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tags,
  ThumbsDown,
  ThumbsUp,
  Truck,
  TriangleAlert,
  Users,
  Wallet,
  X,
  CircleCheck,
  type LucideIcon,
  Megaphone,
} from 'lucide-react';
import { ARTICLES, ARTICLE_BY_ID, GROUPS, POPULAR, searchHelp, tokens, type Block, type HelpArticle } from './help/articles';
import { Breadcrumbs, Disclosure, Kbd, SimNotice } from '../components/ui';
import { useTitle } from '../hooks';
import { cx, money, timeLeft } from '../format';
import { useGame, simNow } from '../../store/game';
import { STATUS_LABEL } from '../../shipping/shipping';
import { caseStatusLabel } from '../../returns/labels';
import { sellingLimits } from '../../economy/economy';
import { mySellerLevel } from '../../sim/market';

/*
 * Help Center: searchable articles grouped by topic, a popular-questions accordion, and a
 * small offline "BotBay Assistant" that answers from the articles (and, for questions
 * about your own orders, balance, returns or limits, from your game state). Nothing here
 * makes a network request.
 */

const ICONS: Record<string, LucideIcon> = {
  ShoppingBag,
  Gavel,
  HandCoins,
  CreditCard,
  Tags,
  Truck,
  PackageOpen,
  RotateCcw,
  ShieldCheck,
  BadgeCheck,
  ShieldAlert,
  Store,
  Receipt,
  Award,
  Wallet,
  Lock,
  ScanFace,
  Bot,
  Users,
  Keyboard,
  Accessibility,
  Megaphone,
};

const GROUP_ICON: Record<string, LucideIcon> = {
  Buying: ShoppingBag,
  Delivery: Truck,
  Protection: ShieldCheck,
  Selling: Store,
  Account: Wallet,
  About: Bot,
};

function ArticleIcon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const I = ICONS[name] ?? Info;
  return <I size={size} className={className} aria-hidden />;
}

/* ───────────────────────── inline markup ───────────────────────── */

/** Renders **bold**, `code` and [links](/path) inside help strings. */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*.+?\*\*|`.+?`|\[.+?\]\(.+?\))/g);
  return (
    <>
      {parts.map((s, i) => {
        if (s.startsWith('**') && s.endsWith('**'))
          return (
            <strong key={i} className="font-semibold text-fg">
              {s.slice(2, -2)}
            </strong>
          );
        if (s.startsWith('`') && s.endsWith('`'))
          return (
            <code key={i} className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]">
              {s.slice(1, -1)}
            </code>
          );
        const m = /^\[(.+?)\]\((.+?)\)$/.exec(s);
        if (m)
          return (
            <Link key={i} to={m[2]} className="link">
              {m[1]}
            </Link>
          );
        return <Fragment key={i}>{s}</Fragment>;
      })}
    </>
  );
}

/** Highlights words of the query inside plain text (search excerpts). */
function Highlight({ text, q }: { text: string; q: string }) {
  const words = tokens(q)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length > 1);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`\\b(${words.map((w) => (w.length >= 3 ? `${w}[a-z]*` : w)).join('|')})`, 'gi');
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(
      <mark key={m.index} className="rounded-sm bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-400/30">
        {m[0]}
      </mark>,
    );
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

const NOTE_STYLE = {
  info: { cls: 'border-bb-teal/30 bg-bb-teal-50 dark:bg-bb-teal/10', Icon: Info, icls: 'text-bb-teal' },
  warn: { cls: 'border-amber-300/60 bg-amber-50 dark:border-amber-400/30 dark:bg-amber-400/10', Icon: TriangleAlert, icls: 'text-amber-600 dark:text-amber-400' },
  good: { cls: 'border-bb-green/30 bg-green-50 dark:bg-bb-green/10', Icon: CircleCheck, icls: 'text-bb-green' },
};

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-fg-2">
      {blocks.map((b, i) => {
        if ('p' in b)
          return (
            <p key={i}>
              <Inline text={b.p} />
            </p>
          );
        if ('ul' in b)
          return (
            <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-fg-3">
              {b.ul.map((x, j) => (
                <li key={j}>
                  <Inline text={x} />
                </li>
              ))}
            </ul>
          );
        if ('ol' in b)
          return (
            <ol key={i} className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-fg-3">
              {b.ol.map((x, j) => (
                <li key={j}>
                  <Inline text={x} />
                </li>
              ))}
            </ol>
          );
        if ('note' in b) {
          const st = NOTE_STYLE[b.tone ?? 'info'];
          return (
            <div key={i} className={cx('flex gap-2.5 rounded-xl border p-3 text-sm', st.cls)} role="note">
              <st.Icon size={17} className={cx('mt-0.5 shrink-0', st.icls)} aria-hidden />
              <p className="text-fg">
                <Inline text={b.note} />
              </p>
            </div>
          );
        }
        if ('keys' in b)
          return (
            <dl key={i} className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {b.keys.map(([k, d]) => (
                <div key={k + d} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-sm">
                  <dt className="text-fg-2">{d}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {k.split(' / ').map((x) => (
                      <Kbd key={x}>{x}</Kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          );
        return (
          <div key={i} className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              {b.table.caption && <caption className="sr-only">{b.table.caption}</caption>}
              <thead className="bg-surface-2 text-xs tracking-wide text-fg-3 uppercase">
                <tr>
                  {b.table.head.map((h, j) => (
                    <th key={j} scope="col" className="px-3 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.table.rows.map((r, j) => (
                  <tr key={j} className="border-t border-line align-top">
                    {r.map((c, k) =>
                      k === 0 ? (
                        <th key={k} scope="row" className="px-3 py-2 font-semibold whitespace-nowrap text-fg">
                          <Inline text={c} />
                        </th>
                      ) : (
                        <td key={k} className="px-3 py-2 text-fg-2">
                          <Inline text={c} />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/* ───────────────────────── search ───────────────────────── */

function SearchBox({ value, onChange, onSubmit, big, autoFocus }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; big?: boolean; autoFocus?: boolean }) {
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
      className="relative"
    >
      <label htmlFor={big ? 'help-q' : 'help-q-mini'} className="sr-only">
        Search help articles
      </label>
      <Search size={big ? 20 : 16} className={cx('pointer-events-none absolute top-1/2 -translate-y-1/2 text-fg-3', big ? 'left-4' : 'left-3')} aria-hidden />
      <input
        id={big ? 'help-q' : 'help-q-mini'}
        type="search"
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={big ? 'Search help, e.g. “returns”' : 'Search help'}
        className={cx('input w-full', big ? 'h-14 rounded-2xl pr-12 pl-12 text-base shadow-sm' : 'h-10 pl-9')}
        autoComplete="off"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className={cx('absolute top-1/2 -translate-y-1/2 rounded-full p-1 text-fg-3 hover:bg-surface-2 hover:text-fg', big ? 'right-4' : 'right-2')}
          aria-label="Clear search"
        >
          <X size={16} />
        </button>
      )}
    </form>
  );
}

function SearchResults({ q }: { q: string }) {
  const hits = useMemo(() => searchHelp(q, 8), [q]);
  return (
    <section aria-label="Search results" className="card p-2 sm:p-3">
      <p className="px-2 pt-1 pb-2 text-sm text-fg-3" role="status">
        {hits.length ? `${hits.length} article${hits.length === 1 ? '' : 's'} match “${q}”` : `No articles match “${q}”. Try different words, or ask the assistant below.`}
      </p>
      <ul className="divide-y divide-line">
        {hits.map((h) => (
          <li key={h.article.id}>
            <Link to={`/help/${h.article.id}`} className="flex gap-3 rounded-xl p-3 hover:bg-surface-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15">
                <ArticleIcon name={h.article.icon} />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold text-fg">
                  <Highlight text={h.article.title} q={q} />
                </span>
                {h.section && <span className="block text-xs font-medium text-fg-3">{h.section}</span>}
                <span className="mt-0.5 block text-sm text-fg-2">
                  <Highlight text={h.excerpt ?? h.article.summary} q={q} />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ───────────────────────── assistant ───────────────────────── */

interface ChatMsg {
  id: number;
  from: 'me' | 'bot';
  text: string;
  links?: { to: string; label: string }[];
}

const has = (q: string, re: RegExp) => re.test(q.toLowerCase());

/** Answers about the player's own game state, when the question is clearly about it. */
function personalAnswer(q: string): Omit<ChatMsg, 'id' | 'from'> | null {
  const s = useGame.getState();
  const now = simNow();
  const mine = has(q, /\b(my|mine|i|i'm|im|me)\b/);
  if (has(q, /^(hi|hello|hey|yo|howdy|good (morning|afternoon|evening))\b/) && q.split(/\s+/).length <= 4)
    return { text: `Hi ${s.profile.username}! Ask me anything about buying, selling, shipping, returns or your account. I can also check on your orders and your balance.` };
  if (has(q, /^(thanks|thank you|thx|ty|cheers)\b/)) return { text: 'You’re welcome! Happy flipping. 🤖' };
  if (has(q, /\b(human|real person|agent|representative|live (chat|support)|talk to someone)\b/))
    return {
      text: 'Everyone on BotBay is a bot, me included, so there’s no human to hand you over to. Most answers are in the Help Center, though, and I’m happy to look things up.',
      links: [{ to: '/help/bots', label: 'Meet the bots' }],
    };
  if (mine && has(q, /\b(order|orders|package|packages|parcel|delivery|deliver|arrive|arriving|shipping|shipped|track|tracking|where)\b/) && !has(q, /\b(sell|sold|buyer)\b/)) {
    const moving = s.purchases.filter((p) => !['delivered', 'auth_failed', 'cancelled', 'lost'].includes(p.status)).slice(0, 3);
    const waiting = s.purchases.filter((p) => p.status === 'delivered' && !p.unboxed).slice(0, 3);
    if (!moving.length && !waiting.length)
      return { text: 'You don’t have any packages on the way right now. Buy something and you can follow it here.', links: [{ to: '/my/purchases', label: 'Your purchases' }] };
    const lines = [
      ...moving.map((p) =>
        p.pickup
          ? `**${p.title}**: local pickup from ${p.pickup.place}, ${p.status === 'ready_for_pickup' ? `ready now, collect it within ${timeLeft(Math.max(0, p.pickup.by - now))}` : 'being got ready'}.`
          : `**${p.title}**: ${STATUS_LABEL[p.status]}, arriving in about ${timeLeft(Math.max(0, p.timeline.delivered - now))}.`,
      ),
      ...waiting.map((p) => `**${p.title}** has been delivered and is waiting to be unboxed.`),
    ];
    return {
      text: lines.join('\n'),
      links: [
        ...moving.map((p) => ({ to: `/order/${p.id}`, label: `Track ${p.title.length > 28 ? p.title.slice(0, 26) + '…' : p.title}` })),
        ...waiting.map((p) => ({ to: `/unbox/${p.id}`, label: 'Unbox it now' })),
      ].slice(0, 4),
    };
  }
  if ((mine || has(q, /how much/)) && has(q, /\b(balance|money|wallet|botbucks|funds|cash|net worth)\b/))
    return {
      text: `Your balance is **${money(s.wallet)}** and you have **${money(s.botbucks)}** in BotBucks.`,
      links: [
        { to: '/my/wallet', label: 'Wallet & BotBucks' },
        { to: '/my/stats', label: 'Stats' },
      ],
    };
  if (mine && has(q, /\b(return|returns|refund|case|cases|claim|dispute)\b/) && !has(q, /\bhow\b/)) {
    const open = s.cases.filter((c) => !c.status.startsWith('closed')).slice(0, 3);
    if (!open.length)
      return {
        text: 'You have no open returns or cases. To start one, open the order and choose **Return it**.',
        links: [
          { to: '/my/returns', label: 'Returns & cases' },
          { to: '/help/returns', label: 'How returns work' },
        ],
      };
    return {
      text: open
        .map((c) => {
          const title = c.role === 'buyer' ? s.purchases.find((p) => p.id === c.purchaseId)?.title : s.sales.find((x) => x.id === c.saleId)?.title;
          return `**${title ?? 'Case ' + c.id}**: ${caseStatusLabel(c)}.`;
        })
        .join('\n'),
      links: open.map((c) => ({ to: `/case/${c.id}`, label: `Open case ${c.id.replace(/^c/, '#')}` })),
    };
  }
  if (mine && has(q, /\b(limit|limits|level|top rated)\b/)) {
    const lim = sellingLimits();
    const lvl = { new: 'New seller', below: 'Below standard', above: 'Above standard', top: 'Top Rated' }[mySellerLevel()];
    const active = s.listings.filter((l) => l.status === 'active').length;
    return {
      text: `Your seller level is **${lvl}**. You can have ${lim.items} listings worth up to ${money(lim.amount, { cents: false })} active at once, and you have ${active} active now.`,
      links: [
        { to: '/sh/performance', label: 'Seller performance' },
        { to: '/help/seller-levels', label: 'About seller levels' },
      ],
    };
  }
  return null;
}

function answer(q: string): Omit<ChatMsg, 'id' | 'from'> {
  const personal = personalAnswer(q);
  if (personal) return personal;
  const hits = searchHelp(q, 3);
  if (!hits.length || hits[0].score < 4)
    return { text: 'I couldn’t find anything about that. Try asking another way, for example “how do returns work” or “what card do I use”, or browse the topics on this page.' };
  const [top, ...rest] = hits;
  // lead with the article's one-line answer, then the most relevant passage
  const lines = [`**${top.article.title}**: ${top.article.summary}`];
  if (top.excerpt && top.section && top.section !== top.article.sections[0]?.h) lines.push(`**${top.section}:** ${top.excerpt}`);
  else if (top.excerpt && top.section) lines.push(top.excerpt);
  return {
    text: lines.join('\n'),
    links: [
      { to: `/help/${top.article.id}`, label: `Read: ${top.article.title}` },
      ...rest.filter((h) => h.score > top.score * 0.45).map((h) => ({ to: `/help/${h.article.id}`, label: h.article.title })),
    ],
  };
}

const STARTERS = ['Where is my order?', 'What card do I use?', 'How do returns work?', 'How much are fees?', 'How do I spot a scam?', 'What’s my balance?'];

function Assistant() {
  const username = useGame((s) => s.profile.username);
  const reduced = useGame((s) => s.settings.reducedMotion);
  const [msgs, setMsgs] = useState<ChatMsg[]>(() => [
    { id: 0, from: 'bot', text: `Hi ${username}, I’m the BotBay Assistant. Ask me anything. I answer from the Help Center, and I can check on your orders, balance, returns and selling limits.` },
  ]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [msgs, typing, reduced]);

  const ask = (raw: string) => {
    const q = raw.trim().slice(0, 300);
    if (!q || typing) return;
    setMsgs((m) => [...m, { id: nextId.current++, from: 'me', text: q }]);
    setText('');
    setTyping(true);
    timer.current = setTimeout(
      () => {
        setMsgs((m) => [...m, { id: nextId.current++, from: 'bot', ...answer(q) }]);
        setTyping(false);
      },
      reduced ? 150 : 450 + Math.random() * 450,
    );
  };

  return (
    <section className="card flex flex-col overflow-hidden" aria-labelledby="assist-h">
      <div className="flex items-center gap-3 border-b border-line p-4">
        <span className="relative grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-bb-teal-600 to-bb-violet-600 text-white">
          <Bot size={20} aria-hidden />
          <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-surface bg-bb-green-600" aria-hidden />
        </span>
        <div>
          <h2 id="assist-h" className="font-bold">
            BotBay Assistant
          </h2>
          <p className="text-xs text-fg-3">Answers instantly · runs on your device, nothing is sent anywhere</p>
        </div>
      </div>
      <div ref={logRef} role="log" aria-live="polite" aria-label="Conversation with the BotBay Assistant" className="h-80 space-y-3 overflow-y-auto bg-surface-2/50 p-4">
        {msgs.map((m) => (
          <div key={m.id} className={cx('flex', m.from === 'me' ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm', m.from === 'me' ? 'rounded-br-md bg-bb-teal-600 text-white' : 'rounded-bl-md border border-line bg-surface text-fg-2')}>
              <span className="sr-only">{m.from === 'me' ? 'You: ' : 'Assistant: '}</span>
              {m.text.split('\n').map((line, i) => (
                <p key={i} className={i ? 'mt-1.5' : undefined}>
                  {m.from === 'me' ? line : <Inline text={line} />}
                </p>
              ))}
              {m.links && m.links.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.links.map((l) => (
                    <Link
                      key={l.to + l.label}
                      to={l.to}
                      className="inline-flex items-center gap-1 rounded-full border border-bb-teal/40 bg-bb-teal-50 px-2.5 py-1 text-xs font-semibold text-bb-teal-700 hover:bg-bb-teal/15 dark:bg-bb-teal/10 dark:text-bb-teal-100"
                    >
                      {l.label} <ChevronRight size={12} aria-hidden />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {typing && (
          <div className="flex justify-start" role="status" aria-label="The assistant is typing">
            <div className="flex gap-1 rounded-2xl rounded-bl-md border border-line bg-surface px-3.5 py-3">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-fg-3" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="space-y-2 border-t border-line p-3">
        <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
          {STARTERS.map((s) => (
            <button key={s} type="button" className="chip shrink-0 text-xs" onClick={() => ask(s)} disabled={typing}>
              {s}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <label htmlFor="assist-in" className="sr-only">
            Ask the assistant a question
          </label>
          <input id="assist-in" className="input flex-1" placeholder="Type your question…" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} autoComplete="off" />
          <button type="submit" className="btn-primary" disabled={!text.trim() || typing} aria-label="Send question">
            <SendHorizontal size={16} />
          </button>
        </form>
      </div>
    </section>
  );
}

/* ───────────────────────── home ───────────────────────── */

function HelpHome() {
  useTitle('Help Center');
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const setQ = (v: string) => setParams(v ? { q: v } : {}, { replace: true });
  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-bb-teal-600 via-teal-600 to-bb-violet-600 px-5 py-10 text-white sm:px-10 sm:py-14">
        <LifeBuoy size={180} className="pointer-events-none absolute -top-8 -right-8 text-white/10" aria-hidden />
        <div className="relative mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">How can we help?</h1>
          <p className="mt-2 text-white/85">Answers about buying, selling, shipping, returns and how the BotBay simulation works.</p>
          <div className="mt-6 text-fg">
            <SearchBox value={q} onChange={setQ} big />
          </div>
        </div>
      </div>

      {q.trim() && <SearchResults q={q.trim()} />}

      <section aria-labelledby="topics-h">
        <h2 id="topics-h" className="section-title mb-3">
          Browse by topic
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {GROUPS.map((g) => {
            const GI = GROUP_ICON[g.id];
            const list = ARTICLES.filter((a) => a.group === g.id);
            return (
              <div key={g.id} className="card p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15">
                    <GI size={20} aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-bold">{g.label}</h3>
                    <p className="text-xs text-fg-3">{g.blurb}</p>
                  </div>
                </div>
                <ul className="mt-3 space-y-0.5">
                  {list.map((a) => (
                    <li key={a.id}>
                      <Link to={`/help/${a.id}`} className="group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm text-fg-2 hover:bg-surface-2 hover:text-fg">
                        {a.title}
                        <ChevronRight size={14} className="shrink-0 text-fg-3 transition group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section aria-labelledby="faq-h" className="card p-5">
          <h2 id="faq-h" className="section-title mb-1">
            Popular questions
          </h2>
          {POPULAR.map((f) => (
            <Disclosure key={f.q} title={f.q}>
              <p className="text-sm text-fg-2">{f.a}</p>
              <Link to={`/help/${f.id}`} className="link mt-1.5 inline-flex items-center gap-1 text-sm">
                Read the full article <ChevronRight size={13} aria-hidden />
              </Link>
            </Disclosure>
          ))}
        </section>
        <Assistant />
      </div>

      <div className="flex flex-col items-center gap-2 pb-2 text-center">
        <Link to="/auth-center" className="link inline-flex items-center gap-1.5 text-sm">
          <BadgeCheck size={15} aria-hidden /> Visit the Authentication Center
        </Link>
        <SimNotice />
      </div>
    </div>
  );
}

/* ───────────────────────── article ───────────────────────── */

const slug = (h: string) =>
  h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function Sidebar({ current }: { current: string }) {
  return (
    <nav aria-label="Help topics" className="space-y-4">
      {GROUPS.map((g) => (
        <div key={g.id}>
          <div className="px-2 text-xs font-bold tracking-wide text-fg-3 uppercase">{g.label}</div>
          <ul className="mt-1 space-y-0.5">
            {ARTICLES.filter((a) => a.group === g.id).map((a) => (
              <li key={a.id}>
                <Link
                  to={`/help/${a.id}`}
                  aria-current={a.id === current ? 'page' : undefined}
                  className={cx(
                    'block rounded-lg px-2 py-1.5 text-sm',
                    a.id === current ? 'bg-bb-teal-50 font-semibold text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal-100' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  {a.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Helpful({ id }: { id: string }) {
  const [vote, setVote] = useState<'up' | 'down' | null>(null);
  useEffect(() => setVote(null), [id]);
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-surface-2 p-4" aria-live="polite">
      {vote ? (
        <p className="text-sm font-medium text-fg">
          {vote === 'up' ? 'Thanks for letting us know! 🤖' : 'Sorry about that. Try the assistant on the Help Center home page, or search with different words.'}
        </p>
      ) : (
        <>
          <span className="text-sm font-semibold">Was this article helpful?</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setVote('up')}>
              <ThumbsUp size={14} /> Yes
            </button>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setVote('down')}>
              <ThumbsDown size={14} /> No
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function ArticleView({ a }: { a: HelpArticle }) {
  useTitle(`${a.title} · Help`);
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const group = GROUPS.find((g) => g.id === a.group)!;
  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0 });
  }, [a.id]);
  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Breadcrumbs items={[{ label: 'Help Center', to: '/help' }, { label: group.label }, { label: a.title }]} />
        <div className="w-full sm:w-72">
          <SearchBox value={q} onChange={setQ} onSubmit={() => q.trim() && nav(`/help?q=${encodeURIComponent(q.trim())}`)} />
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <Sidebar current={a.id} />
          </div>
        </aside>
        <article className="min-w-0 space-y-6" aria-labelledby="art-h">
          <header className="space-y-3">
            <div className="flex items-start gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15">
                <ArticleIcon name={a.icon} size={24} />
              </span>
              <h1 id="art-h" className="pt-1.5 text-2xl font-black tracking-tight sm:text-3xl">
                {a.title}
              </h1>
            </div>
            <p className="text-lg text-fg-2">{a.summary}</p>
            {a.sections.length >= 3 && (
              <nav aria-label="On this page" className="rounded-2xl border border-line p-4">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold tracking-wide text-fg-3 uppercase">
                  <ListTree size={13} aria-hidden /> On this page
                </div>
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {a.sections.map((s) => (
                    <li key={s.h}>
                      <a
                        href={`#${slug(s.h)}`}
                        className="link text-sm"
                        onClick={(e) => (
                          e.preventDefault(),
                          document.getElementById(slug(s.h))?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                          history.replaceState(null, '', `#${slug(s.h)}`)
                        )}
                      >
                        {s.h}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </header>
          {a.sections.map((s) => (
            <section key={s.h} aria-labelledby={slug(s.h)} className="scroll-mt-24 space-y-3">
              <h2 id={slug(s.h)} className="scroll-mt-24 text-xl font-bold">
                {s.h}
              </h2>
              <Blocks blocks={s.blocks} />
            </section>
          ))}
          <Helpful id={a.id} />
          {a.related.length > 0 && (
            <section aria-labelledby="rel-h">
              <h2 id="rel-h" className="mb-3 text-lg font-bold">
                Related articles
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {a.related
                  .map((id) => ARTICLE_BY_ID[id])
                  .filter(Boolean)
                  .map((r) => (
                    <Link key={r.id} to={`/help/${r.id}`} className="card flex gap-3 p-4 transition hover:border-bb-teal/50 hover:shadow-md">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-bb-teal">
                        <ArticleIcon name={r.icon} />
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold">{r.title}</span>
                        <span className="line-clamp-2 block text-sm text-fg-3">{r.summary}</span>
                      </span>
                    </Link>
                  ))}
              </div>
            </section>
          )}
          <details className="rounded-2xl border border-line lg:hidden">
            <summary className="cursor-pointer list-none p-4 font-semibold">
              <span className="flex items-center justify-between">
                All help topics <ChevronRight size={16} aria-hidden />
              </span>
            </summary>
            <div className="border-t border-line p-3">
              <Sidebar current={a.id} />
            </div>
          </details>
          <SimNotice />
        </article>
      </div>
    </div>
  );
}

function NotFoundArticle({ topic }: { topic: string }) {
  useTitle('Help Center');
  const hits = searchHelp(topic.replace(/[-_]/g, ' '), 4);
  return (
    <div className="mx-auto max-w-xl space-y-5 py-10 text-center">
      <LifeBuoy size={40} className="mx-auto text-fg-3" aria-hidden />
      <h1 className="text-2xl font-black">We couldn’t find that help article</h1>
      <p className="text-fg-2">It may have moved. {hits.length ? 'These might be what you’re after:' : 'Try the Help Center home page.'}</p>
      {hits.length > 0 && (
        <ul className="card divide-y divide-line text-left">
          {hits.map((h) => (
            <li key={h.article.id}>
              <Link to={`/help/${h.article.id}`} className="flex items-center gap-3 p-3 hover:bg-surface-2">
                <ArticleIcon name={h.article.icon} className="text-bb-teal" /> <span className="font-semibold">{h.article.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link to="/help" className="btn-primary">
        Go to the Help Center
      </Link>
    </div>
  );
}

export default function HelpPage() {
  const { topic } = useParams();
  if (!topic) return <HelpHome />;
  const a = ARTICLE_BY_ID[topic];
  return a ? <ArticleView key={a.id} a={a} /> : <NotFoundArticle topic={topic} />;
}
