/* Promise-based tweens driven by the render loop. `fast` mode resolves everything at once (skip). */

export type Ease = (k: number) => number;

export const ease = {
  linear: (k: number) => k,
  inOut: (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
  out: (k: number) => 1 - (1 - k) ** 3,
  in: (k: number) => k * k * k,
  outBack: (k: number) => {
    const c1 = 1.4;
    const c3 = c1 + 1;
    return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
  },
  outBounce: (k: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (k < 1 / d1) return n1 * k * k;
    if (k < 2 / d1) return n1 * (k -= 1.5 / d1) * k + 0.75;
    if (k < 2.5 / d1) return n1 * (k -= 2.25 / d1) * k + 0.9375;
    return n1 * (k -= 2.625 / d1) * k + 0.984375;
  },
};

interface Item {
  t: number;
  dur: number;
  fn: (k: number) => void;
  ease: Ease;
  resolve: () => void;
}

export class Animator {
  /** resolve every tween immediately (skipping) */
  fast = false;
  /** duration multiplier (reduced motion shortens everything) */
  speed = 1;
  private items: Item[] = [];

  tween(dur: number, fn: (k: number) => void, e: Ease = ease.inOut): Promise<void> {
    if (this.fast || dur <= 0) {
      fn(1);
      return Promise.resolve();
    }
    fn(e(0));
    return new Promise((resolve) => this.items.push({ t: 0, dur: dur * this.speed, fn, ease: e, resolve }));
  }

  wait(dur: number): Promise<void> {
    return this.tween(dur, () => {});
  }

  update(dt: number): void {
    if (!this.items.length) return;
    const done: Item[] = [];
    for (const it of this.items) {
      it.t += dt;
      const k = Math.min(1, it.t / it.dur);
      it.fn(it.ease(k));
      if (k >= 1) done.push(it);
    }
    if (done.length) {
      this.items = this.items.filter((x) => !done.includes(x));
      for (const d of done) d.resolve();
    }
  }

  /** Finish every running tween now. */
  flush(): void {
    const all = this.items;
    this.items = [];
    for (const it of all) {
      it.fn(1);
      it.resolve();
    }
  }

  get running(): number {
    return this.items.length;
  }
}
