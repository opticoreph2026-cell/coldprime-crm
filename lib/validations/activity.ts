import { z } from "zod";
import { ACTIVITY_CATEGORIES, ACTIVITY_STATUSES } from "@/lib/enums";
import { optDate, optId, optString } from "./index";

const recurrenceRule = z.enum(["daily", "weekly", "monthly"]).or(z.literal("")).optional();

export const activityCreateSchema = z.object({
  companyId: optId(),
  projectId: optId(),
  contactId: optId(),
  opportunityId: optId(),
  leadId: optId(),
  accreditationId: optId(),
  type: z.string().trim().min(1, "Activity type is required").max(80),
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  status: z.enum(ACTIVITY_STATUSES).optional(),
  date: optDate(),
  time: optString(20),
  performedBy: optString(120),
  assigneeId: optId(),
  contactPerson: optString(120),
  description: optString(5000),
  result: optString(2000),
  nextAction: optString(2000),
  nextFollowUp: optDate(),
  dueDate: optDate(),
  endDate: optDate(),
  allDay: z.boolean().optional(),
  completedAt: optDate(),
  recurrenceRule,
  recurrenceUntil: optDate(),
  recurrenceInterval: z.number().int().min(1).max(365).optional(),
  notes: optString(5000),
});

export const activityUpdateSchema = z.object({
  accreditationId: optId(),
  type: z.string().trim().min(1, "Activity type cannot be empty").max(80).optional(),
  category: z.enum(ACTIVITY_CATEGORIES).optional(),
  status: z.enum(ACTIVITY_STATUSES).optional(),
  date: optDate(),
  time: optString(20),
  performedBy: optString(120),
  assigneeId: optId(),
  contactPerson: optString(120),
  description: optString(5000),
  result: optString(2000),
  nextAction: optString(2000),
  nextFollowUp: optDate(),
  dueDate: optDate(),
  endDate: optDate(),
  allDay: z.boolean().optional(),
  completedAt: optDate(),
  recurrenceRule,
  recurrenceUntil: optDate(),
  recurrenceInterval: z.number().int().min(1).max(365).optional(),
  notes: optString(5000),
});
