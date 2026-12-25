"""Quick low-credit diagnostic script to verify Sarvam LLM & TTS connectivity."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import httpx
from app.config import get_settings


async def main() -> None:
    s = get_settings()
    print(f"SARVAM_API_KEY configured: {s.has_sarvam_key} (len={len(s.sarvam_api_key)})")
    if not s.has_sarvam_key:
        print("ERROR: Paste your real SARVAM_API_KEY into .env first.")
        sys.exit(1)

    headers = {
        "Content-Type": "application/json",
        "api-subscription-key": s.sarvam_api_key,
    }

    if "--list-voices" in sys.argv:
        async with httpx.AsyncClient(timeout=20.0) as client:
            for model in ("bulbul:v4-flash", "bulbul:v3"):
                resp = await client.post(
                    f"{s.sarvam_base_url.rstrip('/')}/text-to-speech",
                    headers=headers,
                    json={
                        "text": "hi",
                        "target_language_code": "en-IN",
                        "model": model,
                        "speaker": "__list_invalid_speaker__",
                    },
                )
                print(f"\n=== {model} (HTTP {resp.status_code}) ===")
                print(resp.text)
        return

    async with httpx.AsyncClient(timeout=20.0) as client:
        # 1. Test LLM (/v2/chat/completions) WITH gym tools
        from app.gym_tools import GYM_TOOL_DEFINITIONS

        for endpoint in ("/v2/chat/completions", "/v1/chat/completions"):
            url = f"{s.sarvam_base_url.rstrip('/')}{endpoint}"
            resp = await client.post(
                url,
                headers=headers,
                json={
                    "model": s.sarvam_llm_model,
                    "messages": [{"role": "user", "content": "What gym plans do you have for weight loss?"}],
                    "tools": GYM_TOOL_DEFINITIONS,
                    "tool_choice": "auto",
                    "max_tokens": 100,
                },
            )
            print(f"LLM {endpoint} ({s.sarvam_llm_model} + tools) -> HTTP {resp.status_code}")
            if resp.status_code == 200:
                msg = resp.json()["choices"][0]["message"]
                print("  Content:", msg.get("content"))
                print("  Tool calls:", [tc["function"]["name"] for tc in (msg.get("tool_calls") or [])])
                break
            else:
                print("  Body:", resp.text[:400])

        # 2. Test TTS (/text-to-speech)
        tts_url = f"{s.sarvam_base_url.rstrip('/')}/text-to-speech"
        tts_resp = await client.post(
            tts_url,
            headers=headers,
            json={
                "text": "Hi from Rocket Fitness!",
                "target_language_code": "en-IN",
                "model": s.sarvam_tts_model,
                "speaker": s.sarvam_tts_speaker,
                "speech_sample_rate": 24000,
                "output_audio_codec": "mp3",
            },
        )
        print(f"TTS /text-to-speech ({s.sarvam_tts_model}, {s.sarvam_tts_speaker}) -> HTTP {tts_resp.status_code}")
        if tts_resp.status_code == 200:
            audios = tts_resp.json().get("audios") or []
            print(f"  Audio chunks returned: {len(audios)} (b64 len={len(audios[0]) if audios else 0})")
        else:
            print("  Body:", tts_resp.text[:400])

        # 3. Test REST STT (/speech-to-text) with a tiny valid 16kHz WAV buffer
        import io
        import wave
        from app.sarvam_stt import transcribe_audio_clip

        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(16000)
            wf.writeframes(b"\x00\x00" * 8000)  # 0.5s silent WAV
        try:
            stt_res = await transcribe_audio_clip(
                settings=s,
                audio_bytes=buf.getvalue(),
                filename="test.wav",
                content_type="audio/wav",
                language_code="auto",
            )
            print("STT /speech-to-text (saaras:v4) -> HTTP 200", stt_res)
        except Exception as exc:
            print("STT /speech-to-text FAILED:", exc)


if __name__ == "__main__":
    asyncio.run(main())
