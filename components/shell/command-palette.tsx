"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Building2,
  ClipboardList,
  CornerDownLeft,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Inbox,
  Loader2,
  Package,
  PencilRuler,
  Search,
  ShoppingBag,
  Target,
  User,
  Wrench,
} from "lucide-react";
import type { AppDefinition, QuickCreateAction } from "@/lib/apps";
import type { SearchResultItem } from "@/app/api/search/route";

type PaletteItem = {
  id: string;
  label: string;
  href: string;
  meta: string;
  keywords?: string;
  icon: React.ComponentType<{ size?: number | string; className?: string }>;
};

const ENTITY_META: Record<
  SearchResultItem["entity"],
  { label: string; icon: React.ComponentType<{ size?: number | string; className?: string }> }
> = {
  company: { label: "Company", icon: Building2 },
  contact: { label: "Contact", icon: User },
  opportunity: { label: "Opportunity", icon: Target },
  lead: { label: "Lead", icon: Inbox },
  quotation: { label: "Quotation", icon: PencilRuler },
  accreditation: { label: "Accreditation", icon: BadgeCheck },
  competitor: { label: "Competitor", icon: Award },
  project: { label: "Project", icon: FolderKanban },
  vendor: { label: "Vendor", icon: ShoppingBag },
  item_master: { label: "Item Master", icon: Package },
  invoice: { label: "Invoice", icon: FileText },
  purchase_order: { label: "Purchase Order", icon: ClipboardList },
  design_request: { label: "Design Request", icon: FileSpreadsheet },
  service_ticket: { label: "Service Ticket", icon: Wrench },
};

export function CommandPalette({
  open,
  onOpenChange,
  apps,
  quickCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apps: AppDefinition[];
  quickCreate: QuickCreateAction[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setRecords([]);
      setSearching(false);
    }
  }, [open]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setRecords([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        setRecords(Array.isArray(data.results) ? data.results : []);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setRecords([]);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const navigation: PaletteItem[] = [];
  const seen = new Set<string>();
  for (const app of apps) {
    for (const tab of app.tabs) {
      if (seen.has(tab.href)) continue;
      seen.add(tab.href);
      navigation.push({
        id: `nav-${app.id}-${tab.id}`,
        label: tab.label,
        href: tab.href,
        meta: app.label,
        icon: app.icon,
        keywords: `${app.label} ${tab.label}`,
      });
    }
  }

  const create: PaletteItem[] = quickCreate.map((action) => ({
    id: `create-${action.id}`,
    label: action.label,
    href: action.href,
    meta: "Create",
    icon: action.icon,
    keywords: action.keywords,
  }));

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Global search"
      shouldFilter
      className="cp-palette"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search size={16} className="shrink-0 text-ink-muted" />
        <Command.Input
          value={query}
          onValueChange={setQuery}
          placeholder="Search companies, contacts, opportunities, projects, or pages..."
          className="h-12 w-full border-0 bg-transparent text-sm text-ink shadow-none outline-none placeholder:text-ink-muted focus:shadow-none"
        />
        {searching && <Loader2 size={14} className="shrink-0 animate-spin text-brand" />}
        <kbd className="hidden rounded border border-line bg-shell px-1.5 py-0.5 text-[10px] font-medium text-ink-muted sm:block">
          ESC
        </kbd>
      </div>

      <Command.List className="max-h-[420px] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-sm text-ink-muted">
          {searching
            ? "Searching records…"
            : "No matches. Try a company, contact, quotation, or page name."}
        </Command.Empty>

        {records.length > 0 && (
          <Command.Group heading="Records">
            {records.map((rec) => {
              const meta = ENTITY_META[rec.entity];
              const Icon = meta.icon;
              return (
                <Command.Item
                  key={rec.id}
                  value={`${query} ${rec.title} ${rec.subtitle} ${meta.label}`}
                  onSelect={() => go(rec.href)}
                  className="group flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-ink data-[selected=true]:bg-[#eef2ff] data-[selected=true]:text-[#1e3a8a]"
                >
                  <Icon size={15} className="shrink-0 text-ink-muted group-data-[selected=true]:text-[#1e3a8a]" />
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{rec.title}</span>
                    {rec.subtitle && (
                      <span className="block truncate text-[11px] text-ink-muted">{rec.subtitle}</span>
                    )}
                  </div>
                  <span className="cp-item-meta ml-auto shrink-0 rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                    {meta.label}
                  </span>
                </Command.Item>
              );
            })}
          </Command.Group>
        )}

        <Command.Group heading="Go to">
          {navigation.map((item) => (
            <PaletteRow key={item.id} item={item} onSelect={go} />
          ))}
        </Command.Group>

        <Command.Group heading="Create">
          {create.map((item) => (
            <PaletteRow key={item.id} item={item} onSelect={go} />
          ))}
        </Command.Group>
      </Command.List>

      <div className="flex items-center gap-4 border-t border-line bg-shell px-4 py-2 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1">
          <CornerDownLeft size={12} /> open
        </span>
        <span className="flex items-center gap-1">
          <ArrowRight size={12} /> navigate
        </span>
        <span className="ml-auto hidden sm:block">Tip: press / anywhere to search</span>
      </div>
    </Command.Dialog>
  );
}

function PaletteRow({
  item,
  onSelect,
}: {
  item: PaletteItem;
  onSelect: (href: string) => void;
}) {
  const Icon = item.icon;
  return (
    <Command.Item
      value={`${item.meta} ${item.label}`}
      keywords={item.keywords ? item.keywords.split(" ") : undefined}
      onSelect={() => onSelect(item.href)}
      className="group flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] text-ink data-[selected=true]:bg-[#eef2ff] data-[selected=true]:text-[#1e3a8a]"
    >
      <Icon size={15} className="shrink-0 text-ink-muted group-data-[selected=true]:text-[#1e3a8a]" />
      <span className="font-medium">{item.label}</span>
      <span className="cp-item-meta ml-auto rounded bg-canvas px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">{item.meta}</span>
    </Command.Item>
  );
}

