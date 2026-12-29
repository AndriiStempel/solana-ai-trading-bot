/*
 * Walks through the whole life of a vault on the test network: deposit, a trade by the bot at the live oracle price,
 * attempts to steal and to break the limits, withdrawal, closing. Writes public/devnet.json for the site.
 * Run: npm run devnet:run -- <keys folder>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInitializeMint2Instruction, createMintToInstruction, MINT_SIZE } from "@solana/spl-token";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from "@solana/web3.js";
import * as v from "../lib/vault/client";
import { confirmed, DEVNET, onDevnet } from "./devnet";

const folder = process.argv[2];
const key = (file: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(folder, `${file}.json`), "utf8")) as number[]));
const payer = key("deployer");
const dollar = key("usdc-mint");
const net = new Connection(DEVNET, "confirmed");
await onDevnet(net);

const pool = v.swapPool();
const held = async (k: PublicKey) => BigInt((await net.getTokenAccountBalance(k, "confirmed").catch(() => ({ value: { amount: "0" } }))).value.amount);
const wrap = (from: PublicKey, to: PublicKey, lamports: number) => [SystemProgram.transfer({ fromPubkey: from, toPubkey: to, lamports }), v.syncNative(to)];

if (!(await net.getAccountInfo(dollar.publicKey))) {
  await confirmed(net, [payer, dollar], [
    SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: dollar.publicKey, lamports: await net.getMinimumBalanceForRentExemption(MINT_SIZE), space: MINT_SIZE, programId: v.TOKEN }),
    createInitializeMint2Instruction(dollar.publicKey, 6, payer.publicKey, null),
    v.openTokens(payer.publicKey, pool, v.WSOL),
    v.openTokens(payer.publicKey, pool, v.TEST_DOLLAR),
    createMintToInstruction(dollar.publicKey, v.tokensOf(pool, v.TEST_DOLLAR), payer.publicKey, 1_000_000_000_000n),
    ...wrap(payer.publicKey, v.tokensOf(pool, v.WSOL), 1e9),
  ]);
  console.log("test dollar and pool are ready");
}

const steps: { step: string; ok: boolean; sig?: string; refused?: string }[] = [];
const done = async (step: string, signers: Keypair[], list: TransactionInstruction[]) => {
  const sig = await confirmed(net, signers, list);
  steps.push({ step, ok: true, sig });
  console.log("ok     ", step, sig);
};
/** The network itself tries the transaction and must refuse it. Nothing is written to the chain. */
const refused = async (step: string, signers: Keypair[], list: TransactionInstruction[]) => {
  const tx = new Transaction({ feePayer: signers[0].publicKey, recentBlockhash: (await net.getLatestBlockhash("confirmed")).blockhash }).add(...list);
  const { value } = await net.simulateTransaction(tx, signers);
  const name = /Error Code: (\w+)/.exec((value.logs ?? []).join("\n"))?.[1];
  if (!value.err || !name) throw new Error(`${step}: expected a refusal, got ${JSON.stringify(value.err)} ${(value.logs ?? []).slice(-3).join(" | ")}`);
  steps.push({ step, ok: true, refused: name });
  console.log("refused", step, name);
};

const [owner, bot, thief] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
const O = owner.publicKey;
const vault = v.vaultOf(O);
await confirmed(net, [payer], [owner, bot, thief].map((k, i) => SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: k.publicKey, lamports: [0.35e9, 0.02e9, 0.01e9][i] })));

const SOL = 1e9;
await done("create_vault", [owner], [v.createVault(O)]);
await done("deposit", [owner], [v.openTokens(O, O, v.WSOL), v.openTokens(O, vault, v.WSOL), ...wrap(O, v.tokensOf(O, v.WSOL), 0.2 * SOL), v.deposit(O, v.WSOL, BigInt(0.2 * SOL))]);
await done("set_limits", [owner], [v.setLimits(O, { maxTrade: 5_000_000n, maxDay: 8_000_000n, maxDayLoss: 2_000_000n, maxSlippageBps: 100 }, [{ mint: v.WSOL, feed: v.SOL_FEED }])]);
await done("start_bot", [owner], [v.startBot(O, bot.publicKey, BigInt(Math.floor(Date.now() / 1000) + 3_600))]);
await confirmed(net, [bot], [v.openTokens(bot.publicKey, vault, v.TEST_DOLLAR)]);

