"use client";

import { Check } from "lucide-react";
import { Badge } from "@/components/ui";

export interface RecordPathStage {
  key: string;
  label: string;
}

export function RecordPath({
  title,
  stages,
  currentStageKey,
  terminalBadge,
}: {
  title: string;
  stages: RecordPathStage[];
  currentStageKey: string;
  terminalBadge?: { label: string; color?: "red" | "gray" | "yellow" | "green" } | null;
}) {
  const currentStep = stages.findIndex((s) => s.key === currentStageKey);
  const halted = Boolean(terminalBadge);

  return (
    <section aria-label={title} className="mb-4 rounded-md border border-line bg-white px-4 py-3">
      <div className="mb-2.5 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          {title}
        </span>
        {terminalBadge && <Badge color={terminalBadge.color || "red"}>{terminalBadge.label}</Badge>}
      </div>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4">
        {stages.map((stage, idx) => {
          const reached = !halted && currentStep >= 0 && idx <= currentStep;
          const isCurrent = !halted && idx === currentStep;
          return (
            <li
              key={stage.key}
              aria-current={isCurrent ? "step" : undefined}
              className="flex flex-col items-center gap-1.5"
            >
              <div className="flex w-full items-center">
                <div
                  className={`h-1.5 flex-1 rounded-l ${
                    idx === 0 ? "bg-transparent" : reached ? "bg-brand" : "bg-[#ecebea]"
                  }`}
                />
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${
                    reached
                      ? "border-brand bg-brand text-white"
                      : halted && idx === 0
                        ? "border-danger bg-danger text-white"
                        : "border-line bg-white text-ink-muted"
                  } ${isCurrent ? "ring-2 ring-brand/25" : ""}`}
                >
                  {reached && idx < currentStep ? <Check size={12} /> : idx + 1}
                </div>
                <div
                  className={`h-1.5 flex-1 rounded-r ${
                    idx === stages.length - 1
                      ? "bg-transparent"
                      : !halted && currentStep >= 0 && idx < currentStep
                        ? "bg-brand"
                        : "bg-[#ecebea]"
                  }`}
                />
              </div>
              <p className={`text-center text-[11px] ${reached ? "font-semibold text-ink" : "text-ink-muted"}`}>
                {stage.label}
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
