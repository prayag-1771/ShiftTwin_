/**
 * Draws a layout search while it runs. Nothing here is made up: each figure
 * stands in a layout the engine has just tried, and its number is that layout's
 * score. The search is faster than the eye, so the reel may run a little behind.
 */
import type {
  Layout,
  LiftTask,
  OptimiseResult,
  SearchUpdate,
  TriedLayout,
  Worker,
} from "@/contracts/types";
import { percent } from "./format";
import { loadShare, worst } from "./station";
import { AFTER, AMBER, BEFORE, drawStickman, mix, stickman, type Rgb, type Spot, type Stickman } from "./stickman";

export type Act = "today" | "search" | "best";

/** What the text on screen says at this moment. */
export interface Reading {
  /** How much of today's shift has been replayed, 0 to 1. */
  shift: number;
  /** Today's back load over a whole shift, once the engine has scored it. */
  load: number | null;
  tested: number;
  safe: number;
  layout: Layout | null;
}

interface Item extends TriedLayout {
  tested: number;
  safe: number;
  over: number | null;
}

interface Cell extends Spot {
  /** Seconds into the search when it first appears. */
  from: number;
  start: number;
  cycle: number;
  man: Stickman | null;
  over: number | null;
  color: Rgb;
  kept: boolean;
  today: boolean;
}

const SHIFT = 2.6; // seconds for one replay of today's shift
const SHRINK = 0.7;
const WALL = 7; // seconds that the search takes to watch
const HOLD = 0.7;
const GROW = 0.9;
const KEEP = 0.35; // share of the figures that may stay on a safe layout

const isSafe = (over: number | null) => over !== null && over <= 1;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (u: number) => 1 - (1 - clamp(u)) ** 3;
const between = (a: Spot, b: Spot, u: number): Spot => ({
  x: a.x + (b.x - a.x) * u,
  floor: a.floor + (b.floor - a.floor) * u,
  scale: a.scale + (b.scale - a.scale) * u,
});

/** How close a layout is to the nearer of its two limits, where 1 is the limit.
    Null when the NIOSH equation doesn't cover it, which is never a pass. */
export const overLimit = (liftingIndex: number | null, damage: number) =>
  liftingIndex === null ? null : Math.max(liftingIndex, loadShare(damage));

const tone = (over: number | null): Rgb =>
  over === null ? BEFORE : over <= 1 ? AFTER : mix(AMBER, BEFORE, clamp((over - 1) / 0.8));

/** A finished search as a list of updates, for a copy of the site with no server. */
export function recorded(result: OptimiseResult): SearchUpdate[] {
  const { candidates, layouts_tested } = result;
  const label = result.before.worst_worker;
  let safe = 0;
  return [
    { today: result.before },
    ...candidates.map((c, i) => {
      const over = overLimit(c.lifting_index, c.damage);
      if (isSafe(over)) safe += 1;
      return {
        tested: Math.round(((i + 1) / candidates.length) * layouts_tested),
        under_limits: safe,
        tried: [{ layout: c.layout, worker: label, lifting_index: c.lifting_index, damage: c.damage }],
      };
    }),
    { tested: layouts_tested, under_limits: safe, result },
  ];
}

export interface ReelOptions {
  canvas: HTMLCanvasElement;
  /** Empty boxes in the page that say where to draw. */
  stage: HTMLElement;
  plot: HTMLElement;
  task: LiftTask;
  population: Worker[];
  /** Filled by whoever runs the search. The reel reads along. */
  updates: SearchUpdate[];
  still: boolean;
  onAct: (act: Act) => void;
  onFrame: (reading: Reading) => void;
}

export class SearchReel {
  private act: Act = "today";
  private actAt = 0; // seconds
  private now = 0;
  private request = 0;
  private read = 0; // updates taken in so far
  private items: Item[] = [];
  private shown = 0; // items that the reel has reached
  private dealt = 0; // items that a figure has stood in
  private safeOnes: Item[] = [];
  private doneAt: number | null = null;
  private cells: Cell[] = [];
  private winner: Cell | null = null;
  private today: Stickman;
  private todayOver: number | null = null;
  private best: Stickman | null = null;
  private result: OptimiseResult | null = null;
  private load: number | null = null;
  private size = { w: 0, h: 0 };
  private readonly g: CanvasRenderingContext2D;
  private readonly watcher: ResizeObserver;

