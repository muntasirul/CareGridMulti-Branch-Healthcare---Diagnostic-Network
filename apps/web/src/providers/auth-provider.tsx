'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  hasSessionHint,
  restoreSessionWithRefresh,
  setAccessToken,
  setSessionHint,
} from '@/lib/api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: string;
  branchId: string | null;
  branch?: { id: string; code: string; name: string; city: string } | null;
  doctorProfile?: {
    id: string;
    bmdcNumber: string;
    specialty: string;
    qualifications: string;
    consultationFee: number;
  } | null;
  patientProfile?: {
    id: string;
    mrn: string;
    fullName: string;
    phone: string;
    bloodGroup?: string | null;
    registeredBranch?: { id: string; code: string; name: string } | null;
  } | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  registerPatient: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    dateOfBirth: string;
    gender: string;
    bloodGroup?: string;
    registeredBranchId?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => {
    throw new Error('AuthProvider not mounted');
  },
  registerPatient: async () => {
    throw new Error('AuthProvider not mounted');
  },
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const restoreSession = useCallback(async () => {
    // Avoid firing unauthenticated 401 refresh requests for logged-out visitors
    if (!hasSessionHint()) {
      setAccessToken(null);
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const restored = await restoreSessionWithRefresh();
      if (restored) {
        setAccessToken(restored.accessToken);
        setUser(restored.user);
      } else {
        setAccessToken(null);
        setUser(null);
      }
    } catch {
      setAccessToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{ accessToken: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthRefresh: true,
    });
    setAccessToken(data.accessToken);
    setSessionHint(true);
    setUser(data.user);
    return data.user;
  }, []);

  const registerPatient = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      dateOfBirth: string;
      gender: string;
      bloodGroup?: string;
      registeredBranchId?: string;
    }) => {
      const data = await apiRequest<{ accessToken: string; user: AuthUser }>(
        '/auth/register-patient',
        {
          method: 'POST',
          body: payload,
          skipAuthRefresh: true,
        },
      );
      setAccessToken(data.accessToken);
      setSessionHint(true);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', skipAuthRefresh: true });
    } catch {
      // ignore logout error
    }
    setAccessToken(null);
    setSessionHint(false);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await apiRequest<AuthUser>('/auth/me');
      setUser(me);
    } catch {
      // ignore
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, registerPatient, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
