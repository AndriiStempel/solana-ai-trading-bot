import { readFileSync } from "node:fs";
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { LiteSVM } from "litesvm";
import { beforeEach, describe, expect, test } from "vitest";
import { inspect } from "../lib/security/guard";
import * as v from "../lib/vault/client";

/* The compiled program runs here in a local copy of the Solana runtime. No network, and every key is made on the spot. */
const RECEIVER = new PublicKey("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
const COIN = Keypair.generate().publicKey;
const OTHER = Keypair.generate().publicKey;
const FEED = "11".repeat(32);
const NOW = 1_798_600_000;
const [$, C] = [1_000_000n, 1_000_000_000n];
const LIMITS: v.Limits = { maxTrade: 100n * $, maxDay: 250n * $, maxDayLoss: 20n * $, maxSlippageBps: 100 };

let svm: LiteSVM;
let owner: Keypair;
let bot: Keypair;
let thief: Keypair;
let vault: PublicKey;
const addr = (k: PublicKey) => k.toBase58() as never;
const put = (k: PublicKey, program: PublicKey, data: Uint8Array, lamports = 10_000_000n) => svm.setAccount({ address: addr(k), programAddress: addr(program), data, lamports, executable: false, space: BigInt(data.length) } as never);
const raw = (k: PublicKey) => { const a = svm.getAccount(addr(k)) as { exists: boolean; data: Uint8Array }; return a.exists && a.data.length ? a.data : null; };
const mint = (k: PublicKey, decimals: number) => { const d = Buffer.alloc(82); d.writeBigUInt64LE(10n ** 18n, 36); d[44] = decimals; d[45] = 1; put(k, v.TOKEN, d); };
const fund = (who: PublicKey, m: PublicKey, amount: bigint, at = v.tokensOf(who, m)) => { const d = Buffer.alloc(165); m.toBuffer().copy(d, 0); who.toBuffer().copy(d, 32); d.writeBigUInt64LE(amount, 64); d[108] = 1; put(at, v.TOKEN, d); return at; };
const held = (who: PublicKey, m: PublicKey) => { const d = raw(v.tokensOf(who, m)); return d ? Buffer.from(d).readBigUInt64LE(64) : null; };
const state = () => v.readVault(raw(vault)!);
const clock = (t: number) => { const c = svm.getClock(); c.unixTimestamp = BigInt(t); svm.setClock(c); };

const PRICE = Keypair.generate().publicKey;
function price(usd: number, o: { age?: number; feed?: string; program?: PublicKey; level?: number; doubt?: number } = {}) {
  const d = Buffer.alloc(134);
  Buffer.from([34, 241, 35, 99, 157, 126, 244, 205]).copy(d, 0);
  d[40] = o.level ?? 1;
  Buffer.from(o.feed ?? FEED, "hex").copy(d, 41);
  d.writeBigInt64LE(BigInt(Math.round(usd * 1e8)), 73);
  d.writeBigUInt64LE(BigInt(Math.round(usd * 1e8 * (o.doubt ?? 0.001))), 81);
  d.writeInt32LE(-8, 89);
  d.writeBigInt64LE(svm.getClock().unixTimestamp - BigInt(o.age ?? 5), 93);
  put(PRICE, o.program ?? RECEIVER, d);
}

/** "ok" or the name of the error the program gave. */
function send(signers: Keypair[], ...list: TransactionInstruction[]): string {
  svm.expireBlockhash();
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: signers[0].publicKey, recentBlockhash: svm.latestBlockhash() as string, instructions: list }).compileToLegacyMessage());
  tx.sign(signers);
  const keys = tx.message.staticAccountKeys;
  const r = svm.sendTransaction({ messageBytes: tx.message.serialize(), signatures: Object.fromEntries(tx.signatures.map((s, i) => [keys[i].toBase58(), s])) } as never) as { err?(): unknown; meta?(): { logs(): string[] }; logs?(): string[] };
  if (!r.err) return "ok";
  const logs = r.meta!().logs().join("\n");
  return /Error Code: (\w+)/.exec(logs)?.[1] ?? (/Error: (.+)/.exec(logs)?.[1] || "failed");
}

