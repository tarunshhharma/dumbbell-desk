from __future__ import annotations

import asyncio
import inspect
import json
import logging
from collections.abc import Awaitable, Callable
from urllib.parse import urlencode

import httpx
import websockets

from .config import Settings

logger = logging.getLogger(__name__)


def _ws_connect(url: str, headers: dict[str, str]):
    """Support both websockets>=13 (additional_headers) and older versions (extra_headers)."""
    sig = inspect.signature(websockets.connect)
    if "additional_headers" in sig.parameters:
        return websockets.connect(url, additional_headers=headers, ping_interval=20, ping_timeout=20)
    return websockets.connect(url, extra_headers=headers, ping_interval=20, ping_timeout=20)


async def transcribe_audio_clip(
    *,
    settings: Settings,
    audio_bytes: bytes,
    filename: str = "voice.webm",
    content_type: str = "audio/webm",
    language_code: str | None = None,
) -> dict[str, str]:
    """
    Low-credit Push-to-Talk REST transcription via Sarvam Saaras v4 (/speech-to-text).
    Only sends the exact spoken clip (no idle silence billed), ideal for conserving free credits.
    """
    if not settings.has_sarvam_key:
        raise RuntimeError("SARVAM_API_KEY is not configured in .env.")

    url = f"{settings.sarvam_base_url.rstrip('/')}/speech-to-text"
    headers = {"api-subscription-key": settings.sarvam_api_key}
    form_data: dict[str, str] = {
        "model": settings.sarvam_stt_model,
        "mode": "transcribe",
        "language_code": "unknown" if (not language_code or language_code == "auto") else language_code,
    }

    files = {"file": (filename, audio_bytes, content_type or "audio/webm")}
    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as client:
        resp = await client.post(url, headers=headers, data=form_data, files=files)
        if resp.status_code >= 400:
            logger.error("Sarvam REST STT error %s: %s", resp.status_code, resp.text[:300])
            resp.raise_for_status()
        payload = resp.json()
        detected = payload.get("language_code")
        if not detected or detected in ("auto", "unknown"):
            detected = (
                language_code
                if (language_code and language_code not in ("auto", "unknown"))
                else settings.sarvam_default_language
            )
        return {
            "transcript": (payload.get("transcript") or payload.get("text") or "").strip(),
            "language_code": detected,
        }


class SarvamRealtimeSTT:
    """
    Streaming Speech-to-Text client for Sarvam Saaras v4 Realtime WebSocket API.
    Accepts 8kHz μ-law base64 audio directly from Twilio Media Streams with zero transcoding.
    """

    def __init__(
        self,
        *,
        settings: Settings,
        on_speech_start: Callable[[], Awaitable[None]],
        on_partial: Callable[[str, str], Awaitable[None]],
        on_final: Callable[[str, str], Awaitable[None]],
        language_code: str = "auto",
    ) -> None:
        self.settings = settings
        self.on_speech_start = on_speech_start
        self.on_partial = on_partial
        self.on_final = on_final
        self.language_code = language_code

        self._ws = None
        self._recv_task: asyncio.Task | None = None
        self._closed = False
        self._send_lock = asyncio.Lock()

    def _build_url(self) -> str:
        ws_base = self.settings.sarvam_base_url.replace("https://", "wss://").replace("http://", "ws://")
        params = urlencode(
            {
                "model": self.settings.sarvam_stt_model,
                "language_code": self.language_code,
                "encoding": "mulaw",
                "sample_rate": "8000",
                "endpointing": "vad",
                "silence_duration_ms": "500",
            }
        )
        return f"{ws_base}/speech-to-text-realtime/ws?{params}"

    async def start(self) -> None:
        if not self.settings.has_sarvam_key:
            logger.warning("SARVAM_API_KEY missing; Saaras Realtime STT not started.")
            return
        url = self._build_url()
        headers = {"Api-Subscription-Key": self.settings.sarvam_api_key}
        logger.info("Connecting to Sarvam Realtime STT: %s", url)
        self._ws = await _ws_connect(url, headers)
        self._closed = False
        self._recv_task = asyncio.create_task(self._receive_loop())

    async def send_mulaw_base64(self, audio_b64: str) -> None:
        if self._closed or self._ws is None or not audio_b64:
            return
        payload = json.dumps({"event": "audio_input", "audio": audio_b64})
        async with self._send_lock:
            if self._closed or self._ws is None:
                return
            try:
                await self._ws.send(payload)
            except Exception as exc:
                logger.warning("Sarvam STT send failed: %s", exc)
                self._closed = True

    async def close(self) -> None:
        self._closed = True
        if self._recv_task and not self._recv_task.done():
            self._recv_task.cancel()
            try:
                await self._recv_task
            except asyncio.CancelledError:
                pass
        if self._ws is not None:
            try:
                await self._ws.close()
            except Exception:
                pass
            self._ws = None

    async def _receive_loop(self) -> None:
        assert self._ws is not None
        try:
            async for raw in self._ws:
                if self._closed:
                    break
                if isinstance(raw, bytes):
                    continue
                try:
                    msg = json.loads(raw)
                except json.JSONDecodeError:
                    continue

                event_name = (msg.get("event") or msg.get("type") or "").lower()
                data = msg.get("data") if isinstance(msg.get("data"), dict) else msg

                if event_name in ("vad.speech_start", "speech_start", "start_speech"):
                    await self.on_speech_start()
                elif event_name in ("transcript.partial", "partial", "interim"):
                    text = (data.get("text") or data.get("transcript") or "").strip()
                    lang = data.get("language_code") or msg.get("language_code") or self.settings.sarvam_default_language
                    if text:
                        await self.on_partial(text, lang)
                elif event_name in ("transcript.final", "final", "transcript"):
                    text = (data.get("text") or data.get("transcript") or "").strip()
                    lang = data.get("language_code") or msg.get("language_code") or self.settings.sarvam_default_language
                    if text:
                        await self.on_final(text, lang)
                elif event_name == "error":
                    logger.error("Sarvam STT error event: %s", msg)
                elif event_name == "session.begin":
                    logger.info("Sarvam STT session started: %s", msg.get("request_id"))
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            if not self._closed:
                logger.warning("Sarvam STT receive loop ended: %s", exc)
