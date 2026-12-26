from __future__ import annotations

import asyncio
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.database import Database
from app.event_bus import DashboardEventBus
from app.gym_catalog import calculate_offer, filter_plans
from app.gym_tools import GymToolExecutor
from app.main import create_app
from app.prompts import SUPPORTED_LANGUAGES, build_opening_greeting
from app.sarvam_tts import normalize_for_tts
from app.twilio_client import TwilioVoiceService


def _make_test_app(tmp_path: Path):
    db_path = str(tmp_path / "test_dumbbelldesk.db")
    settings = Settings(
        sarvam_api_key="",
        twilio_account_sid="",
        twilio_auth_token="",
        twilio_phone_number="+14155550199",
        public_base_url="https://demo.ngrok-free.app",
        database_path=db_path,
    )
    db = Database(db_path)
    app = create_app(settings=settings, db=db)
    return app, settings, db


def test_plan_filtering_and_offer_math():
    plans = filter_plans(goal="budget", max_monthly_budget_inr=2000)
    assert len(plans) == 1
    assert plans[0]["id"] == "starter_offpeak"

    offer = calculate_offer(
        plan_id="pro_all_access",
        billing_cycle="quarterly",
        apply_new_year_promo=True,
        is_student=False,
    )
    assert offer["base_price_inr"] == 6499
    assert offer["discount_percent"] == 20
    assert offer["final_price_inr"] == 5199
    assert offer["promo_code"] == "FIT2027"
    assert offer["waived_registration_fee_inr"] == 1000

    student_offer = calculate_offer(
        plan_id="starter_offpeak",
        billing_cycle="quarterly",
        apply_new_year_promo=True,
        is_student=True,
    )
    assert student_offer["discount_percent"] == 25
    assert normalize_for_tts("Use code FIT2027 today!") == "Use code Fit twenty twenty-seven today!"


def test_rest_endpoints_and_twiml(tmp_path: Path):
    app, _settings, _db = _make_test_app(tmp_path)
    with TestClient(app) as client:
        status_resp = client.get("/api/status")
        assert status_resp.status_code == 200
        body = status_resp.json()
        assert body["status"] == "ok"
        assert body["models"]["stt"] == "saaras:v4"
        assert body["models"]["llm"] == "sarvam-105b-conversations"
        assert body["models"]["tts"] == "bulbul:v4-flash"

        plans_resp = client.get("/api/plans")
        assert plans_resp.status_code == 200
        assert len(plans_resp.json()["plans"]) == 4

        leads_resp = client.get("/api/leads")
        assert leads_resp.status_code == 200
        assert len(leads_resp.json()["leads"]) >= 3

        # Inbound Twilio Voice Webhook returns valid Media Streams TwiML
        inbound = client.post(
            "/twilio/voice/inbound",
            data={"From": "+919876543210", "CallSid": "CA123456"},
        )
        assert inbound.status_code == 200
        assert "application/xml" in inbound.headers["content-type"]
        assert "<Connect>" in inbound.text
        assert "wss://demo.ngrok-free.app/ws/twilio/media" in inbound.text
        assert 'name="direction" value="inbound"' in inbound.text

        # Outbound Twilio Voice Webhook returns valid Media Streams TwiML
        outbound = client.post("/twilio/voice/outbound?call_id=call_demo123")
        assert outbound.status_code == 200
        assert "<Stream" in outbound.text
        assert 'name="direction" value="outbound"' in outbound.text


