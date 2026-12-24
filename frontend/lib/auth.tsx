"use client";

import * as React from "react";
import { api, getToken, setToken } from "@/lib/api/client";
import type { SessionInfo } from "@/lib/api/types";

interface AuthContextValue {
  session: SessionInfo | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  switchDemoRole: (username: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<SessionInfo | null>(null);
  const [loading, setLoading] = React.useState(true);

  const refresh = React.useCallback(async () => {
    try {
      const data = await api.get<SessionInfo>("/auth/me/");
      setSession(data);
    } catch {
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = React.useCallback(
    async (username: string, password: string) => {
      const data = await api.post<{ token: string }>("/auth/login/", { username, password });
      setToken(data.token);
      await refresh();
    },
    [refresh],
  );

  const switchDemoRole = React.useCallback(
    async (username: string) => {
      const data = await api.post<{ token: string }>("/auth/switch-role/", {
        username,
        password: "demo123",
      });
      setToken(data.token);
      await refresh();
    },
    [refresh],
  );

  const logout = React.useCallback(async () => {
    try {
      if (getToken()) await api.post("/auth/logout/");
    } catch {
      /* clearing the local token is enough */
    }
    setToken(null);
    await refresh();
  }, [refresh]);

  const value = React.useMemo(
    () => ({ session, loading, refresh, login, switchDemoRole, logout }),
    [session, loading, refresh, login, switchDemoRole, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
