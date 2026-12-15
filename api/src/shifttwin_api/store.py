"""Where stations live. SQLite on a laptop, PostgreSQL once DATABASE_URL is set."""

import json
import os
import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

from shifttwin_contracts import Station, StationInput
from shifttwin_contracts.samples import EXAMPLES


class Base(DeclarativeBase):
    pass


class Row(Base):
    __tablename__ = "stations"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    created_at: Mapped[str] = mapped_column(String(40), index=True)
    body: Mapped[dict] = mapped_column(JSON)


def database_url() -> str:
    url = os.getenv("DATABASE_URL") or "sqlite:///shifttwin.db"
    # Hosts hand out postgres:// but SQLAlchemy needs the driver spelled out.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url.removeprefix(prefix)
    return url


class Store:
    def __init__(self, url: str | None = None) -> None:
        self.engine = create_engine(url or database_url(), pool_pre_ping=True)
        Base.metadata.create_all(self.engine)

    def add_samples(self) -> None:
        """Gives a new install three stations to look at."""
        with Session(self.engine) as db:
            if db.scalar(select(Row.id).limit(1)):
                return
        for item in json.loads((EXAMPLES / "stations.json").read_text("utf-8")):
            self.save(Station.model_validate(item))

    def reset(self) -> None:
        """Deletes every station, then puts the three samples back."""
        with Session(self.engine) as db, db.begin():
            db.query(Row).delete()
        self.add_samples()

    def all(self) -> list[Station]:
        with Session(self.engine) as db:
            rows = db.scalars(select(Row).order_by(Row.created_at.desc(), Row.id))
            return [Station.model_validate(row.body) for row in rows]

    def get(self, station_id: str) -> Station | None:
        with Session(self.engine) as db:
            row = db.get(Row, station_id)
            return Station.model_validate(row.body) if row else None

    def create(self, data: StationInput) -> Station:
        now = datetime.now(UTC).isoformat(timespec="seconds")
        station = Station(id=uuid.uuid4().hex[:12], created_at=now, **data.model_dump())
        self.save(station)
        return station

    def save(self, station: Station) -> None:
        body = station.model_dump(mode="json")
        with Session(self.engine) as db, db.begin():
            db.merge(Row(id=station.id, created_at=station.created_at, body=body))

    def delete(self, station_id: str) -> bool:
        with Session(self.engine) as db, db.begin():
            row = db.get(Row, station_id)
            if row:
                db.delete(row)
            return row is not None
