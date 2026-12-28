import type { Metadata } from "next";
import { Account } from "@/components/account";

export const metadata: Metadata = { title: "Vault" };

export default function Page() {
  return <Account />;
}