  constructor(private readonly o: ReelOptions) {
    this.g = o.canvas.getContext("2d")!;
    this.today = stickman(o.task, o.task.layout, o.population[Math.floor(o.population.length / 2)]);
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(o.canvas);
    this.watcher.observe(o.stage);
    this.resize();
    const tick = (ms: number) => {
      const dt = this.now ? Math.min(0.1, ms / 1000 - this.now) : 0;
      // A hidden tab stops the clock, so the reel picks up where it was.
      this.now = ms / 1000;
      this.step(dt);
      this.request = requestAnimationFrame(tick);
    };
    this.request = requestAnimationFrame(tick);
  }

  dispose() {
    cancelAnimationFrame(this.request);
    this.watcher.disconnect();
  }

  /** Jump to the answer. False when the search is still running. */
  finish(): boolean {
    this.take();
    if (!this.result) return false;
    if (this.act !== "best") {
      this.shown = this.items.length;
      this.enter("best");
    }
    return true;
  }

  private enter(act: Act) {
    this.act = act;
    this.actAt = this.now;
    if (act === "search") this.deal();
    if (act === "best") this.choose();
    this.o.onAct(act);
  }

  private resize() {
    const { canvas } = this.o;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    this.size = { w: canvas.clientWidth, h: canvas.clientHeight };
    canvas.width = this.size.w * sharp;
    canvas.height = this.size.h * sharp;
    this.g.setTransform(sharp, 0, 0, sharp, 0, 0);
    if (this.cells.length && this.act === "search") {
      const { width, height } = this.o.stage.getBoundingClientRect();
      const n = this.cells.length;
      this.place(Math.min(n, Math.max(1, Math.round(Math.sqrt((n * width) / height)) || 1)));
    }
  }

  /** Take in whatever the search has said since the last frame. */
  private take() {
    const { updates, task } = this.o;
    for (; this.read < updates.length; this.read++) {
      const { today, tried = [], tested = 0, under_limits = 0, result } = updates[this.read];
      if (today) {
        const who = worst(today);
        this.today = stickman(task, today.layout, who.worker, who);
        this.load = loadShare(who.shift.damage);
        this.todayOver = overLimit(today.niosh.lifting_index, who.shift.damage);
      }
      const last = this.items.at(-1) ?? { tested: 0, safe: 0 };
      tried.forEach((item, i) => {
        const part = (i + 1) / tried.length;
        this.items.push({
          ...item,
          over: overLimit(item.lifting_index, item.damage),
          tested: Math.round(last.tested + (tested - last.tested) * part),
          safe: Math.round(last.safe + (under_limits - last.safe) * part),
        });
      });
      if (result) {
        const who = worst(result.after);
        this.result = result;
        this.best = stickman(task, result.after.layout, who.worker, who);
      }
    }
  }

  private step(dt: number) {
    this.take();
    const t = this.now - this.actAt;
    if (!this.actAt) this.actAt = this.now;
    else if (this.act === "search") this.advance(dt, t);
    else if (this.act === "today" && t >= SHIFT) {
      // Without animation there is nothing to watch between the two ends.
      if (!this.o.still && this.items.length) this.enter("search");
      if (this.o.still && this.result) this.enter("best");
    }

    const { w, h } = this.size;
    this.g.clearRect(0, 0, w, h);
    const age = this.now - this.actAt;
    if (this.act === "today") this.drawToday(age);
    if (this.act === "search") this.drawSearch(age);
    if (this.act === "best") this.drawBest(age);

    const at = this.items[Math.max(0, Math.floor(this.shown) - 1)];
    const all = this.result && this.shown >= this.items.length;
    this.o.onFrame({
      shift: this.o.still ? 1 : (age % SHIFT) / SHIFT,
      load: this.load,
      tested: all ? this.result!.layouts_tested : (at?.tested ?? 0),
      safe: at?.safe ?? 0,
      layout: at?.layout ?? null,
    });
  }

  // ------------------------------------------------------------ the search

  private advance(dt: number, t: number) {
    // Slow enough to read at first, then faster. It never gets ahead of the engine.
    const expected = Math.max(this.items.length, this.result ? 0 : 700);
    const rate = (expected * 1.7 * Math.max(0.08, t / WALL) ** 0.7) / WALL;
    const before = Math.floor(this.shown);
    this.shown = Math.min(this.items.length, this.shown + rate * dt);
    for (const item of this.items.slice(before, Math.floor(this.shown)))
      if (isSafe(item.over)) this.safeOnes.push(item);

    if (this.result && this.shown >= this.items.length) {
      this.doneAt ??= this.now;
      if (this.now - this.doneAt >= HOLD) this.enter("best");
    }
  }

