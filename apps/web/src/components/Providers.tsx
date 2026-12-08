'use client';

import React, { createContext, useContext, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { UserRole } from '@clientsphere/shared';
import { apiFetch } from '@/lib/api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  role: UserRole | 'SUPER_ADMIN';
  isSuperAdmin?: boolean;
  organizationId: string;
  organizationName: string;
}

export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  role: UserRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  organizations: OrgSummary[];
  isLoading: boolean;
  refetch: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  organizations: [],
  isLoading: true,
  refetch: () => {},
});

function AuthProviderInner({ children }: { children: React.ReactNode }) {
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<{ user: AuthUser; organizations: OrgSummary[] }>('/auth/me'),
    retry: false,
    staleTime: 5_000,
    gcTime: 5 * 60_000,
  });

  return (
    <AuthContext.Provider
      value={{
        user: data?.user ?? null,
        organizations: data?.organizations ?? [],
        isLoading,
        refetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 20_000, refetchOnWindowFocus: false },
        },
      })
  );

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProviderInner>{children}</AuthProviderInner>
        <Toaster
          position="top-right"
          duration={2000}
          visibleToasts={3}
          richColors
          toastOptions={{
            duration: 2000,
          }}
        />
      </QueryClientProvider>
    </MotionConfig>
  );
}
