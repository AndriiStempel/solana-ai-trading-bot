import { PublicKey, SystemProgram, TransactionInstruction, type AccountMeta } from "@solana/web3.js";

/**
 * Builds the instructions of the vault program (contracts/programs/vault) and reads its account. It signs and sends nothing.
 * The addresses belong to the test network. There is no address for real money in this file.
 */
export const VAULT_PROGRAM = new PublicKey("2QMHhMJDL7RFhDjVwWynYS7JDqjL8V85u4uCW2KnrGs6");
export const TEST_SWAP = new PublicKey("2na1aD74rnSS6yjgWy1QSQApWHgDJZUTFeg5RBZXHxSV");
export const TEST_DOLLAR = new PublicKey("3PQ1CuD9L9QQY5qhDa8ZXfuDFxLUL43gxPocqFT6nLnQ");
export const WSOL = new PublicKey("So11111111111111111111111111111111111111112");
export const TOKEN = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ATA = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
/** Pyth: the SOL/USD feed and the account on chain that holds its latest price. */
export const SOL_FEED = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
export const SOL_PRICE = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
export const ALL = 2n ** 64n - 1n;

/** First eight bytes of sha256("global:name"), "account:Vault" for the account: how Anchor tells them apart. */
const DISCRIMINATOR: Record<string, number[]> = {
  create_vault: [29, 237, 247, 208, 193, 82, 54, 135],
  deposit: [242, 35, 198, 137, 82, 225, 242, 182],
  withdraw: [183, 18, 70, 156, 148, 109, 161, 34],
  set_limits: [207, 50, 250, 67, 211, 33, 70, 91],
  start_bot: [132, 238, 253, 229, 51, 101, 116, 20],
  stop_bot: [3, 21, 10, 205, 189, 8, 195, 16],
  execute_trade: [77, 16, 192, 135, 13, 0, 106, 97],
  close_vault: [141, 103, 17, 126, 72, 75, 29, 29],
  Vault: [211, 8, 232, 43, 2, 152, 117, 119],
};

const u64 = (n: bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, n, true);
  return b;
};
const u32 = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]);
const join = (...parts: ArrayLike<number>[]) => Buffer.from(parts.flatMap((p) => Array.from(p)));
const hex = (s: string) => Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16));
const at = (pubkey: PublicKey, isWritable = false, isSigner = false): AccountMeta => ({ pubkey, isWritable, isSigner });
const call = (name: string, keys: AccountMeta[], ...args: ArrayLike<number>[]) => new TransactionInstruction({ programId: VAULT_PROGRAM, keys, data: join(DISCRIMINATOR[name], ...args) });

export const vaultOf = (owner: PublicKey) => PublicKey.findProgramAddressSync([Buffer.from("vault"), owner.toBuffer()], VAULT_PROGRAM)[0];
export const tokensOf = (owner: PublicKey, mint: PublicKey) => PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN.toBuffer(), mint.toBuffer()], ATA)[0];

/** Opens a token account of `owner` if it does not exist yet. The payer pays its rent. */
export const openTokens = (payer: PublicKey, owner: PublicKey, mint: PublicKey) =>
  new TransactionInstruction({ programId: ATA, keys: [at(payer, true, true), at(tokensOf(owner, mint), true), at(owner), at(mint), at(SystemProgram.programId), at(TOKEN)], data: Buffer.from([1]) });
/** Turns SOL that was sent to a wrapped-SOL account into its token balance. */
export const syncNative = (account: PublicKey) => new TransactionInstruction({ programId: TOKEN, keys: [at(account, true)], data: Buffer.from([17]) });
/** Closes the owner's wrapped-SOL account, which turns all of it back into SOL. */
export const unwrap = (owner: PublicKey) => new TransactionInstruction({ programId: TOKEN, keys: [at(tokensOf(owner, WSOL), true), at(owner, true), at(owner, false, true)], data: Buffer.from([9]) });

export const createVault = (owner: PublicKey) => call("create_vault", [at(vaultOf(owner), true), at(owner, true, true), at(SystemProgram.programId)]);
export const deposit = (owner: PublicKey, mint: PublicKey, amount: bigint) =>
  call("deposit", [at(vaultOf(owner)), at(owner, false, true), at(mint), at(tokensOf(owner, mint), true), at(tokensOf(vaultOf(owner), mint), true), at(TOKEN)], u64(amount));
