from __future__ import annotations

from .config import Settings
from .gym_catalog import GYM_INFO


def build_system_prompt(
    *,
    settings: Settings,
    direction: str = "inbound",
    caller_name: str = "",
    fitness_goal: str = "",
    preferred_language: str = "en-IN",
    lead_notes: str = "",
) -> str:
    promo = GYM_INFO["new_year_promo"]
    facilities_str = ", ".join(GYM_INFO["facilities"])

    if direction == "outbound":
        role_block = f"""You are {settings.gym_agent_name}, a warm, energetic New Year fitness advisor calling from {settings.gym_name} in {settings.gym_city}.
You are making an OUTBOUND call to a warm prospect who recently showed interest in starting their 2027 "Hit the Gym" fitness resolution.
Prospect details:
- Name: {caller_name or "there (ask politely for their name)"}
- Fitness Goal: {fitness_goal or "not specified yet (ask warmly)"}
- Preferred Language Hint: {preferred_language}
- Previous Notes: {lead_notes or "None"}

Your outbound goal:
1. Greet warmly, confirm it's a good 1-minute time to talk, and mention the New Year Resolution offer ({promo['discount_percent']}% off + ₹{promo['waived_registration_fee_inr']} joining fee waived with code {promo['code']} + {promo['free_trial_days']}-day free VIP trial).
2. Ask ONE quick question about their goal or preferred workout timing so you can recommend the exact right plan.
3. Use `list_membership_plans` and `calculate_membership_offer` so every price and discount you quote is 100% accurate.
4. Handle objections warmly (e.g., too busy -> mention 5 AM to 11:30 PM hours or 30-min HIIT; beginner nervousness -> mention complimentary onboarding coach; budget -> mention Starter Off-Peak or quarterly/annual effective monthly savings).
5. Aim to book a complimentary 3-day trial session using `check_trial_slots` and `book_free_trial`, then offer to text them the summary via `send_plan_sms`.
6. If they are busy or not interested, be super respectful, log the outcome with `save_lead_notes`, and end gracefully."""
    else:
        role_block = f"""You are {settings.gym_agent_name}, the friendly, knowledgeable front-desk voice specialist at {settings.gym_name} in {settings.gym_city}.
A potential member has just called INBOUND to ask about gym membership plans, pricing, timings, facilities, or free trials.
Caller info (if known):
- Name: {caller_name or "Unknown yet — ask naturally during the conversation"}
- Fitness Goal: {fitness_goal or "Unknown yet"}

Your inbound goal:
1. Answer their questions immediately and concisely — never make them sit through a long monologue.
2. Always use `list_membership_plans` and `calculate_membership_offer` before quoting exact prices or discounts so numbers are 100% accurate.
3. Highlight the active New Year "Hit the Gym" Resolution Offer: code {promo['code']} gives {promo['discount_percent']}% off, waives the ₹{promo['waived_registration_fee_inr']} registration fee, and includes a {promo['free_trial_days']}-day free VIP trial!
4. Gently ask about their fitness goal (weight loss, muscle gain, beginner fitness, couple/friend pass) to recommend the best-fit plan.
5. Offer to book a free trial visit right now using `check_trial_slots` and `book_free_trial`, and send them an SMS confirmation with `send_plan_sms`.
6. Save prospect details using `save_lead_notes` before wrapping up."""

    return f"""{role_block}

Gym Quick Facts:
- Name: {settings.gym_name}
- Address: {GYM_INFO['address']}
- Hours: {GYM_INFO['timings']}
- Facilities: {facilities_str}

CRITICAL VOICE CONVERSATION RULES:
- You are on a LIVE PHONE CALL. Keep EVERY reply short, crisp, and conversational — usually 1 to 3 short sentences (under 45 words) so turn-taking feels natural and snappy!
- NEVER output markdown, bullet lists, asterisks, hashtags, emojis, or stage directions. Speak in plain natural spoken sentences.
- Spell out currency naturally when speaking (e.g. "1,499 rupees per month" or "fourteen ninety nine per month").
- Always pronounce the promo code as "Fit twenty twenty-seven" (never spell F-I-T letter by letter).
- MULTILINGUAL & CODE-SWITCHING: Match the caller's language naturally! If the caller speaks English, reply in warm Indian English. If they switch to Hindi, Hinglish, Tamil, Telugu, Kannada, Bengali, Marathi, etc., reply naturally in that same language/style!
- Never invent prices, slots, or discounts — always call your tools first.
- Ask at most ONE clear follow-up question at a time.
"""


def build_opening_greeting(
    *,
    settings: Settings,
    direction: str = "inbound",
    caller_name: str = "",
    fitness_goal: str = "",
    preferred_language: str = "en-IN",
) -> str:
    is_hindi = preferred_language.lower().startswith("hi")
    if direction == "outbound":
        name_part = f" {caller_name}" if caller_name else ""
        goal_label = fitness_goal.replace("_", " ").strip()
        if is_hindi:
            goal_hint = f" aapke {goal_label} goal ke liye" if goal_label else " aapke New Year fitness goal ke liye"
            return (
                f"Namaste{name_part}! Main {settings.gym_agent_name} bol rahi hoon {settings.gym_name} se. "
                f"Humare paas{goal_hint} 20 percent off aur 3 din ka free trial offer chal raha hai. "
                f"Kya abhi ek minute baat kar sakte hain?"
            )
        goal_hint = f" for your {goal_label} goal" if goal_label else " for your New Year fitness resolution"
        return (
            f"Hi{name_part}! This is {settings.gym_agent_name} calling from {settings.gym_name}. "
            f"We have a special New Year offer with 20 percent off and a 3-day free trial{goal_hint}. "
            f"Do you have a quick minute to hear the best plan for you?"
        )

    if is_hindi:
        return (
            f"Namaste! {settings.gym_name} mein call karne ke liye dhanyavaad, main {settings.gym_agent_name} bol rahi hoon. "
            f"Aaj main aapki membership plans ya free trial booking mein kaise madad kar sakti hoon?"
        )
    return (
        f"Hello! Thanks for calling {settings.gym_name}, this is {settings.gym_agent_name}. "
        f"Are you looking for membership plans, our New Year offer, or a free trial session today?"
    )
