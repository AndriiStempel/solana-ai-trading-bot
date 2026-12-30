import type { Metadata } from "next";
import { Simulator } from "@/components/simulator";

export const metadata: Metadata = { title: "What-if" };

export default function Page() {
  return <Simulator />;
}