export const withdraw = (owner: PublicKey, mint: PublicKey, amount: bigint, to = tokensOf(owner, mint)) =>
  call("withdraw", [at(vaultOf(owner)), at(owner, true, true), at(mint), at(tokensOf(vaultOf(owner), mint), true), at(to, true), at(TOKEN)], u64(amount));
export type Limits = { maxTrade: bigint; maxDay: bigint; maxDayLoss: bigint; maxSlippageBps: number };
export const setLimits = (owner: PublicKey, l: Limits, tokens: { mint: PublicKey; feed: string }[]) =>
  call("set_limits", [at(vaultOf(owner), true), at(owner, false, true)], u64(l.maxTrade), u64(l.maxDay), u64(l.maxDayLoss), [l.maxSlippageBps & 255, l.maxSlippageBps >> 8], u32(tokens.length), ...tokens.flatMap((t) => [t.mint.toBytes(), hex(t.feed)]));
export const startBot = (owner: PublicKey, bot: PublicKey, until: bigint) => call("start_bot", [at(vaultOf(owner), true), at(owner, false, true)], bot.toBytes(), u64(until));
export const stopBot = (owner: PublicKey) => call("stop_bot", [at(vaultOf(owner), true), at(owner, false, true)]);
export const closeVault = (owner: PublicKey) => call("close_vault", [at(vaultOf(owner), true), at(owner, true, true)]);
export const executeTrade = (x: { owner: PublicKey; bot: PublicKey; from: PublicKey; to: PublicKey; price: PublicKey; amountIn: bigint; minOut: bigint; route: AccountMeta[]; data: Uint8Array; exchange?: PublicKey }) => {
  const v = vaultOf(x.owner);
  return call("execute_trade", [at(v, true), at(x.bot, false, true), at(x.from), at(x.to), at(tokensOf(v, x.from), true), at(tokensOf(v, x.to), true), at(x.price), at(x.exchange ?? TEST_SWAP), ...x.route], u64(x.amountIn), u64(x.minOut), u32(x.data.length), x.data);
};

/** The test exchange: kind 0 takes from the vault, 1 pays from the pool, 2 and 3 are hostile steps for tests. */
export const swapPool = () => PublicKey.findProgramAddressSync([Buffer.from("pool")], TEST_SWAP)[0];
export function testRoute(vault: PublicKey, steps: { kind: number; from: PublicKey; to: PublicKey; amount: bigint }[]) {
  return { route: [at(TOKEN), at(vault), at(swapPool()), ...steps.flatMap((s) => [at(s.from, true), at(s.to, true)])], data: join(...steps.flatMap((s) => [[s.kind], u64(s.amount)])) };
}

export type VaultState = { owner: PublicKey; bot: PublicKey | null; until: number; limits: Limits; day: number; spent: bigint; lost: bigint; tokens: { mint: PublicKey; feed: string; cost: bigint }[] };
export function readVault(raw: Uint8Array): VaultState {
  const d = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const key = (o: number) => new PublicKey(raw.slice(o, o + 32));
  if (raw.length < 135 || DISCRIMINATOR.Vault.some((x, i) => raw[i] !== x)) throw new Error("not a vault");
  const bot = key(41);
  return {
    owner: key(8),
    bot: bot.equals(PublicKey.default) ? null : bot,
    until: Number(d.getBigInt64(73, true)),
    limits: { maxTrade: d.getBigUint64(81, true), maxDay: d.getBigUint64(89, true), maxDayLoss: d.getBigUint64(97, true), maxSlippageBps: d.getUint16(105, true) },
    day: Number(d.getBigInt64(107, true)),
    spent: d.getBigUint64(115, true),
    lost: d.getBigUint64(123, true),
    tokens: Array.from({ length: d.getUint32(131, true) }, (_, i) => {
      const o = 135 + 72 * i;
      return { mint: key(o), feed: Array.from(raw.slice(o + 32, o + 64), (x) => x.toString(16).padStart(2, "0")).join(""), cost: d.getBigUint64(o + 64, true) };
    }),
  };
}
