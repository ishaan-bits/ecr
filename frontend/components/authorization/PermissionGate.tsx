"use client";

import * as React from "react";
import { useAuth } from "@/lib/auth";

interface PermissionGateProps {
  /** Single permission code required to render ``children``. */
  code?: string;
  /** Alternative: render when ANY of these codes is granted. */
  anyOf?: string[];
  children: React.ReactNode;
  /** Rendered when the permission check fails (defaults to nothing). */
  fallback?: React.ReactNode;
}

/**
 * Client-side visibility gate driven by the session's permission list.
 *
 * The backend is always the authority: this component only keeps unauthorized
 * controls out of the UI (defence in depth, not access control).
 */
export function PermissionGate({ code, anyOf, children, fallback = null }: PermissionGateProps) {
  const { can, canAny } = useAuth();
  const allowed = anyOf ? canAny(anyOf) : code ? can(code) : true;
  return <>{allowed ? children : fallback}</>;
}

/** Hook form of the permission check for imperative UI decisions. */
export function usePermission(code: string | string[]): boolean {
  const { can, canAny } = useAuth();
  return Array.isArray(code) ? canAny(code) : can(code);
}