type Step = { kind: number; from: PublicKey; to: PublicKey; amount: bigint };
type Trade = { buy?: boolean; in?: bigint; out?: bigint; pay?: bigint; got?: bigint; extra?: Step[]; signer?: Keypair; coin?: PublicKey; exchange?: PublicKey; price?: PublicKey };
/** A trade at $2 a coin unless told otherwise. The exchange really moves `pay` and `got`, the bot asked for `in` and `out`. */
function trade(t: Trade) {
  const buy = t.buy ?? true;
  const coin = t.coin ?? COIN;
  const [from, to] = buy ? [v.TEST_DOLLAR, coin] : [coin, v.TEST_DOLLAR];
  const amountIn = t.in ?? (buy ? 50n * $ : 25n * C);
  const fair = buy ? (amountIn * C) / (2n * $) : (amountIn * 2n * $) / C;
  const pool = v.swapPool();
  const got = t.got ?? fair;
  const r = v.testRoute(vault, [{ kind: 0, from: v.tokensOf(vault, from), to: v.tokensOf(pool, from), amount: t.pay ?? amountIn }, { kind: 1, from: v.tokensOf(pool, to), to: v.tokensOf(vault, to), amount: got }, ...(t.extra ?? [])]);
  return send([t.signer ?? bot], v.executeTrade({ owner: owner.publicKey, bot: (t.signer ?? bot).publicKey, from, to, price: t.price ?? PRICE, amountIn, minOut: t.out ?? (got || 1n), exchange: t.exchange, ...r }));
}

beforeEach(() => {
  svm = new LiteSVM();
  [owner, bot, thief] = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  vault = v.vaultOf(owner.publicKey);
  clock(NOW);
  for (const k of [owner, bot, thief]) svm.airdrop(addr(k.publicKey), 10_000_000_000n as never);
  svm.addProgram(addr(v.VAULT_PROGRAM), readFileSync("../../contracts/bin/vault.so"));
  svm.addProgram(addr(v.TEST_SWAP), readFileSync("../../contracts/bin/test_swap.so"));
  mint(v.TEST_DOLLAR, 6);
  for (const m of [COIN, OTHER]) mint(m, 9);
  for (const m of [v.TEST_DOLLAR, COIN, OTHER]) fund(v.swapPool(), m, 10n ** 15n);
  fund(owner.publicKey, v.TEST_DOLLAR, 1_000n * $);
  fund(owner.publicKey, COIN, 0n);
  price(2);
  const O = owner.publicKey;
  expect(send([owner], v.createVault(O), v.openTokens(O, vault, v.TEST_DOLLAR), v.openTokens(O, vault, COIN), v.deposit(O, v.TEST_DOLLAR, 500n * $), v.setLimits(O, LIMITS, [{ mint: COIN, feed: FEED }]), v.startBot(O, bot.publicKey, BigInt(NOW + 86_400)))).toBe("ok");
});

describe("the owner's money", () => {
  test("a deposit arrives and the account reads back as written", () => {
    expect([held(vault, v.TEST_DOLLAR), held(owner.publicKey, v.TEST_DOLLAR)]).toEqual([500n * $, 500n * $]);
    const s = state();
    expect(s).toMatchObject({ until: NOW + 86_400, limits: LIMITS, spent: 0n, lost: 0n });
    expect([s.owner.toBase58(), s.bot!.toBase58(), s.tokens[0].mint.toBase58(), s.tokens[0].feed]).toEqual([owner.publicKey.toBase58(), bot.publicKey.toBase58(), COIN.toBase58(), FEED]);
  });
  test("a part and then everything can be withdrawn, the empty account's rent comes back", () => {
    expect(send([owner], v.withdraw(owner.publicKey, v.TEST_DOLLAR, 120n * $))).toBe("ok");
    expect(held(vault, v.TEST_DOLLAR)).toBe(380n * $);
    expect(send([owner], v.withdraw(owner.publicKey, v.TEST_DOLLAR, v.ALL))).toBe("ok");
    expect([held(vault, v.TEST_DOLLAR), held(owner.publicKey, v.TEST_DOLLAR)]).toEqual([null, 1_000n * $]);
  });
  test("withdrawing works with the bot on, off, out of time, without a price and even after the vault is closed", () => {
    const O = owner.publicKey;
    const take = () => send([owner], v.withdraw(O, v.TEST_DOLLAR, 10n * $));
    expect(take()).toBe("ok");
    expect(send([owner], v.stopBot(O))).toBe("ok");
    expect(take()).toBe("ok");
    clock(NOW + 400 * 86_400);
    price(2, { age: 1e6 });
    expect(take()).toBe("ok");
    expect(send([owner], v.closeVault(O))).toBe("ok");
    expect(raw(vault)).toBeNull();
    expect(take()).toBe("ok");
    expect(send([owner], v.withdraw(O, v.TEST_DOLLAR, v.ALL))).toBe("ok");
    expect(held(O, v.TEST_DOLLAR)).toBe(1_000n * $);
  });
  test("nobody else can withdraw: not a stranger, not the bot, not to another wallet", () => {
    fund(thief.publicKey, v.TEST_DOLLAR, 0n);
    for (const who of [thief, bot]) {
      const x = v.withdraw(who.publicKey, v.TEST_DOLLAR, 1n);
      x.keys[0].pubkey = vault;
      x.keys[3].pubkey = v.tokensOf(vault, v.TEST_DOLLAR);
      x.keys[4].pubkey = v.tokensOf(thief.publicKey, v.TEST_DOLLAR);
      expect(send([who], x)).toBe("ConstraintSeeds");
    }
    /* The owner's address without the owner's signature. */
    const x = v.withdraw(owner.publicKey, v.TEST_DOLLAR, 1n);
    x.keys[1].isSigner = false;
    expect(send([thief], x)).toBe("AccountNotSigner");
    expect(send([owner], v.withdraw(owner.publicKey, v.TEST_DOLLAR, 1n, v.tokensOf(thief.publicKey, v.TEST_DOLLAR)))).toBe("ConstraintTokenOwner");
    expect(held(vault, v.TEST_DOLLAR)).toBe(500n * $);
  });
  test("only the owner sets limits, starts, stops and closes", () => {
    const O = owner.publicKey;
    for (const x of [v.setLimits(O, LIMITS, []), v.startBot(O, thief.publicKey, BigInt(NOW + 60)), v.stopBot(O), v.closeVault(O)]) {
      x.keys[1] = { pubkey: bot.publicKey, isSigner: true, isWritable: x.keys[1].isWritable };
      expect(send([bot], x)).toBe("ConstraintSeeds");
    }
  });
  test("more than there is cannot be withdrawn", () => {
    expect(send([owner], v.withdraw(owner.publicKey, v.TEST_DOLLAR, 501n * $))).toBe("insufficient funds");
    expect(send([owner], v.withdraw(owner.publicKey, v.TEST_DOLLAR, 0n))).toBe("ZeroAmount");
  });
  test("the program keeps its own ceilings whatever the owner is talked into", () => {
    const O = owner.publicKey;
    expect(send([owner], v.setLimits(O, { ...LIMITS, maxSlippageBps: 501 }, []))).toBe("LimitTooLoose");
    expect(send([owner], v.setLimits(O, { ...LIMITS, maxTrade: 300n * $ }, []))).toBe("LimitTooLoose");
    expect(send([owner], v.setLimits(O, LIMITS, [{ mint: COIN, feed: FEED }, { mint: COIN, feed: FEED }]))).toBe("BadToken");
    expect(send([owner], v.startBot(O, bot.publicKey, BigInt(NOW + 31 * 86_400)))).toBe("BadPermit");
    expect(send([owner], v.startBot(O, O, BigInt(NOW + 60)))).toBe("BadPermit");
  });
});

