import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarCheck2,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Radio,
  Settings2,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { api, createDashboardSocket } from "./api";
import BrandLogo from "./components/BrandLogo";
import OutboundLauncher from "./components/OutboundLauncher";
import WebPhoneCard from "./components/WebPhoneCard";
import LiveCallPanel from "./components/LiveCallPanel";
import LeadsAndBookings from "./components/LeadsAndBookings";
import PlansCatalog from "./components/PlansCatalog";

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

  const [activeTab, setActiveTab] = useState("desk");
  const [callChannel, setCallChannel] = useState("web");
  const [selectedCallId, setSelectedCallId] = useState(null);
  const [selectedCall, setSelectedCall] = useState(null);
  const [liveState, setLiveState] = useState("listening");
  const [partialText, setPartialText] = useState("");
  const [wsConnected, setWsConnected] = useState(false);
  const [showSystemMenu, setShowSystemMenu] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState(null);
  const [selectedBillingCycle, setSelectedBillingCycle] = useState("quarterly");
  const systemMenuRef = useRef(null);

  useEffect(() => {
    if (!showSystemMenu) return;
    const handleOutside = (e) => {
      if (systemMenuRef.current && !systemMenuRef.current.contains(e.target)) {
        setShowSystemMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === "Escape") setShowSystemMenu(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [showSystemMenu]);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) || null;
  const activeAgentName = status?.agent_name || "Ishita";

  const handleClearCallHistory = async () => {
    try {
      await api.clearCalls();
      setCalls([]);
      setSelectedCallId(null);
      setSelectedCall(null);
      setPartialText("");
      loadAll();
    } catch {
      // Ignore transient errors
    }
  };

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
        } else if (type === "calls_cleared") {
          setCalls([]);
          setSelectedCallId(null);
          setSelectedCall(null);
          setPartialText("");
          loadAll();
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
    <div className="min-h-screen text-stone-900">
      {/* Responsive Light Header (2-row on phones, single-row on md+) */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-2.5 md:py-0 md:h-[76px] flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 md:gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <BrandLogo className="h-11 w-11 md:h-14 md:w-14" />
            <div>
              <h1 className="text-base sm:text-xl font-extrabold tracking-tight text-stone-900 leading-none">
                Dumbbell Desk
              </h1>
              <p className="text-[11px] sm:text-xs text-stone-500 mt-0.5 sm:mt-1 font-medium">
                {status?.gym_name || "Rocket Fitness"} · {status?.gym_city || "Noida"}
              </p>
            </div>
          </div>

          {/* 2 Clean Tabs with Smooth Sliding Pill Indicator */}
          <nav className="order-3 md:order-2 relative grid grid-cols-2 w-full md:w-[310px] rounded-xl border border-stone-200/90 bg-stone-100/90 p-1">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-stone-900 shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                activeTab === "crm" ? "translate-x-full" : "translate-x-0"
              }`}
            />
            <button
              onClick={() => setActiveTab("desk")}
              className={`relative z-10 flex items-center justify-center gap-2 rounded-lg py-2 md:py-1.5 text-sm font-semibold transition-colors duration-200 ${
                activeTab === "desk" ? "text-white" : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <PhoneCall className="h-4 w-4" />
              Live Desk
            </button>
            <button
              onClick={() => setActiveTab("crm")}
              className={`relative z-10 flex items-center justify-center gap-2 rounded-lg py-2 md:py-1.5 text-sm font-semibold transition-colors duration-200 ${
                activeTab === "crm" ? "text-white" : "text-stone-600 hover:text-stone-900"
              }`}
            >
              <Users className="h-4 w-4" />
              Leads &amp; Trials
              {bookings.length > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-xs font-bold transition-colors ${
                    activeTab === "crm"
                      ? "bg-orange-500 text-white"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {bookings.length}
                </span>
              )}
            </button>
          </nav>

          {/* System Status Trigger */}
          <div className="order-2 md:order-3 relative" ref={systemMenuRef}>
            <button
              onClick={() => setShowSystemMenu((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-stone-700 hover:border-stone-300 shadow-xs transition"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  status?.sarvam_configured && wsConnected ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="hidden sm:inline">
                {status?.sarvam_configured ? "Sarvam Live" : "Setup"}
              </span>
              <Settings2 className="h-4 w-4 text-stone-400" />
            </button>

            {showSystemMenu && (
              <div className="animate-panel-swap absolute right-0 mt-2 w-[calc(100vw-2rem)] max-w-80 rounded-2xl border border-stone-200 bg-white p-4 shadow-xl shadow-stone-900/10 space-y-3.5 z-40">
                <div className="text-sm font-bold text-stone-900 border-b border-stone-100 pb-2.5">
                  System &amp; Credit Guard
                </div>
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-stone-500 whitespace-nowrap">Sarvam Voice Stack</span>
                    <span className={`whitespace-nowrap font-semibold ${status?.sarvam_configured ? "text-emerald-600" : "text-amber-600"}`}>
                      {status?.sarvam_configured ? "Connected" : "Key Needed"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-stone-500 whitespace-nowrap">Twilio PSTN</span>
                    <span className={`whitespace-nowrap ${status?.twilio_configured ? "text-emerald-600 font-semibold" : "text-stone-600 font-medium"}`}>
                      {status?.twilio_configured ? "Connected" : "Standby (0 used)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-stone-500 whitespace-nowrap">Languages</span>
                    <span className="whitespace-nowrap text-orange-600 font-semibold">10 Indian + EN</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-stone-500 whitespace-nowrap">Live Socket</span>
                    <span className="whitespace-nowrap inline-flex items-center gap-1.5 font-semibold text-stone-700">
                      <Radio className={`h-3.5 w-3.5 ${wsConnected ? "text-emerald-500" : "text-stone-400"}`} />
                      {wsConnected ? "Connected" : "Reconnecting"}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 flex items-center gap-2 font-semibold whitespace-nowrap">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    {Math.round((status?.credit_saver?.max_call_duration_seconds || 120) / 60)}m cap ·{" "}
                    {status?.usage?.twilio_calls_placed || 0} Twilio calls used
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content — Full Width, Mobile Friendly */}
      <main className="mx-auto max-w-[1440px] px-3.5 sm:px-8 py-4 sm:py-5 space-y-5 sm:space-y-6">
        {activeTab === "desk" && (
          <div key="desk-view" className="animate-view-enter space-y-5 sm:space-y-6">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 lg:h-[600px]">
              <div className="lg:col-span-5 flex flex-col gap-3 min-h-0 h-full">
                {/* Sliding Channel Switch */}
                <div className="relative shrink-0 grid grid-cols-2 rounded-xl border border-stone-200 bg-stone-100/90 p-1">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg bg-white shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      callChannel === "twilio" ? "translate-x-full" : "translate-x-0"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setCallChannel("web")}
                    className={`relative z-10 rounded-lg py-2 text-sm font-semibold transition-colors duration-200 ${
                      callChannel === "web" ? "text-stone-900" : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    Web Voice
                  </button>
                  <button
                    type="button"
                    onClick={() => setCallChannel("twilio")}
                    className={`relative z-10 rounded-lg py-2 text-sm font-semibold transition-colors duration-200 ${
                      callChannel === "twilio" ? "text-stone-900" : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    Twilio Phone
                  </button>
                </div>

                <div key={callChannel} className="flex-1 min-h-0 animate-panel-swap">
                  {callChannel === "web" ? (
                    <WebPhoneCard
                      sarvamReady={Boolean(status?.sarvam_configured)}
                      voices={status?.voices || []}
                      languages={status?.languages || []}
                      activeVoice={
                        status?.models
                          ? { model: status.models.tts, speaker: status.models.speaker }
                          : null
                      }
                      selectedPlan={selectedPlan}
                      selectedBillingCycle={selectedBillingCycle}
                      agentName={activeAgentName}
                      onClearPlan={() => setSelectedPlanId(null)}
                      onVoiceChanged={(v) =>
                        setStatus((prev) =>
                          prev
                            ? {
                                ...prev,
                                agent_name: v.agent_name || prev.agent_name,
                                agent_gender: v.agent_gender || prev.agent_gender,
                                models: { ...prev.models, tts: v.model, speaker: v.speaker },
                              }
                            : prev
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
                      selectedPlan={selectedPlan}
                      selectedBillingCycle={selectedBillingCycle}
                      onClearPlan={() => setSelectedPlanId(null)}
                      onCallLaunched={(cid) => {
                        setSelectedCallId(cid);
                        loadAll();
                      }}
                    />
                  )}
                </div>
              </div>

              <div className="lg:col-span-7 min-h-0 h-full">
                <LiveCallPanel
                  calls={calls}
                  selectedCall={selectedCall}
                  selectedCallId={selectedCallId}
                  onSelectCall={(cid) => setSelectedCallId(cid)}
                  onClearHistory={handleClearCallHistory}
                  agentName={activeAgentName}
                  liveState={liveState}
                  partialText={partialText}
                />
              </div>
            </section>

            {/* Membership Plans right on the Homepage */}
            <PlansCatalog
              plans={plans}
              agentName={activeAgentName}
              selectedPlanId={selectedPlanId}
              onSelectPlan={(planId) => setSelectedPlanId(planId)}
              billingCycle={selectedBillingCycle}
              onBillingCycleChange={(c) => setSelectedBillingCycle(c)}
            />
          </div>
        )}

        {activeTab === "crm" && (
          <div key="crm-view" className="animate-view-enter space-y-5">
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-stone-500">Total AI Calls</p>
                  <p className="text-3xl font-extrabold text-stone-900 mt-1">{metrics.total_calls || 0}</p>
                </div>
                <div className="h-11 w-11 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                  <PhoneCall className="h-5 w-5" />
                </div>
              </div>
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-stone-500">Inbound / Outbound</p>
                  <p className="text-3xl font-extrabold text-stone-900 mt-1">
                    {metrics.inbound_calls || 0}{" "}
                    <span className="text-stone-300 text-xl">/</span> {metrics.outbound_calls || 0}
                  </p>
                </div>
                <div className="h-11 w-11 rounded-xl bg-stone-100 flex items-center justify-center gap-1">
                  <PhoneIncoming className="h-4 w-4 text-emerald-600" />
                  <PhoneOutgoing className="h-4 w-4 text-orange-500" />
                </div>
              </div>
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-stone-500">Free Trials Booked</p>
                  <p className="text-3xl font-extrabold text-emerald-600 mt-1">{metrics.total_bookings || 0}</p>
                </div>
                <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CalendarCheck2 className="h-5 w-5" />
                </div>
              </div>
              <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-stone-500">Avg Latency</p>
                  <p className="text-3xl font-extrabold text-stone-900 mt-1">
                    {metrics.avg_latency_ms ? `${metrics.avg_latency_ms}ms` : "—"}
                  </p>
                </div>
                <div className="h-11 w-11 rounded-xl bg-stone-100 text-stone-500 flex items-center justify-center">
                  <Timer className="h-5 w-5" />
                </div>
              </div>
            </section>

            <LeadsAndBookings
              leads={leads}
              bookings={bookings}
              onRefresh={loadAll}
              onCallLaunched={(cid) => {
                setSelectedCallId(cid);
                setActiveTab("desk");
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
}
