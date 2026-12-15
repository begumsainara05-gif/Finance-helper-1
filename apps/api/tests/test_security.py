from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from app import security


def credentials():
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials="synthetic-google-id-token")


def test_google_identity_token_is_verified(monkeypatch):
    expected = {
        "iss": "https://accounts.google.com",
        "aud": "finance-helper-test.apps.googleusercontent.com",
        "sub": "google-subject-123",
        "email": "test@example.invalid",
        "email_verified": True,
        "iat": 1_800_000_000,
        "exp": 1_800_003_600,
    }
    monkeypatch.setenv("OIDC_ISSUER", "https://accounts.google.com")
    monkeypatch.setenv("OIDC_AUDIENCE", expected["aud"])
    monkeypatch.setenv("OIDC_JWKS_URL", "https://www.googleapis.com/oauth2/v3/certs")
    monkeypatch.setattr(security, "PyJWKClient", lambda *args, **kwargs: SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key="test-public-key")
    ))
    calls = {}
    def fake_decode(token, key, **kwargs):
        calls.update(kwargs)
        assert token == "synthetic-google-id-token"
        assert key == "test-public-key"
        return expected
    monkeypatch.setattr(security.jwt, "decode", fake_decode)

    assert security.get_claims(credentials()) == expected
    assert calls["algorithms"] == ["RS256"]
    assert calls["audience"] == expected["aud"]
    assert calls["issuer"] == "https://accounts.google.com"


def test_google_identity_rejects_unverified_email(monkeypatch):
    monkeypatch.setenv("OIDC_AUDIENCE", "finance-helper-test.apps.googleusercontent.com")
    monkeypatch.setattr(security, "PyJWKClient", lambda *args, **kwargs: SimpleNamespace(
        get_signing_key_from_jwt=lambda token: SimpleNamespace(key="test-public-key")
    ))
    monkeypatch.setattr(security.jwt, "decode", lambda *args, **kwargs: {
        "iss": "https://accounts.google.com",
        "aud": "finance-helper-test.apps.googleusercontent.com",
        "sub": "google-subject-123",
        "email_verified": False,
    })
    with pytest.raises(HTTPException) as error:
        security.get_claims(credentials())
    assert error.value.status_code == 401


def test_google_identity_requires_client_id_audience(monkeypatch):
    monkeypatch.delenv("OIDC_AUDIENCE", raising=False)
    with pytest.raises(HTTPException) as error:
        security.get_claims(credentials())
    assert error.value.status_code == 503
