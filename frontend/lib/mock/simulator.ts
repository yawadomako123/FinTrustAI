import type { TransactionInput, TransactionType } from "../types";

// Deterministic (seeded) stream of synthetic PaySim-style transactions.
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

export function createSimulator(seed = 2026) {
  const rnd = mulberry32(seed);
  let n = 0;
  let step = 1;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const acct = (p: "C" | "M") => `${p}${Math.floor(1e8 + rnd() * 9e8)}`;
  const logAmount = (min: number, max: number) => round2(Math.exp(Math.log(min) + rnd() * (Math.log(max) - Math.log(min))));

  return function next(): TransactionInput {
    n++;
    if (n % 9 === 0) step++;
    // every 13th transaction (plus some randomness) follows a fraud-like pattern
    const fraudLike = n % 13 === 5 || rnd() < 0.03;
    if (fraudLike) {
      const type: TransactionType = rnd() < 0.5 ? "TRANSFER" : "CASH_OUT";
      const bal = logAmount(40_000, 2_500_000);
      const oldD = type === "TRANSFER" ? 0 : logAmount(1_000, 300_000);
      return {
        transaction_type: type, amount: bal, step,
        old_balance_origin: bal, new_balance_origin: 0,
        old_balance_destination: oldD,
        new_balance_destination: type === "TRANSFER" ? 0 : round2(oldD + bal),
        name_origin: acct("C"), name_destination: acct("C"),
      };
    }
    // borderline cases: big but legitimate-looking transfers
    if (rnd() < 0.08) {
      const amount = logAmount(150_000, 900_000);
      const old = amount + logAmount(5_000, 400_000);
      const oldD = logAmount(10_000, 600_000);
      return {
        transaction_type: pick<TransactionType>(["TRANSFER", "CASH_OUT"]), amount, step,
        old_balance_origin: round2(old), new_balance_origin: round2(old - amount),
        old_balance_destination: oldD, new_balance_destination: round2(oldD + amount),
        name_origin: acct("C"), name_destination: acct("C"),
      };
    }
    const type = pick<TransactionType>(["PAYMENT", "PAYMENT", "PAYMENT", "CASH_IN", "CASH_OUT", "TRANSFER", "DEBIT"]);
    const amount = type === "PAYMENT" || type === "DEBIT" ? logAmount(5, 25_000) : logAmount(200, 180_000);
    const old = round2(amount * (1 + rnd() * 6));
    const isIn = type === "CASH_IN";
    const merchant = type === "PAYMENT";
    const oldD = merchant ? 0 : logAmount(500, 800_000);
    return {
      transaction_type: type, amount, step,
      old_balance_origin: old, new_balance_origin: round2(isIn ? old + amount : old - amount),
      old_balance_destination: oldD, new_balance_destination: merchant ? 0 : round2(isIn ? Math.max(0, oldD - amount) : oldD + amount),
      name_origin: acct("C"), name_destination: acct(merchant ? "M" : "C"),
    };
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
