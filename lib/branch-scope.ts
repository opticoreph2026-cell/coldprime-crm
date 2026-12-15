// Pure helpers for resolving the branch a user is effectively working in.

export function effectiveBranchIdForUser(user: {
  activeBranchId?: string | null;
  branchId?: string | null;
}): string | null {
  return user.activeBranchId || user.branchId || null;
}

// Session activeBranchId must be read from the live user row when present:
// `null` means a HEAD_ADMIN is viewing All Branches, and must not be replaced
// by the JWT's home-branch fallback.
export function sessionActiveBranchIdForUser(
  user: { activeBranchId: string | null } | null | undefined,
  tokenActiveBranchId?: string | null
): string | null {
  if (user) return user.activeBranchId ?? null;
  return tokenActiveBranchId ?? null;
}
