import { Transaction, type Connection, type Keypair, type TransactionInstruction } from "@solana/web3.js";

export const DEVNET = "https://api.devnet.solana.com";
/** The first block of the test network. No script here signs anything before the network has shown it. */
const GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export async function onDevnet(net: Connection) {
  if ((await net.getGenesisHash()) !== GENESIS) throw new Error("this is not devnet");
}

/** Sends and waits by asking, without a websocket. Throws with the program's own words when it fails. */
export async function confirmed(net: Connection, signers: Keypair[], list: TransactionInstruction[]): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await net.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: signers[0].publicKey, recentBlockhash: blockhash }).add(...list);
  tx.sign(...signers);
  const raw = tx.serialize();
  const sig = await net.sendRawTransaction(raw, { preflightCommitment: "confirmed" });
  for (;;) {
    await new Promise((r) => setTimeout(r, 1_200));
    const { value } = await net.getSignatureStatus(sig);
    if (value?.err) throw new Error(`${sig} ${JSON.stringify(value.err)}`);
    if (value?.confirmationStatus === "confirmed" || value?.confirmationStatus === "finalized") return sig;
    if ((await net.getBlockHeight("confirmed")) > lastValidBlockHeight) throw new Error(`${sig} was not taken`);
    await net.sendRawTransaction(raw, { skipPreflight: true }).catch(() => null);
  }
}
