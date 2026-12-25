import React, { useState } from "react";
import { Check, Flame, Sparkles } from "lucide-react";

export default function PlansCatalog({ plans }) {
  const [cycle, setCycle] = useState("quarterly");
  const [applyPromo, setApplyPromo] = useState(true);

  const getPrice = (plan) => {
    const base =
      cycle === "monthly"
        ? plan.monthly_price_inr
        : cycle === "annual"
        ? plan.annual_price_inr
        : plan.quarterly_price_inr;
    const months = cycle === "monthly" ? 1 : cycle === "annual" ? 12 : 3;
    const finalPrice = applyPromo ? Math.round(base * 0.8) : base;
    return {
      base,
      finalPrice,
      perMonth: Math.round(finalPrice / months),
    };
  };

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Flame className="h-4.5 w-4.5 text-amber-400" /> Rocket Fitness Membership Plans (Live AI Knowledge Base)
          </h2>
          <p className="text-xs text-slate-400">
            Exact pricing & New Year <span className="font-mono text-amber-300">FIT2027</span> discount math used by Sarvam 105B tool calls
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
            {["monthly", "quarterly", "annual"].map((c) => (
              <button
                key={c}
                onClick={() => setCycle(c)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition ${
                  cycle === c ? "bg-emerald-500 text-slate-950 font-semibold" : "text-slate-400 hover:text-white"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            onClick={() => setApplyPromo((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              applyPromo
                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-950 text-slate-400"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> FIT2027 (20% Off)
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {plans.map((plan) => {
          const p = getPrice(plan);
          const highlighted = plan.id === "pro_all_access";
          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between ${
                highlighted
                  ? "border-emerald-500/50 bg-emerald-950/20"
                  : "border-slate-800 bg-slate-950/70"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-sm font-bold text-white">{plan.name}</h3>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {plan.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mb-3">{plan.tagline}</p>

                <div className="mb-3">
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-bold text-white">₹{p.finalPrice.toLocaleString("en-IN")}</span>
                    {applyPromo && (
                      <span className="text-xs text-slate-500 line-through">
                        ₹{p.base.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-emerald-400 font-medium">
                    Effective ₹{p.perMonth.toLocaleString("en-IN")}/mo · {plan.access_hours}
                  </div>
                </div>

                <ul className="space-y-1.5 mb-3">
                  {plan.perks.map((perk, idx) => (
                    <li key={idx} className="flex items-start gap-1.5 text-xs text-slate-300">
                      <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="pt-2 border-t border-slate-800/80 text-[10px] font-mono text-slate-500">
                tool id: {plan.id}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
