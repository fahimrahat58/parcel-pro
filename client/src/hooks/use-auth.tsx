"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser, UserRole } from "@/types/api";
import { authTokenBridge } from "@/lib/api-client";
import { getDefaultRoute } from "@/lib/roles";
import * as authService from "@/services/auth.service";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  accessToken: string | null;
  login: (payload: { accessToken: string; user: AuthUser }) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export { getDefaultRoute };

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const setToken = useCallback((token: string | null) => {
    tokenRef.current = token;
    setAccessToken(token);
  }, []);

  const applySession = useCallback((payload: { accessToken: string; user: AuthUser } | null) => {
    if (payload) {
      setToken(payload.accessToken);
      setUser(payload.user);
      setStatus("authenticated");
    } else {
      setToken(null);
      setUser(null);
      setStatus("unauthenticated");
    }
  }, [setToken]);

  const doRefresh = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;
    const p = (async () => {
      const data = await authService.refreshSession();
      if (data) {
        setToken(data.accessToken);
        setUser(data.user);
        setStatus("authenticated");
        return data.accessToken;
      }
      setToken(null);
      setUser(null);
      setStatus("unauthenticated");
      return null;
    })().finally(() => { refreshPromiseRef.current = null; });
    refreshPromiseRef.current = p;
    return p;
  }, [setToken]);

  useEffect(() => {
    authTokenBridge.setGetter(() => tokenRef.current);
    authTokenBridge.setSetter((t) => { tokenRef.current = t; setAccessToken(t); if (!t) { setUser(null); setStatus("unauthenticated"); } });
    authTokenBridge.setRefreshHandler(doRefresh);
    authTokenBridge.setOnUnauthorized(() => { applySession(null); });
  }, [applySession, doRefresh]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = await doRefresh();
      if (!mounted) return;
      if (!token) {
        applySession(null);
        return;
      }
      try {
        const profile = await authService.fetchMe(token);
        if (!mounted) return;
        setUser(profile);
        setStatus("authenticated");
      } catch {
        if (!mounted) return;
        applySession(null);
      }
    })();
    return () => { mounted = false; };
  }, [applySession, doRefresh]);

  const login = useCallback((payload: { accessToken: string; user: AuthUser }) => {
    applySession(payload);
  }, [applySession]);

  const logout = useCallback(async () => {
    const wasStaff = user ? user.role !== "customer" : false;
    await authService.logout();
    applySession(null);
    router.push(wasStaff ? "/staff-login" : "/login");
    router.refresh();
  }, [applySession, router, user]);

  const logoutAll = useCallback(async () => {
    const wasStaff = user ? user.role !== "customer" : false;
    try { await authService.logoutAll(); } finally {
      applySession(null);
      router.push(wasStaff ? "/staff-login" : "/login");
      router.refresh();
    }
  }, [applySession, router, user]);

  const refreshMe = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const me = await authService.fetchMe(tokenRef.current);
      setUser(me);
    } catch {
      // ignore; guarded routes will handle.
    }
  }, []);

  const hasRole = useCallback((...roles: UserRole[]) => !!user && roles.includes(user.role), [user]);

  const value = useMemo<AuthContextValue>(() => ({
    status, user, accessToken, login, logout, logoutAll, hasRole, refreshMe,
  }), [status, user, accessToken, login, logout, logoutAll, hasRole, refreshMe]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}