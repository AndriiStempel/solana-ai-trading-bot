import type { Metadata } from "next";
import { History } from "@/components/history";

export const metadata: Metadata = { title: "Історія" };

export default function Page() {
  return <History />;
}
