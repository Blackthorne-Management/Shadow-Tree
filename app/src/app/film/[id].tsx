// Film (or pick) a skill video and submit it. Rules from the spec: one continuous
// clip, 90 seconds max, whole body in frame, the skill's camera angle; loaded skills
// show the weights at the start; camera-roll clips must be from the last 7 days.
import { router, useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useState } from 'react';
import { standardsFor } from '../../../../engine/tree.ts';
import { Button, Card, Chip, ErrorBox, Field, H1, H2, P, Row, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';
import { useCatalog } from '../../lib/catalog';
import { capture, upload, type Picked } from '../../lib/media';
import { explain, supabase } from '../../lib/supabase';

const CAMERA: Record<string, string> = { side: 'from the side', front: 'from the front', front_or_side: 'from the front or the side', none: 'any angle' };

export default function Film() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, profile } = useAuth();
  const { byId, standards } = useCatalog();
  const skill = byId.get(id);
  const [tier, setTier] = useState<1 | 3>(1);
  const [best, setBest] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ status: string; route: string; tier: number | null; reason: string | null } | null>(null);
  if (!skill || !session) return <Screen><P>Skill not found.</P></Screen>;
  const std = standardsFor(id, profile?.sex ?? 'male', standards);
  const loaded = std[0]?.parsed?.load_bw !== undefined;

  const take = async (from: 'camera' | 'library') => {
    setError(null);
    try {
      const p = await capture('video', from);
      if (!p) return;
      if (p.durationSec && p.durationSec > 91) throw new Error('Videos can be 90 seconds at most. Trim it to one continuous clip.');
      if (from === 'library') {
        if (!p.takenAt) throw new Error("Couldn't read the video's date. Film it in the app instead.");
        if (Date.now() - p.takenAt.getTime() > 7 * 86_400_000) throw new Error('Camera-roll videos must be recorded in the last 7 days.');
      }
      setPicked(p);
    } catch (e) { setError(explain(e)); }
  };

  const submit = async () => {
    if (!picked) return;
    setBusy(true); setError(null);
    try {
      const { path, fingerprint } = await upload('tree-videos', session.user.id, picked);
      const { data, error } = await supabase.rpc('submit_attempt', {
        p_skill: id, p_target_tier: tier, p_video_path: path,
        p_recorded_at: (picked.takenAt ?? new Date()).toISOString(),
        p_best: best ? Number(best) : null, p_fingerprint: fingerprint,
      });
      if (error) throw error;
      setResult(data as typeof result);
    } catch (e) { setError(explain(e)); } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Screen>
        <Stack.Screen options={{ title: skill.id }} />
        <H1>{result.status === 'approved' ? 'Unlocked' : result.status === 'pending' ? 'Sent for review' : 'Not accepted'}</H1>
        <P>{result.status === 'approved'
          ? `${skill.name} passed at Tier ${result.tier === 3 ? 'III' : 'I'}. Points and your Shadow week are updated.`
          : result.status === 'pending'
            ? result.route === 'peer' ? 'Three members ranked at this ring will review it, usually within 48 hours.' : 'A coach will review it, usually within 72 hours.'
            : result.reason === 'reused_clip' ? 'This clip was already used. Film a new one.' : 'Try again.'}</P>
        <Button title="Back to the skill" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: `Film ${skill.id}` }} />
      <H1>{skill.name}</H1>
      <Card>
        <H2>How to film it</H2>
        <P>• One continuous, unedited clip, 90 seconds max.</P>
        <P>• Whole body in frame, filmed {CAMERA[skill.camera ?? 'side']}.</P>
        <P>• {skill.metric === 'hold' || skill.metric === 'range' ? 'Hold from the first clean frame; the timer starts there.' : 'Show every rep from start to finish.'}</P>
        {loaded ? <P>• Show the plates or dumbbells at the start. Your weigh-in must be within 14 days.</P> : null}
        <P>• A camera-roll clip must be from the last 7 days.</P>
      </Card>
      <H2>Which tier?</H2>
      <Row>
        <Chip label={`Tier I: ${std[0]?.text ?? ''}`} active={tier === 1} onPress={() => setTier(1)} />
      </Row>
      <Row>
        <Chip label={`Tier III: ${std[2]?.text ?? ''}`} active={tier === 3} onPress={() => setTier(3)} />
      </Row>
      <Field label="Your result, optional (reps, seconds or load)" value={best} onChangeText={setBest} keyboardType="decimal-pad" />
      <Row>
        <Button title="Record" onPress={() => take('camera')} />
        <Button title="Pick from camera roll" kind="ghost" onPress={() => take('library')} />
      </Row>
      {picked ? <P dim>Video ready{picked.durationSec ? ` (${Math.round(picked.durationSec)}s)` : ''}.</P> : null}
      <ErrorBox message={error} />
      <Button title="Submit" onPress={submit} disabled={!picked} busy={busy} />
      <P dim small>R0–R2 skills pass right away (a few are checked later by a person). R3–R4 go to peer review, R5 to a coach.</P>
    </Screen>
  );
}
