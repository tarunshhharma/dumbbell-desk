from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = ROOT_DIR / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Sarvam AI
    sarvam_api_key: str = ""
    sarvam_stt_model: str = "saaras:v4"
    sarvam_llm_model: str = "sarvam-105b-conversations"
    sarvam_tts_model: str = "bulbul:v4-flash"
    sarvam_tts_speaker: str = "ishita_enhi_customer_expressive"
    sarvam_tts_pace: float = 1.02
    sarvam_tts_temperature: float = 0.75
    sarvam_default_language: str = "en-IN"
    sarvam_base_url: str = "https://api.sarvam.ai"

    # Credit-Saver & Free-Tier Guardrails
    credit_saver_mode: bool = True
    sarvam_mock_mode: bool = False
    max_call_duration_seconds: int = 120
    llm_max_tokens: int = 160

    # Twilio
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_phone_number: str = ""
    # Off by default while conserving free trial SMS units; flip to true for final demo
    twilio_enable_sms: bool = False

    # Server / Public URL
    public_base_url: str = ""
    port: int = 8000
    database_path: str = str(ROOT_DIR / "dumbbelldesk.db")

    # Gym Branding
    gym_name: str = "Rocket Fitness"
    gym_city: str = "Noida"
    gym_agent_name: str = "Riya"

    @property
    def has_sarvam_key(self) -> bool:
        return bool(self.sarvam_api_key and not self.sarvam_api_key.startswith("your_"))

    @property
    def has_twilio_creds(self) -> bool:
        return bool(
            self.twilio_account_sid
            and self.twilio_auth_token
            and self.twilio_phone_number
            and not self.twilio_account_sid.startswith("ACxxxx")
            and not self.twilio_phone_number.startswith("+1XXXX")
        )

    @property
    def normalized_public_url(self) -> str:
        return self.public_base_url.strip().rstrip("/")

    @property
    def public_ws_url(self) -> str:
        base = self.normalized_public_url
        if not base:
            return ""
        if base.startswith("https://"):
            return "wss://" + base[len("https://") :]
        if base.startswith("http://"):
            return "ws://" + base[len("http://") :]
        return "wss://" + base


@lru_cache
def get_settings() -> Settings:
    return Settings()
