"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { createSimulator } from "@/lib/mock/simulator";
import type { ReplayTransaction, ReviewDecision, ScoredTransaction, TransactionInput } from "@/lib/types";

// Runs the transaction feed for the whole app, so the Overview and the Monitor
// show the same numbers and the stream keeps going between screens.
// Two sources:
//  - "simulated": our synthetic generator (always available)
//  - "replay":    real PaySim test transactions the model never saw, with true labels,
//                 so every decision can be marked right or wrong on screen.
const KEEP = 250;
const SPEEDS = { slow: 3000, normal: 1600, fast: 700, turbo: 150 } as const;
export type Speed = keyof typeof SPEEDS;
export type FeedMode = "simulated" | "replay";

<<<<<<< HEAD
interface Totals {
  analysed: number;
  high: number;
  review: number;
  normal: number;
  volume: number;
  flaggedVolume: number;
}
=======
export interface Totals {
  analysed: number; high: number; review: number; normal: number; volume: number; flaggedVolume: number;
  // replay only: outcome of the HIGH-RISK decision against the true label (matches the evaluated threshold)
  tp: number; fp: number; fn: number; tn: number; fraudSentToReview: number;
}

export interface ReplayState { status: "idle" | "loading" | "ready" | "done" | "error"; total: number; position: number; note: string; error?: string }
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace

interface StreamState {
  txs: ScoredTransaction[];
  totals: Totals;
  running: boolean;
  speed: Speed;
  error: string | null;
  mode: FeedMode;
  replay: ReplayState;
  setMode: (m: FeedMode) => void;
  restart: () => void;
  setRunning: (v: boolean) => void;
  setSpeed: (s: Speed) => void;
  review: (id: string, decision: ReviewDecision) => void;
  submit: (t: TransactionInput) => Promise<ScoredTransaction>;
  profilesAssessed: number;
  businessesAssessed: number;
  countAssessment: (kind: "profile" | "business") => void;
  thresholds: { review: number; high: number };
}

const Ctx = createContext<StreamState | null>(null);
const ZERO: Totals = { analysed: 0, high: 0, review: 0, normal: 0, volume: 0, flaggedVolume: 0, tp: 0, fp: 0, fn: 0, tn: 0, fraudSentToReview: 0 };
const NO_REPLAY: ReplayState = { status: "idle", total: 0, position: 0, note: "" };

