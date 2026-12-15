type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  initialize: (config: { client_id: string; callback: (response: GoogleCredentialResponse) => void; auto_select?: boolean; cancel_on_tap_outside?: boolean }) => void;
  renderButton: (parent: HTMLElement, options: { type: string; theme: string; size: string; text: string; shape: string; width: number; logo_alignment: string }) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentityApi } };
  }
}

let identityToken: string | null = null;
let identityTokenExpiresAt = 0;
let googleScriptPromise: Promise<void> | null = null;

export function getGoogleClientId(): string | null {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
  return clientId && clientId.includes(".apps.googleusercontent.com") ? clientId : null;
}

export function getAccessToken(): string | null {
  if (!identityToken || Date.now() >= identityTokenExpiresAt - 30_000) {
    identityToken = null;
    identityTokenExpiresAt = 0;
    return null;
  }
  return identityToken;
}

export function clearAuthSession(): void {
  identityToken = null;
  identityTokenExpiresAt = 0;
}

function tokenExpiry(token: string): number {
  try {
    const payload = token.split(".")[1];
    if (!payload) return 0;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4))) as { exp?: number };
    return typeof decoded.exp === "number" ? decoded.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;
  googleScriptPromise = new Promise<void>((resolve, reject) => {
    let script = document.getElementById("google-identity-services") as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = "google-identity-services";
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    const timeout = window.setTimeout(() => reject(new Error("Google sign-in did not load. Check your connection and try again.")), 12_000);
    script.addEventListener("load", () => {
      window.clearTimeout(timeout);
      if (window.google?.accounts?.id) resolve();
      else reject(new Error("Google sign-in loaded without its identity API."));
    }, { once: true });
    script.addEventListener("error", () => {
      window.clearTimeout(timeout);
      reject(new Error("Unable to load Google sign-in. Check your connection and try again."));
    }, { once: true });
  }).catch(error => {
    googleScriptPromise = null;
    throw error;
  });
  return googleScriptPromise!;
}

export async function renderGoogleSignInButton(
  element: HTMLElement,
  onSignedIn: () => void,
  onError: (message: string) => void
): Promise<() => void> {
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error("Set VITE_GOOGLE_CLIENT_ID to your Google OAuth web client ID.");
  await loadGoogleIdentity();
  const identity = window.google?.accounts?.id;
  if (!identity) throw new Error("Google sign-in is unavailable.");
  identity.initialize({
    client_id: clientId,
    auto_select: false,
    cancel_on_tap_outside: true,
    callback: response => {
      if (!response.credential) {
        onError("Google did not return an identity credential. Please try again.");
        return;
      }
      const expiresAt = tokenExpiry(response.credential);
      if (!expiresAt || expiresAt <= Date.now()) {
        onError("Google returned an expired or invalid identity credential.");
        return;
      }
      identityToken = response.credential;
      identityTokenExpiresAt = expiresAt;
      onSignedIn();
    }
  });
  element.replaceChildren();
  identity.renderButton(element, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "continue_with",
    shape: "rectangular",
    width: Math.min(320, Math.max(220, Math.floor(element.getBoundingClientRect().width || 320))),
    logo_alignment: "left"
  });
  return () => element.replaceChildren();
}
