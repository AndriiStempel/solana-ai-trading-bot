"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { defaults, fit, loadLayout, pull, saveLayout, type Panel, type Saved, type Sizes } from "@/lib/client/layout";
import { useStore } from "./providers";
import { cx } from "./ui";

/** Panel sizes of one container. While a border is dragged only CSS variables change, so nothing re-renders until it is let go. */
export function usePanels(box: RefObject<HTMLElement | null>) {
  const [saved, setSaved] = useState<Saved>(loadLayout);
  const [room, setRoom] = useState({ w: 1366, h: 700 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setRoom((r) => (r.w === el.clientWidth && r.h === el.clientHeight ? r : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box]);
  const sizes = fit(saved, room.w, room.h);
  const paint = (panel: Panel, v: number) => box.current?.style.setProperty(`--${panel}`, `${v}px`);
  const commit = (panel: Panel, v: number | null) => {
    const next = { ...saved };
    if (v === null) delete next[panel];
    else next[panel] = v;
    paint(panel, fit(next, room.w, room.h)[panel]);
    setSaved(next);
    saveLayout(next);
  };
  return {
    sizes, paint, commit,
    initial: defaults(room.h),
    pull: (panel: Panel, v: number) => pull(sizes, panel, v, room.w, room.h),
    style: Object.fromEntries(Object.entries(sizes).map(([k, v]) => [`--${k}`, `${v}px`])) as CSSProperties,
  };
}
export type Panels = ReturnType<typeof usePanels>;

/** A border to drag. Arrow keys move it, Enter folds or unfolds the panel, a double click brings the usual size back. */
export function Divider({ panels, panel, label, className }: { panels: Panels; panel: Panel; label: string; className?: string }) {
  const { t } = useStore();
  const drag = useRef<{ from: number; size: number; now: number } | null>(null);
  const [active, setActive] = useState(false);
  const across = panel === "left" || panel === "right";
  const sign = panel === "left" || panel === "core" ? 1 : -1;
  const size = panels.sizes[panel];
  const point = (e: PointerEvent) => (across ? e.clientX : e.clientY);
  const end = () => {
    const d = drag.current;
    drag.current = null;
    setActive(false);
    if (d && d.now !== d.size) panels.commit(panel, d.now);
  };
  const key = (e: KeyboardEvent) => {
    const step = { [across ? "ArrowRight" : "ArrowDown"]: 24, [across ? "ArrowLeft" : "ArrowUp"]: -24 }[e.key];
    if (step === undefined && e.key !== "Enter") return;
    e.preventDefault();
    if (step === undefined) return panels.commit(panel, size ? 0 : null);
    const grow = step * sign > 0;
    panels.commit(panel, !size && grow ? panels.pull(panel, panels.initial[panel] / 1.5) : panels.pull(panel, size + step * sign));
  };
  return (
    <div
      role="separator" tabIndex={0} aria-orientation={across ? "vertical" : "horizontal"} aria-label={label} aria-valuenow={size} aria-valuemin={0}
      title={t("Потягніть, щоб змінити розмір. Подвійне натискання повертає типовий.", "Drag to resize. Double-click for the usual size.", "Потяните, чтобы изменить размер. Двойное нажатие возвращает обычный.")}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { from: point(e), size, now: size }; setActive(true); }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; d.now = panels.pull(panel, d.size + (point(e) - d.from) * sign); panels.paint(panel, d.now); }}
      onPointerUp={end} onPointerCancel={end}
      onDoubleClick={() => panels.commit(panel, null)} onKeyDown={key}
      className={cx("group relative z-10 hidden shrink-0 touch-none select-none place-items-center wide:grid", across ? "w-[9px] cursor-col-resize" : "h-[9px] cursor-row-resize", active ? "bg-violet-strong" : "bg-panel hover:bg-violet-deep", className)}
    >
      <span aria-hidden className={cx("rounded-full", across ? "h-9 w-[3px]" : "h-[3px] w-9", active ? "bg-white" : "bg-mute group-hover:bg-violet")} />
    </div>
  );
}
