"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import EmailPasswordForm from "@/components/auth/EmailPasswordForm";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import SignedOutPage from "@/components/auth/SignedOutPage";
import Block from "@/components/ui/Block";
import { InlineError } from "@/components/ui/Card";
import { useAuth } from "@/lib/auth/useAuth";

/** `/login`: with an email and password, or with Google. */
export default function LoginPage() {
  const router = useRouter();
  const { user, loading, redirectError, clearRedirectError, signInGoogle, signInEmail } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    router.replace("/today");
  }, [loading, user, router]);

  useEffect(() => {
    if (!redirectError) return;
    setNotice(null);
    setError(redirectError);
    clearRedirectError();
  }, [redirectError, clearRedirectError]);

  const start = (message: string) => {
    setError(null);
    clearRedirectError();
    setNotice(message);
  };
  const fail = (message: string) => {
    setNotice(null);
    setError(message);
  };

  return (
    <SignedOutPage
      title="Sign in to Compass"
      aside={
        <div className="hidden lg:grid">
          <Block labelledBy="login-statement">
            <div className="flex h-full min-h-80 flex-col justify-end">
              <p id="login-statement" className="text-[36px] font-semibold leading-tight tracking-tight">
                Know what to do next.
              </p>
              <p className="mt-3 text-[#c1d2da]">
                Your day, training, food, money and goals in one place.
              </p>
            </div>
          </Block>
        </div>
      }
    >
      {loading || user ? (
        <div role="status" className="mt-6 space-y-3">
          <span className="sr-only">Loading</span>
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              aria-hidden="true"
              className="h-12 animate-pulse rounded-lg bg-[#18181a] motion-reduce:animate-none"
            />
          ))}
        </div>
      ) : (
        <div className="mt-6">
          <EmailPasswordForm
            onSubmit={async (email, password) => {
              start("Signing you in...");
              await signInEmail(email, password);
            }}
            onError={fail}
          />
          <p className="my-4 flex items-center gap-3 text-sm text-neutral-400">
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
            or
            <span className="h-px flex-1 bg-white/10" aria-hidden="true" />
          </p>
          <GoogleSignInButton
            onSignIn={async () => {
              start("Waiting for Google...");
              await signInGoogle();
              setNotice("Signing you in...");
            }}
            onError={fail}
          />
          <InlineError>{error}</InlineError>
          <p role="status" className="mt-3 text-sm text-neutral-300">
            {notice}
          </p>
        </div>
      )}
    </SignedOutPage>
  );
}
