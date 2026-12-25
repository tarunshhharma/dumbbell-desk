from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from .config import Settings
from .gym_tools import GYM_TOOL_DEFINITIONS, GymToolExecutor

logger = logging.getLogger(__name__)


def clean_for_speech(text: str) -> str:
    """Strip markdown artifacts so Bulbul TTS reads crisp, natural spoken sentences."""
    if not text:
        return ""
    cleaned = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    cleaned = re.sub(r"[*_`#>~]+", "", cleaned)
    cleaned = re.sub(r"\s*[-•]\s+", ", ", cleaned)
    cleaned = re.sub(r"\n+", " ", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


class SarvamLLMClient:
    """
    Async client for Sarvam 105B Conversations (/v2/chat/completions) with OpenAI-compatible
    multi-step tool calling + zero-credit local mock mode for free-tier conservation.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._http = httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0))

    async def close(self) -> None:
        await self._http.aclose()

    async def _run_zero_credit_mock(
        self,
        *,
        messages: list[dict[str, Any]],
        tool_executor: GymToolExecutor,
    ) -> tuple[str, list[dict[str, Any]]]:
        """Interactive zero-credit gym flow that exercises real DB tools without calling paid APIs."""
        last_user = ""
        for m in reversed(messages):
            if m.get("role") == "user":
                last_user = str(m.get("content", "")).lower()
                break

        if any(k in last_user for k in ("book", "trial", "slot", "7 am", "morning", "evening", "tomorrow")):
            slots = await tool_executor.execute("check_trial_slots", {"preferred_day": "tomorrow"})
            chosen = slots["available_slots"][0]["slot"]
            if "evening" in last_user or "5:30" in last_user:
                chosen = slots["available_slots"][2]["slot"]
            booking = await tool_executor.execute(
                "book_free_trial",
                {
                    "caller_name": tool_executor.default_name or "Guest",
                    "preferred_slot": chosen,
                    "goal": "weight_loss",
                    "recommended_plan_id": "pro_all_access",
                },
            )
            reply = (
                f"Awesome! Your 3-day free VIP trial is booked for {booking['slot']} under booking ID "
                f"{booking['booking_id']}, with New Year code FIT2027 saved for 20 percent off. "
                f"See you at {self.settings.gym_name}!"
            )
        elif any(k in last_user for k in ("student", "budget", "cheap", "off-peak", "sasta", "kam")):
            offer = await tool_executor.execute(
                "calculate_membership_offer",
                {
                    "plan_id": "starter_offpeak",
                    "billing_cycle": "quarterly",
                    "apply_new_year_promo": True,
                    "is_student": "student" in last_user,
                },
            )
            reply = (
                f"Our Starter Off-Peak plan is the best budget pick. With code FIT2027"
                f"{' plus student bonus' if 'student' in last_user else ''}, the quarterly plan comes down to "
                f"{offer['final_price_inr']} rupees total, just {offer['effective_monthly_inr']} rupees per month "
                f"with zero joining fee. Want to book a free 3-day trial tomorrow?"
            )
        elif any(k in last_user for k in ("quarterly", "price", "offer", "discount", "cost", "kitna")):
            offer = await tool_executor.execute(
                "calculate_membership_offer",
                {
                    "plan_id": "pro_all_access",
                    "billing_cycle": "quarterly",
                    "apply_new_year_promo": True,
                    "is_student": False,
                },
            )
            reply = (
                f"For Pro All-Access quarterly, the New Year FIT2027 offer gives you 20 percent off and waives "
                f"the 1,000 rupee joining fee, bringing it to {offer['final_price_inr']} rupees total or "
                f"{offer['effective_monthly_inr']} rupees per month. Shall I check tomorrow's free trial slots?"
            )
        else:
            await tool_executor.execute("list_membership_plans", {"goal": "weight_loss"})
            reply = (
                "We have four plans starting at 1,499 rupees per month for Starter Off-Peak, and our most popular "
                "Pro All-Access with unlimited Zumba, HIIT, and Yoga is 2,499 monthly before the 20 percent "
                "FIT2027 New Year discount. What fitness goal are you targeting this year?"
            )
        return reply, [{"role": "assistant", "content": reply}]

    async def generate_reply(
        self,
        *,
        messages: list[dict[str, Any]],
        tool_executor: GymToolExecutor,
        max_tool_rounds: int = 4,
        force_mock: bool = False,
    ) -> tuple[str, list[dict[str, Any]]]:
        """
        Run a complete assistant turn (including any tool calls) and return:
        (spoken_reply_text, updated_messages_delta)
        """
        if force_mock or self.settings.sarvam_mock_mode or not self.settings.has_sarvam_key:
            return await self._run_zero_credit_mock(messages=messages, tool_executor=tool_executor)

        url = f"{self.settings.sarvam_base_url.rstrip('/')}/v2/chat/completions"
        headers = {
            "Content-Type": "application/json",
            "api-subscription-key": self.settings.sarvam_api_key,
        }

        working_messages = list(messages)
        added_messages: list[dict[str, Any]] = []

        for _ in range(max_tool_rounds):
            payload = {
                "model": self.settings.sarvam_llm_model,
                "messages": working_messages,
                "tools": GYM_TOOL_DEFINITIONS,
                "tool_choice": "auto",
                "temperature": 0.5,
                "max_tokens": self.settings.llm_max_tokens,
            }

            resp = await self._http.post(url, headers=headers, json=payload)
            if resp.status_code >= 400:
                logger.error("Sarvam LLM error %s: %s", resp.status_code, resp.text[:400])
                resp.raise_for_status()

            data = resp.json()
            choice = data["choices"][0]
            msg = choice["message"]
            tool_calls = msg.get("tool_calls") or []

            if tool_calls:
                assistant_tool_msg: dict[str, Any] = {
                    "role": "assistant",
                    "content": msg.get("content") or "",
                    "tool_calls": tool_calls,
                }
                working_messages.append(assistant_tool_msg)
                added_messages.append(assistant_tool_msg)

                for tc in tool_calls:
                    fn = tc.get("function", {})
                    tool_name = fn.get("name", "")
                    raw_args = fn.get("arguments", "{}")
                    try:
                        parsed_args = json.loads(raw_args) if isinstance(raw_args, str) else (raw_args or {})
                    except json.JSONDecodeError:
                        parsed_args = {}

                    tool_result = await tool_executor.execute(tool_name, parsed_args)
                    tool_reply_msg = {
                        "role": "tool",
                        "tool_call_id": tc.get("id", tool_name),
                        "name": tool_name,
                        "content": json.dumps(tool_result, ensure_ascii=False),
                    }
                    working_messages.append(tool_reply_msg)
                    added_messages.append(tool_reply_msg)
                continue

            spoken_text = clean_for_speech(msg.get("content") or "")
            if not spoken_text:
                spoken_text = "Could you please say that one more time? I want to make sure I recommend the best plan for you."
            final_msg = {"role": "assistant", "content": spoken_text}
            added_messages.append(final_msg)
            return spoken_text, added_messages

        fallback_reply = (
            "I've pulled up our best New Year membership offers for you. "
            "Would you like me to lock in a complimentary 3-day free trial slot?"
        )
        return fallback_reply, [*added_messages, {"role": "assistant", "content": fallback_reply}]