  private deal() {
    const { stage } = this.o;
    const { width, height } = stage.getBoundingClientRect();
    // As many as fit, and never so many that a laptop has to work for it
    let [w, h] = width < 640 ? [78, 100] : [100, 102];
    while (Math.floor(width / w) * Math.floor(height / h) > 112) [w, h] = [w * 1.05, h * 1.05];
    const cols = Math.max(1, Math.floor(width / w));
    const rows = Math.max(1, Math.floor(height / h));
    this.cells = Array.from({ length: cols * rows }, () => ({
      x: 0, floor: 0, scale: 0, from: 0, start: 0,
      cycle: 0.95 + Math.random() * 0.5,
      man: null, over: null, color: BEFORE, kept: false, today: false,
    }));
    this.place(cols);
  }

  /** Lay the figures out in a grid, with today's layout in the middle of it. */
  private place(cols: number) {
    const box = this.o.stage.getBoundingClientRect();
    const rows = Math.ceil(this.cells.length / cols);
    const [w, h] = [box.width / cols, box.height / rows];
    const scale = Math.min((h - 24) / 1.98, w / 2.1);
    const middle = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    const [mx, my] = [middle % cols, Math.floor(middle / cols)];
    this.cells.forEach((cell, i) => {
      const [c, r] = [i % cols, Math.floor(i / cols)];
      cell.x = box.left + (c + 0.5) * w;
      cell.floor = box.top + (r + 1) * h - 21;
      cell.scale = scale;
      cell.today = i === middle;
      cell.from = 0.35 + Math.hypot(c - mx, (r - my) * 1.3) * 0.13;
    });
  }

  /** The layout a figure moves on to: a safe one if any are waiting. */
  private next(): Item | null {
    const safe = this.safeOnes.shift();
    if (safe) return safe;
    const reached = Math.floor(this.shown);
    this.dealt = Math.max(this.dealt, reached - 40);
    while (this.dealt < reached) {
      const item = this.items[this.dealt++];
      if (!isSafe(item.over)) return item; // the safe ones have their own queue
    }
    return null;
  }

  private stand(cell: Cell, item: Item) {
    const { task, population } = this.o;
    const worker = population.find((w) => w.label === item.worker) ?? population[0];
    cell.man = stickman(task, item.layout, worker);
    cell.over = item.over;
    cell.kept =
      isSafe(item.over) && this.cells.filter((c) => c.kept).length < this.cells.length * KEEP;
  }

  private drawSearch(t: number) {
    for (const cell of this.cells) {
      if (cell.today) continue;
      if (t < cell.from) continue;
      if (!cell.man || (!cell.kept && this.now - cell.start >= cell.cycle)) {
        // Both poses are standing, so a figure walks from one layout into the next.
        const item = this.next();
        if (item) this.stand(cell, item);
        if (!cell.man) continue;
        if (!cell.start) cell.color = tone(cell.over);
        cell.start = this.now;
      }
      this.drawCell(cell, ease((t - cell.from) / 0.35));
    }
    const home = this.cells.find((c) => c.today)!;
    const u = ease(t / SHRINK);
    this.drawMan(this.today, between(this.bigSpot(), home, u), tone(this.todayOver), 1 - u);
    if (u === 1) this.label(home, `Today ${this.said(this.todayOver)}`, "#f2f0eb");
    this.drawPlot(ease((t - 0.3) / 0.6));
  }

  private drawCell(cell: Cell, alpha: number) {
    const goal = tone(cell.over);
    cell.color = mix(cell.color, goal, 0.12);
    const { x, floor, scale } = cell;
    if (cell.kept) {
      this.g.fillStyle = `rgb(61 174 150 / ${0.13 * alpha})`;
      this.g.strokeStyle = `rgb(61 174 150 / ${0.7 * alpha})`;
      this.g.lineWidth = 1.25;
      this.g.beginPath();
      this.g.roundRect(x - scale * 1.02, floor - scale * 1.93, scale * 2.04, scale * 1.93 + 20, 8);
      this.g.fill();
      this.g.stroke();
    }
    if (cell.man)
      drawStickman(this.g, cell.man, this.phase(cell.start, cell.cycle), cell, { color: cell.color, alpha });
    this.g.globalAlpha = alpha;
    this.label(cell, this.said(cell.over), cell.kept ? "#7fd6c2" : "#aea897");
    this.g.globalAlpha = 1;
  }

  /** Anything over the limit says at least 101%, however close it is. */
  private said = (over: number | null) =>
    over === null ? "n/a" : percent(over > 1 ? Math.max(1.01, over) : over);

  private label({ x, floor }: Spot, text: string, color: string, size = 11.5) {
    this.g.font = `500 ${size}px "Inter Variable", system-ui, sans-serif`;
    this.g.textAlign = "center";
    this.g.fillStyle = color;
    this.g.fillText(text, x, floor + size * 1.3);
  }

