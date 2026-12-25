from __future__ import annotations

import logging
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .call_session import VoiceCallSession
from .config import ROOT_DIR, Settings, get_settings
from .database import Database
from .event_bus import event_bus
from .gym_catalog import GYM_INFO, calculate_offer, get_all_plans
from .gym_tools import GymToolExecutor
from .prompts import build_opening_greeting, build_system_prompt
from .sarvam_llm import SarvamLLMClient
from .sarvam_stt import transcribe_audio_clip
from .sarvam_tts import SarvamTTSClient
from .twilio_client import TwilioVoiceService, build_media_stream_twiml

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


# --- Request Schemas ---
CURATED_VOICES: list[dict[str, str]] = [
    {
        "speaker": "ishita_enhi_customer_expressive",
        "model": "bulbul:v4-flash",
        "label": "Ishita · Expressive Hinglish (Recommended)",
    },
    {
        "speaker": "simran_en_sales",
        "model": "bulbul:v4-flash",
        "label": "Simran · Energetic Sales (EN/Hinglish)",
    },
    {
        "speaker": "simran_en_conversation",
        "model": "bulbul:v4-flash",
        "label": "Simran · Natural Conversation",
    },
    {
        "speaker": "ritu_hi_customer_warm",
        "model": "bulbul:v4-flash",
        "label": "Ritu · Warm Customer Care (HI/Hinglish)",
    },
    {
        "speaker": "ritu_hi_social_lively",
        "model": "bulbul:v4-flash",
        "label": "Ritu · Lively & Upbeat",
    },
    {
        "speaker": "simran_hi_social_energetic",
        "model": "bulbul:v4-flash",
        "label": "Simran · High-Energy Fitness Vibe",
    },
    {
        "speaker": "amelia_en_conversational",
        "model": "bulbul:v4-flash",
        "label": "Amelia · Natural English Conversation",
    },
    {
        "speaker": "dev_en_conversational",
        "model": "bulbul:v4-flash",
        "label": "Dev · Male Conversational (EN)",
    },
    {
        "speaker": "ashwin_en_sports_energetic",
        "model": "bulbul:v4-flash",
        "label": "Ashwin · Male Sports Coach (Energetic)",
    },
    {
        "speaker": "tarun_hi_sales",
        "model": "bulbul:v4-flash",
        "label": "Tarun · Male Sales (HI/Hinglish)",
    },
    {
        "speaker": "simran",
        "model": "bulbul:v3",
        "label": "Simran · Classic Warm (Bulbul v3)",
    },
    {
        "speaker": "kavya",
        "model": "bulbul:v3",
        "label": "Kavya · Friendly Warm (Bulbul v3)",
    },
]


class VoicePreviewRequest(BaseModel):
    speaker: str
    model: str = "bulbul:v4-flash"
    language_code: str = "en-IN"
    sample_text: str | None = None


class VoiceSelectRequest(BaseModel):
    speaker: str
    model: str = "bulbul:v4-flash"


class LeadCreateRequest(BaseModel):
    name: str = Field(..., min_length=1)
    phone: str = Field(..., min_length=5)
    goal: str = "general_fitness"
    preferred_language: str = "en-IN"
    notes: str = ""


class OutboundCallRequest(BaseModel):
    phone_number: str = Field(..., min_length=6)
    caller_name: str = ""
    fitness_goal: str = "general_fitness"
    preferred_language: str = "en-IN"
    lead_id: str | None = None
    notes: str = ""
    public_base_url: str | None = None


class OfferCalculateRequest(BaseModel):
    plan_id: str = "pro_all_access"
    billing_cycle: str = "quarterly"
    apply_new_year_promo: bool = True
    is_student: bool = False


class SimulatorStartRequest(BaseModel):
    direction: str = "inbound"
    caller_name: str = "Alex"
    phone_number: str = "+919800000099"
    fitness_goal: str = "weight_loss"
    preferred_language: str = "en-IN"
    include_audio: bool = False
    mock_mode: bool = False


