import React, { useEffect, useRef, useState } from "react";
import {
  Bot,
  CalendarCheck2,
  CheckCircle2,
  Globe2,
  Mic,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Sparkles,
  Tag,
  Trash2,
  User,
  Zap,
} from "lucide-react";

const STATE_META = {
  listening: { label: "Listening", dot: "bg-emerald-500", text: "text-emerald-700" },
  caller_speaking: { label: "Caller Speaking", dot: "bg-sky-500 animate-pulse", text: "text-sky-700" },
  thinking: { label: "Thinking", dot: "bg-orange-500 animate-ping", text: "text-orange-700" },
  agent_speaking: { label: "Riya Speaking", dot: "bg-orange-500 animate-pulse", text: "text-orange-700" },
  completed: { label: "Ended", dot: "bg-stone-400", text: "text-stone-500" },
};

function formatToolAction(t) {
  const name = t.tool_name;
  const res = t.result || {};
  const args = t.arguments || {};

  if (name === "list_membership_plans") {
    const count = res.plans?.length || 4;
    return {
      title: `Matched ${count} Membership Plans`,
      detail: args.goal ? `Goal: ${String(args.goal).replace(/_/g, " ")}` : "Full Rocket Fitness catalog",
      accent: "text-sky-900 border-sky-200 bg-sky-50/90",
      iconColor: "text-sky-600",
      icon: Sparkles,
    };
  }
  if (name === "calculate_membership_offer") {
    const price = res.final_price_inr ? `₹${Number(res.final_price_inr).toLocaleString("en-IN")}` : "";
    const disc = res.discount_percent ? `${res.discount_percent}% off` : "";
    return {
      title: `${res.plan_name || "Offer"} · ${price}`,
      detail: `${res.billing_cycle || "quarterly"} · ${disc} (${res.promo_code || "FIT2027"})`,
      accent: "text-orange-950 border-orange-200 bg-orange-50/90",
      iconColor: "text-orange-600",
      icon: Tag,
    };
  }
  if (name === "check_trial_slots") {
    const count = res.available_slots?.length || 4;
    return {
      title: `Checked ${count} Free Trial Slots`,
      detail: res.day_label || "Upcoming slots",
      accent: "text-violet-950 border-violet-200 bg-violet-50/90",
      iconColor: "text-violet-600",
      icon: CalendarCheck2,
    };
  }
  if (name === "book_free_trial") {
    return {
      title: `Booked Free Trial (${res.booking_id || "Confirmed"})`,
      detail: `${res.caller_name || "Guest"} · ${res.slot || args.preferred_slot || ""}`,
      accent: "text-emerald-950 border-emerald-200 bg-emerald-50/90",
      iconColor: "text-emerald-600",
      icon: CheckCircle2,
    };
  }
  if (name === "send_plan_sms") {
    return {
      title: res.sms?.sent ? "Sent Twilio SMS Summary" : "Logged Plan SMS",
      detail: args.plan_id ? String(args.plan_id).replace(/_/g, " ") : "FIT2027 offer details",
      accent: "text-emerald-950 border-emerald-200 bg-emerald-50/80",
      iconColor: "text-emerald-600",
      icon: CheckCircle2,
    };
  }
  return {
    title: name.replace(/_/g, " "),
    detail: args.notes || res.status || "Updated CRM",
    accent: "text-stone-900 border-stone-200 bg-stone-50",
    iconColor: "text-stone-500",
    icon: Sparkles,
  };
}

