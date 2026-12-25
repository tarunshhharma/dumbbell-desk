import React, { useState } from "react";
import { CalendarCheck2, PhoneOutgoing, Plus, Users, CheckCircle2 } from "lucide-react";
import { api } from "../api";

export default function LeadsAndBookings({ leads, bookings, onRefresh, onCallLaunched }) {
  const [subTab, setSubTab] = useState("leads");
  const [callingId, setCallingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [newLead, setNewLead] = useState({
    name: "",
    phone: "",
    goal: "weight_loss",
    preferred_language: "en-IN",
    notes: "",
  });

  const handleCallLead = async (lead) => {
    setCallingId(lead.id);
    setErrorMsg("");
    try {
      const res = await api.launchOutboundCall({
        phone_number: lead.phone,
        caller_name: lead.name,
        fitness_goal: lead.goal,
        preferred_language: lead.preferred_language,
        lead_id: lead.id,
        notes: lead.notes,
      });
      onCallLaunched?.(res.call_id);
      onRefresh?.();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setCallingId(null);
    }
  };

  const handleAddLead = async (e) => {
    e.preventDefault();
    if (!newLead.name.trim() || !newLead.phone.trim()) return;
    try {
      await api.createLead(newLead);
      setNewLead({ name: "", phone: "", goal: "weight_loss", preferred_language: "en-IN", notes: "" });
      setShowAdd(false);
      onRefresh?.();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab("leads")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === "leads"
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                : "bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Outbound Lead Queue ({leads.length})
          </button>
          <button
            onClick={() => setSubTab("bookings")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === "bookings"
                ? "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                : "bg-slate-950/70 text-slate-400 border border-slate-800 hover:text-slate-200"
            }`}
          >
            <CalendarCheck2 className="h-3.5 w-3.5" /> Booked Free Trials ({bookings.length})
          </button>
        </div>

        {subTab === "leads" && (
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Plus className="h-3.5 w-3.5" /> Add Lead
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {showAdd && subTab === "leads" && (
        <form
          onSubmit={handleAddLead}
          className="mb-4 grid grid-cols-1 md:grid-cols-5 gap-2.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3"
        >
          <input
            required
            placeholder="Name"
            value={newLead.name}
            onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            required
            placeholder="+91XXXXXXXXXX"
            value={newLead.phone}
            onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <select
            value={newLead.goal}
            onChange={(e) => setNewLead({ ...newLead, goal: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="weight_loss">Weight Loss</option>
            <option value="muscle_gain">Muscle Gain</option>
            <option value="beginners">Beginner</option>
            <option value="couples">Couple / Duo</option>
            <option value="budget">Budget Off-Peak</option>
          </select>
          <input
            placeholder="Notes"
            value={newLead.notes}
            onChange={(e) => setNewLead({ ...newLead, notes: e.target.value })}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Save Lead
          </button>
        </form>
      )}

      {subTab === "leads" ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3 font-medium">Prospect</th>
                <th className="py-2 pr-3 font-medium">Goal</th>
                <th className="py-2 pr-3 font-medium">Lang</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Notes</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {leads.map((lead) => (
                <tr key={lead.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-slate-100">{lead.name}</div>
                    <div className="font-mono text-[11px] text-slate-400">{lead.phone}</div>
                  </td>
                  <td className="py-2.5 pr-3 capitalize text-slate-300">
                    {(lead.goal || "").replace("_", " ")}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-slate-300">{lead.preferred_language}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        lead.status === "trial_booked"
                          ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          : lead.status === "calling"
                          ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {lead.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-slate-400 max-w-xs truncate">{lead.notes || "—"}</td>
                  <td className="py-2.5 text-right">
                    <button
                      onClick={() => handleCallLead(lead)}
                      disabled={callingId === lead.id}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      <PhoneOutgoing className="h-3 w-3" />
                      {callingId === lead.id ? "Dialing..." : "Call Lead"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : bookings.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">
          No trial sessions booked yet. Ask Riya on a live call or in the Voice Simulator to book a free trial!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-emerald-500/25 bg-slate-950/80 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-emerald-400">{b.id}</span>
                <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  {b.promo_code}
                </span>
              </div>
              <div>
                <div className="text-sm font-semibold text-white">{b.caller_name}</div>
                <div className="text-xs font-mono text-slate-400">{b.phone}</div>
              </div>
              <div className="text-xs text-slate-300">
                <span className="text-slate-500">Slot:</span> {b.preferred_slot}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800">
                <span className="capitalize text-slate-400">
                  Plan: <strong className="text-slate-200">{b.recommended_plan_id.replace(/_/g, " ")}</strong>
                </span>
                {b.sms_sent ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> SMS Sent
                  </span>
                ) : (
                  <span className="text-slate-500">Logged</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
