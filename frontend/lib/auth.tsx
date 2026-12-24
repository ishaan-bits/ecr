"use client";

import * as React from "react";
import { api, ApiError, SESSION_EXPIRED_EVENT } from "@/lib/api/client";
import { useQueryClient } from "@tanstack/react-query";
import type { SessionInfo } from "@/lib/api/types";

interface AuthContextValue {
  session: SessionInfo | null;
  loading: boolean;
  expired: boolean;
  refresh: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Whether the signed-in session grants ``code``. */
  can: (code: string) => boolean;
  /** Whether the signed-in session grants at least one of ``codes``. */
  canAny: (codes: string[]) => boolean;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

const ANONYMOUS: SessionInfo = {
  authenticated: false,
  role: null,
  role_label: "",
  user: null,
  assignments: [],
  permissions: [],
  workspace: null,
  default_destination: null,
  must_change_password: false,
  demo_mode: false,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<SessionInfo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [expired, setExpired] = React.useState(false);
  const queryClient = useQueryClient();
  const generation = React.useRef(0);
  const identity = React.useRef("anonymous");
  const accept = React.useCallback((next: SessionInfo) => {
    const key = next.authenticated ? JSON.stringify([next.user?.id, next.active_assignment_id, next.permissions, next.must_change_password]) : "anonymous";
    if (next.authenticated) setExpired(false);
    else if (identity.current !== "anonymous") setExpired(true);
    if (identity.current !== key) queryClient.clear();
    identity.current = key;
    setSession(next);
    setLoading(false);
  }, [queryClient]);

  const refresh = React.useCallback(async () => {
    const current = ++generation.current;
    try {
      const data = await api.get<SessionInfo>("/auth/me/");
      if (current === generation.current) accept(data);
    } catch {
      if (current === generation.current) accept(ANONYMOUS);
    }
  }, [accept]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  // A 401 from any API call means the server-side session is gone: re-probe
  // so guards and navigation react immediately.
  React.useEffect(() => {
    const onExpired = () => {
      accept(ANONYMOUS);
      void refresh();
    };
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, [refresh, accept]);

  const login = React.useCallback(
    async (username: string, password: string) => {
      const data = await api.post<SessionInfo>("/auth/login/", { username, password });
      generation.current++;
      accept(data);
    },
    [accept],
  );

  const logout = React.useCallback(async () => {
    try {
      await api.post("/auth/logout/");
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        window.alert("Sign out failed. Check the connection and try again.");
        return;
      }
    }
    generation.current++;
    accept(ANONYMOUS);
    setExpired(false);
    window.location.replace("/login");
  }, [accept]);

  const permissions = React.useMemo(
    () => new Set(session?.authenticated ? session.permissions : []),
    [session],
  );

  const can = React.useCallback(
    (code: string) => permissions.has(code),
    [permissions],
  );
  const canAny = React.useCallback(
    (codes: string[]) => codes.some((code) => permissions.has(code)),
    [permissions],
  );

  const value = React.useMemo(
    () => ({ session, loading, expired, refresh, login, logout, can, canAny }),
    [session, loading, expired, refresh, login, logout, can, canAny],
  );

  return <AuthContext.Provider value={value}><React.Fragment key={identity.current}>{children}</React.Fragment></AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