const raw = (await net.getAccountInfo(v.SOL_PRICE, "confirmed"))!.data;
const price = Number(raw.readBigInt64LE(73)) * 10 ** raw.readInt32LE(89);
console.log("oracle SOL", price, "age", Math.round(Date.now() / 1000 - Number(raw.readBigInt64LE(93))), "s");
/** A trade by the bot. `edge` is how far from the oracle's price the exchange pays. */
const trade = (buy: boolean, sol: number, edge = -0.002, signer = bot) => {
  const [from, to] = buy ? [v.TEST_DOLLAR, v.WSOL] : [v.WSOL, v.TEST_DOLLAR];
  const [lamports, usd] = [BigInt(Math.round(sol * SOL)), BigInt(Math.round(sol * price * 1e6))];
  const amountIn = buy ? usd : lamports;
  const got = ((buy ? lamports : usd) * BigInt(Math.round((1 + edge) * 1e6))) / 1_000_000n;
  const r = v.testRoute(vault, [{ kind: 0, from: v.tokensOf(vault, from), to: v.tokensOf(pool, from), amount: amountIn }, { kind: 1, from: v.tokensOf(pool, to), to: v.tokensOf(vault, to), amount: got }]);
  return v.executeTrade({ owner: O, bot: signer.publicKey, from, to, price: v.SOL_PRICE, amountIn, minOut: got, ...r });
};
await done("sell", [bot], [trade(false, 0.15)]);
await done("buy", [bot], [trade(true, 0.05)]);
await refused("trade_over_limit", [bot], [trade(true, 0.09)]);
await refused("bad_price", [bot], [trade(false, 0.01, -0.05)]);
await refused("stranger_trades", [thief], [trade(false, 0.01, -0.002, thief)]);
const steal = v.withdraw(thief.publicKey, v.WSOL, 1_000n);
steal.keys[0].pubkey = vault;
steal.keys[3].pubkey = v.tokensOf(vault, v.WSOL);
await refused("stranger_withdraws", [thief], [v.openTokens(thief.publicKey, thief.publicKey, v.WSOL), steal]);
const byBot = v.withdraw(bot.publicKey, v.WSOL, 1_000n);
byBot.keys[0].pubkey = vault;
byBot.keys[3].pubkey = v.tokensOf(vault, v.WSOL);
await refused("bot_withdraws", [bot], [v.openTokens(bot.publicKey, bot.publicKey, v.WSOL), byBot]);

const left = [await held(v.tokensOf(vault, v.WSOL)), await held(v.tokensOf(vault, v.TEST_DOLLAR))];
console.log("in the vault", Number(left[0]) / SOL, "SOL", Number(left[1]) / 1e6, "test dollars");
await done("stop_bot", [owner], [v.stopBot(O)]);
await refused("trade_after_stop", [bot], [trade(false, 0.01)]);
await done("withdraw", [owner], [v.withdraw(O, v.WSOL, v.ALL), v.unwrap(O), v.openTokens(O, O, v.TEST_DOLLAR), v.withdraw(O, v.TEST_DOLLAR, v.ALL)]);
await done("close_vault", [owner], [v.closeVault(O)]);
if (await net.getAccountInfo(vault, "confirmed")) throw new Error("the vault is still there");
if ((await held(v.tokensOf(O, v.TEST_DOLLAR))) !== left[1]) throw new Error("the dollars did not come back whole");
await confirmed(net, [owner], [SystemProgram.transfer({ fromPubkey: O, toPubkey: payer.publicKey, lamports: (await net.getBalance(O, "confirmed")) - 5_000 })]);
writeFileSync("public/devnet.json", `${JSON.stringify({ t: Date.now(), program: v.VAULT_PROGRAM.toBase58(), price, steps }, null, 1)}\n`);
console.log("left", (await net.getBalance(payer.publicKey, "confirmed")) / 1e9, "SOL");
