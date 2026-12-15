type OidcDiscovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
};

type OidcConfig = {
  issuer: string;
  clientId: string;
  redirectUri: string;
  scope: string;
};

type TokenResponse = {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  id_token?: string;
};

const STATE_KEY = "fh.oidc.state";
const NONCE_KEY = "fh.oidc.nonce";
const VERIFIER_KEY = "fh.oidc.verifier";
let accessToken: string | null = null;
let accessTokenExpiresAt = 0;

export function getOidcConfig(): OidcConfig | null {
  const issuer = import.meta.env.VITE_OIDC_ISSUER?.trim().replace(/\/+$/, "");
  const clientId = import.meta.env.VITE_OIDC_CLIENT_ID?.trim();
  if (!issuer || !clientId || typeof window === "undefined") return null;
  return {
    issuer,
    clientId,
    redirectUri: import.meta.env.VITE_OIDC_REDIRECT_URI?.trim() || window.location.origin + "/auth/callback",
    scope: import.meta.env.VITE_OIDC_SCOPE?.trim() || "openid profile email"
  };
}

export function getAccessToken(): string | null {
  if (!accessToken || Date.now() >= accessTokenExpiresAt - 30_000) {
    accessToken = null;
    accessTokenExpiresAt = 0;
    return null;
  }
  return accessToken;
}

export function clearAuthSession(): void {
  accessToken = null;
  accessTokenExpiresAt = 0;
  if (typeof window !== "undefined") {
    sessionStorage.removeItem(STATE_KEY);
    sessionStorage.removeItem(NONCE_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
  }
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomValue(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return base64Url(bytes);
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

async function discoveryFor(config: OidcConfig): Promise<OidcDiscovery> {
  const response = await fetch(config.issuer + "/.well-known/openid-configuration", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Identity provider discovery failed (HTTP " + response.status + ").");
  const discovery = await response.json() as OidcDiscovery;
  if (discovery.issuer !== config.issuer || !discovery.authorization_endpoint || !discovery.token_endpoint || !discovery.jwks_uri) {
    throw new Error("Identity provider discovery metadata is invalid.");
  }
  for (const endpoint of [discovery.authorization_endpoint, discovery.token_endpoint, discovery.jwks_uri]) {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      throw new Error("Identity provider endpoints must use HTTPS.");
    }
  }
  return discovery;
}

export async function startLogin(): Promise<void> {
  const config = getOidcConfig();
  if (!config) throw new Error("OIDC issuer and client ID are not configured.");
  const discovery = await discoveryFor(config);
  const state = randomValue();
  const nonce = randomValue();
  const verifier = randomValue() + randomValue();
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(NONCE_KEY, nonce);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  const url = new URL(discovery.authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scope,
    state,
    nonce,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256"
  }).toString();
  window.location.assign(url.toString());
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function verifyIdToken(token: string, config: OidcConfig, discovery: OidcDiscovery, expectedNonce: string): Promise<void> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Identity provider returned a malformed ID token.");
  const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as { alg?: string; kid?: string };
  const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as {
    iss?: string; aud?: string | string[]; azp?: string; exp?: number; iat?: number; nbf?: number; nonce?: string;
  };
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported ID token signing algorithm.");
  const jwksResponse = await fetch(discovery.jwks_uri, { headers: { Accept: "application/json" } });
  if (!jwksResponse.ok) throw new Error("Unable to retrieve identity provider signing keys.");
  const jwks = await jwksResponse.json() as { keys?: JsonWebKey[] };
  const key = jwks.keys?.find(candidate => (candidate as JsonWebKey & { kid?: string; alg?: string; use?: string }).kid === header.kid);
  if (!key) throw new Error("ID token signing key was not found.");
  const cryptoKey = await crypto.subtle.importKey("jwk", key, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const verified = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const now = Math.floor(Date.now() / 1000);
  if (!verified || claims.iss !== config.issuer || !audience.includes(config.clientId) ||
      (audience.length > 1 && claims.azp !== config.clientId) || claims.nonce !== expectedNonce ||
      typeof claims.exp !== "number" || claims.exp <= now ||
      typeof claims.iat !== "number" || claims.iat > now + 60 ||
      (typeof claims.nbf === "number" && claims.nbf > now + 60)) {
    throw new Error("Identity token validation failed.");
  }
}

export async function completeLogin(): Promise<void> {
  const config = getOidcConfig();
  if (!config) throw new Error("OIDC is not configured.");
  const params = new URLSearchParams(window.location.search);
  if (params.has("error")) throw new Error("Sign-in failed: " + (params.get("error_description") || params.get("error")));
  const code = params.get("code");
  const returnedState = params.get("state");
  const expectedState = sessionStorage.getItem(STATE_KEY);
  const nonce = sessionStorage.getItem(NONCE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  if (!code || !returnedState || !expectedState || returnedState !== expectedState || !nonce || !verifier) {
    throw new Error("Sign-in callback is incomplete or its state check failed. Start sign-in again.");
  }
  const discovery = await discoveryFor(config);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: config.clientId,
    code,
    redirect_uri: config.redirectUri,
    code_verifier: verifier
  });
  const response = await fetch(discovery.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body
  });
  if (!response.ok) throw new Error("Token exchange failed (HTTP " + response.status + ").");
  const tokens = await response.json() as TokenResponse;
  if (!tokens.access_token || tokens.token_type?.toLowerCase() !== "bearer" ||
      typeof tokens.expires_in !== "number" || tokens.expires_in <= 0 || !tokens.id_token) {
    throw new Error("Identity provider returned an incomplete token response.");
  }
  await verifyIdToken(tokens.id_token, config, discovery, nonce);
  accessToken = tokens.access_token;
  accessTokenExpiresAt = Date.now() + tokens.expires_in * 1000;
  clearAuthSession();
  window.history.replaceState({}, document.title, window.location.pathname);
}