export function StreamProvider({ children }: { children: ReactNode }) {
  const [txs, setTxs] = useState<ScoredTransaction[]>([]);
  const [totals, setTotals] = useState<Totals>(ZERO);
  const [running, setRunningState] = useState(true);
  const [speed, setSpeed] = useState<Speed>("normal");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [mode, setModeState] = useState<FeedMode>("simulated");
  const [replay, setReplay] = useState<ReplayState>(NO_REPLAY);
  const [profilesAssessed, setProfiles] = useState(0);
  const [businessesAssessed, setBusinesses] = useState(0);
  const [thresholds, setThresholds] = useState({ review: 0.3, high: 0.7 });
  const sim = useRef<ReturnType<typeof createSimulator> | null>(null);
  const replayRows = useRef<ReplayTransaction[]>([]);
  const replayIdx = useRef(0);
  const generation = useRef(0); // bumps on every reset so late results from the old feed are dropped
  const seq = useRef(0);
  const busy = useRef(false);

  const add = useCallback(async (input: TransactionInput, at = new Date(), actual?: boolean) => {
    const gen = generation.current;
    const score = await api.scoreTransaction(input); // the true label is never sent to the model
    if (gen !== generation.current) throw new Error("stale");
    seq.current += 1;
<<<<<<< HEAD
    const tx: ScoredTransaction = {
      ...input,
      id: score.transaction_id ?? `TX-${String(100000 + seq.current)}`,
      timestamp: at.toISOString(),
      score,
    };
=======
    const tx: ScoredTransaction = { ...input, id: score.transaction_id ?? `TX-${String(100000 + seq.current)}`, timestamp: at.toISOString(), score, actual_fraud: actual };
    const high = score.risk_band === "high";
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
    setTxs((prev) => [tx, ...prev].slice(0, KEEP));
    setTotals((t) => ({
      analysed: t.analysed + 1,
      high: t.high + (high ? 1 : 0),
      review: t.review + (score.risk_band === "review" ? 1 : 0),
      normal: t.normal + (score.risk_band === "normal" ? 1 : 0),
      volume: t.volume + input.amount,
      flaggedVolume: t.flaggedVolume + (score.risk_band === "normal" ? 0 : input.amount),
      tp: t.tp + (actual === true && high ? 1 : 0),
      fp: t.fp + (actual === false && high ? 1 : 0),
      fn: t.fn + (actual === true && !high ? 1 : 0),
      tn: t.tn + (actual === false && !high ? 1 : 0),
      fraudSentToReview: t.fraudSentToReview + (actual === true && score.risk_band === "review" ? 1 : 0),
    }));
    return tx;
  }, []);

<<<<<<< HEAD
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
=======
  const reset = useCallback(() => {
    generation.current += 1;
    busy.current = false;
    setTxs([]);
    setTotals(ZERO);
    setError(null);
  }, []);

  // The cut-offs come from the model actually loaded in the API (trained ones differ from the demo rules).
  useEffect(() => {
    api.health().then((h) => setThresholds({ review: h.threshold_review, high: h.threshold_high })).catch(() => {});
  }, []);

  // Backfill a short simulated history on first load so no screen starts empty.
  useEffect(() => {
    if (sim.current) return;
    sim.current = createSimulator(2026);
    const now = Date.now();
    (async () => {
      try {
        for (let i = 30; i > 0; i--) await add(sim.current!(), new Date(now - i * 4000));
        setReady(true);
      } catch (e) {
        if (e instanceof Error && e.message === "stale") { setReady(true); return; }
        setError(e instanceof Error ? e.message : "Scoring service unavailable");
        setRunning(false);
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
      }
    },
    [ready, backfill],
  );

  const loadReplay = useCallback(async () => {
    reset();
    replayIdx.current = 0;
    setReplay({ ...NO_REPLAY, status: "loading" });
    try {
      const set = await api.replay();
      replayRows.current = set.transactions;
      setReplay({ status: "ready", total: set.transactions.length, position: 0, note: set.note });
      setReady(true);
      setRunning(true);
    } catch (e) {
      replayRows.current = [];
      setReplay({ ...NO_REPLAY, status: "error", error: e instanceof Error ? e.message : "Could not load the replay set" });
      setRunning(false);
    }
  }, [reset]);

  const setMode = useCallback((m: FeedMode) => {
    setModeState(m);
    if (m === "replay") { void loadReplay(); return; }
    reset();
    sim.current = createSimulator(2026);
    setReplay(NO_REPLAY);
    setReady(true);
    setRunning(true);
  }, [loadReplay, reset]);

  const restart = useCallback(() => setMode(mode), [mode, setMode]);

  useEffect(() => {
    if (!running || !ready) return;
    if (mode === "replay" && replay.status !== "ready") return;
    const id = setInterval(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
<<<<<<< HEAD
        await add(sim.current());
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Scoring service unavailable");
        setRunningState(false);
      } finally {
        busy.current = false;
      }
=======
        if (mode === "replay") {
          const row = replayRows.current[replayIdx.current];
          if (!row) { setReplay((r) => ({ ...r, status: "done" })); setRunning(false); return; }
          replayIdx.current += 1;
          const { is_fraud, ...input } = row;
          await add(input, new Date(), is_fraud);
          setReplay((r) => ({ ...r, position: replayIdx.current }));
        } else if (sim.current) {
          await add(sim.current());
        }
        setError(null);
      } catch (e) {
        if (!(e instanceof Error && e.message === "stale")) {
          setError(e instanceof Error ? e.message : "Scoring service unavailable");
          setRunning(false);
        }
      } finally { busy.current = false; }
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace
    }, SPEEDS[speed]);
    return () => clearInterval(id);
  }, [running, ready, speed, add, mode, replay.status]);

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

<<<<<<< HEAD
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
=======
  const value = useMemo<StreamState>(() => ({
    txs, totals, running, speed, error, mode, replay, setMode, restart, setRunning, setSpeed, review, submit: (t) => add(t),
    profilesAssessed, businessesAssessed, countAssessment, thresholds,
  }), [txs, totals, running, speed, error, mode, replay, setMode, restart, review, add, profilesAssessed, businessesAssessed, countAssessment, thresholds]);
>>>>>>> 424dd416c6d5d00bc08831671fb1344826f3eace

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStream() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useStream must be used inside StreamProvider");
  return v;
}
