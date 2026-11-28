"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { createSimulator } from "@/lib/mock/simulator";
import type { ReviewDecision, ScoredTransaction, TransactionInput } from "@/lib/types";

// Runs the simulated transaction feed for the whole app, so the Overview and
// the Monitor show the same numbers and the stream keeps going between screens.
const KEEP = 250;
const SPEEDS = { slow: 3000, normal: 1600, fast: 700 } as const;
export type Speed = keyof typeof SPEEDS;

interface Totals {
  analysed: number;
  high: number;
  review: number;
  normal: number;
  volume: number;
  flaggedVolume: number;
}

interface StreamState {
  txs: ScoredTransaction[];
  totals: Totals;
  running: boolean;
  speed: Speed;
  error: string | null;
  setRunning: (v: boolean) => void;
  setSpeed: (s: Speed) => void;
  review: (id: string, decision: ReviewDecision) => void;
  submit: (t: TransactionInput) => Promise<ScoredTransaction>;
  profilesAssessed: number;
  businessesAssessed: number;
  countAssessment: (kind: "profile" | "business") => void;
}

const Ctx = createContext<StreamState | null>(null);
const ZERO: Totals = { analysed: 0, high: 0, review: 0, normal: 0, volume: 0, flaggedVolume: 0 };

export function StreamProvider({ children }: { children: ReactNode }) {
  const [txs, setTxs] = useState<ScoredTransaction[]>([]);
  const [totals, setTotals] = useState<Totals>(ZERO);
  const [running, setRunningState] = useState(true);
  const [speed, setSpeed] = useState<Speed>("normal");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [profilesAssessed, setProfiles] = useState(0);
  const [businessesAssessed, setBusinesses] = useState(0);
  const sim = useRef<ReturnType<typeof createSimulator> | null>(null);
  const seq = useRef(0);
  const busy = useRef(false);

  const add = useCallback(async (input: TransactionInput, at = new Date()) => {
    const score = await api.scoreTransaction(input);
    seq.current += 1;
    const tx: ScoredTransaction = {
      ...input,
      id: score.transaction_id ?? `TX-${String(100000 + seq.current)}`,
      timestamp: at.toISOString(),
      score,
    };
    setTxs((prev) => [tx, ...prev].slice(0, KEEP));
    setTotals((t) => ({
      analysed: t.analysed + 1,
      high: t.high + (score.risk_band === "high" ? 1 : 0),
      review: t.review + (score.risk_band === "review" ? 1 : 0),
      normal: t.normal + (score.risk_band === "normal" ? 1 : 0),
      volume: t.volume + input.amount,
      flaggedVolume: t.flaggedVolume + (score.risk_band === "normal" ? 0 : input.amount),
    }));
    return tx;
  }, []);

  const backfill = useCallback(async () => {
    if (!sim.current) sim.current = createSimulator(2026);
    const now = Date.now();
    try {
      for (let i = 30; i > 0; i--) await add(sim.current(), new Date(now - i * 4000));
      setError(null);
      setReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scoring service unavailable");
      setRunningState(false);
    }
  }, [add]);

  // Backfill a short history on first load so no screen starts empty.
  useEffect(() => {
    if (sim.current) return;
    void backfill();
  }, [backfill]);

  const setRunning = useCallback(
    (v: boolean) => {
      setRunningState(v);
      if (v && !ready) {
        void backfill();
      }
    },
    [ready, backfill],
  );

  useEffect(() => {
    if (!running || !ready) return;
    const id = setInterval(async () => {
      if (busy.current || !sim.current) return;
      busy.current = true;
      try {
        await add(sim.current());
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Scoring service unavailable");
        setRunningState(false);
      } finally {
        busy.current = false;
      }
    }, SPEEDS[speed]);
    return () => clearInterval(id);
  }, [running, ready, speed, add]);

  const review = useCallback((id: string, decision: ReviewDecision) => {
    setTxs((prev) => prev.map((t) => (t.id === id ? { ...t, review: { decision, at: new Date().toISOString() } } : t)));
    api
      .reviewTransaction(id, decision)
      .catch((e) => setError(`Decision not saved: ${e instanceof Error ? e.message : "API error"}`));
  }, []);

  const countAssessment = useCallback((kind: "profile" | "business") => {
    if (kind === "profile") setProfiles((n) => n + 1);
    else setBusinesses((n) => n + 1);
  }, []);

  const value = useMemo<StreamState>(
    () => ({
      txs,
      totals,
      running,
      speed,
      error,
      setRunning,
      setSpeed,
      review,
      submit: (t) => add(t),
      profilesAssessed,
      businessesAssessed,
      countAssessment,
    }),
    [txs, totals, running, speed, error, setRunning, review, add, profilesAssessed, businessesAssessed, countAssessment],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStream() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStream must be used inside StreamProvider");
  return v;
}
