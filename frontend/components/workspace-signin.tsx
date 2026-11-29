"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { useWorkspace } from "./workspace-provider";
import { Button, Card, fieldCls } from "./ui";

// Shown where the bank's own data would be, when the server protects it with an admin token.
export function WorkspaceSignIn({ compact = false }: { compact?: boolean }) {
  const { signIn } = useWorkspace();
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);

  return (
    <Card
      title={<span className="inline-flex items-center gap-2"><KeyRound size={16} className="text-brand" aria-hidden />Sign in to your workspace</span>}
      description="Your bank's transactions, alerts and connected systems are private. Enter the workspace admin token (FINTRUST_ADMIN_TOKEN on your FinTrust server). It is kept for this browser tab only."
    >
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!token.trim()) return;
          setBusy(true);
          setWrong(!(await signIn(token)));
          setBusy(false);
        }}
      >
        <input type="password" autoComplete="off" value={token} onChange={(e) => { setToken(e.target.value); setWrong(false); }}
          className={`${fieldCls} min-w-0 flex-1`} aria-label="Workspace admin token" placeholder="Admin token" />
        <Button type="submit" disabled={busy || !token.trim()}>{busy ? "Checking…" : "Sign in"}</Button>
      </form>
      {wrong && <p className="mt-2 text-[12.5px] text-bad">That token was not accepted.</p>}
      {!compact && (
        <p className="mt-3 text-[12.5px] text-muted">
          Just looking around? The <Link href="/monitor?view=sandbox" className="font-medium text-brand hover:underline">sandbox</Link>,{" "}
          <Link href="/evaluate" className="font-medium text-brand hover:underline">Test on your data</Link> and{" "}
          <Link href="/redteam" className="font-medium text-brand hover:underline">Red Team</Link> work without signing in.
        </p>
      )}
    </Card>
  );
}
