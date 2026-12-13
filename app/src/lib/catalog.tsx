// The skill map (skills, edges, standards, rank ladder), loaded once and kept in memory.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Catalog } from '../../../engine/generator.ts';
import type { RankRule } from '../../../engine/rank.ts';
import { supabase } from './supabase';
import { fetchAll } from './fetchAll';

interface CatalogState extends Catalog {
  ranks: RankRule[];
  loading: boolean;
  error: string | null;
  byId: Map<string, Catalog['skills'][number]>;
}

const empty: CatalogState = { skills: [], edges: [], standards: [], ranks: [], loading: true, error: null, byId: new Map() };
const Ctx = createContext<CatalogState>(empty);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CatalogState>(empty);
  useEffect(() => {
    (async () => {
      const [skills, edges, standards, ranks] = await Promise.all([
        supabase.from('skills').select('id, name, domain, domain_name, ring, mode, metric, direction, pass, mastered, camera, equipment').order('id'),
        fetchAll(() => supabase.from('skill_edges').select('parent, child, kind, or_group, cross_domain, why').order('parent').order('child').order('kind')),
        fetchAll(() => supabase.from('skill_standards').select('skill_id, sex, tier, text, parsed').order('skill_id').order('sex').order('tier')),
        supabase.from('rank_rules').select('*').order('rank'),
      ]);
      const error = skills.error?.message ?? edges.error?.message ?? standards.error?.message ?? ranks.error?.message ?? null;
      const s = (skills.data ?? []) as Catalog['skills'];
      setState({
        skills: s, edges: (edges.data ?? []) as Catalog['edges'], standards: (standards.data ?? []) as Catalog['standards'],
        ranks: (ranks.data ?? []) as RankRule[], loading: false, error, byId: new Map(s.map((x) => [x.id, x])),
      });
    })();
  }, []);
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useCatalog = () => useContext(Ctx);
