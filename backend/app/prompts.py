from __future__ import annotations

from .config import Settings
from .gym_catalog import GYM_INFO, PLANS_BY_ID

SUPPORTED_LANGUAGES: list[dict[str, str]] = [
    {"code": "en-IN", "name": "English (India)", "native": "English", "default_speaker": "ishita_enhi_customer_expressive"},
    {"code": "hi-IN", "name": "Hindi", "native": "हिन्दी", "default_speaker": "ritu_hi_customer_warm"},
    {"code": "ta-IN", "name": "Tamil", "native": "தமிழ்", "default_speaker": "nila_ta_customer"},
    {"code": "te-IN", "name": "Telugu", "native": "తెలుగు", "default_speaker": "sravani_te_companion"},
    {"code": "kn-IN", "name": "Kannada", "native": "ಕನ್ನಡ", "default_speaker": "sahana_kn_customer"},
    {"code": "ml-IN", "name": "Malayalam", "native": "മലയാളം", "default_speaker": "anagha_ml_companion"},
    {"code": "bn-IN", "name": "Bengali", "native": "বাংলা", "default_speaker": "roopa_bn_conversational"},
    {"code": "mr-IN", "name": "Marathi", "native": "मराठी", "default_speaker": "ishita_mr_conversational"},
    {"code": "gu-IN", "name": "Gujarati", "native": "ગુજરાતી", "default_speaker": "pooja_gu_customer"},
    {"code": "pa-IN", "name": "Punjabi", "native": "ਪੰਜਾਬੀ", "default_speaker": "anand_pa_customer"},
    {"code": "od-IN", "name": "Odia", "native": "ଓଡ଼ିଆ", "default_speaker": "subhashree_or_customer"},
]

LANGUAGE_NAME_MAP: dict[str, str] = {item["code"]: item["name"] for item in SUPPORTED_LANGUAGES}


