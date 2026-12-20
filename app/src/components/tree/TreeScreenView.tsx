// The Tree tab's layout, fed with a TreeModel: a night sky in every theme, with the
// header (rank emblem, view switch, search), Focus, Domains or Seiza, and the skill card.
// When a skill has newly passed since the last visit, its star ignites, lines draw out to
// the stars it opens, and the "your constellation" share card follows.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Share, Text, TextInput, View, useWindowDimensions, type ViewInstance } from 'react-native';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Polygon } from 'react-native-svg';
import { DOMAINS } from '../../../../engine/tree.ts';
import type { Domain } from '../../../../engine/types.ts';
import { SKY, font, useTheme } from '../../lib/theme';
import { sameDomainChildren, startSkill } from '../../lib/treeGraph';
import { SkyBackdrop, SkyProvider, StarDust } from '../sky/Sky';
import { Button } from '../ui';
import { TreeMap } from '../TreeMap';
import { DomainView } from './DomainView';
import { FocusView } from './FocusView';
import { SkillCard } from './SkillCard';
import { StarNode } from './Star';
import type { TreeModel } from './types';

type View_ = 'focus' | 'domains' | 'seiza';

function RankBadge({ kanji }: { kanji: string }) {
  const t = useTheme();
  const w = 40, h = w * 1.1547;
  const pts = [0, 1, 2, 3, 4, 5].map((i) => { const a = (Math.PI / 3) * i - Math.PI / 2; return `${w / 2 + (h / 2 - 1) * Math.cos(a)},${h / 2 + (h / 2 - 1) * Math.sin(a)}`; }).join(' ');
  return (
    <View style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={w} height={h} style={{ position: 'absolute' }}><Polygon points={pts} fill={SKY.bg} stroke={t.accent} strokeWidth={2} /></Svg>
      <Text style={{ fontFamily: font.regular, fontSize: 17, color: SKY.text }}>{kanji}</Text>
    </View>
  );
}

type Props = {
  userId: string; m: TreeModel; goals: string[]; tiers: Map<string, number>;
  rank: { n: number; name: string; kanji: string };
};

export function TreeScreenView(p: Props) {
  return <SkyProvider><SkyScreen {...p} /></SkyProvider>;
}

const LIT_KEY = (u: string) => `tree.litStars.v1.${u}`;

/** "Your constellation": the star just lit and the stars it opens. Share sends the card
 * as a picture (captured from the screen); where that can't work (web), it sends text. */
function ShareCard({ id, m, onClose }: { id: string; m: TreeModel; onClose: () => void }) {
  const s = m.byId.get(id)!;
  const card = useRef<ViewInstance>(null);
  const [busy, setBusy] = useState(false);
  const next = sameDomainChildren(id, m.edges, m.byId).filter((c) => m.status(c) === 'available');
  const msg = `I just lit ${s.name} on Shadow Tree.${next.length ? ` ${next.length} new star${next.length > 1 ? 's' : ''} in reach.` : ''}`;
  const share = async () => {
    setBusy(true);
    try {
      if (Platform.OS !== 'web' && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: msg });
      } else {
        await Share.share({ message: msg });
      }
    } catch {
      await Share.share({ message: msg }).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(3,5,13,0.78)', justifyContent: 'center', padding: 22, gap: 12 }}>
      <View ref={card} collapsable={false}
        style={{ backgroundColor: SKY.bg, borderRadius: 22, borderWidth: 1, borderColor: SKY.pillLine, paddingHorizontal: 20, paddingVertical: 22, gap: 12, overflow: 'hidden' }}>
        <StarDust width={420} height={420} seed={11} density={1.4} />
        <Text style={{ fontFamily: font.medium, fontSize: 10.5, letterSpacing: 2.2, color: SKY.dim }}>YOUR CONSTELLATION</Text>
        <View style={{ alignItems: 'center', paddingVertical: 6 }}>
          <StarNode id={id} name={s.name} ring={s.ring} status="passed" tier={m.tier(id)} sex={m.sex} scale={1.5} ignite showName={false} />
        </View>
        <Text style={{ fontFamily: font.light, fontSize: 26, letterSpacing: -0.5, color: SKY.text, textAlign: 'center' }}>{s.name} is lit</Text>
        {next.length ? (
          <Text style={{ fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: SKY.dim, textAlign: 'center' }}>
            New stars in reach: {next.map((c) => m.byId.get(c)?.name ?? c).join(', ')}
          </Text>
        ) : null}
        <Text style={{ fontFamily: font.medium, fontSize: 9.5, letterSpacing: 2.4, color: SKY.dim, textAlign: 'center', marginTop: 4 }}>SHADOW TREE · 星座</Text>
      </View>
      <Button title={busy ? 'Preparing…' : 'Share'} kind="accent" disabled={busy} onPress={share} />
      <Button title="Close" kind="ghost" onPress={onClose} />
    </View>
  );
}

