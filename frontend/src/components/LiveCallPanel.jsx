import React, { useEffect, useRef } from "react";
import {
  Activity,
  Bot,
  Globe2,
  Mic,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  User,
  Wrench,
  Zap,
} from "lucide-react";

const STATE_META = {
  listening: { label: "Listening", color: "bg-emerald-400", text: "text-emerald-300" },
  caller_speaking: { label: "Caller Speaking", color: "bg-sky-400 animate-pulse", text: "text-sky-300" },
  thinking: { label: "Sarvam 105B Thinking", color: "bg-amber-400 animate-ping", text: "text-amber-300" },
  agent_speaking: { label: "Bulbul v4 Speaking", color: "bg-violet-400 animate-pulse", text: "text-violet-300" },
  completed: { label: "Completed", color: "bg-slate-500", text: "text-slate-400" },
};

export default function LiveCallPanel({
  calls,
  selectedCall,
  selectedCallId,
  onSelectCall,
  liveState,
  partialText,
}) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [selectedCall?.messages?.length, partialText]);

  const currentStateKey =
    selectedCall?.status === "completed" ? "completed" : liveState || "listening";
  const stateInfo = STATE_META[currentStateKey] || STATE_META.listening;

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-xl flex flex-col h-[560px]">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400 border border-violet-500/30">
            <Activity className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Live Call Monitor & Tool Trace</h2>
            <p className="text-xs text-slate-400">Real-time Saaras STT transcript + Sarvam 105B actions</p>
          </div>
        </div>

        {selectedCall && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-950 border border-slate-800 px-2.5 py-1 text-xs">
              <span className={`h-2 w-2 rounded-full ${stateInfo.color}`} />
              <span className={stateInfo.text}>{stateInfo.label}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-950 border border-slate-800 px-2.5 py-1 text-xs text-slate-300">
              <Globe2 className="h-3.5 w-3.5 text-emerald-400" />
              {selectedCall.detected_language || "en-IN"}
            </span>
            {selectedCall.barge_in_count > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 text-xs text-amber-300">
                <Zap className="h-3 w-3" /> {selectedCall.barge_in_count} barge-ins
              </span>
            )}
            {selectedCall.avg_latency_ms > 0 && (
              <span className="rounded-full bg-slate-950 border border-slate-800 px-2.5 py-1 text-xs text-slate-400 font-mono">
                {selectedCall.avg_latency_ms}ms avg
              </span>
            )}
          </div>
        )}
      </div>

      {/* Recent Call Pills */}
      <div className="flex items-center gap-2 overflow-x-auto py-2.5 border-b border-slate-800/70">
        {calls.length === 0 ? (
          <span className="text-xs text-slate-500">
            No calls yet — dial your Twilio number, launch an outbound call, or open the Voice Simulator.
          </span>
        ) : (
          calls.slice(0, 10).map((c) => {
            const active = c.id === selectedCallId;
            return (
              <button
                key={c.id}
                onClick={() => onSelectCall(c.id)}
                className={`shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium border transition ${
                  active
                    ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                    : "bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200"
                }`}
              >
                {c.direction === "outbound" ? (
                  <PhoneOutgoing className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <PhoneIncoming className="h-3.5 w-3.5 text-sky-400" />
                )}
                <span>{c.caller_name || c.phone_number || c.id.slice(0, 8)}</span>
                {c.mode === "simulator" && (
                  <span className="rounded bg-slate-800 px-1 py-0.5 text-[10px] text-slate-300">SIM</span>
                )}
                {c.status === "in-progress" && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Main Split: Transcript + Tool Calls */}
      {!selectedCall ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
          <div className="h-14 w-14 rounded-2xl bg-slate-800/70 border border-slate-700 flex items-center justify-center mb-3">
            <PhoneCall className="h-6 w-6 text-emerald-400" />
          </div>
          <p className="text-sm font-medium text-slate-200">Waiting for a live gym call</p>
          <p className="text-xs text-slate-400 mt-1 max-w-sm">
            When someone dials your Twilio hotline or you trigger an outbound New Year offer call, the live transcript,
            detected language, and Sarvam tool calls will stream right here.
          </p>
        </div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-5 gap-4 pt-3 min-h-0">
          {/* Transcript Column */}
          <div
            ref={scrollRef}
            className="lg:col-span-3 overflow-y-auto pr-1 space-y-2.5"
          >
            {(selectedCall.messages || []).map((msg, idx) => {
              const isUser = msg.role === "user";
              return (
                <div key={msg.id || idx} className={`flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}>
                  {!isUser && (
                    <div className="h-7 w-7 shrink-0 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mt-0.5">
                      <Bot className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "bg-sky-500/15 border border-sky-500/30 text-sky-100 rounded-tr-sm"
                        : "bg-slate-800/80 border border-slate-700/80 text-slate-100 rounded-tl-sm"
                    }`}
                  >
                    <p>{msg.content}</p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                      <span>{isUser ? "Caller" : "Riya (AI)"}</span>
                      {msg.language_code && <span>· {msg.language_code}</span>}
                      {msg.latency_ms ? <span>· {msg.latency_ms}ms</span> : null}
                    </div>
                  </div>
                  {isUser && (
                    <div className="h-7 w-7 shrink-0 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 mt-0.5">
                      <User className="h-3.5 w-3.5" />
                    </div>
                  )}
                </div>
              );
            })}

            {partialText && (
              <div className="flex justify-end gap-2.5">
                <div className="max-w-[82%] rounded-2xl rounded-tr-sm border border-dashed border-sky-500/40 bg-sky-500/5 px-3.5 py-2 text-xs italic text-sky-300 flex items-center gap-2">
                  <Mic className="h-3.5 w-3.5 animate-pulse" />
                  <span>{partialText}...</span>
                </div>
              </div>
            )}
          </div>

          {/* Tool Trace Column */}
          <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-800/80">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Wrench className="h-3.5 w-3.5 text-amber-400" /> Live Tool Calls
              </span>
              <span className="text-[11px] text-slate-500">
                {(selectedCall.tool_events || []).length} executed
              </span>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {(selectedCall.tool_events || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Tool executions (`list_membership_plans`, `calculate_membership_offer`, `book_free_trial`,
                  `send_plan_sms`) will appear here automatically.
                </p>
              ) : (
                (selectedCall.tool_events || []).map((t, i) => (
                  <div key={t.id || i} className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 text-[11px]">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-mono font-semibold text-amber-300">{t.tool_name}()</span>
                    </div>
                    <pre className="overflow-x-auto text-[10px] text-slate-400 whitespace-pre-wrap break-all">
                      {JSON.stringify(t.arguments, null, 1)}
                    </pre>
                    <div className="mt-1.5 pt-1.5 border-t border-slate-800 text-[10px] text-emerald-300/90 truncate">
                      ✓ {JSON.stringify(t.result).slice(0, 140)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