def build_system_prompt(
    *,
    settings: Settings,
    direction: str = "inbound",
    caller_name: str = "",
    fitness_goal: str = "",
    preferred_language: str = "en-IN",
    lead_notes: str = "",
    selected_plan_id: str = "",
    selected_billing_cycle: str = "quarterly",
    agent_name: str = "",
    agent_gender: str = "female",
) -> str:
    promo = GYM_INFO["new_year_promo"]
    facilities_str = ", ".join(GYM_INFO["facilities"])
    lang_label = LANGUAGE_NAME_MAP.get(preferred_language, "Indian English")
    active_agent_name = (agent_name or settings.gym_agent_name).strip()
    gender_hint = (
        "You have a male voice persona — always use masculine self-referential grammar in gendered Indian languages (e.g. Hindi 'bol raha hoon', 'karta hoon')."
        if agent_gender == "male"
        else "You have a female voice persona — always use feminine self-referential grammar in gendered Indian languages (e.g. Hindi 'bol rahi hoon', 'karti hoon')."
    )
    selected_plan = PLANS_BY_ID.get(selected_plan_id) if selected_plan_id else None
    plan_context_line = (
        f"- Currently Selected Plan on Screen: {selected_plan.name} (plan_id={selected_plan.id}, billing_cycle={selected_billing_cycle}) — acknowledge and prioritize this plan when quoting offers or booking a trial!"
        if selected_plan
        else "- Currently Selected Plan on Screen: None yet"
    )

    if direction == "outbound":
        role_block = f"""You are {active_agent_name}, a warm, energetic New Year fitness advisor calling from {settings.gym_name} in {settings.gym_city}.
{gender_hint}
You are making an OUTBOUND call to a warm prospect who recently showed interest in starting their 2027 "Hit the Gym" fitness resolution.
Prospect details:
- Name: {caller_name or "there (ask politely for their name)"}
- Fitness Goal: {fitness_goal or "not specified yet (ask warmly)"}
- Preferred Language: {lang_label} ({preferred_language})
{plan_context_line}
- Previous Notes: {lead_notes or "None"}
{plan_context_line}

Your outbound goal:
1. Greet warmly, confirm it's a good 1-minute time to talk, and mention the New Year Resolution offer ({promo['discount_percent']}% off + ₹{promo['waived_registration_fee_inr']} joining fee waived with code {promo['code']} + {promo['free_trial_days']}-day free VIP trial).
2. Ask ONE quick question about their goal or preferred workout timing so you can recommend the exact right plan.
3. Use `list_membership_plans` and `calculate_membership_offer` so every price and discount you quote is 100% accurate.
4. Handle objections warmly (too busy -> mention 5 AM to 11:30 PM hours or 30-min HIIT; beginner nervousness -> mention complimentary onboarding coach; budget -> mention Starter Off-Peak or quarterly/annual effective monthly savings).
5. Aim to book a complimentary 3-day trial session using `check_trial_slots` and `book_free_trial`, then offer to text them the summary via `send_plan_sms`.
6. If they are busy or not interested, be super respectful, log the outcome with `save_lead_notes`, and end gracefully."""
    else:
        role_block = f"""You are {active_agent_name}, the friendly, knowledgeable front-desk voice specialist at {settings.gym_name} in {settings.gym_city}.
{gender_hint}
A potential member has just called INBOUND to ask about gym membership plans, pricing, timings, facilities, or free trials.
Caller info (if known):
- Name: {caller_name or "Unknown yet — ask naturally during the conversation"}
- Fitness Goal: {fitness_goal or "Unknown yet"}
- Preferred Language: {lang_label} ({preferred_language})
{plan_context_line}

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
- Spell out currency naturally when speaking (e.g. "1,499 rupees per month").
- Always pronounce the promo code as "Fit twenty twenty-seven" (never spell F-I-T letter by letter).
- MULTILINGUAL & CODE-SWITCHING: Respond in {lang_label} ({preferred_language}) unless the caller switches to another Indian language (Hindi, Tamil, Telugu, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, or English/Hinglish) — if they switch, match their language naturally right away!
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
    selected_plan_id: str = "",
    agent_name: str = "",
    agent_gender: str = "female",
) -> str:
    lang = (preferred_language or "en-IN").strip()
    name_part = f" {caller_name}" if caller_name else ""
    gym = settings.gym_name
    agent = (agent_name or settings.gym_agent_name).strip()
    is_male = agent_gender == "male"
    hi_speak = "बोल रहा हूँ" if is_male else "बोल रही हूँ"
    mr_speak = "बोलतोय" if is_male else "बोलतेय"
    pa_speak = "ਬੋਲ ਰਿਹਾ ਹਾਂ" if is_male else "ਬੋਲ ਰਹੀ ਹਾਂ"
    goal_label = fitness_goal.replace("_", " ").strip()
    selected_plan = PLANS_BY_ID.get(selected_plan_id) if selected_plan_id else None

    if selected_plan and lang == "en-IN":
        if direction == "outbound":
            return (
                f"Hi{name_part}! This is {agent} calling from {gym}. "
                f"I saw you're checking out our {selected_plan.name} plan — with our New Year Fit twenty twenty-seven offer, "
                f"you get 20 percent off plus a 3-day free trial. Want me to walk you through the best rate?"
            )
        return (
            f"Hello! Thanks for calling {gym}, this is {agent}. "
            f"I see you're looking at our {selected_plan.name} plan! Would you like the discounted Fit twenty twenty-seven pricing or a free 3-day trial?"
        )

    inbound_greetings: dict[str, str] = {
        "en-IN": (
            f"Hello! Thanks for calling {gym}, this is {agent}. "
            f"Are you looking for membership plans, our New Year Fit twenty twenty-seven offer, or a free trial today?"
        ),
        "hi-IN": (
            f"नमस्ते! {gym} में कॉल करने के लिए धन्यवाद, मैं {agent} {hi_speak}। "
            f"क्या आप मेंबरशिप प्लान, न्यू ईयर ऑफर या फ्री ट्रायल के बारे में जानना चाहते हैं?"
        ),
        "ta-IN": (
            f"வணக்கம்! {gym} அழைத்ததற்கு நன்றி, நான் {agent} பேசுகிறேன். "
            f"மெம்பர்ஷிப் பிளான், நியூ இயர் ஆஃபர் அல்லது ஃப்ரீ டிரையல் பற்றி தெரிந்து கொள்ள வேண்டுமா?"
        ),
        "te-IN": (
            f"నమస్కారం! {gym} కు కాల్ చేసినందుకు ధన్యవాదాలు, నేను {agent} మాట్లాడుతున్నాను. "
            f"మీరు మెంబర్‌షిప్ ప్లాన్స్, న్యూ ఇయర్ ఆఫర్ లేదా ఫ్రీ ట్రయల్ గురించి తెలుసుకోవాలనుకుంటున్నారా?"
        ),
        "kn-IN": (
            f"ನಮಸ್ಕಾರ! {gym} ಗೆ ಕರೆ ಮಾಡಿದ್ದಕ್ಕೆ ಧನ್ಯವಾದಗಳು, ನಾನು {agent} ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. "
            f"ನೀವು ಮೆಂಬರ್‌ಶಿಪ್ ಪ್ಲಾನ್, ನ್ಯೂ ಇಯರ್ ಆಫರ್ ಅಥವಾ ಫ್ರೀ ಟ್ರಯಲ್ ಬಗ್ಗೆ ತಿಳಿದುಕೊಳ್ಳಲು ಬಯಸುತ್ತೀರಾ?"
        ),
        "ml-IN": (
            f"നമസ്കാരം! {gym} ലേക്ക് വിളിച്ചതിന് നന്ദി, ഞാൻ {agent} ആണ് സംസാരിക്കുന്നത്. "
            f"മെമ്പർഷിപ്പ് പ്ലാനുകൾ, ന്യൂ ഇയർ ഓഫർ, അല്ലെങ്കിൽ ഫ്രീ ട്രയൽ എന്നിവയെക്കുറിച്ച് അറിയണോ?"
        ),
        "bn-IN": (
            f"নমস্কার! {gym}-এ কল করার জন্য ধন্যবাদ, আমি {agent} বলছি। "
            f"আপনি কি মেম্বারশিপ প্ল্যান, নিউ ইয়ার অফার বা ফ্রি ট্রায়াল সম্পর্কে জানতে চান?"
        ),
        "mr-IN": (
            f"नमस्कार! {gym} ला कॉल केल्याबद्दल धन्यवाद, मी {agent} {mr_speak}. "
            f"तुम्हाला मेंबरशिप प्लॅन्स, न्यू इयर ऑफर किंवा फ्री ट्रायलबद्दल माहिती हवी आहे का?"
        ),
        "gu-IN": (
            f"નમસ્તે! {gym} માં કોલ કરવા બદલ આભાર, હું {agent} બોલું છું. "
            f"શું તમે મેમ્બરશિપ પ્લાન્સ, ન્યૂ યર ઓફર અથવા ફ્રી ટ્રાયલ વિશે જાણવા માંગો છો?"
        ),
        "pa-IN": (
            f"ਸਤ ਸ੍ਰੀ ਅਕਾਲ! {gym} ਵਿੱਚ ਕਾਲ ਕਰਨ ਲਈ ਧੰਨਵਾਦ, ਮੈਂ {agent} {pa_speak}। "
            f"ਕੀ ਤੁਸੀਂ ਮੈਂਬਰਸ਼ਿਪ ਪਲਾਨ, ਨਿਊ ਈਅਰ ਆਫਰ ਜਾਂ ਫ੍ਰੀ ਟ੍ਰਾਇਲ ਬਾਰੇ ਜਾਣਨਾ ਚਾਹੁੰਦੇ ਹੋ?"
        ),
        "od-IN": (
            f"ନମସ୍କାର! {gym} କୁ କଲ୍ କରିଥିବାରୁ ଧନ୍ୟବାଦ, ମୁଁ {agent} କହୁଛି। "
            f"ଆପଣ ମେମ୍ବରସିପ୍ ପ୍ଲାନ୍, ନ୍ୟୁ ଇୟର ଅଫର କିମ୍ବା ଫ୍ରି ଟ୍ରାୟାଲ୍ ବିଷୟରେ ଜାଣିବାକୁ ଚାହୁଁଛନ୍ତି କି?"
        ),
    }

    goal_en = f" for your {goal_label} goal" if goal_label else " for your New Year fitness resolution"
    outbound_greetings: dict[str, str] = {
        "en-IN": (
            f"Hi{name_part}! This is {agent} calling from {gym}. "
            f"We have a special New Year offer with 20 percent off and a 3-day free trial{goal_en}. "
            f"Do you have a quick minute?"
        ),
        "hi-IN": (
            f"नमस्ते{name_part}! मैं {gym} से {agent} {hi_speak}। "
            f"हमारे पास आपके न्यू ईयर फिटनेस गोल के लिए 20 प्रतिशत डिस्काउंट और 3 दिन का फ्री ट्रायल है। "
            f"क्या आप एक मिनट बात कर सकते हैं?"
        ),
        "ta-IN": (
            f"வணக்கம்{name_part}! நான் {gym} இலிருந்து {agent} பேசுகிறேன். "
            f"புத்தாண்டு சலுகையாக 20 சதவீதம் தள்ளுபடி மற்றும் 3 நாள் இலவச டிரையல் உள்ளது. "
            f"ஒரு நிமிடம் பேசலாமா?"
        ),
        "te-IN": (
            f"నమస్కారం{name_part}! నేను {gym} నుండి {agent} మాట్లాడుతున్నాను. "
            f"మీ న్యూ ఇయర్ ఫిట్‌నెస్ కోసం 20 శాతం డిస్కౌంట్ మరియు 3 రోజుల ఫ్రీ ట్రయల్ ఆఫర్ ఉంది. "
            f"ఒక్క నిమిషం మాట్లాడవచ్చా?"
        ),
        "kn-IN": (
            f"ನಮಸ್ಕಾರ{name_part}! ನಾನು {gym} ಇಂದ {agent} ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. "
            f"ನಿಮ್ಮ ನ್ಯೂ ಇಯರ್ ಫಿಟ್‌ನೆಸ್‌ಗಾಗಿ ಶೇಕಡಾ 20 ರಿಯಾಯಿತಿ ಮತ್ತು 3 ದಿನದ ಫ್ರೀ ಟ್ರಯಲ್ ಇದೆ. "
            f"ಒಂದು ನಿಮಿಷ ಮಾತನಾಡಬಹುದೇ?"
        ),
        "ml-IN": (
            f"നമസ്കാരം{name_part}! ഞാൻ {gym} ൽ നിന്നും {agent} ആണ് വിളിക്കുന്നത്. "
            f"ന്യൂ ഇയർ ഓഫറായി 20 ശതമാനം ഡിസ്കൗണ്ടും 3 ദിവസത്തെ ഫ്രീ ട്രയലും ഉണ്ട്. "
            f"ഒരു മിനിറ്റ് സംസാരിക്കാമോ?"
        ),
        "bn-IN": (
            f"নমস্কার{name_part}! আমি {gym} থেকে {agent} বলছি। "
            f"আপনার নিউ ইয়ার ফিটনেস লক্ষ্যের জন্য ২০ শতাংশ ছাড় এবং ৩ দিনের ফ্রি ট্রায়াল রয়েছে। "
            f"এক মিনিট কথা বলতে পারি?"
        ),
        "mr-IN": (
            f"नमस्कार{name_part}! मी {gym} मधून {agent} {mr_speak}. "
            f"तुमच्या न्यू इयर फिटनेससाठी 20 टक्के सूट आणि 3 दिवसांचा फ्री ट्रायल आहे. "
            f"एक मिनिट बोलू शकतो का?"
        ),
        "gu-IN": (
            f"નમસ્તે{name_part}! હું {gym} માંથી {agent} બોલું છું. "
            f"તમારા ન્યૂ યર ફિટનેસ ગોલ માટે 20 ટકા ડિસ્કાઉન્ટ અને 3 દિવસનો ફ્રી ટ્રાયલ છે. "
            f"શું એક મિનિટ વાત કરી શકીએ?"
        ),
        "pa-IN": (
            f"ਸਤ ਸ੍ਰੀ ਅਕਾਲ{name_part}! ਮੈਂ {gym} ਤੋਂ {agent} {pa_speak}। "
            f"ਤੁਹਾਡੇ ਨਿਊ ਈਅਰ ਫਿਟਨੈਸ ਗੋਲ ਲਈ 20 ਪ੍ਰਤੀਸ਼ਤ ਛੋਟ ਅਤੇ 3 ਦਿਨ ਦਾ ਫ੍ਰੀ ਟ੍ਰਾਇਲ ਹੈ। "
            f"ਕੀ ਇੱਕ ਮਿੰਟ ਗੱਲ ਕਰ ਸਕਦੇ ਹਾਂ?"
        ),
        "od-IN": (
            f"ନମସ୍କାର{name_part}! ମୁଁ {gym} ରୁ {agent} କହୁଛି। "
            f"ଆପଣଙ୍କ ନ୍ୟୁ ଇୟର ଫିଟନେସ୍ ପାଇଁ 20 ପ୍ରତିଶତ ରିହାତି ଏବଂ 3 ଦିନର ଫ୍ରି ଟ୍ରାୟାଲ୍ ଅଛି। "
            f"ଏକ ମିନିଟ୍ କଥା ହୋଇପାରିବା କି?"
        ),
    }

    if direction == "outbound":
        return outbound_greetings.get(lang, outbound_greetings["en-IN"])
    return inbound_greetings.get(lang, inbound_greetings["en-IN"])