describe("the bot's trades", () => {
  test("a fair purchase and sale go through and are counted", () => {
    expect(trade({})).toBe("ok");
    expect([held(vault, v.TEST_DOLLAR), held(vault, COIN)]).toEqual([450n * $, 25n * C]);
    expect(state()).toMatchObject({ spent: 50n * $, lost: 0n });
    expect(state().tokens[0].cost).toBe(50n * $);
    price(1.8);
    expect(trade({ buy: false, in: 10n * C, got: 18n * $ })).toBe("ok");
    /* 10 of 25 coins had cost $20 and brought $18. */
    expect(state()).toMatchObject({ spent: 50n * $, lost: 2n * $ });
    expect(state().tokens[0].cost).toBe(30n * $);
  });
  test("only the named key trades, and only until its time runs out or the owner stops it", () => {
    expect(trade({ signer: thief })).toBe("BotNotAllowed");
    expect(trade({ signer: owner })).toBe("BotNotAllowed");
    clock(NOW + 86_400);
    price(2);
    expect(trade({})).toBe("BotNotAllowed");
    clock(NOW);
    price(2);
    send([owner], v.stopBot(owner.publicKey));
    expect(trade({})).toBe("BotNotAllowed");
  });
  test("one trade and one day have limits, a new day by UTC starts from zero", () => {
    expect(trade({ in: 100n * $ + 1n })).toBe("TradeTooBig");
    expect([trade({ in: 100n * $ }), trade({ in: 100n * $ }), trade({ in: 51n * $ }), trade({ in: 50n * $ }), trade({ in: 1n * $ })]).toEqual(["ok", "ok", "DayLimit", "ok", "DayLimit"]);
    expect(trade({ buy: false, in: 125n * C })).toBe("ok");
    const next = (Math.floor(NOW / 86_400) + 1) * 86_400;
    send([owner], v.startBot(owner.publicKey, bot.publicKey, BigInt(next + 60)));
    clock(next);
    price(2);
    expect(trade({ in: 100n * $ })).toBe("ok");
    expect(state().spent).toBe(100n * $);
  });
  test("after the day's loss only selling is possible, so a stop-loss still works", () => {
    trade({ in: 100n * $ });
    price(1.5);
    expect(trade({ buy: false, in: 40n * C, got: 60n * $ })).toBe("ok");
    expect(state().lost).toBe(20n * $);
    expect(trade({ in: 15n * $, got: 10n * C })).toBe("DayLoss");
    expect(trade({ buy: false, in: 10n * C, got: 15n * $ })).toBe("ok");
  });
  test("a price far from the oracle's is refused both ways", () => {
    expect(trade({ got: 24n * C })).toBe("BadPrice");
    expect(trade({ got: 24_800_000_000n })).toBe("ok");
    expect(trade({ buy: false, in: 10n * C, got: 19n * $ })).toBe("BadPrice");
  });
  test("no trade on a price that is old, unsure, half checked, of another coin or of another program", () => {
    for (const bad of [{ age: 90_000 }, { doubt: 0.02 }, { level: 0 }, { feed: "22".repeat(32) }, { program: SystemProgram.programId }, { age: -60 }]) {
      price(2, bad);
      expect(trade({})).toBe("NoPrice");
    }
  });
  test("only allowed coins, only against the dollar, only through the one exchange", () => {
    fund(vault, OTHER, 5n * C);
    expect(trade({ coin: OTHER })).toBe("BadToken");
    expect(trade({ coin: OTHER, buy: false, in: C })).toBe("BadToken");
    expect(trade({ exchange: v.TOKEN })).toBe("ConstraintAddress");
  });
});

