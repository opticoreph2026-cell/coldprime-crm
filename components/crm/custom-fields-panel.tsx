"use client";

import { useCallback, useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import type { CustomFieldEntity } from "@/lib/custom-fields";
import { useCapabilities } from "@/components/shell/capabilities-context";
import { Button, ErrorBanner, FormField } from "@/components/ui";
import { MoneyInput } from "@/components/ui/number-inputs";

interface CustomFieldDef {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: "text" | "number" | "date" | "select" | "checkbox" | string;
  options: string[];
  required: boolean;
}

export function CustomFieldsPanel({
  entity,
  recordId,
  className = "",
}: {
  entity: CustomFieldEntity;
  recordId: string;
  className?: string;
}) {
  const caps = useCapabilities();
  const canWrite = caps.has("crm.write");

  const [definitions, setDefinitions] = useState<CustomFieldDef[]>([]);
  const [values, setValues] = useState<Record<string, string | number | boolean>>({});
  const [loaded, setLoaded] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!recordId) return;
    try {
      const res = await fetch(
        `/api/custom-fields/values?entity=${encodeURIComponent(entity)}&recordId=${encodeURIComponent(recordId)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      setDefinitions(Array.isArray(data.definitions) ? data.definitions : []);
      setValues((data.values && typeof data.values === "object" ? data.values : {}) as Record<string, string | number | boolean>);
      setDirty(false);
      setError("");
    } catch {
      // ignore silent fetch failure; keep record detail usable
    } finally {
      setLoaded(true);
    }
  }, [entity, recordId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!loaded || definitions.length === 0) {
    return null;
  }

  const updateField = (key: string, nextValue: string | number | boolean) => {
    setValues((prev) => ({ ...prev, [key]: nextValue }));
    setDirty(true);
    setError("");
  };

  const handleSave = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/custom-fields/values", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity, recordId, values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to save custom fields");
        return;
      }
      setValues((data.values && typeof data.values === "object" ? data.values : {}) as Record<string, string | number | boolean>);
      setDirty(false);
      toast.success("Custom fields saved");
    } catch {
      setError("Network error while saving custom fields");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`rounded-md border border-line bg-white p-4 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink">Additional Custom Fields</h2>
        {canWrite && (
          <Button
            variant={dirty ? "primary" : "secondary"}
            size="sm"
            busy={saving}
            disabled={!dirty}
            onClick={handleSave}
          >
            <Save size={12} /> Save Fields
          </Button>
        )}
      </div>
      <ErrorBanner message={error} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {definitions.map((def) => {
          const current = values[def.fieldKey];
          if (def.fieldType === "checkbox") {
            return (
              <label
                key={def.id}
                className="flex items-center gap-2 rounded border border-line/70 bg-[#fafaf9] px-3 py-2 text-[12.5px] text-ink"
              >
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={Boolean(current)}
                  onChange={(e) => updateField(def.fieldKey, e.target.checked)}
                />
                <span>
                  {def.label}
                  {def.required && <span className="ml-0.5 text-danger">*</span>}
                </span>
              </label>
            );
          }

          if (def.fieldType === "select") {
            const options = Array.isArray(def.options) ? def.options : [];
            return (
              <FormField key={def.id} label={def.label} required={def.required}>
                <select
                  className="w-full"
                  disabled={!canWrite}
                  value={current === undefined || current === null ? "" : String(current)}
                  onChange={(e) => updateField(def.fieldKey, e.target.value)}
                >
                  <option value="">Select…</option>
                  {options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </FormField>
            );
          }

          if (def.fieldType === "date") {
            return (
              <FormField key={def.id} label={def.label} required={def.required}>
                <input
                  type="date"
                  className="w-full"
                  disabled={!canWrite}
                  value={current === undefined || current === null ? "" : String(current).slice(0, 10)}
                  onChange={(e) => updateField(def.fieldKey, e.target.value)}
                />
              </FormField>
            );
          }

          if (def.fieldType === "number") {
            return (
              <FormField key={def.id} label={def.label} required={def.required}>
                <MoneyInput
                  prefix={null}
                  allowNegative
                  decimals={2}
                  disabled={!canWrite}
                  value={current === undefined || current === null ? "" : String(current)}
                  onChange={(val) => updateField(def.fieldKey, val)}
                  placeholder="0.00"
                />
              </FormField>
            );
          }

          return (
            <FormField key={def.id} label={def.label} required={def.required}>
              <input
                type="text"
                className="w-full"
                disabled={!canWrite}
                value={current === undefined || current === null ? "" : String(current)}
                onChange={(e) => updateField(def.fieldKey, e.target.value)}
              />
            </FormField>
          );
        })}
      </div>
    </section>
  );
}
