import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Globe2,
  Mic,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import { createWavRecorder } from "../wavRecorder";

const GOAL_OPTIONS = [
  { value: "weight_loss", label: "Weight Loss & Fat Burn" },
  { value: "muscle_gain", label: "Muscle Gain & Strength" },
  { value: "beginners", label: "New Year Beginner Start" },
  { value: "couples", label: "Couple / Friend Duo Pass" },
  { value: "budget", label: "Budget / Student Off-Peak" },
  { value: "general_fitness", label: "General Fitness & Classes" },
];

const QUICK_PHRASES = [
  "What plans do you have for weight loss?",
  "Hindi mein plans aur student discount batao",
  "Book my free trial for tomorrow at 7 AM",
];

export default function WebPhoneCard({
  sarvamReady,
  voices = [],
  languages = [],
  activeVoice,
  agentName = "Ishita",
  selectedPlan = null,
  selectedBillingCycle = "quarterly",
  onClearPlan,
  onVoiceChanged,
  onCallStarted,
  onTurnDone,
}) {
  const [direction, setDirection] = useState("inbound");
  const [language, setLanguage] = useState("en-IN");
  const [callerName, setCallerName] = useState("Tarun");
  const [fitnessGoal, setFitnessGoal] = useState("weight_loss");
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [mockMode, setMockMode] = useState(false);
  const [showOptions, setShowOptions] = useState(false);

  const [callId, setCallId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const recorderRef = useRef(null);
  const audioElRef = useRef(null);

  // Sync live plan selection into an active call session immediately
  useEffect(() => {
    if (!callId) return;
    api
      .updateSimulatorContext(callId, {
        selected_plan_id: selectedPlan?.id || "",
        selected_billing_cycle: selectedBillingCycle || "quarterly",
      })
      .catch(() => {});
  }, [callId, selectedPlan?.id, selectedBillingCycle]);

  const selectedKey = activeVoice
    ? `${activeVoice.model}|${activeVoice.speaker}`
    : "bulbul:v4-flash|ishita_enhi_customer_expressive";

  const stopPlayback = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
  };

  const playAudio = (audio) => {
    if (!audioEnabled || !audio?.audio_base64) return;
    stopPlayback();
    try {
      const el = new Audio(`data:${audio.mime_type || "audio/mpeg"};base64,${audio.audio_base64}`);
      audioElRef.current = el;
      el.play().catch(() => {});
    } catch {
      // Ignore browser autoplay block
    }
  };

  const handleLanguageSelect = async (langCode) => {
    setLanguage(langCode);
    const langMeta = languages.find((l) => l.code === langCode);
    if (langMeta?.default_speaker) {
      try {
        const res = await api.selectVoice({ model: "bulbul:v4-flash", speaker: langMeta.default_speaker });
        onVoiceChanged?.({
          model: "bulbul:v4-flash",
          speaker: langMeta.default_speaker,
          agent_name: res.agent_name,
          agent_gender: res.agent_gender,
        });
      } catch {
        // Non-blocking
      }
    }
  };

  const handleVoiceChange = async (value) => {
    const [model, speaker] = value.split("|");
    try {
      const res = await api.selectVoice({ model, speaker });
      onVoiceChanged?.({
        model,
        speaker,
        agent_name: res.agent_name,
        agent_gender: res.agent_gender,
      });
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handlePreviewVoice = async () => {
    if (!sarvamReady || previewing) return;
    const [model, speaker] = selectedKey.split("|");
    setPreviewing(true);
    setErrorMsg("");
    try {
      const res = await api.previewVoice({ model, speaker, language_code: language });
      if (res.audio) playAudio(res.audio);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setPreviewing(false);
    }
  };

  const handleStartCall = async () => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg(`Connecting to ${agentName}...`);
    try {
      const useMock = mockMode || !sarvamReady;
      const res = await api.startSimulator({
        direction,
        caller_name: callerName.trim() || "Guest",
        fitness_goal: fitnessGoal,
        preferred_language: language,
        selected_plan_id: selectedPlan?.id || "",
        selected_billing_cycle: selectedBillingCycle || "quarterly",
        include_audio: !useMock && audioEnabled,
        mock_mode: useMock,
      });
      setCallId(res.call_id);
      onCallStarted?.(res.call_id);
      setStatusMsg(useMock ? "Offline mock active" : "Tap the orb to speak");
      if (!useMock && res.audio) playAudio(res.audio);
    } catch (err) {
      setErrorMsg(err.message);
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  };

  const handleEndCall = () => {
    stopPlayback();
    if (recorderRef.current && recording) {
      recorderRef.current.stop().catch(() => {});
      recorderRef.current = null;
      setRecording(false);
    }
    setCallId(null);
    setStatusMsg("");
    setErrorMsg("");
  };

  const handleToggleSpeak = async () => {
    if (!callId || busy) return;
    if (recording) {
      setRecording(false);
      setBusy(true);
      setStatusMsg(`Listening complete · ${agentName} is replying...`);
      try {
        const wavBlob = await recorderRef.current.stop();
        recorderRef.current = null;
        const res = await api.sendSimulatorVoice(callId, wavBlob, "auto", audioEnabled);
        setStatusMsg(`${res.detected_language} · ${res.latency_ms}ms`);
        onTurnDone?.(callId);
        if (res.audio) playAudio(res.audio);
      } catch (err) {
        setErrorMsg(err.message);
        setStatusMsg("");
      } finally {
        setBusy(false);
      }
    } else {
      if (mockMode || !sarvamReady) {
        setErrorMsg("Disable Offline Mock to send live microphone audio to Sarvam AI.");
        return;
      }
      stopPlayback();
      setErrorMsg("");
      try {
        recorderRef.current = await createWavRecorder();
        setRecording(true);
        setStatusMsg("Listening... tap again to send");
      } catch (err) {
        setErrorMsg(`Microphone error: ${err.message}`);
      }
    }
  };

  const handleSendText = async (override) => {
    const msg = (override ?? textInput).trim();
    if (!msg || !callId || busy || recording) return;
    setTextInput("");
    setBusy(true);
    setErrorMsg("");
    setStatusMsg(`${agentName} is checking plans...`);
    try {
      const useMock = mockMode || !sarvamReady;
      const res = await api.sendSimulatorMessage(callId, {
        text: msg,
        language_code: language,
        include_audio: !useMock && audioEnabled,
        mock_mode: useMock,
      });
      setStatusMsg(`Replied in ${res.latency_ms}ms`);
      onTurnDone?.(callId);
      if (!useMock && res.audio) playAudio(res.audio);
    } catch (err) {
      setErrorMsg(err.message);
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  };

  const activeLangObj = languages.find((l) => l.code === language);

  return (
    <div className="lg:h-full lg:overflow-y-auto rounded-2xl border border-stone-200/90 bg-white p-4 sm:p-6 shadow-sm flex flex-col justify-between gap-4 sm:gap-5">
      <div className="space-y-5">
        {/* Header Row */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900 tracking-tight">Voice Studio</h2>
            <p className="text-sm text-stone-500">Saaras v4 · Sarvam 105B · Bulbul v4</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setAudioEnabled((v) => !v);
              if (audioEnabled) stopPlayback();
            }}
            title={audioEnabled ? "Mute audio" : "Unmute audio"}
            className={`rounded-xl p-2.5 border transition ${
              audioEnabled
                ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                : "border-stone-200 bg-stone-100 text-stone-400"
            }`}
          >
            {audioEnabled ? <Volume2 className="h-4.5 w-4.5" /> : <VolumeX className="h-4.5 w-4.5" />}
          </button>
        </div>

        {/* Selected Plan Context Pill (Riya remembers this!) */}
        {selectedPlan && (
          <div className="animate-msg-pop flex items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/90 px-3.5 py-2 text-xs text-orange-900">
            <span className="inline-flex items-center gap-1.5 font-semibold truncate">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-500" />
              {agentName} remembers: <strong className="text-orange-700">{selectedPlan.name}</strong> ({selectedBillingCycle})
            </span>
            <button
              type="button"
              onClick={onClearPlan}
              title="Clear selected plan"
              className="rounded-md p-0.5 text-orange-500 hover:bg-orange-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!callId ? (
          <div className="space-y-4">
            {/* Inbound / Outbound Segmented Control */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-stone-100 p-1 border border-stone-200/80">
              <button
                type="button"
                onClick={() => setDirection("inbound")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                  direction === "inbound"
                    ? "bg-white text-stone-900 shadow-sm"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <PhoneIncoming className="h-4 w-4 text-emerald-600" />
                Inbound Inquiry
              </button>
              <button
                type="button"
                onClick={() => setDirection("outbound")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold transition ${
                  direction === "outbound"
                    ? "bg-white text-stone-900 shadow-sm"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <PhoneOutgoing className="h-4 w-4 text-orange-500" />
                Outbound Offer
              </button>
            </div>

            {/* 10 Indian Languages + English Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-stone-800 flex items-center gap-1.5">
                  <Globe2 className="h-4 w-4 text-orange-500" />
                  Language
                </label>
                <span className="text-xs text-stone-400 font-medium">10 Indian + EN</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(languages.length > 0
                  ? languages
                  : [{ code: "en-IN", name: "English", native: "English" }]
                ).map((lang) => {
                  const active = lang.code === language;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => handleLanguageSelect(lang.code)}
                      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition border ${
                        active
                          ? "border-orange-300 bg-orange-50 text-orange-700 font-semibold shadow-2xs"
                          : "border-stone-200 bg-stone-50/70 text-stone-600 hover:text-stone-900 hover:border-stone-300"
                      }`}
                      title={lang.name}
                    >
                      {lang.native}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Voice Persona + Test */}
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-stone-800">Voice Persona</label>
              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={selectedKey}
                  onChange={(e) => handleVoiceChange(e.target.value)}
                  className="flex-1 min-w-0 w-full truncate rounded-xl border border-stone-200 bg-stone-50/80 px-3 py-2.5 text-xs sm:text-sm text-stone-800 focus:border-orange-400 focus:bg-white focus:outline-none"
                >
                  {voices.map((v) => (
                    <option key={`${v.model}|${v.speaker}`} value={`${v.model}|${v.speaker}`}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handlePreviewVoice}
                  disabled={previewing || !sarvamReady}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-xs sm:text-sm font-semibold text-stone-700 hover:bg-stone-50 hover:border-stone-300 disabled:opacity-50 transition"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-600 fill-emerald-600" />
                  {previewing ? "..." : "Test"}
                </button>
              </div>
            </div>

            {/* Collapsible Caller Details */}
            <div className="border-t border-stone-100 pt-3">
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                className="flex w-full items-center justify-between text-sm text-stone-500 hover:text-stone-800 transition"
              >
                <span>Caller details ({callerName || "Guest"} · {fitnessGoal.replace("_", " ")})</span>
                {showOptions ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showOptions && (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      value={callerName}
                      onChange={(e) => setCallerName(e.target.value)}
                      placeholder="Caller name"
                      className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-orange-400 focus:bg-white focus:outline-none"
                    />
                    <select
                      value={fitnessGoal}
                      onChange={(e) => setFitnessGoal(e.target.value)}
                      className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 focus:border-orange-400 focus:bg-white focus:outline-none"
                    >
                      {GOAL_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-stone-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mockMode}
                      onChange={(e) => setMockMode(e.target.checked)}
                      className="rounded border-stone-300"
                    />
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>0-Credit Offline Mock Mode</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Studio Active Call Orb */}
            <div className="rounded-2xl border border-stone-200 bg-stone-50/90 p-5 text-center space-y-4">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2 text-emerald-700 font-semibold">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  {direction === "inbound" ? "Inbound" : "Outbound"} · {activeLangObj?.native || language}
                </span>
                <button
                  type="button"
                  onClick={handleEndCall}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-100 transition"
                >
                  <PhoneOff className="h-3.5 w-3.5" /> End Call
                </button>
              </div>

              <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
                {recording && (
                  <span className="absolute inset-0 rounded-full bg-rose-400/25 animate-ping" />
                )}
                {busy && !recording && (
                  <span className="absolute inset-1 rounded-full border-2 border-orange-400/60 animate-pulse" />
                )}
                <button
                  type="button"
                  onClick={handleToggleSpeak}
                  disabled={busy}
                  className={`relative z-10 flex h-28 w-28 flex-col items-center justify-center rounded-full border-2 font-bold transition-all duration-200 shadow-md ${
                    recording
                      ? "border-rose-500 bg-rose-500 text-white shadow-rose-500/30 scale-105"
                      : "border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600 shadow-emerald-500/25"
                  } disabled:opacity-50`}
                >
                  {recording ? <Square className="h-7 w-7 mb-1" /> : <Mic className="h-7 w-7 mb-1" />}
                  <span className="text-xs tracking-wider">{recording ? "STOP" : "SPEAK"}</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 min-h-[22px]">
                {(recording || busy) && (
                  <span className="inline-flex items-end gap-0.5 h-4" aria-hidden="true">
                    <span className={`w-1 h-full rounded-full voice-bar ${recording ? "bg-rose-500" : "bg-orange-500"}`} style={{ animationDelay: "0ms" }} />
                    <span className={`w-1 h-full rounded-full voice-bar ${recording ? "bg-rose-500" : "bg-orange-500"}`} style={{ animationDelay: "150ms" }} />
                    <span className={`w-1 h-full rounded-full voice-bar ${recording ? "bg-rose-500" : "bg-orange-500"}`} style={{ animationDelay: "300ms" }} />
                    <span className={`w-1 h-full rounded-full voice-bar ${recording ? "bg-rose-500" : "bg-orange-500"}`} style={{ animationDelay: "450ms" }} />
                  </span>
                )}
                <p className="text-sm text-stone-600 font-medium">
                  {statusMsg || `Tap SPEAK to talk to ${agentName} in any Indian language`}
                </p>
              </div>
            </div>

            {/* Quick prompts — single scrollable row on phone, wrapped on desktop */}
            <div className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto pb-1 sm:pb-0">
              {QUICK_PHRASES.map((phrase, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={busy || recording}
                  onClick={() => handleSendText(phrase)}
                  className="shrink-0 rounded-full border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-600 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700 disabled:opacity-50 transition"
                >
                  {phrase}
                </button>
              ))}
            </div>

            {/* Text input bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendText();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={`Or type a message to ${agentName}...`}
                className="flex-1 min-w-0 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || recording || !textInput.trim()}
                className="rounded-xl bg-stone-900 px-3.5 py-2.5 text-white hover:bg-stone-800 disabled:opacity-50 transition"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}
      </div>

      {!callId && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={handleStartCall}
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-5 py-3.5 text-base font-bold text-white shadow-md shadow-orange-500/20 hover:from-orange-600 hover:to-amber-600 disabled:opacity-60 transition"
          >
            <PhoneCall className="h-5 w-5" />
            {busy
              ? "Connecting..."
              : `Start ${direction === "inbound" ? "Inbound" : "Outbound"} Call (${activeLangObj?.native || language})`}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
