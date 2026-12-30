"use client";

import { useRouter } from "next/navigation";

import SignedOutPage from "@/components/auth/SignedOutPage";
import { useAuth } from "@/lib/auth/useAuth";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

export default function NotAuthorizedPage() {
  const router = useRouter();
  const { signOut } = useAuth();

  const tryAnother = async () => {
    // Usually signed out already, but not when this page is opened directly.
    try {
      await signOut();
    } catch (cause) {
      console.error("Signing out failed", cause);
    }
    router.replace("/login");
  };

  return (
    <SignedOutPage title="Not authorized">
      <p className="mt-3 text-neutral-300">
        This account can&apos;t open Compass, so you have been signed out. Try again, or use a
        different account.
      </p>
      <button
        type="button"
        onClick={() => void tryAnother()}
        className={`${SUBMIT_BUTTON_CLASS} mt-6 w-full`}
      >
        Try a different account
      </button>
    </SignedOutPage>
  );
}
