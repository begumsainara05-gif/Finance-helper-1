from pathlib import Path

import pytest

from app.db import validate_database_transport


def test_development_database_does_not_require_provider_ca():
    validate_database_transport(
        "postgresql+psycopg://dev:dev@localhost:5432/finance_helper",
        "development",
    )


def test_production_rejects_missing_verified_tls():
    with pytest.raises(RuntimeError, match="sslmode=verify-full"):
        validate_database_transport(
            "postgresql+psycopg://runtime:secret@db.example.test:5432/app",
            "production",
        )


def test_production_rejects_missing_ca_certificate():
    with pytest.raises(RuntimeError, match="sslrootcert"):
        validate_database_transport(
            "postgresql+psycopg://runtime:secret@db.example.test:5432/app"
            "?sslmode=verify-full&sslrootcert=/not/a/real/ca.crt",
            "production",
        )


def test_production_accepts_verified_tls_and_readable_ca(tmp_path: Path):
    ca = tmp_path / "provider-ca.crt"
    ca.write_text("synthetic test CA placeholder", encoding="utf-8")
    validate_database_transport(
        "postgresql+psycopg://runtime:secret@db.example.test:5432/app"
        f"?sslmode=verify-full&sslrootcert={ca}",
        "production",
    )
