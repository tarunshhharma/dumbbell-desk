from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from typing import Any

from fastapi import WebSocket

from .config import Settings
from .database import Database
from .event_bus import DashboardEventBus
from .gym_tools import GymToolExecutor
from .prompts import build_opening_greeting, build_system_prompt
from .sarvam_llm import SarvamLLMClient
from .sarvam_stt import SarvamRealtimeSTT
from .sarvam_tts import SarvamTTSClient
from .twilio_client import TwilioVoiceService

logger = logging.getLogger(__name__)


class VoiceCallSession:
    """
    Full-duplex Twilio Media Streams <-> Sarvam AI (Saaras v4 STT + Sarvam 105B LLM + Bulbul v4 TTS)
    session manager with real-time barge-in handling, latency telemetry, and live dashboard events.
    """

    def __init__(
        self,
        *,
        websocket: WebSocket,
        settings: Settings,
        db: Database,
        bus: DashboardEventBus,
        llm: SarvamLLMClient,
        tts: SarvamTTSClient,
        twilio_service: TwilioVoiceService,
    ) -> None:
        self.ws = websocket
        self.settings = settings
        self.db = db
        self.bus = bus
        self.llm = llm
        self.tts = tts
        self.twilio = twilio_service

        self.call_id: str = ""
        self.call_sid: str = ""
        self.stream_sid: str = ""
        self.direction: str = "inbound"
        self.phone_number: str = ""
        self.caller_name: str = ""
        self.fitness_goal: str = ""
        self.detected_language: str = settings.sarvam_default_language

        self.messages: list[dict[str, Any]] = []
        self.tool_executor: GymToolExecutor | None = None
        self.stt: SarvamRealtimeSTT | None = None

        self._ws_send_lock = asyncio.Lock()
        self._is_agent_speaking = False
        self._active_turn_task: asyncio.Task | None = None
        self._tts_cancel_event = asyncio.Event()
        self._pending_marks: set[str] = set()
        self._latencies_ms: list[int] = []
        self._barge_in_count = 0
        self._closed = False
        self._duration_guard_task: asyncio.Task | None = None
        self._started_monotonic: float = 0.0

    async def run(self) -> None:
        await self.ws.accept()
        try:
            while True:
                raw = await self.ws.receive_text()
                data = json.loads(raw)
                event = data.get("event")

                if event == "connected":
                    logger.info("Twilio Media Stream connected")
                elif event == "start":
                    await self._handle_start(data.get("start", {}))
                elif event == "media":
                    media = data.get("media", {})
                    # Forward only inbound caller audio track to Saaras STT
                    if media.get("track", "inbound") == "inbound" and self.stt is not None:
                        await self.stt.send_mulaw_base64(media.get("payload", ""))
                elif event == "mark":
                    mark_name = data.get("mark", {}).get("name", "")
                    self._pending_marks.discard(mark_name)
                    if not self._pending_marks:
                        self._is_agent_speaking = False
                        await self._broadcast_state("listening")
                elif event == "stop":
                    logger.info("Twilio Media Stream stopped for call_id=%s", self.call_id)
                    break
        except Exception as exc:
            logger.info("Twilio Media Stream closed (%s): %s", self.call_id, exc)
        finally:
            await self.cleanup()

    async def _handle_start(self, start_data: dict[str, Any]) -> None:
        self.stream_sid = start_data.get("streamSid", "")
        self.call_sid = start_data.get("callSid", "")
        params = start_data.get("customParameters") or {}

        self.call_id = params.get("call_id") or f"call_{uuid.uuid4().hex[:10]}"
        self.direction = params.get("direction") or "inbound"
        self.phone_number = params.get("phone_number") or ""
        self.caller_name = params.get("caller_name") or ""
        self.fitness_goal = params.get("fitness_goal") or ""
        self.detected_language = params.get("preferred_language") or self.settings.sarvam_default_language
        lead_notes = params.get("lead_notes") or ""
        selected_plan_id = params.get("selected_plan_id") or ""
        selected_billing_cycle = params.get("selected_billing_cycle") or "quarterly"

        existing = self.db.get_call(self.call_id)
        if existing:
            self.db.update_call(
                self.call_id,
                call_sid=self.call_sid,
                stream_sid=self.stream_sid,
                status="in-progress",
            )
            call_record = self.db.get_call(self.call_id)
        else:
            call_record = self.db.create_call(
                call_id=self.call_id,
                call_sid=self.call_sid,
                direction=self.direction,
                mode="phone",
                phone_number=self.phone_number,
                caller_name=self.caller_name,
                fitness_goal=self.fitness_goal,
                detected_language=self.detected_language,
            )
            self.db.update_call(self.call_id, stream_sid=self.stream_sid, status="in-progress")

        speaker_key = self.settings.sarvam_tts_speaker or ""
        inferred_agent_name = speaker_key.split("_")[0].capitalize() if speaker_key else self.settings.gym_agent_name
        male_prefixes = {"ashwin", "tarun", "anand", "dev", "rohan", "rahul", "shubh", "aditya", "amit", "kabir", "ratan", "manan", "sumit", "sunny", "varun", "nilesh", "bhavik", "arnab", "arun", "manas", "midhun"}
        agent_gender = "male" if speaker_key.split("_")[0].lower() in male_prefixes else "female"

        system_prompt = build_system_prompt(
            settings=self.settings,
            direction=self.direction,
            caller_name=self.caller_name,
            fitness_goal=self.fitness_goal,
            preferred_language=self.detected_language,
            lead_notes=lead_notes,
            selected_plan_id=selected_plan_id,
            selected_billing_cycle=selected_billing_cycle,
            agent_name=inferred_agent_name,
            agent_gender=agent_gender,
        )
        self.messages = [{"role": "system", "content": system_prompt}]
        self.tool_executor = GymToolExecutor(
            db=self.db,
            twilio_service=self.twilio,
            bus=self.bus,
            settings=self.settings,
            call_id=self.call_id,
            default_phone=self.phone_number,
            default_name=self.caller_name,
            default_language=self.detected_language,
        )

        await self.bus.broadcast(
            "call_started",
            {
                **(call_record or {}),
                "call_id": self.call_id,
                "call_sid": self.call_sid,
                "stream_sid": self.stream_sid,
                "direction": self.direction,
                "phone_number": self.phone_number,
                "caller_name": self.caller_name,
                "fitness_goal": self.fitness_goal,
                "detected_language": self.detected_language,
                "status": "in-progress",
            },
        )

        # Start Sarvam Saaras v4 Realtime STT stream
        self.stt = SarvamRealtimeSTT(
            settings=self.settings,
            on_speech_start=self._on_caller_speech_start,
            on_partial=self._on_partial_transcript,
            on_final=self._on_final_transcript,
            language_code="auto",
        )
        try:
            await self.stt.start()
        except Exception as exc:
            logger.error("Failed to connect Sarvam STT: %s", exc)
            await self.bus.broadcast(
                "system_warning",
                {"call_id": self.call_id, "message": f"Sarvam STT connection issue: {exc}"},
            )

        # Start credit-saver call duration watchdog so free Twilio minutes aren't accidentally drained
        self._started_monotonic = time.monotonic()
        if self.settings.credit_saver_mode and self.settings.max_call_duration_seconds > 0:
            self._duration_guard_task = asyncio.create_task(self._enforce_duration_cap())

        # Speak warm opening greeting immediately
        greeting = build_opening_greeting(
            settings=self.settings,
            direction=self.direction,
            caller_name=self.caller_name,
            fitness_goal=self.fitness_goal,
            preferred_language=self.detected_language,
            selected_plan_id=selected_plan_id,
            agent_name=inferred_agent_name,
            agent_gender=agent_gender,
        )
        self.messages.append({"role": "assistant", "content": greeting})
        msg_row = self.db.add_message(
            self.call_id, "assistant", greeting, language_code=self.detected_language
        )
        await self.bus.broadcast("message", msg_row)
        self._active_turn_task = asyncio.create_task(self._speak_text(greeting, self.detected_language))

    async def _on_caller_speech_start(self) -> None:
        """Instant barge-in: if agent is speaking when caller starts talking, clear Twilio audio buffer."""
        if self._is_agent_speaking or (self._active_turn_task and not self._active_turn_task.done()):
            self._barge_in_count += 1
            self._tts_cancel_event.set()
            if self._active_turn_task and not self._active_turn_task.done():
                self._active_turn_task.cancel()
            await self._send_twilio_clear()
            self._is_agent_speaking = False
            self._pending_marks.clear()
            self.db.update_call(self.call_id, barge_in_count=self._barge_in_count)
            await self.bus.broadcast(
                "barge_in",
                {"call_id": self.call_id, "barge_in_count": self._barge_in_count},
            )
        await self._broadcast_state("caller_speaking")

    async def _on_partial_transcript(self, text: str, language_code: str) -> None:
        await self.bus.broadcast(
            "partial_transcript",
            {"call_id": self.call_id, "text": text, "language_code": language_code},
        )

    async def _on_final_transcript(self, text: str, language_code: str) -> None:
        if not text or self._closed:
            return
        if language_code and language_code != "auto":
            self.detected_language = language_code
            if self.tool_executor:
                self.tool_executor.default_language = language_code
            self.db.update_call(self.call_id, detected_language=language_code)

        # Cancel any stale in-flight turn before starting the fresh response
        if self._active_turn_task and not self._active_turn_task.done():
            self._tts_cancel_event.set()
            self._active_turn_task.cancel()
            await self._send_twilio_clear()

        user_row = self.db.add_message(
            self.call_id, "user", text, language_code=self.detected_language
        )
        await self.bus.broadcast("message", user_row)
        await self.bus.broadcast("partial_transcript", {"call_id": self.call_id, "text": "", "language_code": self.detected_language})

        self.messages.append({"role": "user", "content": text})
        self._active_turn_task = asyncio.create_task(self._run_agent_turn())

    async def _run_agent_turn(self) -> None:
        assert self.tool_executor is not None
        t0 = time.perf_counter()
        await self._broadcast_state("thinking")
        try:
            reply_text, added_msgs = await self.llm.generate_reply(
                messages=self.messages,
                tool_executor=self.tool_executor,
            )
            self.messages.extend(added_msgs)
            latency_ms = round((time.perf_counter() - t0) * 1000)
            self._latencies_ms.append(latency_ms)
            avg_lat = round(sum(self._latencies_ms) / len(self._latencies_ms))
            self.db.update_call(self.call_id, avg_latency_ms=avg_lat)

            assistant_row = self.db.add_message(
                self.call_id,
                "assistant",
                reply_text,
                language_code=self.detected_language,
                latency_ms=latency_ms,
            )
            await self.bus.broadcast("message", assistant_row)
            await self._speak_text(reply_text, self.detected_language)
        except asyncio.CancelledError:
            logger.info("Agent turn interrupted by barge-in on call_id=%s", self.call_id)
        except Exception as exc:
            logger.exception("Error during agent turn on call_id=%s", self.call_id)
            fallback = "Sorry, I had a quick audio glitch. Could you repeat that for me?"
            await self._speak_text(fallback, self.detected_language)

    async def _speak_text(self, text: str, language_code: str) -> None:
        if not text or self._closed:
            return
        self._tts_cancel_event = asyncio.Event()
        self._is_agent_speaking = True
        await self._broadcast_state("agent_speaking")
        mark_name = f"turn_{uuid.uuid4().hex[:8]}"
        self._pending_marks.add(mark_name)

        async def _send_chunk(audio_b64: str) -> None:
            if self._closed or self._tts_cancel_event.is_set() or not self.stream_sid:
                return
            await self._send_ws_json(
                {
                    "event": "media",
                    "streamSid": self.stream_sid,
                    "media": {"payload": audio_b64},
                }
            )

        try:
            completed = await self.tts.stream_mulaw_to_twilio(
                text=text,
                language_code=language_code,
                on_audio_chunk=_send_chunk,
                cancel_event=self._tts_cancel_event,
            )
            if completed and not self._closed and self.stream_sid:
                await self._send_ws_json(
                    {
                        "event": "mark",
                        "streamSid": self.stream_sid,
                        "mark": {"name": mark_name},
                    }
                )
            else:
                self._pending_marks.discard(mark_name)
                self._is_agent_speaking = False
                await self._broadcast_state("listening")
        except asyncio.CancelledError:
            self._pending_marks.discard(mark_name)
            self._is_agent_speaking = False
            raise

    async def _send_twilio_clear(self) -> None:
        if self._closed or not self.stream_sid:
            return
        await self._send_ws_json({"event": "clear", "streamSid": self.stream_sid})

    async def _send_ws_json(self, payload: dict[str, Any]) -> None:
        async with self._ws_send_lock:
            if self._closed:
                return
            try:
                await self.ws.send_text(json.dumps(payload))
            except Exception:
                self._closed = True

    async def _broadcast_state(self, state: str) -> None:
        if not self.call_id:
            return
        await self.bus.broadcast(
            "call_state",
            {
                "call_id": self.call_id,
                "state": state,
                "detected_language": self.detected_language,
                "barge_in_count": self._barge_in_count,
                "avg_latency_ms": round(sum(self._latencies_ms) / len(self._latencies_ms))
                if self._latencies_ms
                else 0,
            },
        )

    async def _enforce_duration_cap(self) -> None:
        try:
            await asyncio.sleep(self.settings.max_call_duration_seconds)
            if self._closed:
                return
            logger.info(
                "Credit-saver call cap (%ss) reached on call_id=%s; closing gracefully",
                self.settings.max_call_duration_seconds,
                self.call_id,
            )
            wrap_msg = (
                f"Thanks so much for chatting with {self.settings.gym_name}! I've noted everything down for you. "
                "Have an awesome day and see you at the gym!"
            )
            await self._speak_text(wrap_msg, self.detected_language)
            await asyncio.sleep(2.5)
            await self.ws.close()
        except asyncio.CancelledError:
            pass
        except Exception:
            pass

    async def cleanup(self) -> None:
        if self._closed:
            return
        self._closed = True
        self._tts_cancel_event.set()
        if self._duration_guard_task and not self._duration_guard_task.done():
            self._duration_guard_task.cancel()
        if self._active_turn_task and not self._active_turn_task.done():
            self._active_turn_task.cancel()
        if self.stt is not None:
            await self.stt.close()
        if self.call_id:
            from datetime import datetime, timezone

            updated = self.db.update_call(
                self.call_id,
                status="completed",
                ended_at=datetime.now(timezone.utc).isoformat(),
            )
            await self.bus.broadcast("call_ended", updated or {"call_id": self.call_id, "status": "completed"})