export default function LiveCallPanel({
  calls,
  selectedCall,
  selectedCallId,
  onSelectCall,
  onClearHistory,
  agentName = "Ishita",
  liveState,
  partialText,
}) {
  const scrollRef = useRef(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3500);
    return () => clearTimeout(t);
  }, [confirmClear]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [selectedCall?.messages?.length, partialText]);

  const currentStateKey =
    selectedCall?.status === "completed" ? "completed" : liveState || "listening";
  const baseStateInfo = STATE_META[currentStateKey] || STATE_META.listening;
  const stateInfo =
    currentStateKey === "agent_speaking"
      ? { ...baseStateInfo, label: `${agentName} Speaking` }
      : baseStateInfo;

  return (
    <div className="rounded-2xl border border-stone-200/90 bg-white shadow-sm flex flex-col lg:h-full min-h-[420px] lg:min-h-[520px] overflow-hidden">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-stone-100 bg-stone-50/60">
        <div className="flex items-center gap-2 overflow-x-auto max-w-full">
          {calls.length === 0 ? (
            <span className="text-sm font-bold text-stone-700">Live Conversation & AI Actions</span>
          ) : (
            calls.slice(0, 6).map((c) => {
              const active = c.id === selectedCallId;
              return (
                <button
                  key={c.id}
                  onClick={() => onSelectCall(c.id)}
                  className={`shrink-0 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition border ${
                    active
                      ? "bg-white border-stone-200 text-stone-900 shadow-2xs"
                      : "bg-transparent border-transparent text-stone-500 hover:text-stone-800 hover:bg-stone-100"
                  }`}
                >
                  {c.direction === "outbound" ? (
                    <PhoneOutgoing className="h-3.5 w-3.5 text-orange-500" />
                  ) : (
                    <PhoneIncoming className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  <span>{c.caller_name || c.phone_number || "Caller"}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {selectedCall && (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-stone-200 px-3 py-1 font-semibold">
                <span className={`h-2 w-2 rounded-full ${stateInfo.dot}`} />
                <span className={stateInfo.text}>{stateInfo.label}</span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white border border-stone-200 px-3 py-1 text-stone-700 font-mono text-xs">
                <Globe2 className="h-3.5 w-3.5 text-orange-500" />
                {selectedCall.detected_language || "en-IN"}
              </span>
              {selectedCall.avg_latency_ms > 0 && (
                <span className="font-mono text-xs text-stone-400">
                  {selectedCall.avg_latency_ms}ms
                </span>
              )}
              {selectedCall.barge_in_count > 0 && (
                <span className="inline-flex items-center gap-0.5 text-xs text-orange-600 font-semibold">
                  <Zap className="h-3.5 w-3.5" /> {selectedCall.barge_in_count}
                </span>
              )}
            </>
          )}
          {calls.length > 0 && onClearHistory && (
            <button
              type="button"
              onClick={() => {
                if (confirmClear) {
                  setConfirmClear(false);
                  onClearHistory();
                } else {
                  setConfirmClear(true);
                }
              }}
              title="Clear previous call history"
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                confirmClear
                  ? "border-rose-300 bg-rose-500 text-white shadow-xs"
                  : "border-stone-200 bg-white text-stone-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{confirmClear ? "Confirm Clear?" : "Clear"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split */}
      {!selectedCall ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-8 py-8">
          <div className="h-14 w-14 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center mb-4">
            <PhoneCall className="h-6 w-6 text-orange-500" />
          </div>
          <p className="text-lg font-bold text-stone-900">Ready for your first Rocket Fitness call</p>
          <p className="text-sm text-stone-500 mt-1.5 max-w-md leading-relaxed">
            Pick any of our <strong className="text-stone-800">10 Indian languages + English</strong> on the left and click{" "}
            <strong className="text-stone-800">Start Call</strong> to talk live with {agentName}.
          </p>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-lg text-left">
            <div className="rounded-xl border border-stone-200/80 bg-stone-50 p-3.5">
              <p className="text-xs font-bold text-orange-600">1. Plan Matching</p>
              <p className="text-xs text-stone-600 mt-1">Quotes live pricing &amp; FIT2027 20% off discounts</p>
            </div>
            <div className="rounded-xl border border-stone-200/80 bg-stone-50 p-3.5">
              <p className="text-xs font-bold text-emerald-700">2. Trial Booking</p>
              <p className="text-xs text-stone-600 mt-1">Checks coach slots &amp; books 3-day VIP trials</p>
            </div>
            <div className="rounded-xl border border-stone-200/80 bg-stone-50 p-3.5">
              <p className="text-xs font-bold text-sky-700">3. Auto Language</p>
              <p className="text-xs text-stone-600 mt-1">Switch from English to Hindi/Tamil mid-call</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
          {/* Transcript */}
          <div
            ref={scrollRef}
            className="lg:col-span-8 max-h-[360px] lg:max-h-none overflow-y-auto p-4 sm:p-5 space-y-3.5 sm:space-y-4 bg-white"
          >
            {(selectedCall.messages || []).map((msg, idx) => {
              const isUser = msg.role === "user";
              return (
                <div key={msg.id || idx} className={`animate-msg-pop flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
                  {!isUser && (
                    <div className="h-8 w-8 shrink-0 rounded-full bg-orange-100 border border-orange-200 flex items-center justify-center text-orange-600 mt-0.5">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[84%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${
                      isUser
                        ? "bg-stone-900 text-white rounded-tr-sm shadow-xs"
                        : "bg-stone-100/90 border border-stone-200/70 text-stone-900 rounded-tl-sm"
                    }`}
                  >
                    <p>{msg.content}</p>
                    <div
                      className={`mt-1.5 flex items-center gap-2 text-xs ${
                        isUser ? "text-stone-400" : "text-stone-500"
                      }`}
                    >
                      <span className="font-medium">{isUser ? "Caller" : agentName}</span>
                      {msg.language_code && <span className="font-mono">{msg.language_code}</span>}
                      {msg.latency_ms ? <span className="font-mono">{msg.latency_ms}ms</span> : null}
                    </div>
                  </div>
                  {isUser && (
                    <div className="h-8 w-8 shrink-0 rounded-full bg-stone-200 flex items-center justify-center text-stone-700 mt-0.5">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })}

            {partialText && (
              <div className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl rounded-tr-sm border border-dashed border-orange-300 bg-orange-50 px-4 py-2.5 text-sm italic text-orange-800 flex items-center gap-2">
                  <Mic className="h-4 w-4 animate-pulse text-orange-500" />
                  <span>{partialText}...</span>
                </div>
              </div>
            )}
          </div>

          {/* Human-Readable AI Actions Sidebar */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-stone-100 bg-stone-50/70 p-4 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-stone-800">AI Actions</span>
              <span className="rounded-full bg-stone-200/80 px-2 py-0.5 font-mono text-xs font-semibold text-stone-700">
                {(selectedCall.tool_events || []).length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5">
              {(selectedCall.tool_events || []).length === 0 ? (
                <p className="text-sm text-stone-400 leading-relaxed pt-2">
                  Live plan lookups, <span className="font-mono text-stone-600">FIT2027</span> discount math, and trial bookings appear here as {agentName} executes them.
                </p>
              ) : (
                (selectedCall.tool_events || []).map((t, i) => {
                  const formatted = formatToolAction(t);
                  const Icon = formatted.icon;
                  return (
                    <div
                      key={t.id || i}
                      className={`animate-msg-pop rounded-xl border p-3.5 transition ${formatted.accent}`}
                    >
                      <div className="flex items-center gap-2 text-sm font-bold">
                        <Icon className={`h-4 w-4 shrink-0 ${formatted.iconColor}`} />
                        <span className="truncate">{formatted.title}</span>
                      </div>
                      <p className="mt-1 text-xs opacity-85 truncate">{formatted.detail}</p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
