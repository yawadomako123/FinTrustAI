import type { TransactionInput, TransactionType } from "../types";

// Deterministic (seeded) stream of synthetic mobile-money transactions with real identities:
// a population of customers, each with their own phone, home city, balance and regular payees,
// so the behaviour checks (new recipient, velocity, mule fan-in, new device) have history to use.
// Scams are mixed in using the same techniques as the Red Team suite.
// The same seed always produces the same demo, so rehearsals are repeatable.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const CITIES = ["Accra", "Kumasi", "Tamale", "Takoradi", "Cape Coast", "Ho"];
const FAR_CITIES = ["Lagos", "Abidjan", "Lomé"];

interface Customer { id: string; device: string; city: string; balance: number; payees: string[] }

export function createSimulator(seed = 2026) {
  const rnd = mulberry32(seed);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const logAmount = (min: number, max: number) => round2(Math.exp(Math.log(min) + rnd() * (Math.log(max) - Math.log(min))));
  const acct = (p: string) => `${p}${Math.floor(1e7 + rnd() * 9e7)}`;
  const channel = () => pick<TransactionInput["channel"]>(["app", "app", "app", "ussd", "ussd", "agent"]);

  const customers: Customer[] = Array.from({ length: 160 }, () => ({
    id: acct("C"), device: acct("dev-"), city: pick(CITIES), balance: logAmount(20_000, 900_000), payees: [],
  }));
  customers.forEach((c) => { c.payees = [pick(customers).id, pick(customers).id, pick(customers).id].filter((p) => p !== c.id); });
  const merchants = Array.from({ length: 40 }, () => acct("M"));
  const muleHubs = [acct("C"), acct("C")]; // collection accounts used by a mule ring

  let n = 0, step = 1, ref = 100000;
  const session = Date.now().toString(36).toUpperCase().slice(-5); // references stay unique across restarts
  const queue: TransactionInput[] = []; // multi-step scams (split theft, mule ring) play out over several ticks

  const build = (c: Customer, type: TransactionType, amount: number, to: string, extra: Partial<TransactionInput> = {}, destBefore?: number): TransactionInput => {
    amount = round2(Math.min(amount, Math.max(c.balance, 1)));
    const old = c.balance;
    const isIn = type === "CASH_IN";
    c.balance = round2(isIn ? old + amount : Math.max(0, old - amount));
    const oldD = destBefore ?? (type === "PAYMENT" ? 0 : logAmount(500, 600_000));
    const merchant = type === "PAYMENT";
    return {
      transaction_type: type, amount, step,
      old_balance_origin: old, new_balance_origin: c.balance,
      old_balance_destination: oldD, new_balance_destination: merchant ? 0 : round2(isIn ? Math.max(0, oldD - amount) : oldD + amount),
      name_origin: c.id, name_destination: to,
      reference: `FT${session}${ref++}`, channel: channel(), device_id: c.device, location: c.city,
      ...extra,
    };
  };

  const scam = (): TransactionInput => {
    const v = pick(customers);
    if (v.balance < 5_000) v.balance = logAmount(80_000, 900_000);
    const kind = Math.floor(rnd() * 5);
    if (kind === 0) { // classic drain to a fresh mule that shows no change
      return build(v, pick(["TRANSFER", "CASH_OUT"]), v.balance, acct("C"), {}, 0);
    }
    if (kind === 1) { // account takeover: new phone, far city, 75% to a new account
      return build(v, "TRANSFER", v.balance * 0.75, acct("C"), { device_id: acct("dev-"), location: pick(FAR_CITIES), channel: "app" });
    }
    if (kind === 2) { // split theft: 5 pieces of 18% over the next ticks
      const mule = acct("C");
      const piece = v.balance * 0.18;
      const first = build(v, "TRANSFER", piece, mule);
      for (let i = 0; i < 4; i++) queue.push(build(v, "TRANSFER", piece, mule));
      return first;
    }
    if (kind === 3) { // mule ring: several victims pay the same hub
      const hub = pick(muleHubs);
      const victims = [v, pick(customers), pick(customers)];
      victims.slice(1).forEach((x) => { if (x.balance < 5_000) x.balance = logAmount(80_000, 600_000); queue.push(build(x, "TRANSFER", x.balance * 0.6, hub)); });
      return build(v, "TRANSFER", v.balance * 0.6, hub);
    }
    return build(v, "TRANSFER", v.balance * 0.9, acct("C")); // leave 10% behind
  };

  return function next(): TransactionInput {
    n++;
    if (n % 9 === 0) step++;
    if (queue.length && rnd() < 0.7) return queue.shift()!;
    if (n % 13 === 5 || rnd() < 0.02) return scam();

    const c = pick(customers);
    if (c.balance < 2_000 || rnd() < 0.08) return build(c, "CASH_IN", logAmount(5_000, 300_000), acct("A")); // top-up at an agent
    const r = rnd();
    if (r < 0.45) return build(c, "PAYMENT", logAmount(20, Math.min(25_000, c.balance * 0.4)), pick(merchants));
    if (r < 0.8) return build(c, "TRANSFER", logAmount(200, Math.min(60_000, c.balance * 0.35)), pick(c.payees)); // regular payee
    if (r < 0.9) return build(c, "TRANSFER", logAmount(200, Math.min(15_000, c.balance * 0.2)), acct("C")); // small, new person
    return build(c, "CASH_OUT", logAmount(1_000, Math.min(150_000, c.balance * 0.5)), acct("A"));
  };
}

export const SCENARIOS: { key: string; label: string; tx: TransactionInput }[] = [
  {
    key: "payment", label: "Everyday shop payment",
    tx: { transaction_type: "PAYMENT", amount: 420.5, step: 14, old_balance_origin: 5_300, new_balance_origin: 4_879.5, old_balance_destination: 0, new_balance_destination: 0 },
  },
  {
    key: "emptying", label: "Account-emptying transfer",
    tx: { transaction_type: "TRANSFER", amount: 845_000, step: 3, old_balance_origin: 845_000, new_balance_origin: 0, old_balance_destination: 0, new_balance_destination: 0 },
  },
  {
    key: "cashout", label: "Large cash-out",
    tx: { transaction_type: "CASH_OUT", amount: 310_000, step: 20, old_balance_origin: 520_000, new_balance_origin: 210_000, old_balance_destination: 45_000, new_balance_destination: 355_000 },
  },
];
