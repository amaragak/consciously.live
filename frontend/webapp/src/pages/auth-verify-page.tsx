import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  getMedimadeApiBase,
  getMedimadeSessionEmail,
  saveMedimadeProfileDisplayName,
  setMedimadeSession,
  verifyMedimadeMagicLink,
} from "@/lib/medimade-api";
import { postAuthDestination } from "@/lib/app-routes";

type Phase = "working" | "needsName" | "savingName" | "err" | "redirect";

function goPostAuth(navigate: ReturnType<typeof useNavigate>) {
  const dest = postAuthDestination("/");
  const path = dest.startsWith("http")
    ? (() => {
        try {
          const u = new URL(dest);
          return `${u.pathname}${u.search}` || "/";
        } catch {
          return "/";
        }
      })()
    : dest;
  navigate(path.startsWith("/") ? path : `/${path}`, { replace: true });
}

function VerifyInner() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [phase, setPhase] = useState<Phase>("working");
  const [message, setMessage] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");

  useEffect(() => {
    const base = getMedimadeApiBase();
    if (!base) {
      setPhase("err");
      setMessage("API URL is not configured.");
      return;
    }
    const token = searchParams.get("token")?.trim() ?? "";
    if (!token) {
      setPhase("err");
      setMessage("Missing token in link. Request a new sign-in email.");
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const result = await verifyMedimadeMagicLink(token);
        if (cancelled) return;
        if (result.needsProfileName) {
          setMedimadeSession(
            result.token,
            result.email,
            null,
            result.refreshToken ?? null,
          );
          setPhase("needsName");
          return;
        }
        setMedimadeSession(
          result.token,
          result.email,
          result.displayName,
          result.refreshToken ?? null,
        );
        setPhase("redirect");
        goPostAuth(navigate);
      } catch (e) {
        if (cancelled) return;
        setPhase("err");
        setMessage(e instanceof Error ? e.message : "Verification failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, searchParams]);

  const onSubmitName = useCallback(async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setMessage("Enter a name between 1 and 80 characters.");
      return;
    }
    setMessage(null);
    setPhase("savingName");
    try {
      const { token, displayName } =
        await saveMedimadeProfileDisplayName(trimmed);
      setMedimadeSession(token, getMedimadeSessionEmail(), displayName);
      setPhase("redirect");
      goPostAuth(navigate);
    } catch (e) {
      setPhase("needsName");
      setMessage(e instanceof Error ? e.message : "Could not save your name");
    }
  }, [nameInput, navigate]);

  if (phase === "working" || phase === "redirect") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
        <p className="text-sm text-muted">Signing you in…</p>
      </main>
    );
  }

  if (phase === "needsName" || phase === "savingName") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
        <h1 className="font-display text-3xl tracking-tight">What should we call you?</h1>
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          className="w-full rounded-xl border border-border px-4 py-3"
          autoComplete="nickname"
        />
        {message ? <p className="text-sm text-danger">{message}</p> : null}
        <button
          type="button"
          disabled={phase === "savingName"}
          onClick={() => void onSubmitName()}
          className="rounded-full bg-foreground px-4 py-3 text-sm font-semibold text-background"
        >
          Continue
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <h1 className="font-display text-3xl tracking-tight">Couldn’t sign in</h1>
      <p className="text-sm text-muted">{message}</p>
      <Link to="/login" className="text-sm font-medium underline">
        Back to sign in
      </Link>
    </main>
  );
}

export default function AuthVerifyPage() {
  return (
    <Suspense fallback={null}>
      <VerifyInner />
    </Suspense>
  );
}
