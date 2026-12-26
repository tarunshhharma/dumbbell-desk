# Dumbbell Desk — Rocket Fitness Inbound & Outbound Gym Voice Assistant

A real-time, multilingual **Inbound Receptionist + Outbound Resolution Sales Voice AI Agent** built for gyms to convert New Year fitness inquiries into booked free trials — powered by **Twilio Media Streams** and **Sarvam AI's full voice stack**.

Built to qualify for:
- **Sarvam AI Year-End Hackathon** — *Resolution 02 · Hit the Gym* (`#SarvamYearEndHackathon`)
- **Twilio Voice AI Hackathon** — *Track 1 · The Voice AI Agent*

---

## Architecture

```
Caller Phone (Inbound Dial-In or Outbound Twilio Call)
        │  8kHz μ-law audio
        ▼
Twilio Voice  ──(TwiML <Connect><Stream>)──►  FastAPI WebSocket (/ws/twilio/media)
                                                    │
             ┌──────────────────────────────────────┼─────────────────────────────────────┐
             ▼                                      ▼                                     ▼
  Sarvam Saaras v4 Realtime STT       Sarvam 105B Conversations LLM         Sarvam Bulbul v4-Flash TTS
  (8kHz μ-law · auto-lang · VAD)      (Tool calling · multilingual)         (8kHz μ-law streaming)
             │                                      │                                     │
             ├─ vad.speech_start ──► Instant Barge-In (Twilio `clear` + cancel TTS)       │
             │                                      ├─ list_membership_plans()            │
             │                                      ├─ calculate_membership_offer()       │
             │                                      ├─ check_trial_slots()                │
             │                                      ├─ book_free_trial() + Twilio SMS     │
             │                                      └─ save_lead_notes()                  │
             └──────────────────────────► Live Front-Desk React Console (/ws/dashboard) ◄─┘
```

### Key Features
- **Zero-Transcoding Telephony Pipeline:** Twilio Media Streams sends 8kHz μ-law base64 frames directly to **Saaras v4 Realtime STT** (`encoding=mulaw&sample_rate=8000`), and **Bulbul v4-Flash Streaming TTS** returns 8kHz μ-law frames straight back to Twilio.
- **Real-Time Barge-In:** As soon as Saaras server-side VAD detects `vad.speech_start`, Dumbbell Desk clears Twilio's playback buffer and cancels in-flight generation so callers can interrupt naturally.
- **Native Multilingual & Code-Switching (10 Indian Languages + English):** Supports **Hindi, Tamil, Telugu, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, and Indian English** with native opening greetings, language-matched Bulbul v4 voices, and seamless mid-call code-switching.
- **Dual Modes:**
  - **Inbound Hotline:** Answers prospect calls 24/7, explains membership tiers, applies New Year `FIT2027` (20% off + ₹1,000 joining fee waived) and student discounts, books a 3-day free VIP trial, and sends a **Twilio SMS confirmation**.
  - **Outbound Campaign Caller:** Click-to-call launcher & CRM lead queue that calls prospects with personalized New Year fitness offers.
- **Live Front-Desk Console + Low-Credit Voice Simulator:** Watch transcripts, interim partials, detected language, latency metrics, and tool executions live. Includes a **0-Credit Mock Mode** for free UI/tool testing and a **Push-to-Talk Browser Mic Mode** (`Saaras v4 REST STT` + `Sarvam 105B` + `Bulbul v4 TTS`) that uses **0 Twilio minutes** and bills zero idle silence while conserving free credits.
- **Credit-Saver Guardrails:** Built-in 2-minute max call watchdog (`MAX_CALL_DURATION_SECONDS=120`), concise response token cap (`LLM_MAX_TOKENS=160`), and `TWILIO_ENABLE_SMS=false` by default until you're ready for your final live demo.

---

## Quick Start

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your keys:
```powershell
Copy-Item .env.example .env
```
Set:
- `SARVAM_API_KEY` — from your [Sarvam AI / Indus Dashboard](https://dashboard.sarvam.ai)
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` — from your [Twilio Console](https://console.twilio.com)
- `PUBLIC_BASE_URL` — your public HTTPS tunnel URL (e.g., `https://xxxx.ngrok-free.app`)

### 2. Install Backend Dependencies
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

### 3. Build Frontend (Single-Port Production Serve)
```powershell
cd frontend
npm install
npm run build
cd ..
```

### 4. Start the Server & Public Tunnel
In Terminal 1 (quick launcher):
```powershell
.\start.ps1
# or manually:
.\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
```
In Terminal 2 (expose port 8000 for Twilio webhooks & Media Streams):
```powershell
ngrok http 8000
# or: cloudflared tunnel --url http://localhost:8000
```
Copy the generated `https://...` URL into `PUBLIC_BASE_URL` inside `.env` and restart `uvicorn`.

### 5. Wire Your Twilio Phone Number (Inbound Calls)
In **Twilio Console -> Phone Numbers -> Manage -> Active Numbers -> Your Number -> Voice Configuration**:
- **A call comes in:** Webhook
- **URL:** `https://<your-public-url>/twilio/voice/inbound`
- **HTTP:** `POST`

Save — now you can:
1. **Call your Twilio number** to talk to Riya in Inbound Receptionist mode.
2. Open `http://localhost:8000` (or your `https://<your-public-url>`), enter a phone number in **Outbound Sales & Trial Caller**, and click **Launch Outbound AI Call** to receive a live outbound offer call!

---

## Running Tests
```powershell
$env:PYTHONPATH="backend"
pytest backend\tests -v
```

---

## License
Released under the [MIT License](./LICENSE).
