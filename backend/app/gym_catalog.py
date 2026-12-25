from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import date, timedelta
from typing import Any


@dataclass(frozen=True)
class GymPlan:
    id: str
    name: str
    tagline: str
    monthly_price_inr: int
    quarterly_price_inr: int
    annual_price_inr: int
    access_hours: str
    best_for: list[str]
    perks: list[str]
    pt_sessions_included: int
    badge: str


GYM_PLANS: list[GymPlan] = [
    GymPlan(
        id="starter_offpeak",
        name="Starter Off-Peak",
        tagline="Smart budget plan for afternoon & midday workouts",
        monthly_price_inr=1499,
        quarterly_price_inr=3999,
        annual_price_inr=12999,
        access_hours="11:00 AM – 4:00 PM (Mon–Sun)",
        best_for=["budget", "students", "beginners", "flexible_schedule"],
        perks=[
            "Full cardio & strength floor access",
            "1 complimentary onboarding form-check session",
            "Free locker & shower access",
            "Rocket Fitness workout tracker app",
        ],
        pt_sessions_included=1,
        badge="Best Budget",
    ),
    GymPlan(
        id="pro_all_access",
        name="Pro All-Access",
        tagline="Unlimited 24x7 gym + daily group classes",
        monthly_price_inr=2499,
        quarterly_price_inr=6499,
        annual_price_inr=19999,
        access_hours="5:00 AM – 11:30 PM (Mon–Sun)",
        best_for=["general_fitness", "weight_loss", "muscle_gain", "working_professionals"],
        perks=[
            "Unlimited peak & off-peak access",
            "Unlimited Zumba, HIIT, Yoga & Spin classes",
            "Monthly InBody body-composition scan",
            "2 complimentary personal training kickstart sessions",
            "15-day membership freeze option per year",
        ],
        pt_sessions_included=2,
        badge="Most Popular",
    ),
    GymPlan(
        id="transformation_pt",
        name="Transformation + PT",
        tagline="Dedicated personal coach + custom Indian diet plan",
        monthly_price_inr=5999,
        quarterly_price_inr=15999,
        annual_price_inr=54999,
        access_hours="5:00 AM – 11:30 PM (Priority Zone Access)",
        best_for=["weight_loss", "muscle_gain", "beginners", "fast_results"],
        perks=[
            "12 one-on-one Personal Training sessions per month",
            "Custom Indian meal & protein plan updated bi-weekly",
            "Unlimited All-Access gym + group classes + sauna & ice bath",
            "Weekly InBody progress tracking & accountability check-ins",
            "Priority WhatsApp/phone coach support",
        ],
        pt_sessions_included=12,
        badge="Fastest Results",
    ),
    GymPlan(
        id="resolution_duo",
        name="New Year Duo Pass",
        tagline="Join with a friend or partner and save 30% together",
        monthly_price_inr=3999,
        quarterly_price_inr=10499,
        annual_price_inr=32999,
        access_hours="5:00 AM – 11:30 PM (For 2 Members)",
        best_for=["couples", "friends", "accountability", "new_year_resolution"],
        perks=[
            "Full Pro All-Access benefits for 2 people",
            "4 shared personal training kickoff sessions",
            "Unlimited group classes for both members",
            "Free guest passes (2 per month)",
        ],
        pt_sessions_included=4,
        badge="2-Person Value",
    ),
]

PLANS_BY_ID: dict[str, GymPlan] = {plan.id: plan for plan in GYM_PLANS}

GYM_INFO: dict[str, Any] = {
    "address": "2nd Floor, Horizon Plaza, Sector 18, Noida",
    "timings": "5:00 AM to 11:30 PM, open all 7 days",
    "facilities": [
        "Olympic lifting racks & Hammer Strength machines",
        "40-station cardio deck",
        "Dedicated HIIT, Yoga & Zumba studio",
        "Steam room, sauna & recovery ice bath",
        "Certified male & female personal trainers",
        "Free basement parking & filtered water bar",
    ],
    "new_year_promo": {
        "code": "FIT2027",
        "discount_percent": 20,
        "waived_registration_fee_inr": 1000,
        "free_trial_days": 3,
        "valid_until": "January 31, 2027",
    },
    "student_discount_percent": 15,
}


def get_all_plans() -> list[dict[str, Any]]:
    return [asdict(p) for p in GYM_PLANS]


