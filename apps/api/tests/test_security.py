from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import security


CLIENT_ID = "finance-helper-test.apps.googleusercontent.com"


def make_google_token(monkeypatch, **overrides):
    now = datetime.now(timezone.utc)
    claims = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": "google-subject-123",
        "email": "test@example.invalid",
        "email_verified": True,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=1)).timestamp()),
    }
    claims.update(overrides)
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    token = jwt.encode(claims, private_key, algorithm="RS256")
    public_key = private_key.public_key()
    monkeypatch.setenv("OIDC_ISSUER", "https://accounts.google.com")
    monkeypatch.setenv("OIDC_AUDIENCE", CLIENT_ID)
    monkeypatch.setenv("OIDC_JWKS_URL", "https://www.googleapis.com/oauth2/v3/certs")
    monkeypatch.setattr(
        security,
        "PyJWKClient",
        lambda *args, **kwargs: SimpleNamespace(
            get_signing_key_from_jwt=lambda supplied: SimpleNamespace(key=public_key)
        ),
    )
    return token


def bearer(token):
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)


def test_google_identity_token_signature_and_claims_are_verified(monkeypatch):
    token = make_google_token(monkeypatch)
    claims = security.get_claims(bearer(token))
    assert claims["sub"] == "google-subject-123"
    assert claims["email_verified"] is True


@pytest.mark.parametrize(
    "overrides",
    [
        {"aud": "another-client.apps.googleusercontent.com"},
        {"iss": "https://attacker.invalid"},
        {"email_verified": False},
        {"exp": 1},
    ],
)
def test_google_identity_rejects_invalid_claims(monkeypatch, overrides):
    token = make_google_token(monkeypatch, **overrides)
    with pytest.raises(HTTPException) as error:
        security.get_claims(bearer(token))
    assert error.value.status_code == 401


def test_google_identity_rejects_bad_signature(monkeypatch):
    token = make_google_token(monkeypatch)
    altered = token[:-1] + ("A" if token[-1] != "A" else "B")
    with pytest.raises(HTTPException) as error:
        security.get_claims(bearer(altered))
    assert error.value.status_code == 401


def test_google_identity_requires_client_id_audience(monkeypatch):
    monkeypatch.setenv("OIDC_AUDIENCE", "")
    with pytest.raises(HTTPException) as error:
        security.get_claims(bearer("not-a-token"))
    assert error.value.status_code == 503


def test_google_identity_requires_bearer_token(monkeypatch):
    monkeypatch.setenv("OIDC_AUDIENCE", CLIENT_ID)
    with pytest.raises(HTTPException) as error:
        security.get_claims(None)
    assert error.value.status_code == 401
