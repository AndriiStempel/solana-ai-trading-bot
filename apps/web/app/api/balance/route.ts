import type { NextRequest } from "next/server";

const RPC = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(10_000), cache: "no-store" });
  const body = (await res.json()) as { result?: T };
  if (!res.ok || body.result === undefined) throw new Error("rpc");
  return body.result;
}

/** Reads a public balance. Nothing here can sign or send a transaction. */
export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address") ?? "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return Response.json({ error: "bad address" }, { status: 400 });
  try {
    const [sol, usdc] = await Promise.all([
      rpc<{ value: number }>("getBalance", [address, { commitment: "finalized" }]),
      rpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmountString: string } } } } } }[] }>("getTokenAccountsByOwner", [address, { mint: USDC }, { encoding: "jsonParsed", commitment: "finalized" }]),
    ]);
    return Response.json({ SOL: sol.value / 1e9, USDC: usdc.value.reduce((a, x) => a + Number(x.account.data.parsed.info.tokenAmount.uiAmountString), 0) });
  } catch {
    return Response.json({ error: "network unavailable" }, { status: 502 });
  }
}