def filter_plans(
    goal: str | None = None,
    max_monthly_budget_inr: int | None = None,
) -> list[dict[str, Any]]:
    normalized_goal = (goal or "").strip().lower().replace(" ", "_")
    results: list[dict[str, Any]] = []
    for plan in GYM_PLANS:
        if max_monthly_budget_inr is not None and plan.monthly_price_inr > max_monthly_budget_inr:
            continue
        score = 0
        if normalized_goal:
            if normalized_goal in plan.best_for:
                score += 2
            elif any(normalized_goal in tag or tag in normalized_goal for tag in plan.best_for):
                score += 1
        item = asdict(plan)
        item["_match_score"] = score
        results.append(item)

    if not results:
        results = [asdict(p) for p in GYM_PLANS]
    else:
        results.sort(key=lambda x: (-x.get("_match_score", 0), x["monthly_price_inr"]))

    for r in results:
        r.pop("_match_score", None)
    return results


def calculate_offer(
    plan_id: str,
    billing_cycle: str = "quarterly",
    apply_new_year_promo: bool = True,
    is_student: bool = False,
) -> dict[str, Any]:
    plan = PLANS_BY_ID.get(plan_id)
    if not plan:
        return {
            "error": f"Unknown plan_id '{plan_id}'. Valid IDs: {', '.join(PLANS_BY_ID.keys())}"
        }

    cycle = billing_cycle.strip().lower()
    if cycle in ("monthly", "1_month", "1m", "month"):
        cycle = "monthly"
        base_price = plan.monthly_price_inr
        months = 1
    elif cycle in ("annual", "yearly", "12_months", "12m", "year"):
        cycle = "annual"
        base_price = plan.annual_price_inr
        months = 12
    else:
        cycle = "quarterly"
        base_price = plan.quarterly_price_inr
        months = 3

    discounts: list[str] = []
    discount_pct = 0
    promo_code = None

    if apply_new_year_promo:
        discount_pct = max(discount_pct, GYM_INFO["new_year_promo"]["discount_percent"])
        promo_code = GYM_INFO["new_year_promo"]["code"]
        discounts.append(f"New Year Resolution Offer ({promo_code}): 20% off + ₹1,000 joining fee waived")

    if is_student:
        # Stack an extra 5% on top of New Year promo, or 15% standalone
        if apply_new_year_promo:
            discount_pct += 5
            discounts.append("Student Bonus: extra 5% off (25% total)")
        else:
            discount_pct = GYM_INFO["student_discount_percent"]
            discounts.append("Student Discount: 15% off")

    discount_amount = round(base_price * discount_pct / 100)
    final_price = base_price - discount_amount
    effective_monthly = round(final_price / months)

    return {
        "plan_id": plan.id,
        "plan_name": plan.name,
        "billing_cycle": cycle,
        "months": months,
        "base_price_inr": base_price,
        "discount_percent": discount_pct,
        "discount_amount_inr": discount_amount,
        "waived_registration_fee_inr": GYM_INFO["new_year_promo"]["waived_registration_fee_inr"]
        if apply_new_year_promo
        else 0,
        "final_price_inr": final_price,
        "effective_monthly_inr": effective_monthly,
        "promo_code": promo_code,
        "applied_discounts": discounts,
        "free_trial_included": "3-Day Free VIP Trial Pass + 1 Free InBody Scan",
    }


def get_available_trial_slots(preferred_day: str | None = None) -> dict[str, Any]:
    today = date.today()
    day_text = (preferred_day or "").strip().lower()

    if "today" in day_text:
        target = today
        label = "Today"
    elif "weekend" in day_text or "saturday" in day_text:
        days_ahead = (5 - today.weekday()) % 7
        target = today + timedelta(days=days_ahead or 7)
        label = target.strftime("%A, %b %d")
    elif "sunday" in day_text:
        days_ahead = (6 - today.weekday()) % 7
        target = today + timedelta(days=days_ahead or 7)
        label = target.strftime("%A, %b %d")
    else:
        target = today + timedelta(days=1)
        label = f"Tomorrow ({target.strftime('%a, %b %d')})"

    return {
        "date": target.isoformat(),
        "day_label": label,
        "available_slots": [
            {"slot": f"{label} at 7:00 AM", "coach": "Coach Vikram (Strength & Fat Loss)"},
            {"slot": f"{label} at 10:30 AM", "coach": "Coach Meera (Beginner & Mobility)"},
            {"slot": f"{label} at 5:30 PM", "coach": "Coach Arjun (HIIT & Muscle Gain)"},
            {"slot": f"{label} at 7:30 PM", "coach": "Coach Sneha (Functional & Toning)"},
        ],
    }
