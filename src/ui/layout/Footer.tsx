import { Link } from 'react-router-dom';
import { Logo } from './Logo';

const COLS: [string, [string, string][]][] = [
  [
    'Buy',
    [
      ['/help/buying', 'How buying works'],
      ['/help/bidding', 'Bidding & auctions'],
      ['/deals', 'Daily Deals'],
      ['/auth-center', 'Authenticity Guarantee'],
      ['/help/guarantee', 'BotBay Money Back Guarantee'],
    ],
  ],
  [
    'Sell',
    [
      ['/sell', 'Start selling'],
      ['/help/selling', 'How selling works'],
      ['/help/fees', 'Fees & promoted listings'],
      ['/sh/research', 'Product research'],
      ['/sh', 'Seller Hub'],
    ],
  ],
  [
    'Stay safe',
    [
      ['/help/safety', 'Spotting scams'],
      ['/help/returns', 'Returns & refunds'],
      ['/help/checkout', 'About the fake checkout'],
      ['/help/privacy', 'Privacy & your data'],
      ['/help/botcheck', 'BotCheck verification'],
    ],
  ],
  [
    'About BotBay',
    [
      ['/help/about', 'What is BotBay?'],
      ['/help/bots', 'Meet the bots'],
      ['/help/shortcuts', 'Keyboard shortcuts'],
      ['/help/accessibility', 'Accessibility'],
      ['/help', 'Help & Contact'],
    ],
  ],
];

export function Footer() {
  return (
    <footer className="mt-16 border-t border-line bg-surface-2">
      <div className="mx-auto max-w-[1400px] px-4 py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Logo size={26} />
            <p className="mt-3 max-w-xs text-sm text-fg-2">A single-player marketplace simulator. Buy, bid, haggle, flip and unbox — every other user is a bot.</p>
          </div>
          {COLS.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <h3 className="mb-3 text-sm font-bold text-fg">{title}</h3>
              <ul className="space-y-2">
                {links.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} className="text-sm text-fg-2 hover:text-fg hover:underline">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 border-t border-line pt-6 text-xs leading-relaxed text-fg-3">
          <p>
            <strong className="text-fg-2">BotBay is a simulation.</strong> All buyers and sellers are bots, all money is fake, and nothing is ever bought, charged or shipped. Your game is saved only
            in this browser (IndexedDB). BotBay is an original project and is not affiliated with any real marketplace. Brands and products shown are fictional. Some stock photos come from Wikimedia
            Commons under their respective free licenses.
          </p>
          <p className="mt-2">© {new Date().getFullYear()} BotBay Simulation · No real transactions · Made for fun and learning.</p>
        </div>
      </div>
    </footer>
  );
}