function SkyScreen({ userId, m, goals, tiers, rank }: Props) {
  const t = useTheme();
  const win = useWindowDimensions();
  const start = useMemo(() => startSkill(m.skills, m.edges, m.status, goals, tiers), [m, goals, tiers]);
  const [view, setView] = useState<View_>('focus');
  const [center, setCenter] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [domain, setDomain] = useState<Domain>((start && m.byId.get(start)?.domain) || 'P');
  const [selected, setSelected] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [welcomed, setWelcomed] = useState(!m.newMember);
  const focus = center ?? start;
  const [ignite, setIgnite] = useState<string | null>(null);
  const [shareFor, setShareFor] = useState<string | null>(null);

  // Newly passed since the last visit: ignite the star, then show the share card.
  useEffect(() => {
    let alive = true;
    if (!m.skills.length) return; // the skill map hasn't loaded yet
    const lit = m.skills.filter((s) => ['passed', 'dimmed'].includes(m.status(s.id))).map((s) => s.id);
    (async () => {
      const raw = await AsyncStorage.getItem(LIT_KEY(userId));
      await AsyncStorage.setItem(LIT_KEY(userId), JSON.stringify(lit));
      if (raw === null || !alive) return; // first visit: everything already lit is history
      const seen = new Set(JSON.parse(raw) as string[]);
      const fresh = lit.filter((id) => !seen.has(id));
      const id = fresh.sort((a, b) => (m.byId.get(b)?.ring ?? 0) - (m.byId.get(a)?.ring ?? 0))[0];
      if (!id) return;
      setView('focus'); setCenter(id); setSelected(id); setIgnite(id);
      setTimeout(() => alive && setShareFor(id), 1700);
    })();
    return () => { alive = false; };
  }, [m, userId]);

  const goFocus = (id: string) => {
    if (focus && id !== focus) setTrail((tr) => [...tr, focus].slice(-10));
    setCenter(id); setSelected(id); setView('focus');
  };
  const back = () => setTrail((tr) => { const prev = tr[tr.length - 1]; if (prev) setCenter(prev); return tr.slice(0, -1); });
  // In Domains, start on the member's frontier in that area (else its first skill).
  const pickIn = (d: Domain) => {
    const list = m.skills.filter((s) => s.domain === d && m.status(s.id) !== 'hidden').sort((a, b) => b.ring - a.ring);
    return (list.find((s) => m.status(s.id) === 'available') ?? list.find((s) => m.status(s.id) === 'claimed') ?? list[list.length - 1])?.id ?? null;
  };
  const showDomain = (d: Domain) => { setDomain(d); setSelected(pickIn(d)); };
  const jump = (id: string) => { const d = m.byId.get(id)?.domain; if (d) setDomain(d); setSelected(id); };
  const cardId = view === 'focus' ? focus : selected ?? focus;
  const results = q.trim().length ? m.skills.filter((s) => m.status(s.id) !== 'hidden' && (`${s.id} ${s.name}`).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30) : [];

  if (!welcomed) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: SKY.bg, padding: 24, justifyContent: 'center', gap: 16 }}>
        <SkyBackdrop width={win.width} height={win.height} />
        <Text style={{ fontFamily: font.medium, fontSize: 11, letterSpacing: 1.8, color: t.onPanelMuted }}>SHADOW TREE</Text>
        <Text style={{ fontFamily: font.light, fontSize: 38, letterSpacing: -1, color: t.onPanel }}>Find your starting point</Text>
        <Text style={{ fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: t.onPanelMuted }}>
          You haven't placed any skills yet. A few taps on what you can already do puts you on the tree at the right spot, so you don't start from wall push-ups if you can do dips.
        </Text>
        <Button title="Find my starting point" kind="accent" onPress={() => router.push('/placement')} />
        <Button title="Start from the roots" kind="ghost" onPress={() => setWelcomed(true)} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: SKY.bg }}>
      <SkyBackdrop width={win.width} height={win.height} />
      <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <RankBadge kanji={rank.kanji || '·'} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: font.regular, fontSize: 26, letterSpacing: -0.6, color: t.ink }}>Tree</Text>
            <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: t.inkMuted }}>{rank.n ? `Rank ${rank.n} · ${rank.name}` : 'No rank yet'}</Text>
          </View>
          <Pressable onPress={() => setSearching(true)} accessibilityLabel="Find a skill"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: t.ink }}>
            <Text style={{ fontSize: 14, color: t.ink }}>⌕</Text>
            <Text style={{ fontFamily: font.medium, fontSize: 12.5, color: t.ink }}>Find a skill</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', borderRadius: 999, borderWidth: 1.5, borderColor: t.ink, padding: 3 }}>
          {(['focus', 'domains', 'seiza'] as View_[]).map((v) => (
            <Pressable key={v} onPress={() => { setView(v); if (v === 'domains' && (!selected || m.byId.get(selected)?.domain !== domain)) setSelected(pickIn(domain)); }} accessibilityRole="tab" accessibilityState={{ selected: view === v }}
              style={{ flex: 1, paddingVertical: 7, borderRadius: 999, alignItems: 'center', backgroundColor: view === v ? t.ink : 'transparent' }}>
              <Text style={{ fontFamily: font.medium, fontSize: 12, letterSpacing: 1, color: view === v ? t.paper : t.ink }}>{v.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flex: 1, borderTopWidth: 1, borderTopColor: SKY.line }}>
        {view === 'domains' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, padding: 10 }}>
            {DOMAINS.filter((d) => m.skills.some((s) => s.domain === d.id && m.status(s.id) !== 'hidden')).map((d) => (
              <Pressable key={d.id} onPress={() => showDomain(d.id)}
                style={{ paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: domain === d.id ? t.accent : t.panelLine, backgroundColor: domain === d.id ? t.accent : 'transparent' }}>
                <Text style={{ fontFamily: font.regular, fontSize: 13.5, color: domain === d.id ? t.accentInk : t.onPanel }}>{d.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={{ flex: 1 }}>
          {view === 'focus' && focus ? <FocusView m={m} center={focus} trail={trail} onFocus={goFocus} onBack={back} pulseId={m.newMember ? start : null} igniteId={ignite} /> : null}
          {view === 'domains' ? <DomainView m={m} domain={domain} selected={selected} onSelect={setSelected} onJump={jump} /> : null}
          {view === 'seiza' ? (
            <TreeMap skills={m.skills.filter((s) => m.status(s.id) !== 'hidden')} edges={m.edges} status={(id) => m.status(id)}
              onGoalPath={m.goal} onOpen={(id) => setSelected(id)} selected={selected} sex={m.sex} tier={m.tier} empty={m.newMember} />
          ) : null}
        </View>
        {cardId ? <SkillCard id={cardId} m={m} onGo={view === 'focus' ? goFocus : (id) => (view === 'domains' ? jump(id) : setSelected(id))} /> : null}
      </View>
      {shareFor ? <ShareCard id={shareFor} m={m} onClose={() => { setShareFor(null); setIgnite(null); }} /> : null}
      {searching ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: SKY.bg, paddingTop: 54, paddingHorizontal: 16, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput autoFocus value={q} onChangeText={setQ} placeholder="Find a skill: name or ID (e.g. pistol, L4)" placeholderTextColor={t.inkMuted}
              style={{ flex: 1, borderWidth: 1.5, borderColor: t.ink, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, fontFamily: font.regular, color: t.ink }} />
            <Pressable onPress={() => { setSearching(false); setQ(''); }} hitSlop={8}><Text style={{ fontFamily: font.medium, color: t.ink }}>Cancel</Text></Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {results.map((s) => (
              <Pressable key={s.id} onPress={() => { setSearching(false); setQ(''); goFocus(s.id); }}
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderColor: t.inkLine, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontFamily: font.regular, fontSize: 15, color: t.ink, flexShrink: 1 }}>{s.name}</Text>
                <Text style={{ fontFamily: font.regular, fontSize: 12, color: t.inkMuted }}>{s.id} · {DOMAINS.find((d) => d.id === s.domain)?.name} · R{s.ring}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
