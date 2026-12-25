import React, { useState } from "react";
import { PhoneOutgoing, PhoneIncoming, Sparkles, CheckCircle2, AlertTriangle, Copy, Check } from "lucide-react";
import { api } from "../api";

const GOAL_OPTIONS = [
  { value: "weight_loss", label: "Weight Loss & Fat Burn" },
  { value: "muscle_gain", label: "Muscle Gain & Strength" },
  { value: "beginners", label: "New Year Beginner Start" },
  { value: "couples", label: "Couple / Friend Duo Pass" },
  { value: "budget", label: "Budget / Student Off-Peak" },
  { value: "general_fitness", label: "General Fitness & Classes" },
];

const LANG_OPTIONS = [
  { value: "en-IN", label: "Indian English (Auto-switches)" },
  { value: "hi-IN", label: "Hindi / Hinglish" },
  { value: "ta-IN", label: "Tamil" },
  { value: "te-IN", label: "Telugu" },
  { value: "kn-IN", label: "Kannada" },
  { value: "mr-IN", label: "Marathi" },
  { value: "bn-IN", label: "Bengali" },
];

export default function OutboundLauncher({ status, onCallLaunched }) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [callerName, setCallerName] = useState("");
  const [fitnessGoal, setFitnessGoal] = useState("weight_loss");
  const [preferredLanguage, setPreferredLanguage] = useState("en-IN");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!phoneNumber.trim()) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await api.launchOutboundCall({
        phone_number: phoneNumber.trim(),
        caller_name: callerName.trim(),
        fitness_goal: fitnessGoal,
        preferred_language: preferredLanguage,
        notes: notes.trim(),
      });
      setFeedback({
        type: "success",
        message: `Dialing ${res.to} now! Call SID: ${res.call_sid}`,
      });
      onCallLaunched?.(res.call_id);
    } catch (err) {
      setFeedback({ type: "error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  const inboundWebhook = status?.public_base_url
    ? `${status.public_base_url}/twilio/voice/inbound`
    : "https://<your-ngrok-url>/twilio/voice/inbound";

  const copyWebhook = () => {
    navigator.clipboard?.writeText(inboundWebhook);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Outbound AI Caller Card */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-xl backdrop-blur">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <PhoneOutgoing className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Outbound Sales & Trial Caller</h2>
              <p className="text-xs text-slate-400">
                Riya calls the prospect with New Year <span className="text-amber-400 font-medium">FIT2027</span> offers
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            <Sparkles className="h-3 w-3" /> 20% Off
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Prospect Phone Number (E.164 format)
            </label>
            <input
              type="tel"
              required
              placeholder="+919876543210 or +14155551234"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Prospect Name</label>
              <input
                type="text"
                placeholder="e.g. Rohan Verma"
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Fitness Goal</label>
              <select
                value={fitnessGoal}
                onChange={(e) => setFitnessGoal(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                {GOAL_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Opening Language (Saaras v4 auto-detects switches mid-call)
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              {LANG_OPTIONS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Lead Context (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Asked about evening HIIT classes & quarterly discount"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-950/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 transition"
          >
            <PhoneOutgoing className="h-4 w-4" />
            {loading ? "Placing Twilio Call..." : "Launch Outbound AI Call"}
          </button>
        </form>

        {feedback && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
              feedback.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {/* Inbound Receptionist Card */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-xl">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
            <PhoneIncoming className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Inbound Gym Hotline</h2>
            <p className="text-xs text-slate-400">Customers & judges can dial directly 24/7</p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Twilio Hotline Number</span>
            <span className="font-mono text-sm font-semibold text-emerald-400">
              {status?.twilio_phone_number || "Set TWILIO_PHONE_NUMBER in .env"}
            </span>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] text-slate-400">Inbound Voice Webhook (POST)</span>
              <button
                onClick={copyWebhook}
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
              >
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="truncate rounded-lg bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-300 border border-slate-800">
              {inboundWebhook}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
