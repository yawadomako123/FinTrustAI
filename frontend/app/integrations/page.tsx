"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight, Check, CircleAlert, Copy, KeyRound, Link2, Plug, RefreshCw, Send, ShieldCheck, Trash2, Webhook,
} from "lucide-react";
import { API_BASE, API_MODE, AuthError, adminToken, api } from "@/lib/api";
import { money, pct, time, typeLabel } from "@/lib/format";
import type { AppTransaction, ConnectedApp, NewAppSecrets, NotifyOn, ReceivedWebhook, WebhookDelivery } from "@/lib/types";
import { Button, Card, Notice, PageHeader, RiskBadge, Stat, fieldCls, labelCls } from "@/components/ui";

const TEST_RECEIVER = (id: string) => `${API_BASE}/api/webhook-test/${id}`;

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
      className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2.5 text-[12px] font-medium text-ink transition hover:border-brand/50"
    >
      {done ? <Check size={13} className="text-ok" aria-hidden /> : <Copy size={13} aria-hidden />}
      {done ? "Copied" : label}
    </button>
  );
}

function SecretRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className={labelCls}>{label}</div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-lg border border-line bg-bg/60 px-3 py-2 font-mono text-[12.5px] text-ink">{value}</code>
        <CopyButton text={value} />
      </div>
    </div>
  );
}

