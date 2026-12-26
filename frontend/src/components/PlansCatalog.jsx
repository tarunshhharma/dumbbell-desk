import React, { useState } from "react";
import { Check, Flame, Sparkles } from "lucide-react";

export default function PlansCatalog({
  plans,
  agentName = "Ishita",
  selectedPlanId = null,
  onSelectPlan,
  billingCycle = "quarterly",
  onBillingCycleChange,
}) {
  const [applyPromo, setApplyPromo] = useState(true);
  const cycle = billingCycle;
  const setCycle = (c) => onBillingCycleChange?.(c);
  const togglePlan = (planId) => {
    onSelectPlan?.(selectedPlanId === planId ? null : planId);
  };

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
    <section className="rounded-2xl border border-stone-200/90 bg-white p-4 sm:p-6 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 mb-5 sm:mb-6">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-stone-900 flex items-center gap-2 tracking-tight">
            <Flame className="h-5 w-5 text-orange-500 shrink-0" /> Rocket Fitness Membership Plans
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            Live catalog &amp; <span className="font-mono font-semibold text-orange-600">FIT2027</span> discount pricing quoted by {agentName} during calls
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-3 sm:inline-flex flex-1 sm:flex-none rounded-xl bg-stone-100 p-1 border border-stone-200">
            {["monthly", "quarterly", "annual"].map((c) => (
              <button
                key={c}
                onClick={() => setCycle(c)}
                className={`rounded-lg px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-semibold capitalize transition ${
                  cycle === c ? "bg-stone-900 text-white shadow-xs" : "text-stone-500 hover:text-stone-900"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
          <button
            onClick={() => setApplyPromo((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
              applyPromo
                ? "border-orange-300 bg-orange-50 text-orange-700"
                : "border-stone-200 bg-white text-stone-500"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> FIT2027 · 20% Off
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {plans.map((plan) => {
          const p = getPrice(plan);
          const isSelected = selectedPlanId === plan.id;
          return (
            <div
              key={plan.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => togglePlan(plan.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  togglePlan(plan.id);
                }
              }}
              className={`cursor-pointer select-none rounded-2xl border p-5 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md ${
                isSelected
                  ? "border-orange-400 ring-2 ring-orange-200/80 bg-gradient-to-b from-orange-50/80 to-white shadow-md"
                  : "border-stone-200 bg-stone-50/50 hover:bg-white hover:border-stone-300"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-base font-extrabold text-stone-900">{plan.name}</h3>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold transition-colors ${
                      isSelected
                        ? "bg-orange-500 text-white"
                        : "bg-stone-200/80 text-stone-700"
                    }`}
                  >
                    {isSelected ? "Selected" : plan.badge}
                  </span>
                </div>
                <p className="text-sm text-stone-500 mb-4 leading-snug">{plan.tagline}</p>

                <div className="mb-4">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-3xl font-extrabold text-stone-900 tracking-tight">
                      ₹{p.finalPrice.toLocaleString("en-IN")}
                    </span>
                    {applyPromo && (
                      <span className="text-sm text-stone-400 line-through">
                        ₹{p.base.toLocaleString("en-IN")}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-emerald-700 font-semibold mt-1">
                    ₹{p.perMonth.toLocaleString("en-IN")}/mo · {plan.access_hours}
                  </div>
                </div>

                <ul className="space-y-2.5">
                  {plan.perks.map((perk, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-stone-700">
                      <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
