from __future__ import annotations

import asyncio
import inspect
import json
import logging
import re
from collections.abc import Awaitable, Callable
from urllib.parse import urlencode

import httpx
import websockets

from .config import Settings

logger = logging.getLogger(__name__)

SUPPORTED_TTS_LANGS = {
    "en-IN",
    "hi-IN",
    "bn-IN",
    "gu-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "od-IN",
    "pa-IN",
    "ta-IN",
    "te-IN",
}


def normalize_for_tts(text: str) -> str:
    """Normalize promo codes/tokens so Bulbul TTS pronounces them naturally instead of spelling letter-by-letter."""
    if not text:
        return ""
    # Speak FIT2027 as "Fit twenty twenty-seven" instead of "F-I-T-2-0-2-7"
    normalized = re.sub(r"\bFIT\s*[-]?\s*2027\b", "Fit twenty twenty-seven", text, flags=re.IGNORECASE)
    return normalized


def normalize_tts_language(lang_code: str | None, default_lang: str = "en-IN") -> str:
    if not lang_code:
        return default_lang
    cleaned = lang_code.strip()
    if cleaned in SUPPORTED_TTS_LANGS:
        return cleaned
    lower = cleaned.lower()
    for candidate in SUPPORTED_TTS_LANGS:
        if candidate.lower() == lower or candidate.split("-")[0].lower() == lower:
            return candidate
    return default_lang


def _ws_connect(url: str, headers: dict[str, str]):
    sig = inspect.signature(websockets.connect)
    if "additional_headers" in sig.parameters:
        return websockets.connect(url, additional_headers=headers, ping_interval=20, ping_timeout=20)
    return websockets.connect(url, extra_headers=headers, ping_interval=20, ping_timeout=20)


