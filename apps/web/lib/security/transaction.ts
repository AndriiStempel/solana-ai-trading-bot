/** Reads a serialized Solana transaction without any network call. It never signs or sends anything. */
const ABC = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(bytes: Uint8Array): string {
  let n = bytes.reduce((a, b) => a * 256n + BigInt(b), 0n);
  let out = "";
  for (; n > 0n; n /= 58n) out = ABC[Number(n % 58n)] + out;
  for (const b of bytes) {
    if (b) break;
    out = `1${out}`;
  }
  return out;
}

export type Instruction = { program: string | null; /** null where the address sits in a lookup table and cannot be read offline. */ accounts: (string | null)[]; data: Uint8Array };
export type Transaction = { signers: string[]; keys: (string | null)[]; lookups: number; instructions: Instruction[] };

class Reader {
  at = 0;
  constructor(readonly b: Uint8Array) {}
  take(n: number) {
    if (this.at + n > this.b.length) throw new Error("truncated");
    return this.b.subarray(this.at, (this.at += n));
  }
  byte = () => this.take(1)[0];
  /** Solana's compact length: seven bits a byte, three bytes at most. */
  length() {
    let v = 0;
    for (let i = 0; i < 3; i++) {
      const b = this.byte();
      v |= (b & 127) << (7 * i);
      if (!(b & 128)) return v;
    }
    throw new Error("length");
  }
}

export function readMessage(bytes: Uint8Array): Transaction {
  const r = new Reader(bytes);
  let head = r.byte();
  const versioned = head >= 128;
  if (versioned) {
    if (head !== 128) throw new Error("version");
    head = r.byte();
  }
  r.take(2);
  const fixed = Array.from({ length: r.length() }, () => base58(r.take(32)));
  if (!head || head > fixed.length) throw new Error("header");
  r.take(32);
  const raw = Array.from({ length: r.length() }, () => ({ program: r.byte(), accounts: [...r.take(r.length())], data: r.take(r.length()).slice() }));
  let lookups = 0;
  let extra = 0;
  if (versioned) {
    lookups = r.length();
    for (let i = 0; i < lookups; i++) {
      r.take(32);
      for (let k = 0; k < 2; k++) {
        const n = r.length();
        r.take(n);
        extra += n;
      }
    }
  }
  if (r.at !== bytes.length) throw new Error("trailing bytes");
  const keys: (string | null)[] = [...fixed, ...Array<null>(extra).fill(null)];
  const key = (i: number) => {
    if (i >= keys.length) throw new Error("index");
    return keys[i];
  };
  return { signers: fixed.slice(0, head), keys, lookups, instructions: raw.map((x) => ({ program: key(x.program), accounts: x.accounts.map(key), data: x.data })) };
}

export function readTransaction(bytes: Uint8Array): Transaction {
  const r = new Reader(bytes);
  r.take(64 * r.length());
  return readMessage(bytes.subarray(r.at));
}
