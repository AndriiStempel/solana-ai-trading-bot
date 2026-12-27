import type { Metadata } from "next";
import { Market } from "@/components/market";

export const metadata: Metadata = { title: "Ринок" };

export default function Page() {
  return <Market />;
}
