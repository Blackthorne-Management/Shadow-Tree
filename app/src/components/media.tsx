// Demo clips and setup photos. Files live in assets/demos and assets/setup and are
// listed automatically (lib/media.generated.ts); a missing one shows a plain tile.
import { useVideoPlayer, VideoView } from 'expo-video';
import { Image, Pressable, Text, View, type ViewStyle } from 'react-native';
import { DEMOS, SETUP } from '../lib/media.generated';
import { font, useInk, useTheme } from '../lib/theme';

export const hasDemo = (skillId: string) => DEMOS[skillId] !== undefined;

function Clip({ source }: { source: number }) {
  const player = useVideoPlayer(source, (p) => { p.loop = true; p.muted = true; p.play(); });
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls={false} />;
}

/** A looping, silent demo of a skill in a 9:16 card (60% of the width unless told
 * otherwise). Without a clip: a plain card of the same size with the skill's name. */
export function Demo({ skillId, name, style, width = '60%' }: { skillId: string; name: string; style?: ViewStyle; width?: ViewStyle['width'] }) {
  const t = useTheme();
  const ink = useInk();
  const src = DEMOS[skillId];
  return (
    <View style={[{ width, aspectRatio: 9 / 16, alignSelf: 'center', borderRadius: t.radius.md, overflow: 'hidden', backgroundColor: ink.panel ? t.panel2 : t.paper2 }, style]}>
      {src !== undefined ? <Clip source={src} /> : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12, gap: 6 }}>
          <Text style={{ fontFamily: font.light, fontSize: 28, color: ink.dim }}>{skillId}</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 13, color: ink.dim, textAlign: 'center' }}>{name}</Text>
          <Text style={{ fontFamily: font.regular, fontSize: 11, color: ink.dim, opacity: 0.7 }}>Demo clip coming</Text>
        </View>
      )}
    </View>
  );
}

/** A big tappable choice with a photo on top (photo from assets/setup/<photo>.jpg). */
export function PhotoChoice({ photo, title, subtitle, selected, onPress }: {
  photo: string; title: string; subtitle?: string; selected: boolean; onPress: () => void;
}) {
  const t = useTheme();
  const src = SETUP[photo];
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }}
      style={({ pressed }) => [{
        width: '48%', flexGrow: 1, maxWidth: '48.5%', borderRadius: t.radius.md, overflow: 'hidden', backgroundColor: t.panel,
        borderWidth: 2, borderColor: selected ? t.accent : 'transparent', opacity: pressed ? 0.85 : 1,
      }]}>
      {src !== undefined
        ? <Image source={src} style={{ width: '100%', aspectRatio: 4 / 3 }} resizeMode="cover" />
        : <View style={{ width: '100%', aspectRatio: 4 / 3, backgroundColor: t.panel2, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: font.light, fontSize: 30, color: t.onPanelMuted }}>{title.split(' ')[0]}</Text>
          </View>}
      <View style={{ padding: 12, gap: 3 }}>
        <Text style={{ fontFamily: font.medium, fontSize: 15, color: t.onPanel }}>{title}</Text>
        {subtitle ? <Text style={{ fontFamily: font.regular, fontSize: 12.5, color: t.onPanelMuted, lineHeight: 17 }}>{subtitle}</Text> : null}
      </View>
      {selected ? (
        <View style={{ position: 'absolute', top: 10, right: 10, width: 26, height: 26, borderRadius: 13, backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: t.accentInk, fontFamily: font.semibold, fontSize: 14 }}>✓</Text>
        </View>
      ) : null}
    </Pressable>
  );
}
