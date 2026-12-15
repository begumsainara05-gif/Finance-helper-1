import os
from collections.abc import Generator
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

class Base(DeclarativeBase):
    pass

DATABASE_URL = os.getenv("DATABASE_URL")
engine = create_engine(DATABASE_URL, pool_pre_ping=True) if DATABASE_URL else None
SessionFactory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False) if engine else None

def get_db() -> Generator[Session, None, None]:
    if SessionFactory is None:
        raise HTTPException(status_code=503, detail="Database is not configured.")
    with SessionFactory() as session:
        yield session
