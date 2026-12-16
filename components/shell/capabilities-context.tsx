"use client";

import { createContext, useContext } from "react";
import type { Capability } from "@/lib/access";

const EMPTY: ReadonlySet<Capability> = new Set();

const CapabilitiesContext = createContext<ReadonlySet<Capability>>(EMPTY);

export function CapabilitiesProvider({
  capabilities,
  children,
}: {
  capabilities: Capability[];
  children: React.ReactNode;
}) {
  return (
    <CapabilitiesContext.Provider value={new Set(capabilities)}>
      {children}
    </CapabilitiesContext.Provider>
  );
}

/** Effective capabilities resolved server-side for the current viewer. */
export function useCapabilities(): ReadonlySet<Capability> {
  return useContext(CapabilitiesContext);
}
