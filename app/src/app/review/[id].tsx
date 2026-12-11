// Watch a video and vote: approve, re-record (with a reason) or reject.
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { standardsFor } from '../../../../engine/tree.ts';
import { Button, Card, Chip, ErrorBox, H1, Loading, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { useLoad } from '../../lib/hooks';
import { signedUrl } from '../../lib/media';
import { explain, supabase } from '../../lib/supabase';

const REASONS = [['out_of_frame', 'Out of frame'], ['short_of_standard', 'Short of standard'], ['form_fault', 'Form fault'], ['wrong_angle', 'Wrong angle'], ['suspected_fake', 'Suspected fake'], ['reused_clip', 'Reused clip']] as const;

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => { p.loop = false; });
  return <VideoView player={player} style={{ width: '100%', aspectRatio: 9 / 16, backgroundColor: '#000' }} nativeControls />;
}

export default function ReviewOne() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const { byId, standards } = useCatalog();
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = useLoad(async () => {
    const { data, error } = await supabase.rpc('review_queue');
    if (error) throw error;
    const row = (data as { attempt_id: string; skill_id: string; target_tier: number; video_path: string; kind: string; camera: string }[]).find((r) => r.attempt_id === id);
    if (!row) throw new Error('This video is no longer waiting for you.');
    return { ...row, url: await signedUrl('tree-videos', row.video_path) };
  }, [id]);

  if (!a.data) return <Screen>{a.error ? <ErrorBox message={a.error} /> : <Loading />}</Screen>;
  const skill = byId.get(a.data.skill_id);
  // Standards are shown for the reviewer's own ladder; bodyweight standards are the same for everyone
  const std = standardsFor(a.data.skill_id, profile?.sex ?? 'male', standards);

  const vote = async (v: 'approve' | 're_record' | 'reject') => {
    if (v !== 'approve' && !reason) { setError('Pick a reason first.'); return; }
    setBusy(true); setError(null);
    const { data, error } = await supabase.rpc('cast_review', { p_attempt: id, p_vote: v, p_reason: v === 'approve' ? null : reason });
    setBusy(false);
    if (error) setError(explain(error)); else { router.back(); void data; }
  };

  return (
    <Screen>
      <H1>{skill?.name}</H1>
      <P dim>Tier {a.data.target_tier === 3 ? 'III' : 'I'} standard: {std[a.data.target_tier - 1]?.text}. Filmed {a.data.camera.replace(/_/g, ' ')}.</P>
      {a.data.url ? <Player url={a.data.url} /> : <P dim>Video unavailable.</P>}
      <Card>
        <P small dim>Check: one continuous clip, whole body in frame, every rep start to finish (or the hold from the first clean frame), weights shown at the start for loaded skills.</P>
      </Card>
      <ErrorBox message={error} />
      <Button title="Approve" onPress={() => vote('approve')} busy={busy} />
      <P dim small>Or pick a reason:</P>
      <Row wrap>{REASONS.map(([k, l]) => <Chip key={k} label={l} active={reason === k} onPress={() => setReason(k)} />)}</Row>
      <Row>
        <Button title="Re-record" kind="ghost" onPress={() => vote('re_record')} />
        <Button title="Reject" kind="danger" onPress={() => vote('reject')} />
      </Row>
    </Screen>
  );
}
