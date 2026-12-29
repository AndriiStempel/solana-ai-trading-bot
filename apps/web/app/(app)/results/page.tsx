import type { Metadata } from "next";
import { Example } from "@/components/example";

export const metadata: Metadata = { title: "Backtest" };

// Сторінка «Перевірка» показує лише ПРИКЛАД (вигадані дані), чітко позначений.
// Реальні результати — на /real (компонент Results).
export default function Page() {
  return <Example />;
}
