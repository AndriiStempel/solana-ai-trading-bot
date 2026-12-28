import type { Metadata } from "next";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "New coins" };

export default function Page() {
  return <Fresh />;
}
