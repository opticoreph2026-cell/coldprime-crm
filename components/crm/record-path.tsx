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
  onStageClick,
}: {
  title: string;
  stages: RecordPathStage[];
  currentStageKey: string;
  terminalBadge?: { label: string; color?: "red" | "gray" | "yellow" | "green" } | null;
  onStageClick?: (stageKey: string) => void;
}) {
  const currentStep = stages.findIndex((s) => s.key === currentStageKey);
  const halted = Boolean(terminalBadge);

  return (
    <section aria-label={title} className="mb-4 rounded-lg border border-line bg-white px-4 py-3 shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
          {title}
        </span>
        {onStageClick && (
          <span className="text-[11px] text-ink-muted">Click a stage to move</span>
        )}
        {terminalBadge && <Badge color={terminalBadge.color || "red"}>{terminalBadge.label}</Badge>}
      </div>
      <ol className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-6">
        {stages.map((stage, idx) => {
          const reached = !halted && currentStep >= 0 && idx <= currentStep;
          const isCurrent = !halted && idx === currentStep;
          const interactive = Boolean(onStageClick && stage.key !== currentStageKey);
          const circle = (
            <div
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums transition-transform ${
                reached
                  ? "border-[#1e3a8a] bg-[#1e3a8a] text-white"
                  : halted && idx === 0
                    ? "border-danger bg-danger text-white"
                    : "border-line bg-white text-ink-muted"
              } ${isCurrent ? "ring-4 ring-[#eef2ff]" : ""} ${
                interactive ? "group-hover:scale-110 group-hover:border-[#4f46e5]" : ""
              }`}
            >
              {reached && idx < currentStep ? <Check size={12} /> : idx + 1}
            </div>
          );
          const labelNode = (
            <p
              className={`text-center text-[11px] leading-tight ${
                isCurrent
                  ? "font-semibold text-[#1e3a8a]"
                  : reached
                    ? "font-medium text-ink"
                    : "text-ink-muted"
              } ${interactive ? "group-hover:text-[#1e3a8a]" : ""}`}
            >
              {stage.label}
            </p>
          );
          return (
            <li
              key={stage.key}
              aria-current={isCurrent ? "step" : undefined}
              className="flex flex-col items-center gap-1.5"
            >
              {onStageClick ? (
                <button
                  type="button"
                  disabled={!interactive}
                  onClick={() => interactive && onStageClick(stage.key)}
                  className={`group flex w-full flex-col items-center gap-1.5 border-0 bg-transparent p-0 focus-visible:outline-none ${
                    interactive ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  <div className="flex w-full items-center">
                    <div
                      className={`h-1 flex-1 rounded-l ${
                        idx === 0 ? "bg-transparent" : reached ? "bg-[#1e3a8a]" : "bg-[#e5e7eb]"
                      }`}
                    />
                    {circle}
                    <div
                      className={`h-1 flex-1 rounded-r ${
                        idx === stages.length - 1
                          ? "bg-transparent"
                          : !halted && currentStep >= 0 && idx < currentStep
                            ? "bg-[#1e3a8a]"
                            : "bg-[#e5e7eb]"
                      }`}
                    />
                  </div>
                  {labelNode}
                </button>
              ) : (
                <>
                  <div className="flex w-full items-center">
                    <div
                      className={`h-1 flex-1 rounded-l ${
                        idx === 0 ? "bg-transparent" : reached ? "bg-[#1e3a8a]" : "bg-[#e5e7eb]"
                      }`}
                    />
                    {circle}
                    <div
                      className={`h-1 flex-1 rounded-r ${
                        idx === stages.length - 1
                          ? "bg-transparent"
                          : !halted && currentStep >= 0 && idx < currentStep
                            ? "bg-[#1e3a8a]"
                            : "bg-[#e5e7eb]"
                      }`}
                    />
                  </div>
                  {labelNode}
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
