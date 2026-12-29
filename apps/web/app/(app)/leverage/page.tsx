import type { Metadata } from "next";
import { LiveBot } from "@/components/livebot";

export const metadata: Metadata = { title: "Leverage bot" };

export default function Page() {
  return <LiveBot />;
}
