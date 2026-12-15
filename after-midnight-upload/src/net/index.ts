import type { Backend } from './backend';
import { LocalBackend } from './localBackend';
import { SupabaseBackend } from './supabaseBackend';

export * from './backend';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const wanted = (import.meta.env.VITE_BACKEND as string | undefined) ?? (url && key ? 'supabase' : 'local');

/** 앱 전체에서 하나만 사용하는 백엔드 인스턴스 */
export const backend: Backend =
  wanted === 'supabase' && url && key ? new SupabaseBackend(url, key) : new LocalBackend();
