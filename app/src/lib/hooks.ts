import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { SkillState } from '../../../engine/types.ts';
import { explain, supabase } from './supabase';

/** Loads data when the screen comes into focus; returns it with a reload function. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = useCallback(async () => {
    setLoading(true);
    try { setData(await loadRef.current()); setError(null); } catch (e) { setError(explain(e)); } finally { setLoading(false); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { reload(); }, [reload, ...deps]));
  return { data, error, loading, reload, setData };
}

export interface UserSkillRow {
  skill_id: string; status: string; tier: number; via: string; best_value: number | null;
  passed_at: string | null; last_verified_at: string | null; last_trained_at: string | null;
}

/** The member's tree (status per skill) plus their stored skill rows. */
export async function loadTree(): Promise<{ states: SkillState[]; rows: Map<string, UserSkillRow> }> {
  const [t, r] = await Promise.all([
    supabase.rpc('my_skill_tree'),
    supabase.from('user_skill_state').select('skill_id, status, tier, via, best_value, passed_at, last_verified_at, last_trained_at'),
  ]);
  if (t.error) throw t.error;
  if (r.error) throw r.error;
  return { states: t.data as SkillState[], rows: new Map((r.data as UserSkillRow[]).map((x) => [x.skill_id, x])) };
}

export const TIER = ['', 'I', 'II', 'III'];
