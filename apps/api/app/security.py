import os
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient

bearer_scheme = HTTPBearer(auto_error=False)

def get_claims(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)) -> dict:
    issuer = os.getenv("OIDC_ISSUER")
    audience = os.getenv("OIDC_AUDIENCE")
    jwks_url = os.getenv("OIDC_JWKS_URL")
    if not issuer or not audience or not jwks_url:
        raise HTTPException(status_code=503, detail="OIDC authentication is not configured.")
    if credentials is None:
        raise HTTPException(status_code=401, detail="Bearer token required.")
    try:
        jwks = PyJWKClient(jwks_url, cache_jwk_set=True, lifespan=300)
        signing_key = jwks.get_signing_key_from_jwt(credentials.credentials)
        claims = jwt.decode(credentials.credentials, signing_key.key, algorithms=["RS256"], audience=audience, issuer=issuer, options={"require": ["exp", "iat", "sub", "iss", "aud"]})
        if not isinstance(claims.get("sub"), str) or not claims["sub"]:
            raise ValueError("Missing subject claim")
        return claims
    except Exception as exc:
        raise HTTPException(status_code=401, detail="Invalid or expired access token.") from exc
