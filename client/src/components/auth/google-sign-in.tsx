"use client";
import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: { client_id: string; callback: (resp: { credential?: string }) => void; ux_mode?: string; cancel_on_tap_outside?: boolean }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const SCRIPT_ID = "google-identity-services";

export function GoogleSignInButton({ onCredential, disabled }: { onCredential: (idToken: string) => Promise<void> | void; disabled?: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();

  useEffect(() => {
    if (!clientId) return;
    const init = () => {
      if (!window.google?.accounts?.id || !containerRef.current) return;
      containerRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (resp) => {
          if (!resp.credential) { setError("Google sign-in was cancelled or did not return a credential."); return; }
          setError(null);
          try { await onCredential(resp.credential); } catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed."); }
        },
        ux_mode: "popup",
        cancel_on_tap_outside: true,
      });
      window.google.accounts.id.renderButton(containerRef.current, { theme: "outline", size: "large", width: 320, text: "continue_with", shape: "rectangular" });
      setReady(true);
    };

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (window.google?.accounts?.id) init();
      else existing.addEventListener("load", init, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = init;
    script.onerror = () => setError("Could not load Google sign-in. Check your connection and try again.");
    document.head.appendChild(script);
  }, [clientId, onCredential]);

  if (!clientId) {
    return <p className="text-xs text-muted-foreground">Google sign-in is not configured for this environment.</p>;
  }

  return (
    <div className="space-y-2">
      <div className={disabled ? "pointer-events-none opacity-60" : ""}>
        <div ref={containerRef} className="min-h-10" aria-label="Sign in with Google" />
      </div>
      {!ready && !error && <p className="text-xs text-muted-foreground">Loading Google sign-in...</p>}
      {error && <Alert variant="error" title="Google sign-in" message={error} />}
    </div>
  );
}
