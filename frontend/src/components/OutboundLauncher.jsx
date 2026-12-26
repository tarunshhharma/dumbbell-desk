import React, { useState } from "react";
import { PhoneOutgoing, PhoneIncoming, Sparkles, CheckCircle2, AlertTriangle, Copy, Check, X } from "lucide-react";
import { api } from "../api";

const GOAL_OPTIONS = [
  { value: "weight_loss", label: "Weight Loss & Fat Burn" },
  { value: "muscle_gain", label: "Muscle Gain & Strength" },
  { value: "beginners", label: "New Year Beginner Start" },
  { value: "couples", label: "Couple / Friend Duo Pass" },
  { value: "budget", label: "Budget / Student Off-Peak" },
  { value: "general_fitness", label: "General Fitness & Classes" },
];

export default function OutboundLauncher({
  status,
  selectedPlan = null,
  selectedBillingCycle = "quarterly",
  onClearPlan,
  onCallLaunched,
}) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [callerName, setCallerName] = useState("");
  const [fitnessGoal, setFitnessGoal] = useState("weight_loss");
  const [preferredLanguage, setPreferredLanguage] = useState("en-IN");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [copied, setCopied] = useState(false);

  const languages = status?.languages || [
    { code: "en-IN", name: "English (India)", native: "English" },
    { code: "hi-IN", name: "Hindi", native: "हिन्दी" },
  ];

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
        selected_plan_id: selectedPlan?.id || "",
        selected_billing_cycle: selectedBillingCycle || "quarterly",
        notes: notes.trim(),
      });
      setFeedback({
        type: "success",
        message: `Dialing ${res.to} now (SID: ${res.call_sid})`,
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
    : "https://<your-tunnel-url>/twilio/voice/inbound";

  const copyWebhook = () => {
    navigator.clipboard?.writeText(inboundWebhook);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="lg:h-full lg:overflow-y-auto flex flex-col justify-between gap-4">
      <div className="flex-1 rounded-2xl border border-stone-200/90 bg-white p-4 sm:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600 border border-orange-200">
              <PhoneOutgoing className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-900">Twilio Outbound Call</h2>
              <p className="text-sm text-stone-500">Real PSTN call via Media Streams</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
            <Sparkles className="h-3 w-3" /> FIT2027
          </span>
        </div>

        {selectedPlan && (
          <div className="animate-msg-pop flex items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50/90 px-3 py-2 text-xs text-orange-900">
            <span className="inline-flex items-center gap-1.5 font-semibold truncate">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-500" />
              Pitching: <strong className="text-orange-700">{selectedPlan.name}</strong> ({selectedBillingCycle})
            </span>
            <button
              type="button"
              onClick={onClearPlan}
              className="rounded-md p-0.5 text-orange-500 hover:bg-orange-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="tel"
            required
            placeholder="+919876543210 or +14155551234"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              placeholder="Prospect name"
              value={callerName}
              onChange={(e) => setCallerName(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
            />
            <select
              value={fitnessGoal}
              onChange={(e) => setFitnessGoal(e.target.value)}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 focus:border-orange-400 focus:bg-white focus:outline-none"
            >
              {GOAL_OPTIONS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 focus:border-orange-400 focus:bg-white focus:outline-none"
          >
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.native})
              </option>
            ))}
          </select>

          <input
            type="text"
            placeholder="Optional context (e.g. evening HIIT interest)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-orange-400 focus:bg-white focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-3 text-sm font-bold text-white shadow-md shadow-orange-500/20 hover:from-orange-600 hover:to-amber-600 disabled:opacity-60 transition"
          >
            <PhoneOutgoing className="h-4 w-4" />
            {loading ? "Dialing via Twilio..." : "Launch Outbound AI Call"}
          </button>
        </form>

        {feedback && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>

      {/* Inbound Hotline Card */}
      <div className="rounded-2xl border border-stone-200/90 bg-white p-4 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-800">
            <PhoneIncoming className="h-3.5 w-3.5 text-emerald-600" /> Inbound Hotline
          </span>
          <span className="font-mono text-xs text-emerald-700 font-semibold">
            {status?.twilio_phone_number || "Not configured yet"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2">
          <span className="truncate font-mono text-[11px] text-stone-600">{inboundWebhook}</span>
          <button
            onClick={copyWebhook}
            className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 hover:text-orange-700"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
    </div>
  );
}
