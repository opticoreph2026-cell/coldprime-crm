"use client";

import { useEffect, useMemo, useState } from "react";
import type { Opportunity } from "@/lib/types";
import { bidDeadlineCountdown } from "@/lib/bid-deadline";
import { MonthCalendar, type CalendarEvent } from "@/components/crm/month-calendar";
import { LoadingState } from "@/components/ui";

/**
 * Bid calendar for S5. Loads all opportunities (up to the API limit) and
 * plots invitation dates, pre-bid conferences, site visits and bid deadlines.
 * Past terminal opportunities are excluded from deadline events via the
 * semantic exposed by the API (never by status name).
 */
export function BidCalendar() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useEffect(() => {
    fetch("/api/opportunities?limit=200")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.data)) setOpportunities(data.data as Opportunity[]);
      })
      .catch(() => setOpportunities([]))
      .finally(() => setLoading(false));
  }, []);

  const events = useMemo<CalendarEvent[]>(() => {
    const list: CalendarEvent[] = [];
    const now = new Date();
    for (const opportunity of opportunities) {
      const label = opportunity.company?.name || "Walk-in";
      const terminal =
        opportunity.semantic === "won" ||
        opportunity.semantic === "lost" ||
        opportunity.semantic === "disqualified" ||
        opportunity.semantic === "converted";
      if (opportunity.bidDeadline) {
        const countdown = bidDeadlineCountdown(opportunity.bidDeadline, now);
        list.push({
          id: `${opportunity.id}-deadline`,
          date: String(opportunity.bidDeadline).slice(0, 10),
          title: `Bid deadline · ${label}`,
          subtitle: terminal ? opportunity.status : countdown?.label,
          href: `/opportunities/${opportunity.id}`,
          tone: terminal ? "gray" : countdown?.urgent ? "red" : "blue",
        });
      }
      if (!terminal && opportunity.preBidConferenceAt) {
        list.push({
          id: `${opportunity.id}-prebid`,
          date: String(opportunity.preBidConferenceAt).slice(0, 10),
          title: `Pre-bid · ${label}`,
          href: `/opportunities/${opportunity.id}`,
          tone: "purple",
        });
      }
      if (!terminal && opportunity.siteVisitDate) {
        list.push({
          id: `${opportunity.id}-sitevisit`,
          date: String(opportunity.siteVisitDate).slice(0, 10),
          title: `Site visit · ${label}`,
          href: `/opportunities/${opportunity.id}`,
          tone: "green",
        });
      }
      if (opportunity.bidInvitationDate) {
        list.push({
          id: `${opportunity.id}-invitation`,
          date: String(opportunity.bidInvitationDate).slice(0, 10),
          title: `Invitation · ${label}`,
          href: `/opportunities/${opportunity.id}`,
          tone: "gray",
        });
      }
    }
    return list;
  }, [opportunities]);

  if (loading) return <LoadingState message="Loading bid calendar…" />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#eef4ff] ring-1 ring-brand" /> Bid deadline
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#f3eefe] ring-1 ring-[#6b46c1]" /> Pre-bid conference
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#ebf7e6] ring-1 ring-success" /> Site visit
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-shell ring-1 ring-line" /> Invitation
        </span>
      </div>
      <MonthCalendar
        month={month}
        onMonthChange={setMonth}
        events={events}
        emptyHint="No bid deadlines, pre-bid conferences, site visits or invitations recorded yet."
      />
    </div>
  );
}
