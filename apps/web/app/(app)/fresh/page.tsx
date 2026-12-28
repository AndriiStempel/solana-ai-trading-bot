import type { Metadata } from "next";
import { Fresh } from "@/components/fresh";

export const metadata: Metadata = { title: "Нові монети" };

export default function Page() {
  return <Fresh />;
}