  /** Every layout so far, left to right as it was tried. Lower is better. */
  private drawPlot(alpha: number) {
    const { left, top, width, height } = this.o.plot.getBoundingClientRect();
    if (width < 40 || alpha <= 0) return;
    const { g } = this;
    const [LOW, HIGH] = [0.35, 4];
    const y = (over: number) =>
      top + height * (1 - Math.log(Math.min(HIGH, Math.max(LOW, over)) / LOW) / Math.log(HIGH / LOW));
    const total = Math.max(this.items.length, this.result ? 0 : 700);
    g.globalAlpha = alpha;
    g.strokeStyle = "#837c6c";
    g.lineWidth = 1;
    g.setLineDash([4, 4]);
    g.beginPath();
    g.moveTo(left, y(1));
    g.lineTo(left + width, y(1));
    g.stroke();
    g.setLineDash([]);
    const reached = Math.floor(this.shown);
    for (let i = 0; i < reached; i++) {
      const { over } = this.items[i];
      const fresh = clamp((i - reached + 14) / 14);
      const r = (isSafe(over) ? 2.6 : 1.7) + 2 * fresh;
      const [red, green, blue] = tone(over);
      g.fillStyle = `rgb(${red | 0} ${green | 0} ${blue | 0} / ${0.6 + 0.4 * fresh})`;
      g.beginPath();
      g.arc(left + (i / total) * width, y(over ?? HIGH), r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------- today, and the answer

  private phase = (start: number, cycle: number) =>
    this.o.still ? 0.3 : Math.min(1, ((this.now - start) % cycle) / cycle);

  private drawMan(man: Stickman, spot: Spot, color: Rgb, detail: number, alpha = 1) {
    const cycle = this.act === "best" ? 2.2 : 0.87;
    drawStickman(this.g, man, this.phase(0, cycle), spot, { color, detail, alpha });
  }

  private bigSpot(): Spot {
    const { left, top, width, height } = this.o.stage.getBoundingClientRect();
    const scale = Math.min((height * 0.78) / 1.9, width / 2.3);
    return { x: left + width / 2, floor: top + height * 0.92, scale };
  }

  private drawToday(t: number) {
    // The colour follows the load as it builds up through the shift.
    const load = this.load === null ? null : this.load * (this.o.still ? 1 : (t % SHIFT) / SHIFT);
    const color = load === null ? AMBER : load <= 1 ? mix(AFTER, AMBER, clamp(load)) : tone(load);
    this.drawMan(this.today, this.bigSpot(), color, 1, ease(t / 0.4));
  }

  /** The figure that becomes the answer: one already standing in a safe layout. */
  private choose() {
    if (!this.cells.length) this.deal();
    const { after, changes } = this.result!;
    if (!changes.length) return;
    const found = this.cells.filter((c) => !c.today && c.man);
    this.winner =
      found.find((c) => c.kept) ?? found[Math.floor(Math.random() * found.length)] ?? this.cells[0];
    this.winner.over = overLimit(after.niosh.lifting_index, worst(after).shift.damage);
  }

  private drawBest(t: number) {
    const { w, h } = this.size;
    const u = this.o.still ? 1 : ease(t / GROW);
    // The misses go first, then the other safe ones.
    for (const cell of this.cells) {
      if (cell.today || cell === this.winner || !cell.man) continue;
      const alpha = 1 - clamp((t - (cell.kept ? 0.35 : 0)) / 0.45);
      if (alpha > 0 && !this.o.still) this.drawCell(cell, alpha);
    }
    const wide = w >= 1024;
    const [room, high] = wide ? [w * 0.56, h * 0.8] : [w, h * 0.38];
    const pair = this.winner ? 2 : 1;
    const scale = Math.min((high * 0.86) / 1.95, room / (pair * 2.05));
    const spot = (n: number): Spot => ({
      x: (room * (n + 0.5)) / pair + (wide ? w * 0.015 : 0),
      floor: wide ? h * 0.5 + scale * 0.95 : high - 12,
      scale,
    });
    const home = this.cells.find((c) => c.today);
    const todayAt = spot(0);
    this.drawMan(this.today, home ? between(home, todayAt, u) : todayAt, tone(this.todayOver), u, pair === 2 ? 1 - 0.25 * u : 1);
    const text = wide ? 16 : 13;
    if (u === 1) this.label(todayAt, "Today", "#f2f0eb", text);
    if (!this.winner) return;
    const bestAt = spot(1);
    this.drawMan(this.best!, between(this.winner, bestAt, u), tone(this.winner.over), u);
    if (u === 1) this.label(bestAt, "Suggested", "#f2f0eb", text);
  }
}
