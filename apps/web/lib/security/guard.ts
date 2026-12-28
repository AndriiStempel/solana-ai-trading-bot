import { readMessage, readTransaction, type Instruction, type Transaction } from "./transaction";

/**
 * Compares what a site says a transaction does with what it really contains.
 * It works on the bytes alone, so it cannot see what an unknown program does inside: that is reported, never assumed safe.
 */
export type Level = "critical" | "warning";
export type FindingCode = "unreadable" | "sol_out" | "token_out" | "delegate" | "authority" | "owner" | "close" | "burn" | "unknown_program" | "unknown_token" | "hidden_accounts" | "nonce" | "high_fee" | "other_signer" | "mismatch" | "disguised";
export type Finding = { code: FindingCode; level: Level; /** Position of the instruction, from 1. */ step: number | null; amount?: string; to?: string | null };
/** What the person was told: the text on the page and the transfers it names. Token amounts are in the smallest units, `to` is the receiving account. */
export type Stated = { text: string; out: { asset: "SOL" | "token"; amount: bigint; to: string }[]; programs?: string[] };
export type Report = { safe: boolean; steps: number; findings: Finding[] };

const SYSTEM = "11111111111111111111111111111111";
const TOKENS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
const BUDGET = "ComputeBudget111111111111111111111111111111";
const HARMLESS = ["ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo"];
/** A priority fee above this is suspicious: 0.01 SOL. */
const MAX_FEE = 10_000_000n;

const u64 = (d: Uint8Array, at: number) => {
  if (d.length < at + 8) throw new Error("data");
  return new DataView(d.buffer, d.byteOffset).getBigUint64(at, true);
};
const u32 = (d: Uint8Array, at: number) => {
  if (d.length < at + 4) throw new Error("data");
  return new DataView(d.buffer, d.byteOffset).getUint32(at, true);
};

export function inspect(bytes: Uint8Array, user: string, stated: Stated): Report {
  let tx: Transaction;
  try {
    tx = readTransaction(bytes);
  } catch {
    return { safe: false, steps: 0, findings: [{ code: "unreadable", level: "critical", step: null }] };
  }
  const findings: Finding[] = [];
  const due = stated.out.map((x) => ({ ...x }));
  /** True when this transfer was announced. Each announced transfer covers one real one. */
  const announced = (asset: "SOL" | "token", amount: bigint, to: string | null) => {
    const i = due.findIndex((x) => x.asset === asset && x.to === to && amount <= x.amount);
    if (i >= 0) due.splice(i, 1);
    return i >= 0;
  };
  let price = 0n;
  let units = BigInt(Math.min(1_400_000, 200_000 * tx.instructions.length));

  const read = (x: Instruction, step: number) => {
    const add = (code: FindingCode, level: Level, more: Partial<Finding> = {}) => findings.push({ code, level, step, ...more });
    const d = x.data;
    const out = (asset: "SOL" | "token", amount: bigint, to: string | null) => {
      if (!announced(asset, amount, to)) add(asset === "SOL" ? "sol_out" : "token_out", "critical", { amount: amount.toString(), to });
    };
    if (x.program === SYSTEM) {
      const kind = u32(d, 0);
      const mine = x.accounts[0] === user || x.accounts[0] === null;
      if (kind === 2 || kind === 0) return void (mine && out("SOL", u64(d, 4), x.accounts[1] ?? null));
      if (kind === 11) return void ((mine || x.accounts[1] === user) && out("SOL", u64(d, 4), x.accounts[2] ?? null));
      if (kind === 3) {
        const seed = Number(u64(d, 36));
        return void (mine && out("SOL", u64(d, 44 + seed), x.accounts[1] ?? null));
      }
      if (kind === 1 || kind === 10) return void add("owner", "critical");
      if (kind === 4) return void add("nonce", "warning");
      if (kind === 5 || kind === 7) return void add("authority", "critical");
      return;
    }
    if (x.program && TOKENS.includes(x.program)) {
      const kind = d[0];
      if (kind === 3) return void out("token", u64(d, 1), x.accounts[1] ?? null);
      if (kind === 12) return void out("token", u64(d, 1), x.accounts[2] ?? null);
      if (kind === 4 || kind === 13) return void add("delegate", "critical", { amount: u64(d, 1).toString(), to: x.accounts[kind === 4 ? 1 : 2] ?? null });
      if (kind === 6) return void add("authority", "critical");
      if (kind === 8 || kind === 15) return void add("burn", "critical", { amount: u64(d, 1).toString() });
      if (kind === 9) return void (x.accounts[1] !== user && add("close", "critical", { to: x.accounts[1] ?? null }));
      /* Revoke, SyncNative and account set-up move nothing. */
      if ([1, 5, 16, 17, 18, 22].includes(kind)) return;
      return void add("unknown_token", "warning");
    }
    if (x.program === BUDGET) {
      if (d[0] === 2) units = BigInt(u32(d, 1));
      if (d[0] === 3) price = u64(d, 1);
      return;
    }
    if (x.program && (HARMLESS.includes(x.program) || stated.programs?.includes(x.program))) return;
    add("unknown_program", "critical", { to: x.program });
  };
  tx.instructions.forEach((x, i) => {
    try {
      read(x, i + 1);
    } catch {
      findings.push({ code: "unreadable", level: "critical", step: i + 1 });
    }
  });

  const fee = (price * units) / 1_000_000n;
  if (fee > MAX_FEE) findings.push({ code: "high_fee", level: "warning", step: null, amount: fee.toString() });
  if (tx.lookups) findings.push({ code: "hidden_accounts", level: "warning", step: null });
  if (!tx.signers.includes(user)) findings.push({ code: "other_signer", level: "warning", step: null });
  if (due.length || findings.some((f) => f.level === "critical")) findings.push({ code: "mismatch", level: "critical", step: null });
  return { safe: !findings.length, steps: tx.instructions.length, findings };
}

/** A "just sign this text" request must be text. Bytes that parse as a transaction are a transaction in disguise. */
export function inspectMessage(bytes: Uint8Array): Report {
  for (const read of [readMessage, readTransaction]) {
    try {
      const tx = read(bytes);
      if (tx.instructions.length) return { safe: false, steps: tx.instructions.length, findings: [{ code: "disguised", level: "critical", step: null }] };
    } catch {
      /* Not a transaction in this form. */
    }
  }
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { safe: true, steps: 0, findings: [] };
  } catch {
    return { safe: false, steps: 0, findings: [{ code: "unreadable", level: "critical", step: null }] };
  }
}
