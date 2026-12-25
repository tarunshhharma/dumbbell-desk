from __future__ import annotations

import logging
from typing import Any

from .config import Settings
from .database import Database
from .event_bus import DashboardEventBus
from .gym_catalog import (
    GYM_INFO,
    PLANS_BY_ID,
    calculate_offer,
    filter_plans,
    get_available_trial_slots,
)
from .twilio_client import TwilioVoiceService

logger = logging.getLogger(__name__)


GYM_TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "list_membership_plans",
            "description": (
                "Fetch Rocket Fitness membership plans filtered by the caller's fitness goal "
                "and optional monthly budget in INR. Always call this before quoting prices."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "goal": {
                        "type": "string",
                        "description": (
                            "Caller's fitness goal such as weight_loss, muscle_gain, beginners, "
                            "budget, couples, students, or general_fitness."
                        ),
                    },
                    "max_monthly_budget_inr": {
                        "type": "integer",
                        "description": "Optional maximum monthly budget in Indian Rupees.",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate_membership_offer",
            "description": (
                "Calculate the exact final price, New Year FIT2027 20% discount, waived joining fee, "
                "student bonus, and effective monthly rate for a specific membership plan."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "plan_id": {
                        "type": "string",
                        "enum": [
                            "starter_offpeak",
                            "pro_all_access",
                            "transformation_pt",
                            "resolution_duo",
                        ],
                        "description": "The ID of the gym membership plan.",
                    },
                    "billing_cycle": {
                        "type": "string",
                        "enum": ["monthly", "quarterly", "annual"],
                        "description": "Preferred billing period.",
                    },
                    "apply_new_year_promo": {
                        "type": "boolean",
                        "description": "Whether to apply the New Year FIT2027 20% discount + waived joining fee.",
                    },
                    "is_student": {
                        "type": "boolean",
                        "description": "Whether the caller is a student eligible for extra student savings.",
                    },
                },
                "required": ["plan_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_trial_slots",
            "description": "Check available 3-day free VIP trial onboarding slots and coaches.",
            "parameters": {
                "type": "object",
                "properties": {
                    "preferred_day": {
                        "type": "string",
                        "description": "Day preference like today, tomorrow, saturday, sunday, or weekend.",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "book_free_trial",
            "description": (
                "Book a complimentary 3-day VIP trial + onboarding session for the caller, save it in CRM, "
                "and automatically send a Twilio SMS confirmation if a real phone number is available."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "caller_name": {
                        "type": "string",
                        "description": "Full name or first name of the prospect.",
                    },
                    "preferred_slot": {
                        "type": "string",
                        "description": "Chosen onboarding slot, e.g. 'Tomorrow at 7:00 AM'.",
                    },
                    "goal": {
                        "type": "string",
                        "description": "Fitness goal such as weight_loss, muscle_gain, beginners, couples.",
                    },
                    "recommended_plan_id": {
                        "type": "string",
                        "enum": [
                            "starter_offpeak",
                            "pro_all_access",
                            "transformation_pt",
                            "resolution_duo",
                        ],
                        "description": "Best-fit plan ID discussed with the caller.",
                    },
                    "phone": {
                        "type": "string",
                        "description": "Optional phone number if different from caller ID.",
                    },
                },
                "required": ["caller_name", "preferred_slot"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "save_lead_notes",
            "description": (
                "Save or update prospect notes, interest status, and recommended plan in the gym CRM."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "caller_name": {"type": "string"},
                    "goal": {"type": "string"},
                    "interest_status": {
                        "type": "string",
                        "enum": ["interested", "trial_booked", "callback_requested", "not_interested"],
                    },
                    "recommended_plan": {"type": "string"},
                    "notes": {"type": "string"},
                },
                "required": ["interest_status", "notes"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "send_plan_sms",
            "description": (
                "Send an SMS via Twilio to the caller with the recommended gym plan details, "
                "New Year promo code FIT2027, and gym location."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "plan_id": {
                        "type": "string",
                        "enum": [
                            "starter_offpeak",
                            "pro_all_access",
                            "transformation_pt",
                            "resolution_duo",
                        ],
                    },
                    "custom_note": {
                        "type": "string",
                        "description": "Short personalized note or offer details to include in the SMS.",
                    },
                },
                "required": ["plan_id"],
            },
        },
    },
]


class GymToolExecutor:
    """Executes Sarvam LLM tool calls against the gym catalog, SQLite DB, Twilio SMS, and live dashboard."""

    def __init__(
        self,
        *,
        db: Database,
        twilio_service: TwilioVoiceService,
        bus: DashboardEventBus,
        settings: Settings,
        call_id: str,
        default_phone: str = "",
        default_name: str = "",
        default_language: str = "en-IN",
    ) -> None:
        self.db = db
        self.twilio = twilio_service
        self.bus = bus
        self.settings = settings
        self.call_id = call_id
        self.default_phone = default_phone
        self.default_name = default_name
        self.default_language = default_language

    async def execute(self, tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        result: dict[str, Any]
        try:
            if tool_name == "list_membership_plans":
                plans = filter_plans(
                    goal=arguments.get("goal"),
                    max_monthly_budget_inr=arguments.get("max_monthly_budget_inr"),
                )
                result = {
                    "plans": plans,
                    "new_year_promo": GYM_INFO["new_year_promo"],
                    "gym_timings": GYM_INFO["timings"],
                }

            elif tool_name == "calculate_membership_offer":
                result = calculate_offer(
                    plan_id=arguments.get("plan_id", "pro_all_access"),
                    billing_cycle=arguments.get("billing_cycle", "quarterly"),
                    apply_new_year_promo=arguments.get("apply_new_year_promo", True),
                    is_student=arguments.get("is_student", False),
                )

            elif tool_name == "check_trial_slots":
                result = get_available_trial_slots(preferred_day=arguments.get("preferred_day"))

            elif tool_name == "book_free_trial":
                caller_name = arguments.get("caller_name") or self.default_name or "Valued Guest"
                phone = arguments.get("phone") or self.default_phone or "unknown"
                goal = arguments.get("goal") or "general_fitness"
                preferred_slot = arguments.get("preferred_slot") or "Tomorrow at 10:30 AM"
                plan_id = arguments.get("recommended_plan_id") or "pro_all_access"
                plan = PLANS_BY_ID.get(plan_id)
                plan_name = plan.name if plan else "Pro All-Access"
                promo_code = GYM_INFO["new_year_promo"]["code"]

                sms_body = (
                    f"Hi {caller_name}! Your 3-Day Free VIP Trial at {self.settings.gym_name} is confirmed for "
                    f"{preferred_slot}. Recommended plan: {plan_name} (Use code {promo_code} for 20% off + "
                    f"₹1,000 joining fee waived). Location: {GYM_INFO['address']}."
                )
                sms_res = self.twilio.send_sms(to_number=phone, body=sms_body)
                booking = self.db.create_trial_booking(
                    call_id=self.call_id,
                    caller_name=caller_name,
                    phone=phone,
                    goal=goal,
                    preferred_slot=preferred_slot,
                    recommended_plan_id=plan_id,
                    promo_code=promo_code,
                    sms_sent=bool(sms_res.get("sent")),
                )
                self.db.create_or_update_lead(
                    name=caller_name,
                    phone=phone,
                    goal=goal,
                    preferred_language=self.default_language,
                    status="trial_booked",
                    notes=f"Trial booked for {preferred_slot}. Booking ID: {booking['id']}",
                    recommended_plan=plan_id,
                )
                self.db.update_call(self.call_id, caller_name=caller_name, fitness_goal=goal)
                await self.bus.broadcast("booking_created", booking)
                result = {
                    "booked": True,
                    "booking_id": booking["id"],
                    "caller_name": caller_name,
                    "slot": preferred_slot,
                    "recommended_plan": plan_name,
                    "promo_code": promo_code,
                    "sms_status": sms_res,
                }

            elif tool_name == "save_lead_notes":
                caller_name = arguments.get("caller_name") or self.default_name or "Prospect"
                phone = self.default_phone or "unknown"
                goal = arguments.get("goal") or "general_fitness"
                status = arguments.get("interest_status") or "interested"
                notes = arguments.get("notes") or ""
                recommended_plan = arguments.get("recommended_plan") or ""
                lead = self.db.create_or_update_lead(
                    name=caller_name,
                    phone=phone,
                    goal=goal,
                    preferred_language=self.default_language,
                    status=status,
                    notes=notes,
                    recommended_plan=recommended_plan,
                )
                self.db.update_call(self.call_id, caller_name=caller_name, fitness_goal=goal)
                await self.bus.broadcast("lead_updated", lead)
                result = {"saved": True, "lead_id": lead["id"], "status": status}

            elif tool_name == "send_plan_sms":
                plan_id = arguments.get("plan_id", "pro_all_access")
                plan = PLANS_BY_ID.get(plan_id)
                offer = calculate_offer(plan_id=plan_id, billing_cycle="quarterly", apply_new_year_promo=True)
                custom_note = arguments.get("custom_note", "")
                phone = self.default_phone or ""
                sms_body = (
                    f"{self.settings.gym_name} Plan Summary: {plan.name if plan else plan_id} — "
                    f"Quarterly offer ₹{offer.get('final_price_inr')} (₹{offer.get('effective_monthly_inr')}/mo) "
                    f"with New Year code FIT2027 (20% off + ₹1,000 joining fee waived). "
                    f"{custom_note} Visit us at {GYM_INFO['address']}."
                ).strip()
                sms_res = self.twilio.send_sms(to_number=phone, body=sms_body)
                result = {"sms": sms_res, "preview": sms_body}

            else:
                result = {"error": f"Unknown tool: {tool_name}"}
        except Exception as exc:
            logger.exception("Tool %s failed", tool_name)
            result = {"error": str(exc)}

        event = self.db.add_tool_event(self.call_id, tool_name, arguments, result)
        await self.bus.broadcast("tool_event", event)
        return result
