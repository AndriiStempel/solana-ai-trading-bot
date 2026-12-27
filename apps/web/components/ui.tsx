"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { TOKENS, type Sym } from "@/lib/tokens";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const looks = {
  primary: "bg-violet-strong text-white hover:bg-[#7a5cf0]",
  quiet: "bg-raised text-ink hover:bg-line",
  danger: "bg-loss-deep text-loss hover:bg-[#4d1f2e]",
};
export const buttonClass = (look: keyof typeof looks = "primary", extra = "") =>
  cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 font-medium transition-[background-color,transform] active:scale-[.98] disabled:pointer-events-none disabled:opacity-45", looks[look], extra);

export function Button({ look, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof looks }) {
  return <button type="button" className={buttonClass(look, className)} {...rest} />;
}

/** Number that counts to its new value. Text is written straight to the node, so ticks do not re-render. */
export function Num({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const first = useRef(format(value));
  const still = useReducedMotion();
  useEffect(() => {
    const paint = (n: number) => {
      shown.current = n;
      if (ref.current) ref.current.textContent = format(n);
    };
    if (still || shown.current === value) return paint(value);
    const run = animate(shown.current, value, { duration: 0.8, ease: "easeOut", onUpdate: paint });
    return () => run.stop();
  }, [value, format, still]);
  return <span ref={ref} className={cx("num", className)} suppressHydrationWarning>{first.current}</span>;
}

export const tone = (n: number) => (n > 0.004 ? "text-gain" : n < -0.004 ? "text-loss" : "text-soft");

export function Coin({ sym, size = 32 }: { sym: Sym; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-bg"
      style={{ width: size, height: size, background: TOKENS[sym].color, fontSize: size * 0.36 }}
    >
      {sym.slice(0, 2)}
    </span>
  );
}

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-2xl bg-panel p-4 sm:p-5", className)}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {title && <h2 className="m-0 text-lg font-semibold">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Tabs<V extends string>({ label, value, onChange, items }: { label: string; value: V; onChange: (v: V) => void; items: [V, string][] }) {
  return (
    <div role="group" aria-label={label} className="no-bar flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-raised p-1">
      {items.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cx("relative min-h-9 shrink-0 rounded-lg px-3 text-[15px] font-medium transition-colors", v === value ? "bg-violet-strong text-white" : "text-soft hover:text-ink")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export function StatusDot({ status }: { status: "none" | "stopped" | "running" | "expired" }) {
  const color = status === "running" ? "text-gain pulse-ring" : status === "expired" ? "text-warn" : "text-mute";
  return (
    <span className={cx("relative inline-block size-2.5 shrink-0 rounded-full", color)} aria-hidden>
      <span className="absolute inset-0 rounded-full bg-current" />
    </span>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left">
      <span>
        {label}
        {hint && <span className="block text-[15px] text-mute">{hint}</span>}
      </span>
      <span className={cx("flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors", checked ? "justify-end bg-violet-strong" : "bg-line")}>
        <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 34 }} className="size-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

export function PageSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-label="…">
      <div className="skeleton h-9 w-48" />
      <div className="skeleton h-72 !rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-32 !rounded-2xl" />)}
      </div>
    </div>
  );
}
