import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { Connection, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { logged } from "../client/wallet";
import { inspect, type Stated } from "../security/guard";
import * as v from "./client";

/**
 * The vault on the test network, signed by the visitor's own wallet. Real money cannot be reached from here:
 * the network is fixed, its first block is checked, and a transaction made with a block of devnet is worth nothing elsewhere.
 */
const RPC = "https://api.devnet.solana.com";
const GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const CHAIN = "solana:devnet";
const SOL = 1e9;
/** Stays in the wallet for fees and for the rent of the vault's accounts. */
export const SPARE = 0.01;

type SignFeature = { signTransaction(x: { account: WalletAccount; transaction: Uint8Array; chain: string }): Promise<readonly { signedTransaction: Uint8Array }[]> };
const signer = (w: Wallet) => w.features["solana:signTransaction" as `${string}:${string}`] as SignFeature | undefined;
export const canSign = (w: Wallet) => !!signer(w) && w.chains.includes(CHAIN);

let net: Connection | null = null;
const network = () => (net ??= new Connection(RPC, "finalized"));
export const explorer = (what: "tx" | "address", id: string) => `https://explorer.solana.com/${what}/${id}?cluster=devnet`;

export type Holdings = { address: string; open: boolean; wallet: number; sol: bigint; dollars: bigint };
/** Everything as finalized by the network, the only source of a balance here. */
export async function holdings(address: string): Promise<Holdings> {
  const owner = new PublicKey(address);
  const vault = v.vaultOf(owner);
  const [me, state, sol, dollars] = await network().getMultipleAccountsInfo([owner, vault, v.tokensOf(vault, v.WSOL), v.tokensOf(vault, v.TEST_DOLLAR)], "finalized");
  const amount = (a: typeof sol) => (a ? new DataView(a.data.buffer, a.data.byteOffset).getBigUint64(64, true) : 0n);
  return { address: vault.toBase58(), open: !!state, wallet: (me?.lamports ?? 0) / SOL, sol: amount(sol), dollars: amount(dollars) };
}

export type Plan = { list: TransactionInstruction[]; stated: Stated };
export function planDeposit(address: string, sol: number, open: boolean): Plan {
  const owner = new PublicKey(address);
  const lamports = BigInt(Math.round(sol * SOL));
  const mine = v.tokensOf(owner, v.WSOL);
  return {
    list: [...(open ? [] : [v.createVault(owner)]), v.openTokens(owner, owner, v.WSOL), v.openTokens(owner, v.vaultOf(owner), v.WSOL), SystemProgram.transfer({ fromPubkey: owner, toPubkey: mine, lamports }), v.syncNative(mine), v.deposit(owner, v.WSOL, lamports)],
    stated: { text: `Deposit ${sol} SOL`, out: [{ asset: "SOL", amount: lamports, to: mine.toBase58() }], programs: [v.VAULT_PROGRAM.toBase58()] },
  };
}
/** `sol` null takes everything out, test dollars too, and closes the vault so that its rent comes back. */
export function planWithdraw(address: string, sol: number | null, has: Pick<Holdings, "open" | "sol" | "dollars">): Plan {
  const owner = new PublicKey(address);
  const list = [v.openTokens(owner, owner, v.WSOL)];
  if (sol !== null) list.push(v.withdraw(owner, v.WSOL, BigInt(Math.round(sol * SOL))));
  else if (has.sol > 0n) list.push(v.withdraw(owner, v.WSOL, v.ALL));
  list.push(v.unwrap(owner));
  if (sol === null && has.dollars > 0n) list.push(v.openTokens(owner, owner, v.TEST_DOLLAR), v.withdraw(owner, v.TEST_DOLLAR, v.ALL));
  if (sol === null && has.open) list.push(v.closeVault(owner));
  return { list, stated: { text: "Withdraw to my wallet", out: [], programs: [v.VAULT_PROGRAM.toBase58()] } };
}

export type Phase = "check" | "sign" | "sent" | "confirmed" | "finalized";
export type Problem = "network" | "refused" | "rejected" | "changed" | "lost";
export class DevnetError extends Error {
  constructor(readonly problem: Problem) {
    super(problem);
  }
}

/** Tries the transaction on the network first, asks the wallet, checks what came back and follows it until it is final. */
export async function run(wallet: Wallet, address: string, plan: Plan, phase: (p: Phase, sig?: string) => void): Promise<string> {
  const rpc = network();
  phase("check");
  let bytes: Uint8Array;
  let last: number;
  try {
    if ((await rpc.getGenesisHash()) !== GENESIS) throw new Error("network");
    const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash("confirmed");
    last = lastValidBlockHeight;
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: new PublicKey(address), recentBlockhash: blockhash, instructions: plan.list }).compileToLegacyMessage());
    if ((await rpc.simulateTransaction(tx, { commitment: "confirmed" })).value.err) throw new DevnetError("rejected");
    bytes = tx.serialize();
  } catch (e) {
    throw e instanceof DevnetError ? e : new DevnetError("network");
  }
  if (!inspect(bytes, address, plan.stated).safe) throw new DevnetError("changed");
  phase("sign");
  const account = wallet.accounts.find((a) => a.address === address);
  const signed = account ? await logged(wallet, "sign", () => signer(wallet)!.signTransaction({ account, transaction: bytes, chain: CHAIN })).then((r) => r[0].signedTransaction, () => null) : null;
  if (!signed) throw new DevnetError("refused");
  /* A wallet may add a priority fee. Anything else it changed stops here, before the network sees it. */
  if (inspect(signed, address, plan.stated).findings.some((f) => f.level === "critical")) throw new DevnetError("changed");
  let sig: string;
  try {
    sig = await rpc.sendRawTransaction(signed, { preflightCommitment: "confirmed" });
  } catch {
    throw new DevnetError("rejected");
  }
  phase("sent", sig);
  for (let seen = false; ; ) {
    await new Promise((r) => setTimeout(r, 1_500));
    const status = await rpc.getSignatureStatus(sig).then((r) => r.value, () => undefined);
    if (status?.err) throw new DevnetError("rejected");
    if (status?.confirmationStatus === "finalized") break;
    if (status?.confirmationStatus === "confirmed" && !seen) phase("confirmed", sig), (seen = true);
    /* Only a clear "not known" after the block's time counts as lost; a silent network is asked again. */
    if (status === null && (await rpc.getBlockHeight("finalized").catch(() => 0)) > last) throw new DevnetError("lost");
  }
  phase("finalized", sig);
  return sig;
}
