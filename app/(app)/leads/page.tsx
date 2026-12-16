import { redirect } from "next/navigation";

/** Compatibility redirect: Leads became Opportunities in Phase 1a (C-16). */
export default async function LeadsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else if (value !== undefined) {
      query.set(key, value);
    }
  }
  const suffix = query.toString();
  redirect(`/opportunities${suffix ? `?${suffix}` : ""}`);
}
