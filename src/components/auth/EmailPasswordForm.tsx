"use client";

import { useState, type FormEvent } from "react";

import { InlineError } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

type Props = {
  onSubmit: (email: string, password: string) => Promise<void>;
  onError: (message: string) => void;
  disabled?: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EmailPasswordForm({
  onSubmit,
  onError,
  disabled,
}: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || disabled) return;

    const trimmedEmail = email.trim();
    if (!EMAIL_RE.test(trimmedEmail)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError(null);

    if (password.length === 0) {
      onError("Enter your password.");
      return;
    }

    setBusy(true);
    try {
      await onSubmit(trimmedEmail, password);
      setBusy(false);
    } catch (err) {
      onError(mapAuthError(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <div>
        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError(null);
          }}
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "email-error" : undefined}
          placeholder="you@example.com"
        />
        <div id="email-error">
          <InlineError>{emailError}</InlineError>
        </div>
      </div>
      <TextField
        id="password"
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="••••••••"
      />
      <button
        type="submit"
        disabled={busy || disabled}
        aria-busy={busy}
        className={`${SUBMIT_BUTTON_CLASS} w-full`}
      >
        {busy ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}

function mapAuthError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  switch (code) {
    case "auth/operation-not-allowed":
      return "Signing in with an email is not set up yet.";
    case "auth/invalid-email":
      return "That email address is not valid.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Email or password is incorrect.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a moment and try again.";
    case "auth/network-request-failed":
      return "Couldn't reach Compass. Check your connection and try again.";
    default:
      console.error("Signing in failed", err);
      return "Couldn't sign you in. Try again.";
  }
}
