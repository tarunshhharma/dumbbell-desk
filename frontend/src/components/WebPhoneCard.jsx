import React, { useRef, useState } from "react";
import {
  Mic,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  PhoneOutgoing,
  Play,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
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
  "Hindi mein batao, student discount milega?",
  "Book my free trial for tomorrow at 7 AM",
];

export default function WebPhoneCard({ sarvamReady, voices = [], activeVoice, onVoiceChanged, onCallStarted, onTurnDone }) {
  const [direction, setDirection] = useState("inbound");
  const [callerName, setCallerName] = useState("Tarun");
  const [fitnessGoal, setFitnessGoal] = useState("weight_loss");
  const [language, setLanguage] = useState("en-IN");
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [mockMode, setMockMode] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const selectedKey = activeVoice
    ? `${activeVoice.model}|${activeVoice.speaker}`
    : "bulbul:v4-flash|ishita_enhi_customer_expressive";

  const handleVoiceChange = async (value) => {
    const [model, speaker] = value.split("|");
    try {
      await api.selectVoice({ model, speaker });
      onVoiceChanged?.({ model, speaker });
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

  const [callId, setCallId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const recorderRef = useRef(null);
  const audioElRef = useRef(null);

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
      // Ignore autoplay errors
    }
  };

  const handleStartCall = async () => {
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("Connecting to Riya...");
    try {
      const useMock = mockMode || !sarvamReady;
      const res = await api.startSimulator({
        direction,
        caller_name: callerName.trim() || "Guest",
        fitness_goal: fitnessGoal,
        preferred_language: language,
        include_audio: !useMock && audioEnabled,
        mock_mode: useMock,
      });
      setCallId(res.call_id);
      onCallStarted?.(res.call_id);
      setStatusMsg(useMock ? "Connected (0-Credit Mock)" : "Connected · Live Sarvam Voice");
      if (!useMock && res.audio) {
        playAudio(res.audio);
      }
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
      setStatusMsg("Saaras v4 transcribing & Sarvam 105B thinking...");
      try {
        const wavBlob = await recorderRef.current.stop();
        recorderRef.current = null;
        const res = await api.sendSimulatorVoice(callId, wavBlob, "auto", audioEnabled);
        setStatusMsg(`Heard (${res.detected_language}) · Replied in ${res.latency_ms}ms`);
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
        setErrorMsg("Uncheck '0-Credit Mock' and ensure SARVAM_API_KEY is set to use live microphone.");
        return;
      }
      stopPlayback(); // Barge-in on browser audio immediately!
      setErrorMsg("");
      try {
        recorderRef.current = await createWavRecorder();
        setRecording(true);
        setStatusMsg("Listening via microphone... click Stop when finished");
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
    setStatusMsg("Sarvam 105B checking gym plans & tools...");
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

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Mic className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Live Web Voice Call</h2>
            <p className="text-xs text-slate-400">
              Full Sarvam stack (Saaras + 105B + Bulbul) · <span className="text-emerald-400 font-medium">0 Twilio credits</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setAudioEnabled((v) => !v);
            if (audioEnabled) stopPlayback();
          }}
          title={audioEnabled ? "Mute Riya voice" : "Unmute Riya voice"}
          className={`rounded-xl p-2 border transition ${
            audioEnabled
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-slate-700 bg-slate-950 text-slate-500"
          }`}
        >
          {audioEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
        </button>
      </div>

      {!callId ? (
        <div className="space-y-3">
          {/* Mode selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setDirection("inbound")}
              className={`rounded-xl border p-3 text-left transition ${
                direction === "inbound"
                  ? "border-sky-500 bg-sky-500/15 text-white"
                  : "border-slate-800 bg-slate-950/80 text-slate-400 hover:text-slate-200"
              }`}
            >
              <PhoneIncoming className="h-4 w-4 text-sky-400 mb-1" />
              <div className="text-xs font-semibold">Inbound Inquiry</div>
              <div className="text-[10px] text-slate-400">You call Rocket Fitness</div>
            </button>
            <button
              type="button"
              onClick={() => setDirection("outbound")}
              className={`rounded-xl border p-3 text-left transition ${
                direction === "outbound"
                  ? "border-amber-500 bg-amber-500/15 text-white"
                  : "border-slate-800 bg-slate-950/80 text-slate-400 hover:text-slate-200"
              }`}
            >
              <PhoneOutgoing className="h-4 w-4 text-amber-400 mb-1" />
              <div className="text-xs font-semibold">Outbound Offer</div>
              <div className="text-[10px] text-slate-400">Riya pitches FIT2027</div>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Your Name</label>
              <input
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">Opening Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="en-IN">English / Hinglish</option>
                <option value="hi-IN">Hindi</option>
                <option value="ta-IN">Tamil</option>
                <option value="te-IN">Telugu</option>
                <option value="kn-IN">Kannada</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Voice Persona (Audition & switch live)
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedKey}
                onChange={(e) => handleVoiceChange(e.target.value)}
                className="flex-1 rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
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
                className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {previewing ? "..." : "Test"}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">Fitness Goal</label>
            <select
              value={fitnessGoal}
              onChange={(e) => setFitnessGoal(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {GOAL_OPTIONS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={mockMode}
              onChange={(e) => setMockMode(e.target.checked)}
              className="rounded border-slate-600"
            />
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>0-Credit Offline Mock (leave unchecked to use your live Sarvam credits)</span>
          </label>

          <button
            type="button"
            onClick={handleStartCall}
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 transition"
          >
            <PhoneCall className="h-4 w-4" />
            {busy ? "Dialing Riya..." : `Start Live ${direction === "inbound" ? "Inbound" : "Outbound"} Call`}
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Active Call Controls */}
          <div className="rounded-xl border border-emerald-500/30 bg-slate-950/90 p-4 text-center space-y-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                {direction === "inbound" ? "Inbound Call Active" : "Outbound Offer Call Active"}
              </span>
              <button
                type="button"
                onClick={handleEndCall}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <PhoneOff className="h-3 w-3" /> End Call
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleSpeak}
              disabled={busy}
              className={`mx-auto flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 font-semibold transition shadow-xl ${
                recording
                  ? "border-rose-400 bg-rose-500 text-white animate-pulse shadow-rose-500/30"
                  : "border-emerald-400/70 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              } disabled:opacity-50`}
            >
              {recording ? <Square className="h-6 w-6 mb-0.5" /> : <Mic className="h-6 w-6 mb-0.5" />}
              <span className="text-[10px]">{recording ? "Stop" : "Speak"}</span>
            </button>

            <p className="text-xs text-slate-300 min-h-[16px]">
              {statusMsg || "Tap Speak to talk to Riya (Hindi, English, Hinglish, Tamil, Telugu...)"}
            </p>
          </div>

          {/* Quick phrases */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PHRASES.map((phrase, idx) => (
              <button
                key={idx}
                type="button"
                disabled={busy || recording}
                onClick={() => handleSendText(phrase)}
                className="rounded-full border border-slate-700/80 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-50"
              >
                “{phrase}”
              </button>
            ))}
          </div>

          {/* Optional text input */}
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
              placeholder="Or type a message to Riya..."
              className="flex-1 rounded-xl border border-slate-700/80 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || recording || !textInput.trim()}
              className="rounded-xl bg-emerald-500 p-2 text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
