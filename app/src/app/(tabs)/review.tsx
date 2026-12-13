// Videos waiting on you: peer reviews routed to you, and for coaches every video
// waiting on a person (R5, appeals) plus automatic passes picked for audit.
import { router } from 'expo-router';
import { Card, ErrorBox, Loading, P, Screen } from '../../components/ui';
import { useLoad } from '../../lib/hooks';
import { supabase } from '../../lib/supabase';

interface QueueRow { attempt_id: string; skill_id: string; skill_name: string; ring: number; target_tier: number; recorded_at: string; kind: string; my_vote: string | null }
const KIND: Record<string, string> = { peer: 'Peer review', coach: 'Coach review', audit: 'Audit of an automatic pass', appeal: 'Appeal' };

export default function Review() {
  const q = useLoad(async () => {
    const { data, error } = await supabase.rpc('review_queue');
    if (error) throw error;
    return data as QueueRow[];
  });
  return (
    <Screen title="Review" eyebrow="Peer and coach review">
      <P dim>Members ranked at a ring in a domain review that ring's videos. Three approvals pass a skill.</P>
      <ErrorBox message={q.error} />
      {q.loading && !q.data ? <Loading /> : null}
      {q.data?.length === 0 ? <P dim>Nothing waiting for you.</P> : null}
      {q.data?.map((r) => (
        <Card key={r.attempt_id} onPress={() => router.push(`/review/${r.attempt_id}`)}>
          <P>{r.skill_id} · {r.skill_name} · Tier {r.target_tier === 3 ? 'III' : 'I'}</P>
          <P dim small>{KIND[r.kind] ?? r.kind} · Ring {r.ring} · filmed {r.recorded_at.slice(0, 10)}{r.my_vote ? ` · you voted ${r.my_vote.replace('_', '-')}` : ''}</P>
        </Card>
      ))}
    </Screen>
  );
}
