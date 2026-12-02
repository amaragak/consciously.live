import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  getMedimadeSessionEmail,
  getMedimadeSessionJwt,
  saveMedimadeProfileDisplayName,
  setMedimadeSession,
} from "@/lib/medimade-api";
import { decodeMedimadeJwtPayloadUnverified } from "@/lib/medimade-jwt-payload";
import {
  postAuthDestination,
  rememberAuthNext,
  safeAuthNext,
} from "@/lib/app-routes";

function goPostAuth(navigate: ReturnType<typeof useNavigate>, next: string) {
  rememberAuthNext(next);
  const dest = postAuthDestination(next);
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

function CompleteProfileInner() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeAuthNext(searchParams.get("next"), "/");
  const [phase, setPhase] = useState<"check" | "form" | "saving" | "err">(
    "check",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");

  useEffect(() => {
    const jwt = getMedimadeSessionJwt();
    if (!jwt) {
      navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
      return;
    }
    const payload = decodeMedimadeJwtPayloadUnverified(jwt);
    if (payload?.name?.trim()) {
      setMedimadeSession(jwt, getMedimadeSessionEmail(), payload.name.trim());
      goPostAuth(navigate, next);
      return;
    }
    setPhase("form");
  }, [next, navigate]);

  const onSubmitName = useCallback(async () => {
    const trimmed = nameInput.trim();
    if (trimmed.length < 1 || trimmed.length > 80) {
      setMessage("Enter a name between 1 and 80 characters.");
      return;
    }
    setMessage(null);
    setPhase("saving");
    try {
      const { token, displayName } =
        await saveMedimadeProfileDisplayName(trimmed);
      const email = getMedimadeSessionEmail();
      setMedimadeSession(token, email, displayName);
      goPostAuth(navigate, next);
    } catch (e) {
      setPhase("form");
      setMessage(e instanceof Error ? e.message : "Could not save your name");
    }
  }, [nameInput, next, navigate]);

  if (phase === "check") {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
        <span className="mm-placeholder block h-4 w-32 rounded-md" aria-hidden />
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-12 sm:px-6">
      <div>
        <h1 className="font-display text-3xl tracking-tight">What should we call you?</h1>
        <p className="mt-2 text-sm text-muted">
          Shown in the app. You can change this later in Settings.
        </p>
      </div>
      <label className="block text-sm font-medium">
        Display name
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3"
          autoComplete="nickname"
          maxLength={80}
        />
      </label>
      {message ? <p className="text-sm text-danger">{message}</p> : null}
      <button
        type="button"
        disabled={phase === "saving"}
        onClick={() => void onSubmitName()}
        className="rounded-full bg-foreground px-4 py-3 text-sm font-semibold text-background disabled:opacity-50"
      >
        {phase === "saving" ? "Saving…" : "Continue"}
      </button>
      <Link to="/login" className="text-center text-sm text-muted underline">
        Back to sign in
      </Link>
    </div>
  );
}

export default function AuthCompleteProfilePage() {
  return (
    <Suspense fallback={null}>
      <CompleteProfileInner />
    </Suspense>
  );
}
