import React, { useCallback, useEffect, useState } from "react";
import {
  CalendarCheck2,
  Dumbbell,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Radio,
  ShieldCheck,
  Sparkles,
  Timer,
} from "lucide-react";
import { api, createDashboardSocket } from "./api";
import OutboundLauncher from "./components/OutboundLauncher";
import WebPhoneCard from "./components/WebPhoneCard";
import LiveCallPanel from "./components/LiveCallPanel";
import LeadsAndBookings from "./components/LeadsAndBookings";
import PlansCatalog from "./components/PlansCatalog";
import SimulatorModal from "./components/SimulatorModal";

export default function App() {
  const [status, setStatus] = useState(null);
  const [plans, setPlans] = useState([]);
  const [leads, setLeads] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [calls, setCalls] = useState([]);
  const [metrics, setMetrics] = useState({
    total_calls: 0,
    inbound_calls: 0,
    outbound_calls: 0,
    total_bookings: 0,
    avg_latency_ms: 0,
  });

  const [selectedCallId, setSelectedCallId] = useState(null);
  const [selectedCall, setSelectedCall] = useState(null);
  const [liveState, setLiveState] = useState("listening");
  const [partialText, setPartialText] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [callChannel, setCallChannel] = useState("web");

  const loadAll = useCallback(async () => {
    try {
      const [st, pl, ld, bk, cl] = await Promise.all([
        api.getStatus(),
        api.getPlans(),
        api.getLeads(),
        api.getBookings(),
        api.getCalls(),
      ]);
      setStatus(st);
      setPlans(pl.plans || []);
      setLeads(ld.leads || []);
      setBookings(bk.bookings || []);
      setCalls(cl.calls || []);
      setMetrics(cl.metrics || st.metrics || {});
      if (!selectedCallId && cl.calls?.length > 0) {
        setSelectedCallId(cl.calls[0].id);
      }
    } catch {
      // Backend might still be booting
    }
  }, [selectedCallId]);

  const loadCallDetail = useCallback(async (callId) => {
    if (!callId) return;
    try {
      const detail = await api.getCallDetail(callId);
      setSelectedCall(detail);
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (selectedCallId) {
      loadCallDetail(selectedCallId);
      setPartialText("");
    }
  }, [selectedCallId, loadCallDetail]);

  useEffect(() => {
    const cleanup = createDashboardSocket(
      (evt) => {
        const { type, payload } = evt || {};
        if (type === "snapshot") {
          setMetrics(payload.metrics || {});
          setCalls(payload.calls || []);
          setLeads(payload.leads || []);
          setBookings(payload.bookings || []);
        } else if (type === "call_started") {
          const cid = payload.call_id || payload.id;
          setSelectedCallId(cid);
          setLiveState("listening");
          loadAll();
          loadCallDetail(cid);
        } else if (type === "call_state") {
          if (payload.call_id === selectedCallId) {
            setLiveState(payload.state);
            setSelectedCall((prev) =>
              prev
                ? {
                    ...prev,
                    detected_language: payload.detected_language || prev.detected_language,
                    barge_in_count: payload.barge_in_count ?? prev.barge_in_count,
                    avg_latency_ms: payload.avg_latency_ms ?? prev.avg_latency_ms,
                  }
                : prev
            );
          }
        } else if (type === "partial_transcript") {
          if (payload.call_id === selectedCallId) {
            setPartialText(payload.text || "");
          }
        } else if (type === "message") {
          if (payload.call_id === selectedCallId) {
            setSelectedCall((prev) =>
              prev ? { ...prev, messages: [...(prev.messages || []), payload] } : prev
            );
          }
        } else if (type === "tool_event") {
          if (payload.call_id === selectedCallId) {
            setSelectedCall((prev) =>
              prev ? { ...prev, tool_events: [...(prev.tool_events || []), payload] } : prev
            );
          }
        } else if (type === "booking_created") {
          setBookings((prev) => [payload, ...prev.filter((b) => b.id !== payload.id)]);
          loadAll();
        } else if (type === "lead_updated") {
          setLeads((prev) => [payload, ...prev.filter((l) => l.id !== payload.id)]);
        } else if (type === "call_ended" || type === "call_status") {
          loadAll();
          if ((payload.id || payload.call_id) === selectedCallId) {
            loadCallDetail(selectedCallId);
          }
        }
      },
      (connected) => setWsConnected(connected)
    );
    return cleanup;
  }, [selectedCallId, loadAll, loadCallDetail]);

  return (
    <div className="min-h-screen text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-lg shadow-emerald-500/20">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">Dumbbell Desk</h1>
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {status?.gym_name || "Rocket Fitness"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Twilio Media Streams × Sarvam AI (Saaras v4 · Sarvam 105B · Bulbul v4)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                status?.sarvam_configured
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status?.sarvam_configured ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              Sarvam {status?.sarvam_configured ? "Ready" : "Key Needed"}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                status?.twilio_configured
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status?.twilio_configured ? "bg-sky-400" : "bg-amber-400"
                }`}
              />
              Twilio {status?.twilio_configured ? "Connected" : "Config Needed"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Credit Saver ({Math.round((status?.credit_saver?.max_call_duration_seconds || 120) / 60)}m cap ·{" "}
              {status?.usage?.twilio_calls_placed || 0} Twilio calls)
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300">
              <Radio className={`h-3.5 w-3.5 ${wsConnected ? "text-emerald-400" : "text-slate-500"}`} />
              {wsConnected ? "Live" : "Reconnecting"}
            </span>
            <button
              onClick={() => setSimOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition shadow-md shadow-amber-500/15"
            >
              <Sparkles className="h-3.5 w-3.5" /> Voice Simulator
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Total AI Calls</p>
              <p className="text-2xl font-bold text-white mt-0.5">{metrics.total_calls || 0}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <PhoneCall className="h-5 w-5" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Inbound / Outbound</p>
              <p className="text-2xl font-bold text-white mt-0.5">
                {metrics.inbound_calls || 0}{" "}
                <span className="text-slate-500 text-base">/</span> {metrics.outbound_calls || 0}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center gap-0.5">
              <PhoneIncoming className="h-4 w-4" />
              <PhoneOutgoing className="h-4 w-4 text-amber-400" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Free Trials Booked</p>
              <p className="text-2xl font-bold text-emerald-400 mt-0.5">{metrics.total_bookings || 0}</p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400">Avg Turn Latency</p>
              <p className="text-2xl font-bold text-white mt-0.5">
                {metrics.avg_latency_ms ? `${metrics.avg_latency_ms}ms` : "—"}
              </p>
            </div>
            <div className="h-10 w-10 rounded-xl bg-violet-500/10 text-violet-400 flex items-center justify-center">
              <Timer className="h-5 w-5" />
            </div>
          </div>
        </section>

        {/* Launcher + Live Monitor */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 space-y-3">
            {/* Channel Toggle: Sarvam Web Voice (0 Twilio credits) vs Twilio Live Phone */}
            <div className="grid grid-cols-2 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => setCallChannel("web")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  callChannel === "web"
                    ? "bg-emerald-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Web Voice (0 Twilio)
              </button>
              <button
                type="button"
                onClick={() => setCallChannel("twilio")}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  callChannel === "twilio"
                    ? "bg-sky-500 text-slate-950 shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Twilio Phone {status?.twilio_configured ? "●" : "(Later)"}
              </button>
            </div>

            {callChannel === "web" ? (
              <WebPhoneCard
                sarvamReady={Boolean(status?.sarvam_configured)}
                voices={status?.voices || []}
                activeVoice={
                  status?.models
                    ? { model: status.models.tts, speaker: status.models.speaker }
                    : null
                }
                onVoiceChanged={(v) =>
                  setStatus((prev) =>
                    prev ? { ...prev, models: { ...prev.models, tts: v.model, speaker: v.speaker } } : prev
                  )
                }
                onCallStarted={(cid) => {
                  setSelectedCallId(cid);
                  loadAll();
                }}
                onTurnDone={(cid) => {
                  loadCallDetail(cid);
                  loadAll();
                }}
              />
            ) : (
              <OutboundLauncher
                status={status}
                onCallLaunched={(cid) => {
                  setSelectedCallId(cid);
                  loadAll();
                }}
              />
            )}
          </div>
          <div className="lg:col-span-8">
            <LiveCallPanel
              calls={calls}
              selectedCall={selectedCall}
              selectedCallId={selectedCallId}
              onSelectCall={(cid) => setSelectedCallId(cid)}
              liveState={liveState}
              partialText={partialText}
            />
          </div>
        </section>

        {/* CRM: Leads + Booked Trials */}
        <LeadsAndBookings
          leads={leads}
          bookings={bookings}
          onRefresh={loadAll}
          onCallLaunched={(cid) => setSelectedCallId(cid)}
        />

        {/* Plans Catalog */}
        <PlansCatalog plans={plans} />
      </main>

      <SimulatorModal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        onCallCreated={(cid) => {
          setSelectedCallId(cid);
          loadAll();
        }}
      />
    </div>
  );
}
