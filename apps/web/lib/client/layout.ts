/** Sizes of the terminal panels in pixels. 0 means the panel is folded away. */
export type Sizes = { left: number; right: number; dock: number; core: number };
export type Panel = keyof Sizes;
export type Saved = Partial<Sizes>;

export const BAR = 9;
const CHART = { w: 380, h: 220 };
const MIN: Sizes = { left: 200, right: 250, dock: 96, core: 110 };
const MAX = { left: 480, right: 640 };
const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)));

/** What the panels take when nobody has moved them. Short windows give the height to the chart. */
export const defaults = (h: number): Sizes => ({ left: 272, right: 336, dock: clamp(h * 0.3, 120, 244), core: clamp(h * 0.34, 110, 270) });

/** Saved sizes fitted to the current window, so a layout from a large screen still leaves a usable chart on a small one. */
export function fit(saved: Saved, w: number, h: number): Sizes {
  const s = { ...defaults(h), ...saved };
  const left = s.left && clamp(s.left, MIN.left, MAX.left);
  const right = s.right && clamp(s.right, MIN.right, MAX.right);
  const over = Math.max(0, left + right + 2 * BAR + CHART.w - w);
  const right2 = right && Math.max(MIN.right, right - over);
  const left2 = left && Math.max(MIN.left, left - (over - (right - right2)));
  return { left: left2, right: right2, dock: s.dock && clamp(s.dock, MIN.dock, Math.max(MIN.dock, h - CHART.h - BAR)), core: s.core && clamp(s.core, MIN.core, Math.max(MIN.core, h - 160)) };
}

/** The size a panel gets when its border is pulled to `value`. Well under the minimum folds it; the other panels keep theirs. */
export function pull(now: Sizes, panel: Panel, value: number, w: number, h: number): number {
  if (value < MIN[panel] * 0.6) return 0;
  const room = { left: Math.min(MAX.left, w - now.right - 2 * BAR - CHART.w), right: Math.min(MAX.right, w - now.left - 2 * BAR - CHART.w), dock: h - CHART.h - BAR, core: h - 160 }[panel];
  return clamp(value, MIN[panel], Math.max(MIN[panel], room));
}

const KEY = "tradbot-layout-v1";
export function loadLayout(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries((["left", "right", "dock", "core"] as const).filter((k) => Number.isFinite(v?.[k]) && (v[k] as number) >= 0).map((k) => [k, v[k]]));
  } catch {
    return {};
  }
}
export function saveLayout(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Storage is off: the sizes last until the page closes. */
  }
}
