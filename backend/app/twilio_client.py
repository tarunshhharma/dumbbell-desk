from __future__ import annotations

import logging
from typing import Any
from xml.sax.saxutils import escape

from twilio.rest import Client as TwilioRestClient

from .config import Settings

logger = logging.getLogger(__name__)


def build_media_stream_twiml(
    *,
    ws_url: str,
    custom_params: dict[str, str],
) -> str:
    """Build TwiML that immediately connects a Twilio Voice call to our bidirectional Media Streams WebSocket."""
    params_xml = "\n".join(
        f'      <Parameter name="{escape(str(k))}" value="{escape(str(v))}" />'
        for k, v in custom_params.items()
        if v is not None
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        "<Response>\n"
        "  <Connect>\n"
        f'    <Stream url="{escape(ws_url)}">\n'
        f"{params_xml}\n"
        "    </Stream>\n"
        "  </Connect>\n"
        "</Response>"
    )


class TwilioVoiceService:
    """Thin wrapper over Twilio REST API for outbound calls and SMS plan confirmations."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._client: TwilioRestClient | None = None

    def _get_client(self) -> TwilioRestClient:
        if not self.settings.has_twilio_creds:
            raise RuntimeError(
                "Twilio credentials are not configured. Set TWILIO_ACCOUNT_SID, "
                "TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER in .env."
            )
        if self._client is None:
            self._client = TwilioRestClient(
                self.settings.twilio_account_sid,
                self.settings.twilio_auth_token,
            )
        return self._client

    def place_outbound_call(
        self,
        *,
        to_number: str,
        call_id: str,
        public_base_url: str | None = None,
    ) -> dict[str, Any]:
        base_url = (public_base_url or self.settings.normalized_public_url).rstrip("/")
        if not base_url:
            raise RuntimeError(
                "PUBLIC_BASE_URL is required for outbound Twilio calls so Twilio can fetch TwiML. "
                "Start ngrok/cloudflared and set PUBLIC_BASE_URL in .env."
            )
        client = self._get_client()
        voice_url = f"{base_url}/twilio/voice/outbound?call_id={call_id}"
        status_url = f"{base_url}/twilio/voice/status?call_id={call_id}"
        call = client.calls.create(
            to=to_number,
            from_=self.settings.twilio_phone_number,
            url=voice_url,
            method="POST",
            status_callback=status_url,
            status_callback_event=["initiated", "ringing", "answered", "completed"],
            status_callback_method="POST",
        )
        logger.info("Placed outbound Twilio call %s -> %s (call_id=%s)", call.sid, to_number, call_id)
        return {"call_sid": call.sid, "status": call.status, "to": to_number}

    def send_sms(self, *, to_number: str, body: str) -> dict[str, Any]:
        if not self.settings.twilio_enable_sms:
            return {"sent": False, "reason": "SMS disabled via TWILIO_ENABLE_SMS=false"}
        if not self.settings.has_twilio_creds:
            return {"sent": False, "reason": "Twilio credentials not configured (simulated mode)"}
        if not to_number or to_number.startswith("+9198000000") or "sim" in to_number.lower():
            return {"sent": False, "reason": "Demo/placeholder phone number; SMS logged locally"}
        try:
            client = self._get_client()
            msg = client.messages.create(
                to=to_number,
                from_=self.settings.twilio_phone_number,
                body=body[:1500],
            )
            logger.info("Sent Twilio SMS %s to %s", msg.sid, to_number)
            return {"sent": True, "message_sid": msg.sid, "to": to_number}
        except Exception as exc:
            logger.warning("Twilio SMS failed for %s: %s", to_number, exc)
            return {"sent": False, "reason": str(exc)}