def test_gym_tool_executor_and_booking_persistence(tmp_path: Path):
    _app, settings, db = _make_test_app(tmp_path)
    call = db.create_call(direction="inbound", phone_number="+919800000088")
    executor = GymToolExecutor(
        db=db,
        twilio_service=TwilioVoiceService(settings),
        bus=DashboardEventBus(),
        settings=settings,
        call_id=call["id"],
        default_phone="+919800000088",
        default_name="Rohan",
    )

    async def _run():
        plans_res = await executor.execute("list_membership_plans", {"goal": "weight_loss"})
        assert len(plans_res["plans"]) >= 1

        slots_res = await executor.execute("check_trial_slots", {"preferred_day": "tomorrow"})
        assert len(slots_res["available_slots"]) >= 1

        book_res = await executor.execute(
            "book_free_trial",
            {
                "caller_name": "Rohan",
                "preferred_slot": "Tomorrow at 7:00 AM",
                "goal": "weight_loss",
                "recommended_plan_id": "pro_all_access",
            },
        )
        assert book_res["booked"] is True
        assert book_res["promo_code"] == "FIT2027"

    asyncio.run(_run())

    bookings = db.list_trial_bookings()
    assert len(bookings) == 1
    assert bookings[0]["caller_name"] == "Rohan"
    detail = db.get_call(call["id"])
    assert detail is not None
    assert len(detail["tool_events"]) == 3


def test_simulator_end_to_end(tmp_path: Path):
    app, _settings, _db = _make_test_app(tmp_path)
    with TestClient(app) as client:
        start = client.post(
            "/api/simulator/start",
            json={
                "direction": "outbound",
                "caller_name": "Tarun",
                "fitness_goal": "muscle_gain",
                "preferred_language": "en-IN",
                "selected_plan_id": "transformation_pt",
                "selected_billing_cycle": "annual",
                "include_audio": False,
            },
        )
        assert start.status_code == 200
        start_data = start.json()
        assert "Tarun" in start_data["greeting"]
        assert "Transformation + PT" in start_data["greeting"]

        ctx = client.post(
            f"/api/simulator/{start_data['call_id']}/context",
            json={"selected_plan_id": "resolution_duo", "selected_billing_cycle": "quarterly"},
        )
        assert ctx.status_code == 200
        assert ctx.json()["selected_plan_name"] == "New Year Duo Pass"

        reply = client.post(
            f"/api/simulator/{start_data['call_id']}/message",
            json={"text": "Tell me about your gym plans", "include_audio": False},
        )
        assert reply.status_code == 200
        assert reply.json()["reply"]


def test_all_ten_indian_languages_supported(tmp_path: Path):
    _app, settings, _db = _make_test_app(tmp_path)
    indian_langs = [l for l in SUPPORTED_LANGUAGES if l["code"] != "en-IN"]
    assert len(indian_langs) == 10
    for lang in SUPPORTED_LANGUAGES:
        inb = build_opening_greeting(settings=settings, direction="inbound", preferred_language=lang["code"])
        outb = build_opening_greeting(settings=settings, direction="outbound", preferred_language=lang["code"])
        assert settings.gym_name in inb
        assert settings.gym_name in outb

    # Male voice uses male name and masculine Hindi grammar
    male_hi = build_opening_greeting(
        settings=settings,
        direction="inbound",
        preferred_language="hi-IN",
        agent_name="Tarun",
        agent_gender="male",
    )
    assert "Tarun" in male_hi
    assert "बोल रहा हूँ" in male_hi


def test_voice_persona_switch_and_clear_call_history(tmp_path: Path):
    app, _settings, _db = _make_test_app(tmp_path)
    with TestClient(app) as client:
        sel = client.post(
            "/api/voice/select",
            json={"model": "bulbul:v4-flash", "speaker": "ashwin_en_sports_energetic"},
        )
        assert sel.status_code == 200
        assert sel.json()["agent_name"] == "Ashwin"
        assert sel.json()["agent_gender"] == "male"

        start = client.post(
            "/api/simulator/start",
            json={"direction": "inbound", "caller_name": "Demo", "include_audio": False},
        )
        assert start.status_code == 200
        assert "Ashwin" in start.json()["greeting"]

        cleared = client.delete("/api/calls")
        assert cleared.status_code == 200
        assert cleared.json()["deleted"] >= 1
        assert client.get("/api/calls").json()["calls"] == []
