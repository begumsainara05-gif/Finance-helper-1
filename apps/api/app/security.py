import os
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

GOOGLE_ISSUER = "https://accounts.google.com"
GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
bearer_scheme = HTTPBearer(auto_error=False)

def get_claims(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)) -> dict:
    issuer = os.getenv("OIDC_ISSUER", GOOGLE_ISSUER).strip()
    audience = os.getenv("OIDC_AUDIENCE", "").strip()
    jwks_url = os.getenv("OIDC_JWKS_URL", GOOGLE_JWKS_URL).strip()
    if issuer != GOOGLE_ISSUER or not audience or jwks_url != GOOGLE_JWKS_URL:
        raise HTTPException(status_code=503, detail="Google Identity authentication is not configured correctly.")
    if credentials is None:
        raise HTTPException(status_code=401, detail="Bearer identity token required.")
    try:
        jwks = PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=300)
        signing_key = jwks.get_signing_key_from_jwt(credentials.credentials)
        claims = jwt.decode(
            credentials.credentials,
            signing_key.key,
            algorithms=["RS256"],
            audience=audience,
            issuer=issuer,
            leeway=60,
            options={"require": ["exp", "iat", "sub", "iss", "aud"]}
        )
        if not isinstance(claims.get("sub"), str) or not claims["sub"]:
            raise ValueError("Missing subject claim")
        if claims.get("email_verified") is not True:
            raise ValueError("Google email is not verified")
        return claims
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid, expired, or unverified Google identity token.") from exc
