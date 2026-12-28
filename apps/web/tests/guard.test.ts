import { ACCOUNT_SIZE, AuthorityType, createApproveInstruction, createBurnInstruction, createCloseAccountInstruction, createSetAuthorityInstruction, createTransferCheckedInstruction, createTransferInstruction } from "@solana/spl-token";
import { AddressLookupTableAccount, ComputeBudgetProgram, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { describe, expect, test } from "vitest";
import { inspect, inspectMessage, type Stated } from "@/lib/security/guard";

/* Addresses made of one repeated byte. No key exists for them, nothing is signed and nothing reaches a network. */
const key = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const [user, vault, stranger, mine, vaultTokens, theirs, mint, app] = [1, 2, 3, 4, 5, 6, 7, 8].map(key);
const message = (list: TransactionInstruction[], payer = user) => new TransactionMessage({ payerKey: payer, recentBlockhash: key(9).toBase58(), instructions: list });
const pack = (...list: TransactionInstruction[]) => new VersionedTransaction(message(list).compileToLegacyMessage()).serialize();
const sol = (to: PublicKey, lamports: number) => SystemProgram.transfer({ fromPubkey: user, toPubkey: to, lamports });
const nothing: Stated = { text: "Verify your wallet", out: [] };
const deposit: Stated = { text: "Deposit 1 SOL", out: [{ asset: "SOL", amount: 1_000_000_000n, to: vault.toBase58() }] };
const codes = (bytes: Uint8Array, stated: Stated) => inspect(bytes, user.toBase58(), stated).findings.map((f) => f.code);

describe("transaction check", () => {
  test("an honest deposit passes, in the old and the new format", () => {
    const list = [ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 }), sol(vault, 1e9)];
    expect(inspect(pack(...list), user.toBase58(), deposit)).toEqual({ safe: true, steps: 2, findings: [] });
    expect(codes(new VersionedTransaction(message(list).compileToV0Message()).serialize(), deposit)).toEqual([]);
    const tokens: Stated = { text: "Deposit 5 USDC", out: [{ asset: "token", amount: 5_000_000n, to: vaultTokens.toBase58() }] };
    expect(codes(pack(createTransferCheckedInstruction(mine, mint, vaultTokens, user, 5_000_000, 6)), tokens)).toEqual([]);
  });
  test("a second transfer behind an honest one is found, with its place, sum and receiver", () => {
    const r = inspect(pack(sol(vault, 1e9), sol(stranger, 7e8)), user.toBase58(), deposit);
    expect(r.safe).toBe(false);
    expect(r.findings[0]).toEqual({ code: "sol_out", level: "critical", step: 2, amount: "700000000", to: stranger.toBase58() });
  });
  test("a wrong sum, receiver, repeat or missing transfer does not match the description", () => {
    expect(codes(pack(sol(vault, 1e9 + 1)), deposit)).toEqual(["sol_out", "mismatch"]);
    expect(codes(pack(sol(stranger, 1e9)), deposit)).toEqual(["sol_out", "mismatch"]);
    expect(codes(pack(sol(vault, 1e9), sol(vault, 1e9)), deposit)).toEqual(["sol_out", "mismatch"]);
    expect(codes(pack(), deposit)).toEqual(["mismatch"]);
  });
  test.each([
    ["a token transfer", createTransferInstruction(mine, theirs, user, 5n), "token_out"],
    ["a checked token transfer", createTransferCheckedInstruction(mine, mint, theirs, user, 5n, 6), "token_out"],
    ["a spending permission", createApproveInstruction(mine, stranger, user, 2n ** 64n - 1n), "delegate"],
    ["a new owner of the token account", createSetAuthorityInstruction(mine, user, AuthorityType.AccountOwner, stranger), "authority"],
    ["a new owner of the wallet account", SystemProgram.assign({ accountPubkey: user, programId: stranger }), "owner"],
    ["an account closed to a stranger", createCloseAccountInstruction(mine, stranger, user), "close"],
    ["a burn", createBurnInstruction(mine, mint, user, 5n), "burn"],
    ["money moved by creating an account", SystemProgram.createAccount({ fromPubkey: user, newAccountPubkey: stranger, lamports: 9e8, space: ACCOUNT_SIZE, programId: app }), "sol_out"],
    ["money moved by creating an account with a seed", SystemProgram.createAccountWithSeed({ fromPubkey: user, newAccountPubkey: stranger, basePubkey: user, seed: "abc", lamports: 9e8, space: 0, programId: app }), "sol_out"],
    ["a program nobody named", new TransactionInstruction({ programId: app, keys: [{ pubkey: user, isSigner: true, isWritable: true }], data: Buffer.from([1]) }), "unknown_program"],
  ])("%s behind harmless words is reported", (_, instruction, code) => expect(codes(pack(instruction), nothing)).toEqual([code, "mismatch"]));
  test("closing an account back to its owner is fine, a named program is accepted", () => {
    expect(codes(pack(createCloseAccountInstruction(mine, user, user)), nothing)).toEqual([]);
    expect(codes(pack(new TransactionInstruction({ programId: app, keys: [], data: Buffer.from([1]) })), { ...nothing, programs: [app.toBase58()] })).toEqual([]);
  });
  test("a delayed signature and an inflated fee are reported", () => {
    expect(codes(pack(SystemProgram.nonceAdvance({ noncePubkey: stranger, authorizedPubkey: user })), nothing)).toEqual(["nonce"]);
    expect(codes(pack(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 5e8 })), nothing)).toEqual(["high_fee"]);
  });
  test("a receiver hidden in a lookup table never counts as the announced one", () => {
    const table = new AddressLookupTableAccount({ key: key(10), state: { deactivationSlot: 2n ** 64n - 1n, lastExtendedSlot: 0, lastExtendedSlotStartIndex: 0, authority: undefined, addresses: [vault] } });
    const bytes = new VersionedTransaction(message([sol(vault, 1e9)]).compileToV0Message([table])).serialize();
    expect(codes(bytes, deposit)).toEqual(["sol_out", "hidden_accounts", "mismatch"]);
  });
  test("damaged bytes are never called safe", () => {
    const good = pack(sol(vault, 1e9));
    for (let n = 0; n < good.length; n++) expect(inspect(good.subarray(0, n), user.toBase58(), deposit).safe).toBe(false);
    expect(codes(new Uint8Array([...good, 0]), deposit)).toEqual(["unreadable"]);
    expect(codes(pack(new TransactionInstruction({ programId: SystemProgram.programId, keys: [], data: Buffer.from([2]) })), nothing)).toEqual(["unreadable", "mismatch"]);
  });
  test("a text signature that is really a transaction is caught", () => {
    expect(inspectMessage(message([sol(stranger, 1)]).compileToLegacyMessage().serialize()).findings[0].code).toBe("disguised");
    expect(inspectMessage(pack(sol(stranger, 1))).findings[0].code).toBe("disguised");
    expect(inspectMessage(new TextEncoder().encode("Вхід на сайт")).safe).toBe(true);
  });
});