function Pill({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
      {children}
    </span>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleDateString();
};

// ---------------------------------------------------------------------------------------------------
export default function IntegrationsPage() {
  const [apps, setApps] = useState<ConnectedApp[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<NewAppSecrets | null>(null);
  const [needToken, setNeedToken] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await api.integrations.apps();
      setApps(list);
      setNeedToken(false);
      setError(null);
      setSelected((s) => s ?? list.find((a) => !a.revoked_at)?.id ?? list[0]?.id ?? null);
    } catch (e) {
      if (e instanceof AuthError) setNeedToken(true);
      else setError(e instanceof Error ? e.message : "Could not load connected apps");
    }
  }, []);

  useEffect(() => {
    if (API_MODE !== "live") return;
    const first = setTimeout(load, 0);
    const id = setInterval(load, 5000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [load]);

  const app = apps?.find((a) => a.id === selected) ?? null;
  const live = apps?.filter((a) => !a.revoked_at) ?? [];
  const totals = live.reduce(
    (t, a) => ({ scored: t.scored + (a.scored ?? 0), flagged: t.flagged + (a.flagged ?? 0), open: t.open + (a.open_alerts ?? 0),
      fraud: t.fraud + (a.confirmed_fraud ?? 0), genuine: t.genuine + (a.confirmed_genuine ?? 0) }),
    { scored: 0, flagged: 0, open: 0, fraud: 0, genuine: 0 },
  );

  return (
    <>
      <PageHeader
        eyebrow={<span className="inline-flex items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11.5px] font-medium text-brand"><Plug size={12} aria-hidden />Integration API v1</span>}
        title="Integrations"
        lead="Connect a mobile-money wallet, bank or payment app. It sends each payment to FinTrust before the money moves, and FinTrust tells it straight away when a payment looks like fraud."
        actions={API_MODE === "live" && <a href={`${API_BASE}/docs#/Integration%20API%20(v1)`} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-line bg-panel-2/80 px-3.5 text-[13.5px] font-medium text-ink transition hover:border-white/20">API reference <ArrowRight size={14} aria-hidden /></a>}
      />

      <HowItWorks />

      {API_MODE !== "live" ? (
        <div className="mt-5"><Notice tone="warn">Integrations need the FinTrust API. Set <code className="font-mono">NEXT_PUBLIC_API_URL</code> and start the backend.</Notice></div>
      ) : needToken ? (
        <AdminTokenForm onSaved={load} />
      ) : (
        <>
          {error && <div className="mt-5"><Notice tone="warn">{error}</Notice></div>}

          <div className="mt-5 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
            <Stat label="Connected apps" value={live.length} tone="brand" icon={<Plug size={16} className="text-brand" />} sub={`${(apps?.length ?? 0) - live.length} revoked`} />
            <Stat label="Payments scored" value={totals.scored.toLocaleString()} icon={<ShieldCheck size={16} />} sub="Sent by connected apps" />
            <Stat label="Open alerts" value={totals.open} tone={totals.open ? "bad" : "ok"} icon={<CircleAlert size={16} />} sub={`${totals.flagged} flagged in total`} />
            <Stat label="Outcomes reported" value={totals.fraud + totals.genuine} tone="ink" sub={`${totals.fraud} confirmed fraud · ${totals.genuine} genuine`} />
          </div>

          {secrets && <SecretsCard secrets={secrets} onDone={() => setSecrets(null)} />}

          <div className="mt-5 grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
            <div className="space-y-5">
              <ConnectForm onCreated={(s) => { setSecrets(s); setSelected(s.id); void load(); }} />
              <Card title="Connected apps">
                {!apps ? <p className="text-[13px] text-muted">Loading…</p> : apps.length === 0 ? (
                  <p className="text-[13px] text-muted">No apps yet. Connect one above to get an API key.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {apps.map((a) => (
                      <li key={a.id}>
                        <button type="button" onClick={() => setSelected(a.id)}
                          className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left transition ${selected === a.id ? "border-brand/40 bg-brand-soft/40" : "border-line bg-panel-2/40 hover:border-white/15"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[13.5px] font-semibold ${a.revoked_at ? "text-muted line-through" : "text-ink"}`}>{a.name}</span>
                            {a.open_alerts ? <span className="tabular rounded-full bg-bad-soft px-1.5 text-[11px] font-semibold text-bad">{a.open_alerts}</span> : null}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-muted">
                            <span>{a.key_prefix}…</span><span>·</span><span>{(a.scored ?? 0).toLocaleString()} scored</span><span>·</span><span>{ago(a.last_used_at)}</span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {app ? <AppDetail key={app.id} app={app} onChanged={load} onSecrets={setSecrets} /> : (
              <Card><p className="py-10 text-center text-[13.5px] text-muted">Connect an app to see its traffic, alerts and webhooks here.</p></Card>
            )}
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------
function HowItWorks() {
  const steps = [
    { n: 1, title: "Payment starts", body: <>Your server sends it to <code className="font-mono text-ink">POST /v1/score</code> with your API key, before moving the money.</> },
    { n: 2, title: "FinTrust answers in ~15 ms", body: <>Risk band, <b className="text-ink">allow / review / hold</b>, and plain-language reasons.</> },
    { n: 3, title: "Alerts come back", body: <>A signed <code className="font-mono text-ink">transaction.flagged</code> webhook, then <code className="font-mono text-ink">transaction.reviewed</code> when a reviewer decides.</> },
    { n: 4, title: "You report the outcome", body: <>Confirmed fraud or genuine, via <code className="font-mono text-ink">/outcome</code>. This measures live accuracy and trains the next model.</> },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {steps.map((s) => (
        <div key={s.n} className="rounded-2xl border border-line bg-panel/70 p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-soft text-[12px] font-semibold text-brand ring-1 ring-inset ring-brand/30">{s.n}</span>
            <span className="text-[13.5px] font-semibold text-ink">{s.title}</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{s.body}</p>
        </div>
      ))}
    </div>
  );
}

function AdminTokenForm({ onSaved }: { onSaved: () => void }) {
  const [token, setToken] = useState("");
  return (
    <div className="mt-5 max-w-lg">
      <Card title="Admin token required" description="This FinTrust server protects app management. Enter the admin token (FINTRUST_ADMIN_TOKEN) to continue. It is kept for this browser tab only.">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (token.trim()) { adminToken.set(token.trim()); onSaved(); } }}>
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} className={fieldCls} aria-label="Admin token" placeholder="Admin token" />
          <Button type="submit">Continue</Button>
        </form>
      </Card>
    </div>
  );
}

function ConnectForm({ onCreated }: { onCreated: (s: NewAppSecrets) => void }) {
  const [name, setName] = useState("");
  const [useTest, setUseTest] = useState(true);
  const [url, setUrl] = useState("");
  const [notify, setNotify] = useState<NotifyOn>("review");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      let created = await api.integrations.create({ name: name.trim(), webhook_url: useTest ? null : url.trim() || null, notify_on: notify });
      if (useTest) {
        // the built-in receiver's address includes the new app's id, so it is set right after creation
        const updated = await api.integrations.update(created.id, { webhook_url: TEST_RECEIVER(created.id) });
        created = { ...created, ...updated };
      }
      onCreated(created);
      setName(""); setUrl("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not create the app");
    } finally { setBusy(false); }
  }

  return (
    <Card title="Connect an app" description="Creates an API key and a webhook secret for one app.">
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor="app-name" className={labelCls}>App name</label>
          <input id="app-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} placeholder="e.g. Kwik Wallet (production)" />
        </div>
        <fieldset>
          <legend className={labelCls}>Where should alerts go?</legend>
          <label className="flex cursor-pointer items-start gap-2 py-1 text-[13px]">
            <input type="radio" checked={useTest} onChange={() => setUseTest(true)} className="mt-0.5 accent-[var(--brand)]" />
            <span><span className="text-ink">Built-in test receiver</span><span className="block text-[12px] text-muted">Try webhooks without running a server.</span></span>
          </label>
          <label className="flex cursor-pointer items-start gap-2 py-1 text-[13px]">
            <input type="radio" checked={!useTest} onChange={() => setUseTest(false)} className="mt-0.5 accent-[var(--brand)]" />
            <span className="text-ink">My server (HTTPS URL), or none</span>
          </label>
          {!useTest && <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} className={`${fieldCls} mt-1`} placeholder="https://wallet.example.com/fintrust-webhook" aria-label="Webhook URL" />}
        </fieldset>
        <div>
          <label htmlFor="notify" className={labelCls}>Send a webhook for</label>
          <select id="notify" value={notify} onChange={(e) => setNotify(e.target.value as NotifyOn)} className={fieldCls}>
            <option value="review">Review and high-risk payments</option>
            <option value="high">High-risk payments only</option>
          </select>
        </div>
        {err && <p className="text-[12.5px] text-bad">{err}</p>}
        <Button type="submit" disabled={busy || !name.trim()} className="w-full"><KeyRound size={15} aria-hidden />{busy ? "Creating…" : "Create API key"}</Button>
      </form>
    </Card>
  );
}

function SecretsCard({ secrets, onDone }: { secrets: NewAppSecrets; onDone: () => void }) {
  return (
    <section className="mt-5 rounded-2xl border border-brand/40 bg-brand-soft/30 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-ink">{secrets.name}: save these now</h2>
          <p className="mt-0.5 text-[13px] text-muted">The API key is shown only once. FinTrust stores just a fingerprint of it. Keep it on your server, never in a mobile app or web page.</p>
        </div>
        <Button variant="outline" onClick={onDone}>I&apos;ve saved them</Button>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <SecretRow label="API key" value={secrets.api_key} />
        {secrets.webhook_secret && <SecretRow label="Webhook secret (to check signatures)" value={secrets.webhook_secret} />}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------
type Tab = "activity" | "webhooks" | "quickstart" | "settings";

function AppDetail({ app, onChanged, onSecrets }: { app: ConnectedApp; onChanged: () => void; onSecrets: (s: NewAppSecrets) => void }) {
  const [tab, setTab] = useState<Tab>("activity");
  const tabs: [Tab, string][] = [["activity", "Activity"], ["webhooks", "Webhooks"], ["quickstart", "Quick start"], ["settings", "Settings"]];
  const precision = (app.confirmed_fraud ?? 0) + (app.confirmed_genuine ?? 0);

  return (
    <Card
      title={<span className="inline-flex items-center gap-2">{app.name}{app.revoked_at && <Pill ok={false}>Revoked</Pill>}</span>}
      description={<span className="font-mono text-[12px]">{app.id} · key {app.key_prefix}… · last used {ago(app.last_used_at)}</span>}
      aside={precision > 0 ? <span className="rounded-full border border-line bg-panel-2 px-2.5 py-1 text-[12px] text-muted">Confirmed outcomes: <b className="text-ink">{app.confirmed_fraud}</b> fraud · <b className="text-ink">{app.confirmed_genuine}</b> genuine</span> : undefined}
    >
      <div role="tablist" className="mb-4 flex flex-wrap gap-1.5 border-b border-line/80 pb-3">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-8 cursor-pointer rounded-full px-3 text-[12.5px] font-medium transition ${tab === k ? "bg-brand-soft text-brand ring-1 ring-inset ring-brand/30" : "border border-line bg-panel-2/60 text-muted hover:text-ink"}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === "activity" && <Activity app={app} />}
      {tab === "webhooks" && <Webhooks app={app} />}
      {tab === "quickstart" && <QuickStart app={app} />}
      {tab === "settings" && <Settings app={app} onChanged={onChanged} onSecrets={onSecrets} />}
    </Card>
  );
}

function usePoll<T>(fn: () => Promise<T>, ms = 4000): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () => fn().then((d) => alive && setData(d)).catch(() => {});
    run();
    const id = setInterval(run, ms);
    return () => { alive = false; clearInterval(id); };
  }, [fn, ms]);
  return data;
}

function Activity({ app }: { app: ConnectedApp }) {
  const fetcher = useCallback(() => api.integrations.transactions(app.id), [app.id]);
  const rows = usePoll<AppTransaction[]>(fetcher);
  if (!rows) return <p className="text-[13px] text-muted">Loading…</p>;
  if (rows.length === 0) return (
    <div className="rounded-xl border border-dashed border-line px-4 py-10 text-center text-[13.5px] text-muted">
      No payments from this app yet. Use the <b className="text-ink">Quick start</b> tab to send the first one.
    </div>
  );
  return (
    <div className="overflow-x-auto">
      <table className="tabular w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-wider text-muted">
            <th className="py-2 pr-2 font-medium">Reference</th><th className="px-2 py-2 font-medium">Type</th>
            <th className="px-2 py-2 text-right font-medium">Amount</th><th className="px-2 py-2 font-medium">Risk</th>
            <th className="px-2 py-2 font-medium">Action</th><th className="py-2 pl-2 font-medium">Follow-up</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line/60">
          {rows.map((r) => {
            const t = r.score;
            const tx = r.transaction;
            return (
              <tr key={r.transaction_id}>
                <td className="py-2 pr-2"><div className="font-mono text-[12px] text-ink">{r.reference}</div><div className="text-[11px] text-muted">{time(r.created_at)} · {r.transaction_id}</div></td>
                <td className="px-2">{typeLabel(tx.transaction_type)}</td>
                <td className="px-2 text-right">{money(tx.amount)}</td>
                <td className="px-2"><div className="flex items-center gap-2"><RiskBadge band={t.risk_band} /><span className="font-mono text-[11.5px] text-muted">{pct(t.probability, 0)}</span></div></td>
                <td className="px-2 capitalize">{t.recommended_action}</td>
                <td className="py-2 pl-2 text-[12px]">
                  {r.outcome ? <Pill ok={r.outcome.outcome === "genuine"}>{r.outcome.outcome === "fraud" ? "Confirmed fraud" : "Confirmed genuine"}</Pill>
                    : r.review ? <span className="capitalize text-ink">Reviewer: {r.review.decision}</span>
                    : t.risk_band !== "normal" ? <span className="font-medium text-bad">Open alert</span> : <span className="text-muted">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Webhooks({ app }: { app: ConnectedApp }) {
  const fd = useCallback(() => api.integrations.deliveries(app.id), [app.id]);
  const fr = useCallback(() => api.integrations.received(app.id), [app.id]);
  const deliveries = usePoll<WebhookDelivery[]>(fd);
  const received = usePoll<ReceivedWebhook[]>(fr);
  const [test, setTest] = useState<string | null>(null);
  const usesTestReceiver = app.webhook_url === TEST_RECEIVER(app.id);

  async function sendTest() {
    setTest("Sending…");
    try {
      const r = await api.integrations.testWebhook(app.id);
      setTest(r.ok ? `Delivered (HTTP ${r.status_code})` : `Failed after ${r.attempts} attempt(s): ${r.error}`);
    } catch (e) { setTest(e instanceof Error ? e.message : "Failed"); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel-2/40 px-3.5 py-3">
        <div className="min-w-0 text-[13px]">
          <div className="flex items-center gap-1.5 text-muted"><Webhook size={14} aria-hidden />Sending to</div>
          <div className="truncate font-mono text-[12.5px] text-ink">{app.webhook_url ?? "No webhook URL (the app polls /v1/alerts instead)"}</div>
        </div>
        <div className="flex items-center gap-2">
          {test && <span className="text-[12.5px] text-muted">{test}</span>}
          <Button variant="outline" onClick={sendTest} disabled={!app.webhook_url || !!app.revoked_at}><Send size={14} aria-hidden />Send test event</Button>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-[13.5px] font-semibold text-ink">Delivery log</h3>
        {!deliveries?.length ? <p className="text-[13px] text-muted">Nothing sent yet. Webhooks go out when a payment is flagged or a reviewer decides.</p> : (
          <ul className="divide-y divide-line/60 rounded-xl border border-line">
            {deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[12.5px]">
                <span className="flex items-center gap-2"><Pill ok={d.ok}>{d.ok ? `HTTP ${d.status_code}` : "Failed"}</Pill><span className="font-mono text-ink">{d.event}</span>{d.transaction_id && <span className="font-mono text-muted">{d.transaction_id}</span>}</span>
                <span className="text-muted">{d.attempts > 1 ? `${d.attempts} attempts · ` : ""}{d.error ? `${d.error} · ` : ""}{time(d.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {usesTestReceiver && (
        <div>
          <h3 className="mb-1 text-[13.5px] font-semibold text-ink">Received by the test receiver</h3>
          <p className="mb-2 text-[12.5px] text-muted">What your server would get. Each event&apos;s signature is checked with this app&apos;s webhook secret.</p>
          {!received?.length ? <p className="text-[13px] text-muted">Nothing received yet.</p> : (
            <ul className="space-y-2">
              {received.slice(0, 6).map((r, i) => (
                <li key={i} className="rounded-xl border border-line bg-bg/50">
                  <div className="flex items-center justify-between gap-2 border-b border-line/60 px-3 py-1.5 text-[12px]">
                    <span className="font-mono text-ink">{r.type}</span>
                    <span className="flex items-center gap-2 text-muted">{time(r.at)}<Pill ok={r.signature_valid}>{r.signature_valid ? "Signature valid" : "Bad signature"}</Pill></span>
                  </div>
                  <pre className="max-h-44 overflow-auto px-3 py-2 font-mono text-[11.5px] leading-relaxed text-muted">{JSON.stringify((r.event as { data?: unknown })?.data ?? r.event, null, 2)}</pre>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function QuickStart({ app }: { app: ConnectedApp }) {
  const [lang, setLang] = useState<"curl" | "python" | "js" | "webhook">("curl");
  const key = `${app.key_prefix}…  (your full API key)`;
  const body = `{
    "reference": "PAY-0001",
    "transaction_type": "TRANSFER", "amount": 2500, "step": 1,
    "old_balance_origin": 2600, "new_balance_origin": 100,
    "old_balance_destination": 0, "new_balance_destination": 2500,
    "name_origin": "C12345", "name_destination": "C67890",
    "channel": "app", "device_id": "dev-abc", "location": "Accra"
  }`;
  const code = {
    curl: `curl -X POST ${API_BASE}/v1/score \\
  -H "Authorization: Bearer $FINTRUST_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${body.replace(/\n {2}/g, "\n")}'`,
    python: `# copy integrations/python/fintrust_client.py into your project (no dependencies)
import os
from fintrust_client import FinTrust

ft = FinTrust(api_key=os.environ["FINTRUST_API_KEY"], base_url="${API_BASE}")
r = ft.score(${body.replace(/\n {2}/g, "\n")})

if r["recommended_action"] == "hold":
    pause_payment(r["reference"])      # wait for the transaction.reviewed webhook
elif r["recommended_action"] == "review":
    queue_for_review(r)                # let it through, a reviewer checks it

# later, when you know what really happened:
ft.report_outcome(r["transaction_id"], "fraud")`,
    js: `// copy integrations/js/fintrust-client.mjs into your server code (Node 18+)
import { FinTrust } from "./fintrust-client.mjs";

const ft = new FinTrust({ apiKey: process.env.FINTRUST_API_KEY, baseUrl: "${API_BASE}" });
const r = await ft.score(${body.replace(/\n {2}/g, "\n")});

if (r.recommended_action === "hold") await pausePayment(r.reference);
await ft.reportOutcome(r.transaction_id, "genuine");`,
    webhook: `# Your webhook endpoint: check the signature, answer 200 fast, then act.
from fintrust_client import verify_webhook

@app.post("/fintrust-webhook")
def fintrust_webhook(request):
    raw = request.body                                   # the RAW bytes, before JSON parsing
    if not verify_webhook(WEBHOOK_SECRET, raw, request.headers["FinTrust-Signature"]):
        return 400
    event = json.loads(raw)
    if event["type"] == "transaction.flagged":           # data: reference, risk_band, recommended_action, reasons
        ...
    elif event["type"] == "transaction.reviewed":        # data: reference, decision, action (release / keep_holding)
        ...
    return 200`,
  }[lang];
  const tabs: [typeof lang, string][] = [["curl", "curl"], ["python", "Python"], ["js", "JavaScript"], ["webhook", "Webhook receiver"]];

  return (
    <div className="space-y-4">
      <Notice>Base URL <code className="font-mono text-ink">{API_BASE}</code> · Auth header <code className="font-mono text-ink">Authorization: Bearer {key}</code></Notice>
      <div className="flex flex-wrap gap-1.5">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setLang(k)} className={`min-h-8 cursor-pointer rounded-md px-2.5 text-[12.5px] font-medium ${lang === k ? "bg-panel-2 text-ink ring-1 ring-inset ring-line" : "text-muted hover:text-ink"}`}>{l}</button>
        ))}
      </div>
      <div className="relative rounded-xl border border-line bg-bg/70">
        <div className="absolute right-2 top-2"><CopyButton text={code} /></div>
        <pre className="overflow-x-auto px-4 py-3.5 pr-24 font-mono text-[12px] leading-relaxed text-ink/90">{code}</pre>
      </div>
      <div className="grid gap-2 text-[12.5px] text-muted sm:grid-cols-2">
        <div className="rounded-lg bg-panel-2/50 px-3 py-2"><b className="text-ink">Safe retries.</b> Re-sending the same <code className="font-mono">reference</code> returns the first answer; it is never scored twice.</div>
        <div className="rounded-lg bg-panel-2/50 px-3 py-2"><b className="text-ink">Better with history.</b> Send stable <code className="font-mono">name_origin</code>, <code className="font-mono">device_id</code> and <code className="font-mono">location</code>: the behaviour checks use them.</div>
        <div className="rounded-lg bg-panel-2/50 px-3 py-2"><b className="text-ink">Limits.</b> 600 transactions a minute per key (<code className="font-mono">429</code> + <code className="font-mono">Retry-After</code> above it). Batch up to 200 with <code className="font-mono">/v1/score/batch</code>.</div>
        <div className="rounded-lg bg-panel-2/50 px-3 py-2"><b className="text-ink">Try it now.</b> <code className="font-mono">python integrations/examples/wallet_simulator.py</code> sends realistic traffic with your key.</div>
      </div>
    </div>
  );
}

function Settings({ app, onChanged, onSecrets }: { app: ConnectedApp; onChanged: () => void; onSecrets: (s: NewAppSecrets) => void }) {
  const [url, setUrl] = useState(app.webhook_url ?? "");
  const [notify, setNotify] = useState<NotifyOn>(app.notify_on);
  const [msg, setMsg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const disabled = !!app.revoked_at;

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg(ok); onChanged(); } catch (e) { setMsg(e instanceof Error ? e.message : "Failed"); }
  };

  return (
    <div className="space-y-5">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void act(() => api.integrations.update(app.id, { webhook_url: url.trim() || null, notify_on: notify }), "Saved."); }}>
        <div>
          <label htmlFor="wh-url" className={labelCls}>Webhook URL</label>
          <div className="flex flex-wrap gap-2">
            <input id="wh-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} disabled={disabled} className={`${fieldCls} min-w-0 flex-1`} placeholder="https://wallet.example.com/fintrust-webhook" />
            <Button type="button" variant="outline" disabled={disabled} onClick={() => setUrl(TEST_RECEIVER(app.id))}><Link2 size={14} aria-hidden />Use test receiver</Button>
          </div>
        </div>
        <div>
          <label htmlFor="wh-notify" className={labelCls}>Send a webhook for</label>
          <select id="wh-notify" value={notify} disabled={disabled} onChange={(e) => setNotify(e.target.value as NotifyOn)} className={fieldCls}>
            <option value="review">Review and high-risk payments</option>
            <option value="high">High-risk payments only</option>
          </select>
        </div>
        <Button type="submit" disabled={disabled}>Save</Button>
      </form>

      <div className="grid gap-3 border-t border-line/80 pt-4 sm:grid-cols-2">
        <div className="rounded-xl border border-line bg-panel-2/40 p-3.5">
          <div className="text-[13.5px] font-semibold text-ink">Webhook secret</div>
          <p className="mt-0.5 text-[12.5px] text-muted">Your server uses it to check each webhook&apos;s signature.</p>
          {secret ? <div className="mt-2"><SecretRow label="Secret" value={secret} /></div>
            : <Button variant="outline" className="mt-2" onClick={() => api.integrations.secret(app.id).then((s) => setSecret(s.webhook_secret)).catch((e) => setMsg(e.message))}>Reveal</Button>}
        </div>
        <div className="rounded-xl border border-line bg-panel-2/40 p-3.5">
          <div className="text-[13.5px] font-semibold text-ink">Rotate API key</div>
          <p className="mt-0.5 text-[12.5px] text-muted">Issues a new key. The old key stops working immediately.</p>
          <Button variant="outline" className="mt-2" disabled={disabled} onClick={() => act(async () => onSecrets(await api.integrations.rotateKey(app.id)), "New key issued. Copy it from the box above.")}><RefreshCw size={14} aria-hidden />Rotate key</Button>
        </div>
      </div>

      <div className="rounded-xl border border-bad/30 bg-bad-soft/20 p-3.5">
        <div className="text-[13.5px] font-semibold text-ink">Revoke this app</div>
        <p className="mt-0.5 text-[12.5px] text-muted">Its key stops working and no more webhooks are sent. Its history is kept. This cannot be undone.</p>
        {confirmRevoke ? (
          <div className="mt-2 flex gap-2">
            <Button variant="danger" onClick={() => act(() => api.integrations.revoke(app.id), "Revoked.")}><Trash2 size={14} aria-hidden />Yes, revoke {app.name}</Button>
            <Button variant="ghost" onClick={() => setConfirmRevoke(false)}>Cancel</Button>
          </div>
        ) : <Button variant="outline" className="mt-2" disabled={disabled} onClick={() => setConfirmRevoke(true)}>Revoke…</Button>}
      </div>
      {msg && <p className="text-[12.5px] text-muted">{msg}</p>}
    </div>
  );
}