class SarvamTTSClient:
    """
    Streaming Bulbul v4-Flash TTS client outputting 8kHz μ-law base64 chunks straight to Twilio Media Streams,
    with instant barge-in cancellation and REST fallback (plus browser WAV/MP3 preview synthesis).
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._http = httpx.AsyncClient(timeout=httpx.Timeout(25.0, connect=10.0))

    async def close(self) -> None:
        await self._http.aclose()

    async def stream_mulaw_to_twilio(
        self,
        *,
        text: str,
        language_code: str | None,
        on_audio_chunk: Callable[[str], Awaitable[None]],
        cancel_event: asyncio.Event,
        speaker: str | None = None,
        model: str | None = None,
    ) -> bool:
        """
        Stream 8kHz μ-law audio chunks for `text` directly to `on_audio_chunk`.
        Returns True if completed naturally, False if interrupted or skipped.
        """
        if not text.strip() or not self.settings.has_sarvam_key:
            return False

        active_model = model or self.settings.sarvam_tts_model
        active_speaker = speaker or self.settings.sarvam_tts_speaker
        spoken_text = normalize_for_tts(text)
        target_lang = normalize_tts_language(language_code, self.settings.sarvam_default_language)
        ws_base = self.settings.sarvam_base_url.replace("https://", "wss://").replace("http://", "ws://")
        query = urlencode(
            {
                "model": active_model,
                "send_completion_event": "true",
            }
        )
        ws_url = f"{ws_base}/text-to-speech/ws?{query}"
        headers = {"Api-Subscription-Key": self.settings.sarvam_api_key}

        try:
            async with _ws_connect(ws_url, headers) as ws:
                config_msg = {
                    "type": "config",
                    "data": {
                        "target_language_code": target_lang,
                        "language_code": target_lang,
                        "speaker": active_speaker,
                        "pace": self.settings.sarvam_tts_pace,
                        "temperature": self.settings.sarvam_tts_temperature,
                        "output_audio_codec": "mulaw",
                        "speech_sample_rate": 8000,
                    },
                }
                await ws.send(json.dumps(config_msg))
                await ws.send(json.dumps({"type": "text", "data": {"text": spoken_text}}))
                await ws.send(json.dumps({"type": "flush"}))

                async for raw in ws:
                    if cancel_event.is_set():
                        return False
                    if isinstance(raw, bytes):
                        continue
                    try:
                        msg = json.loads(raw)
                    except json.JSONDecodeError:
                        continue

                    msg_type = (msg.get("type") or msg.get("event") or "").lower()
                    data = msg.get("data") if isinstance(msg.get("data"), dict) else msg

                    if msg_type == "audio":
                        audio_b64 = data.get("audio")
                        if audio_b64 and not cancel_event.is_set():
                            await on_audio_chunk(audio_b64)
                    elif msg_type == "event" and (data.get("event_type") or "").lower() == "final":
                        return True
                    elif msg_type == "error":
                        logger.error("Sarvam TTS WS error: %s", msg)
                        break
            return not cancel_event.is_set()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Sarvam TTS WebSocket failed (%s); falling back to REST TTS", exc)
            return await self._rest_mulaw_fallback(
                text=text,
                language_code=target_lang,
                on_audio_chunk=on_audio_chunk,
                cancel_event=cancel_event,
            )

    async def _rest_mulaw_fallback(
        self,
        *,
        text: str,
        language_code: str,
        on_audio_chunk: Callable[[str], Awaitable[None]],
        cancel_event: asyncio.Event,
    ) -> bool:
        if cancel_event.is_set():
            return False
        url = f"{self.settings.sarvam_base_url.rstrip('/')}/text-to-speech"
        headers = {
            "Content-Type": "application/json",
            "api-subscription-key": self.settings.sarvam_api_key,
        }
        payload = {
            "text": normalize_for_tts(text)[:500],
            "target_language_code": language_code,
            "model": self.settings.sarvam_tts_model,
            "speaker": self.settings.sarvam_tts_speaker,
            "pace": self.settings.sarvam_tts_pace,
            "temperature": self.settings.sarvam_tts_temperature,
            "speech_sample_rate": 8000,
            "output_audio_codec": "mulaw",
        }
        try:
            resp = await self._http.post(url, headers=headers, json=payload)
            if resp.status_code >= 400:
                logger.error("Sarvam REST TTS error %s: %s", resp.status_code, resp.text[:300])
                return False
            data = resp.json()
            audios = data.get("audios") or []
            for audio_b64 in audios:
                if cancel_event.is_set():
                    return False
                if audio_b64:
                    await on_audio_chunk(audio_b64)
            return True
        except Exception as exc:
            logger.error("Sarvam REST TTS fallback failed: %s", exc)
            return False

    async def synthesize_browser_audio(
        self,
        *,
        text: str,
        language_code: str | None = None,
        speaker: str | None = None,
        model: str | None = None,
    ) -> dict[str, str] | None:
        """Synthesize MP3 audio for the interactive browser Simulator preview."""
        if not text.strip() or not self.settings.has_sarvam_key:
            return None
        target_lang = normalize_tts_language(language_code, self.settings.sarvam_default_language)
        url = f"{self.settings.sarvam_base_url.rstrip('/')}/text-to-speech"
        headers = {
            "Content-Type": "application/json",
            "api-subscription-key": self.settings.sarvam_api_key,
        }
        payload = {
            "text": normalize_for_tts(text)[:500],
            "target_language_code": target_lang,
            "model": model or self.settings.sarvam_tts_model,
            "speaker": speaker or self.settings.sarvam_tts_speaker,
            "pace": self.settings.sarvam_tts_pace,
            "temperature": self.settings.sarvam_tts_temperature,
            "speech_sample_rate": 24000,
            "output_audio_codec": "mp3",
        }
        try:
            resp = await self._http.post(url, headers=headers, json=payload)
            if resp.status_code >= 400:
                logger.warning("Browser preview TTS error %s: %s", resp.status_code, resp.text[:250])
                return None
            data = resp.json()
            audios = data.get("audios") or []
            if audios:
                return {"audio_base64": audios[0], "mime_type": "audio/mpeg", "language_code": target_lang}
        except Exception as exc:
            logger.warning("Browser preview TTS failed: %s", exc)
        return None
