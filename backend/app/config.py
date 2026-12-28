"""Application settings, read from environment variables and the project-root .env file."""
import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8-sig",
        extra="ignore",
    )

    database_url: str = Field(
        default="postgresql+psycopg://c9intel:c9intel@localhost:5432/c9intel",
        description="SQLAlchemy URL; written to .env by scripts/db.ps1 init",
    )
    # Licensed hackathon data: must live outside this repository.
    stl_data_dir: Path = Field(default=PROJECT_ROOT.parent / "stl-hackathon-2026-grid-starter")

    # The AI of the Scouting Desk. Credentials: ANTHROPIC_API_KEY here or in the environment, or an
    # `ant auth login` profile (picked up by the SDK). Without any, the assistant runs in template mode.
    anthropic_api_key: str | None = None
    assistant_model: str = "claude-opus-5-5"
    assistant_effort: Literal["low", "medium", "high", "xhigh", "max"] = "high"

    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    # Compute the heaviest default-scope views in the background at startup.
    prewarm_cache: bool = True
    # A copy that everybody can open, see app/demo.py: nothing can be saved or deleted there, and it has no AI until its
    # owner sets the key above, an access code for the visitors, and how many AI reports there may be in all.
    public_demo: bool = False
    demo_ai_code: str | None = None
    demo_ai_reports: int = 0

    # Analytics defaults (documented in docs/METHODOLOGY.md)
    trade_window_ms: int = 5000
    min_rounds_leaderboard: int = 200

    @field_validator("anthropic_api_key", mode="before")
    @classmethod
    def _in_one_piece(cls, value: str | None) -> str | None:
        """A copied key can bring spaces with it, or a line break in its middle. A key never holds any."""
        return "".join((value or "").split()) or None

    @field_validator("demo_ai_code", mode="before")
    @classmethod
    def _without_spaces(cls, value: str | None) -> str | None:
        """A copied code often brings a space or the end of the line with it."""
        return (value or "").strip() or None

    @field_validator("demo_ai_reports", mode="before")
    @classmethod
    def _none_if_unclear(cls, value: int | str) -> int:
        """A slip in this number turns the AI of the demo off, and not the whole demo."""
        text = str(value).strip()
        return int(text) if text.isdecimal() else 0

    @field_validator("database_url")
    @classmethod
    def _name_the_driver(cls, url: str) -> str:
        """Hosting services write postgres:// or postgresql://, and SQLAlchemy also needs the name of the driver."""
        return re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)

    @property
    def psycopg_dsn(self) -> str:
        """Plain libpq DSN for psycopg (COPY in the pipeline)."""
        return self.database_url.replace("postgresql+psycopg://", "postgresql://")


@lru_cache
def get_settings() -> Settings:
    return Settings()