describe("a hostile exchange or a stolen bot key", () => {
  const own = () => v.tokensOf(vault, v.TEST_DOLLAR);
  test("cannot take more than the trade or keep what it owes", () => {
    expect(trade({ pay: 60n * $ })).toBe("PaidTooMuch");
    expect(trade({ out: 25n * C, got: 24n * C })).toBe("GotTooLittle");
    expect(trade({ got: 0n, out: 1n })).toBe("GotTooLittle");
  });
  test("cannot pay the vault's money to a stranger", () => {
    const stolen = fund(thief.publicKey, v.TEST_DOLLAR, 0n);
    expect(trade({ extra: [{ kind: 0, from: own(), to: stolen, amount: 100n * $ }] })).toBe("PaidTooMuch");
    expect(trade({ got: 0n, out: 1n, pay: 0n, extra: [{ kind: 0, from: own(), to: stolen, amount: 50n * $ }] })).toBe("GotTooLittle");
    expect(held(thief.publicKey, v.TEST_DOLLAR)).toBe(0n);
  });
  test("cannot reach another token account of the vault", () => {
    fund(vault, OTHER, 5n * C);
    const stolen = fund(thief.publicKey, OTHER, 0n);
    expect(trade({ extra: [{ kind: 0, from: v.tokensOf(vault, OTHER), to: stolen, amount: C }] })).toBe("StrangeAccount");
    /* Nor one outside the usual address, which anybody can open in the vault's name. */
    const side = fund(vault, v.TEST_DOLLAR, 9n * $, Keypair.generate().publicKey);
    expect(trade({ extra: [{ kind: 0, from: side, to: v.tokensOf(thief.publicKey, OTHER), amount: 1n }] })).toBe("StrangeAccount");
  });
  test("cannot leave itself a permission or become the owner of an account", () => {
    expect(trade({ extra: [{ kind: 2, from: own(), to: thief.publicKey, amount: 10n ** 9n }] })).toBe("AccountChanged");
    expect(["AccountChanged", "AccountOwnedByWrongProgram", "ConstraintTokenOwner"]).toContain(trade({ extra: [{ kind: 3, from: own(), to: thief.publicKey, amount: 0n }] }));
    expect(held(vault, v.TEST_DOLLAR)).toBe(500n * $);
  });
  test("cannot trade for a vault with the token accounts of another", () => {
    const x = v.executeTrade({ owner: owner.publicKey, bot: bot.publicKey, from: v.TEST_DOLLAR, to: COIN, price: PRICE, amountIn: $, minOut: 1n, route: [], data: new Uint8Array() });
    x.keys[5].pubkey = fund(thief.publicKey, COIN, 0n);
    expect(send([bot], x)).toMatch(/Constraint|AccountNotAssociated/);
  });
});

test("the site's own transaction check accepts a deposit and names the program", () => {
  const O = owner.publicKey;
  const bytes = new VersionedTransaction(new TransactionMessage({ payerKey: O, recentBlockhash: PublicKey.default.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: O, toPubkey: v.tokensOf(O, v.WSOL), lamports: 5n }), v.syncNative(v.tokensOf(O, v.WSOL)), v.deposit(O, v.WSOL, 5n)] }).compileToLegacyMessage()).serialize();
  const stated = { text: "Deposit", out: [{ asset: "SOL" as const, amount: 5n, to: v.tokensOf(O, v.WSOL).toBase58() }] };
  expect(inspect(bytes, O.toBase58(), { ...stated, programs: [v.VAULT_PROGRAM.toBase58()] }).safe).toBe(true);
  expect(inspect(bytes, O.toBase58(), stated).safe).toBe(false);
});
