import os
from collections.abc import Generator
from pathlib import Path

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


def validate_database_transport(database_url: str, app_env: str) -> None:
    """Require authenticated TLS for configured production database connections."""
    if app_env.strip().lower() != "production":
        return

    try:
        url = make_url(database_url)
    except Exception as exc:
        raise RuntimeError("DATABASE_URL is not a valid SQLAlchemy database URL") from exc

    query = dict(url.query)
    sslmode = str(query.get("sslmode", "")).lower()
    root_cert = query.get("sslrootcert")

    if sslmode != "verify-full":
        raise RuntimeError(
            "Production DATABASE_URL must set sslmode=verify-full; "
            "unencrypted or certificate-unverified database connections are rejected."
        )
    if not root_cert or not Path(str(root_cert)).is_file():
        raise RuntimeError(
            "Production DATABASE_URL must set sslrootcert to a mounted, readable "
            "provider CA certificate file."
        )


DATABASE_URL = os.getenv("DATABASE_URL")
APP_ENV = os.getenv("APP_ENV", "production")
if DATABASE_URL:
    validate_database_transport(DATABASE_URL, APP_ENV)
    engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=1800)
else:
    engine = None

SessionFactory = (
    sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    if engine
    else None
)


def get_db() -> Generator[Session, None, None]:
    if SessionFactory is None:
        raise HTTPException(status_code=503, detail="Database is not configured.")
    with SessionFactory() as session:
        yield session
