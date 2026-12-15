// The Tree tab: Focus view by default (one skill, what it needs, what it opens),
// Domains (one area growing upward) and Seiza (the whole sky).
import { useMemo } from 'react';
import { goalPath, heldTiers } from '../../../../engine/tree.ts';
import { TreeScreenView } from '../../components/tree/TreeScreenView';
import type { TreeModel } from '../../components/tree/types';
import { ErrorBox, Loading, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { loadTree, useLoad } from '../../lib/hooks';
import { supabase } from '../../lib/supabase';
import { formatBest, type Status } from '../../lib/treeGraph';

export default function TreeScreen() {
  const { profile } = useAuth();
  const { skills, edges, byId, ranks } = useCatalog();
  const tree = useLoad(loadTree);
  const rank = useLoad(async () => {
    const { data } = await supabase.rpc('my_overview');
    return (data as { rank?: number } | null)?.rank ?? 0;
  });

  const model = useMemo<TreeModel | null>(() => {
    if (!tree.data) return null;
    const st = new Map(tree.data.states.map((s) => [s.skill_id, s]));
    const tiers = heldTiers(tree.data.states);
    const goalSet = new Set<string>();
    for (const g of profile?.goal_skills ?? []) goalPath(g, edges, tiers).path.forEach((x) => goalSet.add(x));
    return {
      skills, edges, byId, sex: profile?.sex ?? 'male',
      status: (id) => (st.get(id)?.status as Status | undefined) ?? 'hidden',
      tier: (id) => st.get(id)?.tier ?? null,
      best: (id) => formatBest(byId.get(id)?.metric ?? 'reps', tree.data!.rows.get(id)?.best_value),
      goal: (id) => goalSet.has(id),
      newMember: !tree.data.states.some((s) => ['passed', 'claimed', 'dimmed'].includes(s.status)),
    };
  }, [tree.data, skills, edges, byId, profile]);

  if (!model) return <Screen>{tree.error ? <ErrorBox message={tree.error} /> : <Loading />}</Screen>;
  const female = profile?.sex === 'female';
  const r = ranks.find((x) => x.rank === rank.data);
  return (
    <TreeScreenView userId={profile?.user_id ?? 'me'} m={model} goals={profile?.goal_skills ?? []} tiers={heldTiers(tree.data!.states)}
      rank={{ n: rank.data ?? 0, name: r ? (female ? r.name_female : r.name_male) : '', kanji: r ? (female ? r.kanji_female : r.kanji_male) : '' }} />
  );
}
