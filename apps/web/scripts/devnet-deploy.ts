/*
 * Puts a compiled program on the test network, or replaces it there. Refuses every other network.
 * Run: npm run devnet:deploy -- <keys folder> vault   (or test_swap)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction } from "@solana/web3.js";
import { confirmed, DEVNET, onDevnet } from "./devnet";

const [folder, name] = process.argv.slice(2);
const key = (file: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(folder, `${file}.json`), "utf8")) as number[]));
const payer = key("deployer");
const program = key(name === "vault" ? "vault-program" : "swap-program");
const elf = readFileSync(`../../contracts/bin/${name}.so`);

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const at = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const load = (keys: ReturnType<typeof at>[], ...data: Buffer[]) => new TransactionInstruction({ programId: LOADER, keys, data: Buffer.concat(data) });

const net = new Connection(DEVNET, "confirmed");
await onDevnet(net);
const buffer = Keypair.generate();
const rent = await net.getMinimumBalanceForRentExemption(37 + elf.length);
console.log("buffer", buffer.publicKey.toBase58(), elf.length, "bytes, rent", rent / 1e9, "SOL");
await confirmed(net, [payer, buffer], [
  SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: buffer.publicKey, lamports: rent, space: 37 + elf.length, programId: LOADER }),
  load([at(buffer.publicKey, true), at(payer.publicKey)], u32(0)),
]);

/* Pieces may arrive in any order, so they go out together. What is missing afterwards is sent again. */
const SIZE = 960;
for (let round = 0; ; round++) {
  const have = (await net.getAccountInfo(buffer.publicKey, "confirmed"))!.data.subarray(37);
  const left = Array.from({ length: Math.ceil(elf.length / SIZE) }, (_, i) => i * SIZE).filter((o) => !have.subarray(o, o + SIZE).equals(elf.subarray(o, o + SIZE)));
  console.log("pieces left", left.length);
  if (!left.length) break;
  if (round > 12) throw new Error("the network does not take the program");
  const { blockhash } = await net.getLatestBlockhash("confirmed");
  for (let i = 0; i < left.length; i += 8) {
    await Promise.all(left.slice(i, i + 8).map((o) => {
      const part = elf.subarray(o, o + SIZE);
      const tx = new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash }).add(load([at(buffer.publicKey, true), at(payer.publicKey, false, true)], u32(1), u32(o), u64(part.length), part));
      tx.sign(payer);
      return net.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 }).catch(() => null);
    }));
    await new Promise((r) => setTimeout(r, 350));
  }
  await new Promise((r) => setTimeout(r, 6_000));
}

const [data] = PublicKey.findProgramAddressSync([program.publicKey.toBuffer()], LOADER);
const tail = [at(SYSVAR_RENT_PUBKEY), at(SYSVAR_CLOCK_PUBKEY)];
const old = await net.getAccountInfo(program.publicKey, "confirmed");
const sig = old
  ? await confirmed(net, [payer], [load([at(data, true), at(program.publicKey, true), at(buffer.publicKey, true), at(payer.publicKey, true), ...tail, at(payer.publicKey, false, true)], u32(3))])
  : await confirmed(net, [payer, program], [
      SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: program.publicKey, lamports: await net.getMinimumBalanceForRentExemption(36), space: 36, programId: LOADER }),
      load([at(payer.publicKey, true, true), at(data, true), at(program.publicKey, true), at(buffer.publicKey, true), ...tail, at(SystemProgram.programId), at(payer.publicKey, false, true)], u32(2), u64(elf.length)),
    ]);
console.log(old ? "replaced" : "deployed", program.publicKey.toBase58(), sig, "left", (await net.getBalance(payer.publicKey)) / 1e9, "SOL");
