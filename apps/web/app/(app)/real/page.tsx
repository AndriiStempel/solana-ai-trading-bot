import type { Metadata } from "next";
import { Results } from "@/components/results";

export const metadata: Metadata = { title: "Real results" };

// Реальні результати бота (нічого не вигадано): лонги + шорти разом.
export default function Page() {
  return <Results />;
}
