import { z } from "zod";

export const savedViewCreateSchema = z.object({
  listKey: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1, "View name is required").max(80),
  filters: z.record(z.string(), z.string()).optional().default({}),
  sortBy: z.string().trim().max(60).nullable().optional(),
  sortDir: z.enum(["asc", "desc"]).optional().default("asc"),
  visibleColumns: z.array(z.string().trim().max(60)).max(40).optional().default([]),
  viewMode: z.enum(["table", "kanban"]).optional().default("table"),
  isShared: z.boolean().optional().default(false),
});
