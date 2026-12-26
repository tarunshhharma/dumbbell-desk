import React, { useState } from "react";
import { CalendarCheck2, CheckCircle2, PhoneOutgoing, Plus, Users } from "lucide-react";
import { api } from "../api";

export default function LeadsAndBookings({ leads, bookings, onRefresh, onCallLaunched }) {
  const [subTab, setSubTab] = useState("bookings");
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
    <div className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSubTab("bookings")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition border ${
              subTab === "bookings"
                ? "bg-orange-50 text-orange-700 border-orange-200"
                : "bg-stone-50 text-stone-500 border-stone-200 hover:text-stone-900"
            }`}
          >
            <CalendarCheck2 className="h-3.5 w-3.5" /> Booked Free Trials ({bookings.length})
          </button>
          <button
            onClick={() => setSubTab("leads")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition border ${
              subTab === "leads"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-stone-50 text-stone-500 border-stone-200 hover:text-stone-900"
            }`}
          >
            <Users className="h-3.5 w-3.5" /> Outbound Lead Queue ({leads.length})
          </button>
        </div>

        {subTab === "leads" && (
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add Lead
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {showAdd && subTab === "leads" && (
        <form
          onSubmit={handleAddLead}
          className="mb-4 grid grid-cols-1 md:grid-cols-5 gap-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3"
        >
          <input
            required
            placeholder="Name"
            value={newLead.name}
            onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
          />
          <input
            required
            placeholder="+91XXXXXXXXXX"
            value={newLead.phone}
            onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
          />
          <select
            value={newLead.goal}
            onChange={(e) => setNewLead({ ...newLead, goal: e.target.value })}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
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
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
          />
          <button
            type="submit"
            className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-stone-800"
          >
            Save Lead
          </button>
        </form>
      )}

      {subTab === "leads" ? (
        <>
          {/* Mobile stacked cards (< md) */}
          <div className="space-y-3 md:hidden">
            {leads.map((lead) => (
              <div
                key={lead.id}
                className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-stone-900">{lead.name}</div>
                    <div className="font-mono text-xs text-stone-500">{lead.phone}</div>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      lead.status === "trial_booked"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : lead.status === "calling"
                        ? "bg-orange-50 text-orange-700 border border-orange-200"
                        : "bg-stone-200/70 text-stone-600"
                    }`}
                  >
                    {lead.status.replace("_", " ")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span className="rounded-md bg-white border border-stone-200 px-2 py-0.5 capitalize font-medium">
                    {(lead.goal || "").replace("_", " ")}
                  </span>
                  <span className="rounded-md bg-white border border-stone-200 px-2 py-0.5 font-mono">
                    {lead.preferred_language}
                  </span>
                </div>
                {lead.notes && <p className="text-xs text-stone-500 leading-relaxed">{lead.notes}</p>}
                <button
                  onClick={() => handleCallLead(lead)}
                  disabled={callingId === lead.id}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-50 border border-orange-200 py-2 text-xs font-bold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                >
                  <PhoneOutgoing className="h-3.5 w-3.5" />
                  {callingId === lead.id ? "Dialing..." : "Call Lead"}
                </button>
              </div>
            ))}
          </div>

          {/* Desktop table (md+) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2.5 pr-3 font-semibold">Prospect</th>
                  <th className="py-2.5 pr-3 font-semibold">Goal</th>
                  <th className="py-2.5 pr-3 font-semibold">Language</th>
                  <th className="py-2.5 pr-3 font-semibold">Status</th>
                  <th className="py-2.5 pr-3 font-semibold">Notes</th>
                  <th className="py-2.5 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {leads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-stone-50/80">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-stone-900">{lead.name}</div>
                      <div className="font-mono text-[11px] text-stone-500">{lead.phone}</div>
                    </td>
                    <td className="py-3 pr-3 capitalize text-stone-700">
                      {(lead.goal || "").replace("_", " ")}
                    </td>
                    <td className="py-3 pr-3 font-mono text-stone-600">{lead.preferred_language}</td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          lead.status === "trial_booked"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : lead.status === "calling"
                            ? "bg-orange-50 text-orange-700 border border-orange-200"
                            : "bg-stone-100 text-stone-600"
                        }`}
                      >
                        {lead.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-stone-500 max-w-xs truncate">{lead.notes || "—"}</td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => handleCallLead(lead)}
                        disabled={callingId === lead.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-orange-50 border border-orange-200 px-2.5 py-1 text-[11px] font-semibold text-orange-700 hover:bg-orange-100 disabled:opacity-50"
                      >
                        <PhoneOutgoing className="h-3 w-3" />
                        {callingId === lead.id ? "Dialing..." : "Call"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : bookings.length === 0 ? (
        <div className="py-10 text-center text-sm text-stone-500">
          No trial sessions booked yet. Start a call on <strong className="text-stone-800">Live Desk</strong> and ask Riya to book your 3-day free trial!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-emerald-700">{b.id}</span>
                <span className="rounded-full bg-orange-100 border border-orange-200 px-2 py-0.5 text-[10px] font-bold text-orange-700">
                  {b.promo_code}
                </span>
              </div>
              <div>
                <div className="text-base font-bold text-stone-900">{b.caller_name}</div>
                <div className="text-xs font-mono text-stone-500">{b.phone}</div>
              </div>
              <div className="text-sm text-stone-700">
                <span className="text-stone-500">Slot:</span> {b.preferred_slot}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-2 border-t border-emerald-200/70">
                <span className="capitalize text-stone-600">
                  <strong className="text-stone-900">{b.recommended_plan_id.replace(/_/g, " ")}</strong>
                </span>
                {b.sms_sent ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="h-3 w-3" /> SMS Sent
                  </span>
                ) : (
                  <span className="text-stone-500">Saved in CRM</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