class SimulatorMessageRequest(BaseModel):
    text: str = Field(..., min_length=1)
    language_code: str | None = None
    include_audio: bool = False
    mock_mode: bool = False


def _resolve_ws_url(request: Request, settings: Settings) -> str:
    if settings.public_ws_url:
        return f"{settings.public_ws_url}/ws/twilio/media"
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    ws_scheme = "wss" if proto == "https" else "ws"
    return f"{ws_scheme}://{host}/ws/twilio/media"


def create_app(
    *,
    settings: Settings | None = None,
    db: Database | None = None,
) -> FastAPI:
    app_settings = settings or get_settings()
    app_db = db or Database(app_settings.database_path)
    llm_client = SarvamLLMClient(app_settings)
    tts_client = SarvamTTSClient(app_settings)
    twilio_service = TwilioVoiceService(app_settings)

    # In-memory registry of outbound call contexts, simulator sessions, and credit usage
    outbound_context_map: dict[str, dict[str, str]] = {}
    simulator_sessions: dict[str, dict[str, Any]] = {}
    usage_stats: dict[str, int] = {
        "sarvam_llm_turns": 0,
        "sarvam_stt_clips": 0,
        "sarvam_tts_chars": 0,
        "twilio_calls_placed": 0,
    }

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        logger.info(
            "Dumbbell Desk starting | gym=%s | sarvam_configured=%s | twilio_configured=%s",
            app_settings.gym_name,
            app_settings.has_sarvam_key,
            app_settings.has_twilio_creds,
        )
        yield
        await llm_client.close()
        await tts_client.close()

    app = FastAPI(
        title="Dumbbell Desk — Rocket Fitness Voice AI",
        description="Inbound & Outbound Gym Membership Voice AI powered by Twilio Media Streams + Sarvam AI",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # =========================================================================
    # REST API: Status, Catalog, Leads, Bookings, Calls
    # =========================================================================
    @app.get("/api/status")
    async def get_status():
        return {
            "status": "ok",
            "gym_name": app_settings.gym_name,
            "gym_city": app_settings.gym_city,
            "agent_name": app_settings.gym_agent_name,
            "twilio_phone_number": app_settings.twilio_phone_number or "",
            "public_base_url": app_settings.normalized_public_url,
            "sarvam_configured": app_settings.has_sarvam_key,
            "twilio_configured": app_settings.has_twilio_creds,
            "models": {
                "stt": app_settings.sarvam_stt_model,
                "llm": app_settings.sarvam_llm_model,
                "tts": app_settings.sarvam_tts_model,
                "speaker": app_settings.sarvam_tts_speaker,
                "pace": app_settings.sarvam_tts_pace,
                "temperature": app_settings.sarvam_tts_temperature,
            },
            "voices": CURATED_VOICES,
            "credit_saver": {
                "enabled": app_settings.credit_saver_mode,
                "mock_mode": app_settings.sarvam_mock_mode,
                "max_call_duration_seconds": app_settings.max_call_duration_seconds,
                "llm_max_tokens": app_settings.llm_max_tokens,
                "sms_enabled": app_settings.twilio_enable_sms,
            },
            "usage": usage_stats,
            "metrics": app_db.get_metrics(),
            "gym_info": GYM_INFO,
        }

    @app.get("/api/plans")
    async def list_plans():
        return {"plans": get_all_plans(), "gym_info": GYM_INFO}

    @app.post("/api/voice/select")
    async def select_active_voice(req: VoiceSelectRequest):
        app_settings.sarvam_tts_speaker = req.speaker
        app_settings.sarvam_tts_model = req.model
        return {
            "ok": True,
            "speaker": app_settings.sarvam_tts_speaker,
            "model": app_settings.sarvam_tts_model,
        }

    @app.post("/api/voice/preview")
    async def preview_voice(req: VoicePreviewRequest):
        sample = req.sample_text or (
            f"Hey! Welcome to {app_settings.gym_name} in {app_settings.gym_city}. "
            f"With our New Year Fit twenty twenty-seven offer, you get 20 percent off plus a 3-day free trial!"
        )
        audio = await tts_client.synthesize_browser_audio(
            text=sample,
            language_code=req.language_code,
            speaker=req.speaker,
            model=req.model,
        )
        if not audio:
            raise HTTPException(status_code=400, detail="Could not synthesize preview audio for this voice.")
        usage_stats["sarvam_tts_chars"] += len(sample)
        return {"audio": audio, "speaker": req.speaker, "model": req.model}

    @app.post("/api/plans/calculate")
    async def preview_offer(req: OfferCalculateRequest):
        res = calculate_offer(
            plan_id=req.plan_id,
            billing_cycle=req.billing_cycle,
            apply_new_year_promo=req.apply_new_year_promo,
            is_student=req.is_student,
        )
        if "error" in res:
            raise HTTPException(status_code=400, detail=res["error"])
        return res

    @app.get("/api/leads")
    async def list_leads():
        return {"leads": app_db.list_leads()}

    @app.post("/api/leads")
    async def create_lead(req: LeadCreateRequest):
        lead = app_db.create_or_update_lead(
            name=req.name,
            phone=req.phone,
            goal=req.goal,
            preferred_language=req.preferred_language,
            source="front_desk_console",
            status="new",
            notes=req.notes,
        )
        await event_bus.broadcast("lead_updated", lead)
        return lead

    @app.get("/api/bookings")
    async def list_bookings():
        return {"bookings": app_db.list_trial_bookings()}

    @app.get("/api/calls")
    async def list_calls():
        return {"calls": app_db.list_calls(), "metrics": app_db.get_metrics()}

    @app.get("/api/calls/{call_id}")
    async def get_call_detail(call_id: str):
        call = app_db.get_call(call_id)
        if not call:
            raise HTTPException(status_code=404, detail="Call not found")
        return call

    # =========================================================================
    # Outbound Call Launcher (Click-to-Call via Twilio REST API)
    # =========================================================================
    @app.post("/api/calls/outbound")
    async def launch_outbound_call(req: OutboundCallRequest):
        lead_notes = req.notes
        caller_name = req.caller_name
        fitness_goal = req.fitness_goal
        preferred_language = req.preferred_language

        if req.lead_id:
            lead = app_db.get_lead(req.lead_id)
            if lead:
                caller_name = caller_name or lead["name"]
                fitness_goal = fitness_goal or lead["goal"]
                preferred_language = preferred_language or lead["preferred_language"]
                lead_notes = lead_notes or lead["notes"]

        lead_record = app_db.create_or_update_lead(
            name=caller_name or "Prospect",
            phone=req.phone_number,
            goal=fitness_goal,
            preferred_language=preferred_language,
            source="outbound_campaign",
            status="calling",
            notes=lead_notes,
        )

        call_record = app_db.create_call(
            direction="outbound",
            mode="phone",
            phone_number=req.phone_number,
            lead_id=lead_record["id"],
            caller_name=caller_name or lead_record["name"],
            fitness_goal=fitness_goal,
            detected_language=preferred_language,
        )
        call_id = call_record["id"]

        outbound_context_map[call_id] = {
            "call_id": call_id,
            "direction": "outbound",
            "phone_number": req.phone_number,
            "caller_name": caller_name or lead_record["name"],
            "fitness_goal": fitness_goal,
            "preferred_language": preferred_language,
            "lead_notes": lead_notes,
        }

        try:
            twilio_res = twilio_service.place_outbound_call(
                to_number=req.phone_number,
                call_id=call_id,
                public_base_url=req.public_base_url,
            )
            usage_stats["twilio_calls_placed"] += 1
            app_db.update_call(call_id, call_sid=twilio_res["call_sid"], status="ringing")
            await event_bus.broadcast(
                "call_started",
                {**call_record, "call_id": call_id, "call_sid": twilio_res["call_sid"], "status": "ringing"},
            )
            return {"call_id": call_id, **twilio_res}
        except Exception as exc:
            app_db.update_call(call_id, status="failed", summary=str(exc))
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    # =========================================================================
    # Interactive In-Browser Simulator (Tests Sarvam 105B + Tools + Bulbul TTS)
    # =========================================================================
    @app.post("/api/simulator/start")
    async def start_simulator(req: SimulatorStartRequest):
        direction = "outbound" if req.direction == "outbound" else "inbound"
        call_record = app_db.create_call(
            direction=direction,
            mode="simulator",
            phone_number=req.phone_number,
            caller_name=req.caller_name,
            fitness_goal=req.fitness_goal,
            detected_language=req.preferred_language,
        )
        call_id = call_record["id"]
        sys_prompt = build_system_prompt(
            settings=app_settings,
            direction=direction,
            caller_name=req.caller_name,
            fitness_goal=req.fitness_goal,
            preferred_language=req.preferred_language,
        )
        greeting = build_opening_greeting(
            settings=app_settings,
            direction=direction,
            caller_name=req.caller_name,
            fitness_goal=req.fitness_goal,
            preferred_language=req.preferred_language,
        )
        executor = GymToolExecutor(
            db=app_db,
            twilio_service=twilio_service,
            bus=event_bus,
            settings=app_settings,
            call_id=call_id,
            default_phone=req.phone_number,
            default_name=req.caller_name,
            default_language=req.preferred_language,
        )
        simulator_sessions[call_id] = {
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "assistant", "content": greeting},
            ],
            "executor": executor,
            "language": req.preferred_language,
            "mock_mode": req.mock_mode or app_settings.sarvam_mock_mode,
        }
        msg_row = app_db.add_message(call_id, "assistant", greeting, language_code=req.preferred_language)
        await event_bus.broadcast("call_started", {**call_record, "call_id": call_id, "status": "in-progress"})
        await event_bus.broadcast("message", msg_row)

        audio = None
        use_mock = req.mock_mode or app_settings.sarvam_mock_mode
        if req.include_audio and not use_mock and app_settings.has_sarvam_key:
            audio = await tts_client.synthesize_browser_audio(text=greeting, language_code=req.preferred_language)
            if audio:
                usage_stats["sarvam_tts_chars"] += len(greeting)

        return {"call_id": call_id, "greeting": greeting, "message": msg_row, "audio": audio, "mock_mode": use_mock}

    @app.post("/api/simulator/{call_id}/message")
    async def send_simulator_message(call_id: str, req: SimulatorMessageRequest):
        session = simulator_sessions.get(call_id)
        if not session:
            raise HTTPException(status_code=404, detail="Simulator session not found or expired")

        lang = req.language_code or session["language"]
        session["language"] = lang
        session["executor"].default_language = lang
        use_mock = req.mock_mode or session.get("mock_mode", False)

        user_row = app_db.add_message(call_id, "user", req.text, language_code=lang)
        await event_bus.broadcast("message", user_row)
        session["messages"].append({"role": "user", "content": req.text})

        t0 = time.perf_counter()
        reply_text, added = await llm_client.generate_reply(
            messages=session["messages"],
            tool_executor=session["executor"],
            force_mock=use_mock,
        )
        if not use_mock and app_settings.has_sarvam_key:
            usage_stats["sarvam_llm_turns"] += 1
        latency_ms = round((time.perf_counter() - t0) * 1000)
        session["messages"].extend(added)
        app_db.update_call(call_id, avg_latency_ms=latency_ms, detected_language=lang)

        assistant_row = app_db.add_message(
            call_id, "assistant", reply_text, language_code=lang, latency_ms=latency_ms
        )
        await event_bus.broadcast("message", assistant_row)

        audio = None
        if req.include_audio and not use_mock and app_settings.has_sarvam_key:
            audio = await tts_client.synthesize_browser_audio(text=reply_text, language_code=lang)
            if audio:
                usage_stats["sarvam_tts_chars"] += len(reply_text)

        call_detail = app_db.get_call(call_id)
        return {
            "call_id": call_id,
            "reply": reply_text,
            "latency_ms": latency_ms,
            "message": assistant_row,
            "tool_events": call_detail["tool_events"] if call_detail else [],
            "audio": audio,
            "usage": usage_stats,
        }

    @app.post("/api/simulator/{call_id}/voice")
    async def send_simulator_voice_clip(
        call_id: str,
        file: UploadFile = File(...),
        language_code: str = Form("auto"),
        include_audio: bool = Form(True),
    ):
        """
        Low-credit Push-to-Talk full Sarvam voice turn (0 Twilio minutes used):
        Browser Mic Clip -> Saaras v4 REST STT -> Sarvam 105B LLM (+ Gym Tools) -> Bulbul v4 MP3.
        """
        session = simulator_sessions.get(call_id)
        if not session:
            raise HTTPException(status_code=404, detail="Simulator session not found or expired")

        audio_bytes = await file.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio recording")

        t0 = time.perf_counter()
        try:
            stt_res = await transcribe_audio_clip(
                settings=app_settings,
                audio_bytes=audio_bytes,
                filename=file.filename or "voice.webm",
                content_type=file.content_type or "audio/webm",
                language_code=language_code,
            )
            usage_stats["sarvam_stt_clips"] += 1
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Sarvam STT failed: {exc}") from exc

        transcript = stt_res.get("transcript", "").strip()
        detected_lang = stt_res.get("language_code") or session["language"]
        if not transcript:
            raise HTTPException(status_code=400, detail="Could not hear speech clearly — please try speaking again.")

        session["language"] = detected_lang
        session["executor"].default_language = detected_lang
        user_row = app_db.add_message(call_id, "user", transcript, language_code=detected_lang)
        await event_bus.broadcast("message", user_row)
        session["messages"].append({"role": "user", "content": transcript})

        reply_text, added = await llm_client.generate_reply(
            messages=session["messages"],
            tool_executor=session["executor"],
            force_mock=False,
        )
        usage_stats["sarvam_llm_turns"] += 1
        latency_ms = round((time.perf_counter() - t0) * 1000)
        session["messages"].extend(added)
        app_db.update_call(call_id, avg_latency_ms=latency_ms, detected_language=detected_lang)

        assistant_row = app_db.add_message(
            call_id, "assistant", reply_text, language_code=detected_lang, latency_ms=latency_ms
        )
        await event_bus.broadcast("message", assistant_row)

        audio = None
        if include_audio and app_settings.has_sarvam_key:
            audio = await tts_client.synthesize_browser_audio(text=reply_text, language_code=detected_lang)
            if audio:
                usage_stats["sarvam_tts_chars"] += len(reply_text)

        call_detail = app_db.get_call(call_id)
        return {
            "call_id": call_id,
            "transcript": transcript,
            "detected_language": detected_lang,
            "reply": reply_text,
            "latency_ms": latency_ms,
            "tool_events": call_detail["tool_events"] if call_detail else [],
            "audio": audio,
            "usage": usage_stats,
        }

    # =========================================================================
    # Twilio Voice Webhooks (Inbound, Outbound, Status Callback)
    # =========================================================================
    @app.api_route("/twilio/voice/inbound", methods=["POST", "GET"])
    async def twilio_inbound_voice(request: Request):
        form = await request.form() if request.method == "POST" else request.query_params
        from_number = str(form.get("From", ""))
        call_sid = str(form.get("CallSid", ""))
        call_id = f"call_{uuid.uuid4().hex[:10]}"

        app_db.create_call(
            call_id=call_id,
            call_sid=call_sid,
            direction="inbound",
            mode="phone",
            phone_number=from_number,
            detected_language=app_settings.sarvam_default_language,
        )
        ws_url = _resolve_ws_url(request, app_settings)
        twiml = build_media_stream_twiml(
            ws_url=ws_url,
            custom_params={
                "call_id": call_id,
                "direction": "inbound",
                "phone_number": from_number,
                "preferred_language": app_settings.sarvam_default_language,
            },
        )
        logger.info("Inbound call %s from %s -> Media Stream %s", call_sid, from_number, ws_url)
        return Response(content=twiml, media_type="application/xml")

    @app.api_route("/twilio/voice/outbound", methods=["POST", "GET"])
    async def twilio_outbound_voice(request: Request, call_id: str = ""):
        ctx = outbound_context_map.get(call_id) or {}
        if not ctx and call_id:
            existing = app_db.get_call(call_id)
            if existing:
                ctx = {
                    "call_id": call_id,
                    "direction": "outbound",
                    "phone_number": existing.get("phone_number", ""),
                    "caller_name": existing.get("caller_name", ""),
                    "fitness_goal": existing.get("fitness_goal", "general_fitness"),
                    "preferred_language": existing.get("detected_language", app_settings.sarvam_default_language),
                }
        if not ctx:
            call_id = call_id or f"call_{uuid.uuid4().hex[:10]}"
            ctx = {
                "call_id": call_id,
                "direction": "outbound",
                "preferred_language": app_settings.sarvam_default_language,
            }

        ws_url = _resolve_ws_url(request, app_settings)
        twiml = build_media_stream_twiml(ws_url=ws_url, custom_params=ctx)
        logger.info("Outbound call answered (call_id=%s) -> Media Stream %s", call_id, ws_url)
        return Response(content=twiml, media_type="application/xml")

    @app.post("/twilio/voice/status")
    async def twilio_voice_status(request: Request, call_id: str = ""):
        form = await request.form()
        status = str(form.get("CallStatus", ""))
        call_sid = str(form.get("CallSid", ""))
        if call_id:
            fields: dict[str, Any] = {"status": status or "updated"}
            if call_sid:
                fields["call_sid"] = call_sid
            if status in ("completed", "busy", "no-answer", "failed", "canceled"):
                fields["ended_at"] = datetime.now(timezone.utc).isoformat()
            updated = app_db.update_call(call_id, **fields)
            if updated:
                await event_bus.broadcast("call_status", updated)
        return PlainTextResponse("ok")

    # =========================================================================
    # WebSockets: Twilio Media Streams & Live Dashboard
    # =========================================================================
    @app.websocket("/ws/twilio/media")
    async def twilio_media_stream(websocket: WebSocket):
        session = VoiceCallSession(
            websocket=websocket,
            settings=app_settings,
            db=app_db,
            bus=event_bus,
            llm=llm_client,
            tts=tts_client,
            twilio_service=twilio_service,
        )
        await session.run()

    @app.websocket("/ws/dashboard")
    async def dashboard_ws(websocket: WebSocket):
        await event_bus.connect(websocket)
        try:
            await websocket.send_json(
                {
                    "type": "snapshot",
                    "payload": {
                        "metrics": app_db.get_metrics(),
                        "calls": app_db.list_calls(),
                        "leads": app_db.list_leads(),
                        "bookings": app_db.list_trial_bookings(),
                    },
                }
            )
            while True:
                # Keep connection alive; ignore client pings
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        finally:
            await event_bus.disconnect(websocket)

    # =========================================================================
    # Serve Built React Frontend (Single-Port Production & Ngrok Convenience)
    # =========================================================================
    dist_dir = ROOT_DIR / "frontend" / "dist"
    assets_dir = dist_dir / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/", include_in_schema=False)
    async def serve_root():
        index_file = dist_dir / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
        return {
            "message": "Dumbbell Desk Backend Running. Build frontend (`cd frontend && npm run build`) or run `npm run dev`.",
            "docs": "/docs",
            "status": "/api/status",
        }

    return app


app = create_app()
