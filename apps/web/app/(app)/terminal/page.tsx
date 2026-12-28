import type { Metadata } from "next";
import { Terminal } from "@/components/terminal";

export const metadata: Metadata = { title: "Термінал" };

export default function Page() {
  return <Terminal />;
}
