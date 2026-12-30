import type { Metadata } from "next";
import { Example } from "@/components/example";
import { Results } from "@/components/results";

export const metadata: Metadata = { title: "Backtest" };

// Спершу ПРИКЛАД (вигадані дані), чітко позначений. Нижче перевірка стратегії на справжніх минулих цінах, зі збитками.
export default function Page() {
  return (
    <>
      <Example />
      <Results />
    </>
  );
}
