"use client";

import { useCallback, useEffect, useState } from "react";

import Card from "@/components/ui/Card";
import { SUBMIT_BUTTON_CLASS } from "@/lib/ui/heroStyles";

/**
 * Chrome's `beforeinstallprompt` event isn't in the standard DOM lib yet.
 * We type only the bits we use: `prompt()` and the `userChoice` resolution.
 */
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: ReadonlyArray<string>;
  prompt(): Promise<void>;
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
}

/**
 * InstallPrompt
 *
 * Renders an "Install app" affordance for browsers that support the
 * PWA install API (Chrome/Edge/Android). On iOS Safari — which never fires
 * `beforeinstallprompt` — falls back to a static "Add to Home Screen" tip.
 *
 * Renders nothing once the app is already installed
 * (`display-mode: standalone` matches) or the user has dismissed the prompt
 * this session.
 */
export default function InstallPrompt() {
  // We hide initially during SSR / first paint and decide what to render
  // after we've inspected the runtime environment.
  const [mounted, setMounted] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    setMounted(true);

    // Detect already-installed standalone mode.
    if (typeof window !== "undefined" && "matchMedia" in window) {
      const mq = window.matchMedia("(display-mode: standalone)");
      setStandalone(mq.matches);
      const onChange = (e: MediaQueryListEvent) => setStandalone(e.matches);
      mq.addEventListener("change", onChange);

      // iOS Safari sets `navigator.standalone` when launched from the home
      // screen — treat that as standalone too.
      const navStandalone =
        "standalone" in window.navigator &&
        (window.navigator as Navigator & { standalone?: boolean })
          .standalone === true;
      if (navStandalone) setStandalone(true);

      // iOS detection (Safari on iPhone/iPad). MSStream excludes IE-on-WP.
      const ua = window.navigator.userAgent;
      const iOS =
        /iPad|iPhone|iPod/.test(ua) &&
        !(window as unknown as { MSStream?: unknown }).MSStream;
      setIsIos(iOS);

      return () => mq.removeEventListener("change", onChange);
    }
  }, []);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      // Stash the event so we can fire it from a user gesture later.
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstall = useCallback(async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") {
        setInstalled(true);
      }
    } finally {
      // Per spec, the event can only be used once. Clear it either way.
      setDeferred(null);
    }
  }, [deferred]);

  if (!mounted) return null;
  if (standalone || installed) return null;

  if (deferred) {
    return (
      <Card id="install" title="Install Compass">
        <p className="text-sm text-neutral-400">
          It opens full screen from your home screen, and works offline.
        </p>
        <button type="button" onClick={handleInstall} className={`${SUBMIT_BUTTON_CLASS} mt-4`}>
          Install app
        </button>
      </Card>
    );
  }

  if (isIos) {
    return (
      <Card id="install" title="Add Compass to your Home Screen">
        <p className="text-sm text-neutral-400">
          In Safari, tap Share, then{" "}
          <span className="font-medium text-neutral-100">Add to Home Screen</span>. It opens full
          screen and works offline.
        </p>
      </Card>
    );
  }

  return null;
}
