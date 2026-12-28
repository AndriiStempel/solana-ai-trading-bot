"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { useStore } from "./providers";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

const looks = {
  primary: "bg-violet-strong text-white hover:bg-[#7a5cea]",
  quiet: "bg-raised text-ink hover:bg-line",
  danger: "bg-loss-deep text-loss hover:bg-[#5a2235]",
  ai: "bg-peach text-bg hover:bg-[#ffc5a5]",
};
export const buttonClass = (look: keyof typeof looks = "primary", extra = "") =>
  cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-5 font-semibold transition-[background-color,transform] active:scale-[.98] disabled:pointer-events-none disabled:opacity-45", looks[look], extra);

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
    const run = animate(shown.current, value, { duration: 0.5, ease: "easeOut", onUpdate: paint });
    return () => run.stop();
  }, [value, format, still]);
  return <span ref={ref} className={cx("num", className)}>{first.current}</span>;
}

export const tone = (n: number) => (n > 0.00005 ? "text-gain" : n < -0.00005 ? "text-loss" : "text-soft");

export function Tabs<V extends string>({ label, value, onChange, items, className }: { label: string; value: V; onChange: (v: V) => void; items: [V, ReactNode][]; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cx("no-bar flex max-w-full overflow-x-auto", className)}>
      {items.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cx("min-h-10 shrink-0 border-b-2 px-3 font-semibold transition-colors", v === value ? "border-violet text-ink" : "border-transparent text-mute hover:text-ink")}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-11 w-full items-center justify-between gap-4 py-2 text-left">
      <span>{label}{hint && <span className="block text-[15px] text-mute">{hint}</span>}</span>
      <span className={cx("flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors", checked ? "justify-end bg-violet-strong" : "bg-line")}>
        <motion.span layout transition={{ type: "spring", stiffness: 500, damping: 34 }} className="size-5 rounded-full bg-white" />
      </span>
    </button>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useStore();
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) {
      d.showModal();
      /* The browser would put the focus on the close button. */
      d.querySelector("h2")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()} className="w-[min(100%,460px)] rounded-xl bg-panel text-ink">
      {open && (
        <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-6">
          <header className="mb-4 flex items-center justify-between gap-4">
            <h2 tabIndex={-1} className="m-0 text-lg outline-none">{title}</h2>
            <button type="button" onClick={() => ref.current?.close()} aria-label={t("Закрити вікно", "Close window", "Закрыть окно")} className="-mr-2 grid size-11 place-items-center rounded-md text-soft hover:bg-raised hover:text-ink"><X size={20} /></button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}

export const Rows = ({ rows }: { rows: { label: string; value: ReactNode }[] }) => (
  <dl className="m-0 divide-y divide-line">
    {rows.map((r) => (
      <div key={r.label} className="flex items-baseline justify-between gap-6 py-2.5"><dt className="text-soft">{r.label}</dt><dd className="num m-0 text-right font-semibold">{r.value}</dd></div>
    ))}
  </dl>
);

export const Empty = ({ children }: { children: ReactNode }) => <p className="m-0 px-4 py-8 text-center text-mute">{children}</p>;
export const Skeleton = ({ className }: { className?: string }) => <div className={cx("skeleton", className)} role="status" aria-label="…" />;

/** A page that is not the terminal: one column of plain sections divided by hairlines. */
export function Page({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-28 pt-7 sm:px-6 md:pb-14">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1 className="m-0 text-[clamp(24px,3vw,34px)]">{title}</h1>{action}</header>
      {children}
    </div>
  );
}
