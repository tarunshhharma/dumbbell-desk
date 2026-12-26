from __future__ import annotations

import json
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import get_settings


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    """Thread-safe lightweight SQLite store for calls, transcripts, tools, leads, and trial bookings."""

    def __init__(self, db_path: str | None = None) -> None:
        settings = get_settings()
        self.db_path = db_path or settings.database_path
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._init_schema()
        self._seed_demo_leads_if_empty()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS leads (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    phone TEXT NOT NULL,
                    goal TEXT NOT NULL DEFAULT 'general_fitness',
                    preferred_language TEXT NOT NULL DEFAULT 'en-IN',
                    source TEXT NOT NULL DEFAULT 'website_inquiry',
                    status TEXT NOT NULL DEFAULT 'new',
                    notes TEXT NOT NULL DEFAULT '',
                    recommended_plan TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS calls (
                    id TEXT PRIMARY KEY,
                    call_sid TEXT,
                    stream_sid TEXT,
                    direction TEXT NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'phone',
                    phone_number TEXT NOT NULL DEFAULT '',
                    lead_id TEXT,
                    caller_name TEXT NOT NULL DEFAULT '',
                    fitness_goal TEXT NOT NULL DEFAULT '',
                    detected_language TEXT NOT NULL DEFAULT 'en-IN',
                    status TEXT NOT NULL DEFAULT 'active',
                    barge_in_count INTEGER NOT NULL DEFAULT 0,
                    avg_latency_ms INTEGER NOT NULL DEFAULT 0,
                    summary TEXT NOT NULL DEFAULT '',
                    started_at TEXT NOT NULL,
                    ended_at TEXT
                );

                CREATE TABLE IF NOT EXISTS transcript_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    call_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    language_code TEXT NOT NULL DEFAULT 'en-IN',
                    latency_ms INTEGER,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS tool_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    call_id TEXT NOT NULL,
                    tool_name TEXT NOT NULL,
                    arguments_json TEXT NOT NULL,
                    result_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS trial_bookings (
                    id TEXT PRIMARY KEY,
                    call_id TEXT,
                    caller_name TEXT NOT NULL,
                    phone TEXT NOT NULL,
                    goal TEXT NOT NULL DEFAULT 'general_fitness',
                    preferred_slot TEXT NOT NULL,
                    recommended_plan_id TEXT NOT NULL DEFAULT 'pro_all_access',
                    promo_code TEXT NOT NULL DEFAULT 'FIT2027',
                    sms_sent INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );
                """
            )

    def _seed_demo_leads_if_empty(self) -> None:
        with self._lock, self._connect() as conn:
            count = conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0]
            if count > 0:
                return
            now = _utc_now()
            demo_leads = [
                (
                    str(uuid.uuid4())[:8],
                    "Aarav Sharma",
                    "+919800000001",
                    "weight_loss",
                    "hi-IN",
                    "new_year_web_form",
                    "new",
                    "Looking to lose 8 kg before summer; prefers morning workouts before office.",
                    "pro_all_access",
                    now,
                    now,
                ),
                (
                    str(uuid.uuid4())[:8],
                    "Priya Nair",
                    "+919800000002",
                    "beginners",
                    "en-IN",
                    "instagram_ad",
                    "new",
                    "First-time gym joiner for 2027 Hit the Gym resolution; interested in guided PT.",
                    "transformation_pt",
                    now,
                    now,
                ),
                (
                    str(uuid.uuid4())[:8],
                    "Karthik & Divya",
                    "+919800000003",
                    "couples",
                    "en-IN",
                    "walkin_inquiry",
                    "callback_requested",
                    "Asked about couple discounts and evening Zumba/Yoga classes.",
                    "resolution_duo",
                    now,
                    now,
                ),
            ]
            conn.executemany(
                """
                INSERT INTO leads (
                    id, name, phone, goal, preferred_language, source, status,
                    notes, recommended_plan, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                demo_leads,
            )

    # --- Leads ---
    def list_leads(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM leads ORDER BY updated_at DESC").fetchall()
            return [dict(r) for r in rows]

    def get_lead(self, lead_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
            return dict(row) if row else None

    def create_or_update_lead(
        self,
        *,
        name: str,
        phone: str,
        goal: str = "general_fitness",
        preferred_language: str = "en-IN",
        source: str = "voice_ai",
        status: str = "new",
        notes: str = "",
        recommended_plan: str = "",
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT * FROM leads WHERE phone = ?", (phone,)).fetchone()
            if existing:
                lead_id = existing["id"]
                merged_notes = notes or existing["notes"]
                conn.execute(
                    """
                    UPDATE leads
                    SET name = ?, goal = ?, preferred_language = ?, status = ?,
                        notes = ?, recommended_plan = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        name or existing["name"],
                        goal or existing["goal"],
                        preferred_language or existing["preferred_language"],
                        status or existing["status"],
                        merged_notes,
                        recommended_plan or existing["recommended_plan"],
                        now,
                        lead_id,
                    ),
                )
            else:
                lead_id = str(uuid.uuid4())[:8]
                conn.execute(
                    """
                    INSERT INTO leads (
                        id, name, phone, goal, preferred_language, source, status,
                        notes, recommended_plan, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lead_id,
                        name or "Prospect",
                        phone,
                        goal,
                        preferred_language,
                        source,
                        status,
                        notes,
                        recommended_plan,
                        now,
                        now,
                    ),
                )
            row = conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
            return dict(row)

    # --- Calls ---
    def create_call(
        self,
        *,
        call_id: str | None = None,
        call_sid: str = "",
        direction: str = "inbound",
        mode: str = "phone",
        phone_number: str = "",
        lead_id: str | None = None,
        caller_name: str = "",
        fitness_goal: str = "",
        detected_language: str = "en-IN",
    ) -> dict[str, Any]:
        cid = call_id or f"call_{uuid.uuid4().hex[:10]}"
        now = _utc_now()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO calls (
                    id, call_sid, stream_sid, direction, mode, phone_number, lead_id,
                    caller_name, fitness_goal, detected_language, status, started_at
                ) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'active', ?)
                """,
                (
                    cid,
                    call_sid,
                    direction,
                    mode,
                    phone_number,
                    lead_id,
                    caller_name,
                    fitness_goal,
                    detected_language,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM calls WHERE id = ?", (cid,)).fetchone()
            return dict(row)

    def update_call(self, call_id: str, **fields: Any) -> dict[str, Any] | None:
        allowed = {
            "call_sid",
            "stream_sid",
            "caller_name",
            "fitness_goal",
            "detected_language",
            "status",
            "barge_in_count",
            "avg_latency_ms",
            "summary",
            "ended_at",
        }
        updates = {k: v for k, v in fields.items() if k in allowed}
        if not updates:
            return self.get_call(call_id)
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        params = list(updates.values()) + [call_id]
        with self._lock, self._connect() as conn:
            conn.execute(f"UPDATE calls SET {set_clause} WHERE id = ?", params)
            row = conn.execute("SELECT * FROM calls WHERE id = ?", (call_id,)).fetchone()
            return dict(row) if row else None

    def get_call(self, call_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM calls WHERE id = ?", (call_id,)).fetchone()
            if not row:
                return None
            call = dict(row)
            msgs = conn.execute(
                "SELECT * FROM transcript_messages WHERE call_id = ? ORDER BY id ASC",
                (call_id,),
            ).fetchall()
            tools = conn.execute(
                "SELECT * FROM tool_events WHERE call_id = ? ORDER BY id ASC",
                (call_id,),
            ).fetchall()
            call["messages"] = [dict(m) for m in msgs]
            call["tool_events"] = [
                {
                    **dict(t),
                    "arguments": json.loads(t["arguments_json"]),
                    "result": json.loads(t["result_json"]),
                }
                for t in tools
            ]
            return call

    def list_calls(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM calls ORDER BY started_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]

    def clear_calls(self) -> int:
        with self._lock, self._connect() as conn:
            count = conn.execute("SELECT COUNT(*) FROM calls").fetchone()[0]
            conn.execute("DELETE FROM transcript_messages")
            conn.execute("DELETE FROM tool_events")
            conn.execute("DELETE FROM calls")
            return count

    def delete_call(self, call_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM calls WHERE id = ?", (call_id,))
            conn.execute("DELETE FROM transcript_messages WHERE call_id = ?", (call_id,))
            conn.execute("DELETE FROM tool_events WHERE call_id = ?", (call_id,))
            return cur.rowcount > 0

    def add_message(
        self,
        call_id: str,
        role: str,
        content: str,
        language_code: str = "en-IN",
        latency_ms: int | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO transcript_messages (call_id, role, content, language_code, latency_ms, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (call_id, role, content, language_code, latency_ms, now),
            )
            row = conn.execute(
                "SELECT * FROM transcript_messages WHERE id = ?", (cur.lastrowid,)
            ).fetchone()
            return dict(row)

    def add_tool_event(
        self,
        call_id: str,
        tool_name: str,
        arguments: dict[str, Any],
        result: dict[str, Any],
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO tool_events (call_id, tool_name, arguments_json, result_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (call_id, tool_name, json.dumps(arguments), json.dumps(result), now),
            )
            row = conn.execute("SELECT * FROM tool_events WHERE id = ?", (cur.lastrowid,)).fetchone()
            item = dict(row)
            item["arguments"] = arguments
            item["result"] = result
            return item

    # --- Trial Bookings ---
    def create_trial_booking(
        self,
        *,
        call_id: str | None,
        caller_name: str,
        phone: str,
        goal: str,
        preferred_slot: str,
        recommended_plan_id: str = "pro_all_access",
        promo_code: str = "FIT2027",
        sms_sent: bool = False,
    ) -> dict[str, Any]:
        booking_id = f"TRIAL-{uuid.uuid4().hex[:6].upper()}"
        now = _utc_now()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO trial_bookings (
                    id, call_id, caller_name, phone, goal, preferred_slot,
                    recommended_plan_id, promo_code, sms_sent, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    booking_id,
                    call_id,
                    caller_name,
                    phone,
                    goal,
                    preferred_slot,
                    recommended_plan_id,
                    promo_code,
                    1 if sms_sent else 0,
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM trial_bookings WHERE id = ?", (booking_id,)).fetchone()
            return dict(row)

    def list_trial_bookings(self) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM trial_bookings ORDER BY created_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def get_metrics(self) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            total_calls = conn.execute("SELECT COUNT(*) FROM calls").fetchone()[0]
            inbound_calls = conn.execute(
                "SELECT COUNT(*) FROM calls WHERE direction = 'inbound'"
            ).fetchone()[0]
            outbound_calls = conn.execute(
                "SELECT COUNT(*) FROM calls WHERE direction = 'outbound'"
            ).fetchone()[0]
            total_bookings = conn.execute("SELECT COUNT(*) FROM trial_bookings").fetchone()[0]
            total_leads = conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0]
            avg_lat_row = conn.execute(
                "SELECT AVG(avg_latency_ms) FROM calls WHERE avg_latency_ms > 0"
            ).fetchone()[0]
            return {
                "total_calls": total_calls,
                "inbound_calls": inbound_calls,
                "outbound_calls": outbound_calls,
                "total_bookings": total_bookings,
                "total_leads": total_leads,
                "avg_latency_ms": round(avg_lat_row) if avg_lat_row else 0,
            }
