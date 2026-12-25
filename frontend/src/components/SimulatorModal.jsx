import React, { useRef, useState } from "react";
import {
  Bot,
  Mic,
  PhoneIncoming,
  PhoneOutgoing,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { api } from "../api";

const QUICK_PROMPTS = [
  "Hi, what gym membership plans do you have for weight loss?",
  "Bhai mujhe budget friendly plan chahiye, student discount milega kya?",
  "Tell me the quarterly price for Pro All-Access with the New Year offer.",
  "Sounds awesome! Book my free trial for tomorrow at 7 AM under Tarun.",
];

export default function SimulatorModal({ open, onClose, onCallCreated }) {
  const [direction, setDirection] = useState("inbound");
  const [callerName, setCallerName] = useState("Tarun");
  const [fitnessGoal, setFitnessGoal] = useState("weight_loss");
  const [language, setLanguage] = useState("en-IN");
  const [mockMode, setMockMode] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(false);

  const [callId, setCallId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");

  const recorderRef = useRef(null);
  const chunksRef = useRef([]);

  if (!open) return null;

  const playBase64Audio = (audio) => {
    if (!audio?.audio_base64) return;
    try {
      const el = new Audio(`data:${audio.mime_type || "audio/mpeg"};base64,${audio.audio_base64}`);
      el.play().catch(() => {});
    } catch {
      // Ignore browser autoplay blocks
    }
  };

  const handleStart = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.startSimulator({
        direction,
        caller_name: callerName,
        fitness_goal: fitnessGoal,
        preferred_language: language,
        include_audio: !mockMode && includeAudio,
        mock_mode: mockMode,
      });
      setCallId(res.call_id);
      setMessages([{ role: "assistant", content: res.greeting }]);
      onCallCreated?.(res.call_id);
      if (!mockMode && includeAudio && res.audio) {
        playBase64Audio(res.audio);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text || !callId || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setLoading(true);
    setError("");
    try {
      const res = await api.sendSimulatorMessage(callId, {
        text,
        language_code: language,
        include_audio: !mockMode && includeAudio,
        mock_mode: mockMode,
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.reply, latency_ms: res.latency_ms },
      ]);
      if (!mockMode && includeAudio && res.audio) {
        playBase64Audio(res.audio);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const startMicRecording = async () => {
    if (mockMode) {
      setError("Switch off 0-Credit Mock Mode (click Reset) to send real mic audio to Sarvam Saaras v4.");
      return;
    }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 200) return;
        setLoading(true);
        try {
          const res = await api.sendSimulatorVoice(callId, blob, "auto", includeAudio);
          setMessages((prev) => [
            ...prev,
            { role: "user", content: res.transcript, lang: res.detected_language },
            { role: "assistant", content: res.reply, latency_ms: res.latency_ms },
          ]);
          if (includeAudio && res.audio) {
            playBase64Audio(res.audio);
          }
        } catch (err) {
          setError(err.message);
        } finally {
          setLoading(false);
        }
      };
      recorder.start();
      setRecording(true);
    } catch (err) {
      setError(`Microphone access denied: ${err.message}`);
    }
  };

  const stopMicRecording = () => {
    if (recorderRef.current && recording) {
      recorderRef.current.stop();
      setRecording(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Voice Simulator & Browser Mic Call</h3>
              <p className="text-xs text-slate-400">
                0 Twilio minutes used · Toggle 0-Credit Mock Mode or live Sarvam Saaras + 105B + Bulbul
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Setup or Chat */}
        {!callId ? (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setDirection("inbound")}
                className={`rounded-xl border p-3.5 text-left transition ${
                  direction === "inbound"
                    ? "border-sky-500 bg-sky-500/15 text-white"
                    : "border-slate-800 bg-slate-950 text-slate-400"
                }`}
              >
                <PhoneIncoming className="h-4 w-4 text-sky-400 mb-1.5" />
                <div className="text-sm font-semibold">Inbound Customer Call</div>
                <div className="text-[11px] text-slate-400">You call Rocket Fitness asking about plans</div>
              </button>
              <button
                onClick={() => setDirection("outbound")}
                className={`rounded-xl border p-3.5 text-left transition ${
                  direction === "outbound"
                    ? "border-amber-500 bg-amber-500/15 text-white"
                    : "border-slate-800 bg-slate-950 text-slate-400"
                }`}
              >
                <PhoneOutgoing className="h-4 w-4 text-amber-400 mb-1.5" />
                <div className="text-sm font-semibold">Outbound Resolution Call</div>
                <div className="text-[11px] text-slate-400">Riya calls you with New Year offers</div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Caller Name</label>
                <input
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Fitness Goal</label>
                <select
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="weight_loss">Weight Loss</option>
                  <option value="muscle_gain">Muscle Gain</option>
                  <option value="beginners">Beginner Resolution</option>
                  <option value="couples">Couple Duo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  <option value="en-IN">English / Hinglish</option>
                  <option value="hi-IN">Hindi</option>
                  <option value="ta-IN">Tamil</option>
                  <option value="te-IN">Telugu</option>
                </select>
              </div>
            </div>

            {/* Credit-Saver Toggles */}
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-2.5">
              <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mockMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setMockMode(checked);
                    if (checked) setIncludeAudio(false);
                  }}
                  className="mt-0.5 rounded border-slate-600"
                />
                <span>
                  <strong className="text-emerald-300 inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> 0-Credit Dev Mock Mode (Recommended for testing)
                  </strong>
                  <span className="block text-slate-400 text-[11px]">
                    Tests real gym DB tools, bookings & UI with 0 Sarvam credits and 0 Twilio minutes. Uncheck for live Sarvam AI.
                  </span>
                </span>
              </label>

              <label
                className={`flex items-center gap-2.5 text-xs cursor-pointer ${
                  mockMode ? "text-slate-500" : "text-slate-200"
                }`}
              >
                <input
                  type="checkbox"
                  disabled={mockMode}
                  checked={!mockMode && includeAudio}
                  onChange={(e) => setIncludeAudio(e.target.checked)}
                  className="rounded border-slate-600"
                />
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                Enable live Sarvam Bulbul v4-Flash audio playback (uses minimal TTS credits)
              </label>
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <button
              onClick={handleStart}
              disabled={loading}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {loading
                ? "Starting Session..."
                : mockMode
                ? "Start 0-Credit Test Call"
                : "Start Live Sarvam Voice Session"}
            </button>
          </div>
        ) : (
          <>
            <div className="px-4 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between text-[11px]">
              <span className={mockMode ? "text-emerald-300 font-medium" : "text-amber-300 font-medium"}>
                {mockMode
                  ? "🛡️ 0-Credit Mock Mode Active (Real DB tools, 0 API spend)"
                  : "⚡ Live Sarvam AI Mode (Push-to-Talk Mic + 105B + Bulbul TTS)"}
              </span>
              <span className="text-slate-400">0 Twilio mins used</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950/60">
              {messages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm ${
                      m.role === "user"
                        ? "bg-sky-500/20 border border-sky-500/40 text-sky-100"
                        : "bg-slate-800 border border-slate-700 text-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
                      {m.role === "assistant" && <Bot className="h-3 w-3 text-emerald-400" />}
                      <span>{m.role === "user" ? callerName : mockMode ? "Riya (Mock)" : "Riya (Sarvam 105B)"}</span>
                      {m.lang ? <span>· {m.lang}</span> : null}
                      {m.latency_ms ? <span>· {m.latency_ms}ms</span> : null}
                    </div>
                    {m.content}
                  </div>
                </div>
              ))}
              {recording && (
                <div className="text-xs text-rose-400 animate-pulse flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5" /> Recording your voice... click Stop when done speaking
                </div>
              )}
              {loading && (
                <div className="text-xs text-amber-300 animate-pulse">
                  Riya is processing your request & running gym tools...
                </div>
              )}
              {error && <div className="text-xs text-rose-400">{error}</div>}
            </div>

            <div className="px-4 pt-2 pb-1 flex gap-1.5 overflow-x-auto border-t border-slate-800/80 bg-slate-900">
              {QUICK_PROMPTS.map((q, i) => (
                <button
                  key={i}
                  onClick={() => handleSend(q)}
                  disabled={loading || recording}
                  className="shrink-0 rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
                >
                  {q.slice(0, 42)}…
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3.5 flex items-center gap-2 bg-slate-900"
            >
              {!mockMode && (
                <button
                  type="button"
                  onClick={recording ? stopMicRecording : startMicRecording}
                  disabled={loading}
                  title="Push-to-Talk via Sarvam Saaras v4 (0 idle silence billed)"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    recording
                      ? "bg-rose-500 text-white animate-pulse"
                      : "bg-violet-500/20 border border-violet-500/40 text-violet-200 hover:bg-violet-500/30"
                  }`}
                >
                  {recording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  {recording ? "Stop" : "Speak"}
                </button>
              )}
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Type in English, Hinglish, Hindi, Tamil..."
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || recording || !input.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                <Send className="h-4 w-4" /> Send
              </button>
              <button
                type="button"
                onClick={() => {
                  setCallId(null);
                  setMessages([]);
                  setError("");
                }}
                className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Reset
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
