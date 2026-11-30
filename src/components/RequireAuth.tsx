import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { Panel } from './States';
import { supabaseConfigured } from '../lib/supabase';

export function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { session, profile, loading } = useAuth();
  if (!supabaseConfigured) return <div className="px-4 py-16"><Panel icon="lock" title="Accounts unavailable">Supabase is not configured for this deployment.</Panel></div>;
  if (loading || (admin && session && !profile)) return <div className="mx-auto max-w-5xl px-4 py-16"><div className="skeleton h-40" /></div>;
  if (!session) return <Navigate to="/login" replace />;
  if (admin && profile?.role !== 'admin') return <div className="px-4 py-16"><Panel icon="lock" title="Admins only">Your account does not have administrator access.</Panel></div>;
  return <>{children}</>;
}
