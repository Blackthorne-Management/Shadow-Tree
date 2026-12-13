// Building blocks in The Shadow Routine's style: Inter Tight, ink on paper, dark panels
// for cards, hairline edges, small spaced-out capitals on buttons, the accent kept scarce.
// Every colour comes from the member's Shadow theme (lib/theme.ts).
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { ActivityIndicator, ImageBackground, Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { font, space, SurfaceContext, useInk, useTheme } from '../lib/theme';

/** A screen. With `title`, it opens on the theme's scene art, as Shadow's Home does. */
export function Screen({ children, scroll = true, padded = true, title, eyebrow, right }: {
  children: ReactNode; scroll?: boolean; padded?: boolean; title?: string; eyebrow?: string; right?: ReactNode;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const body = <View style={[padded && { paddingHorizontal: space(3) }, { gap: space(3) }, title ? { marginTop: -44 } : null]}>{children}</View>;
  const header = title ? (
    <ImageBackground source={t.scene} resizeMode="cover"
      style={{ height: insets.top + 250, paddingTop: insets.top + 16, paddingHorizontal: 20, overflow: 'hidden' }}
      imageStyle={{ width: '100%', height: '100%' }}>
      <LinearGradient pointerEvents="none" colors={['transparent', t.paper]} locations={[0, 0.9]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 130 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ gap: 6 }}>
          {eyebrow ? <Eyebrow light>{eyebrow}</Eyebrow> : null}
          <Text style={[{ fontFamily: font.regular, fontSize: 34, letterSpacing: -0.7, color: '#fff' }, sceneShadow]}>{title}</Text>
        </View>
        {right}
      </View>
    </ImageBackground>
  ) : null;
  const content = <>{header}<View style={{ paddingTop: title ? 0 : space(3) }}>{body}</View></>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.paper }} edges={title ? ['left', 'right'] : ['top', 'left', 'right']}>
      {scroll
        ? <ScrollView contentContainerStyle={{ paddingBottom: space(28) }} keyboardShouldPersistTaps="handled">{content}</ScrollView>
        : content}
    </SafeAreaView>
  );
}
const sceneShadow: TextStyle = { textShadowColor: 'rgba(0,0,0,.45)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 1 } };

export function H1({ children }: { children: ReactNode }) {
  const ink = useInk();
  return <Text style={{ fontFamily: font.regular, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, color: ink.text }}>{children}</Text>;
}
export function H2({ children }: { children: ReactNode }) {
  const ink = useInk();
  return <Text style={{ fontFamily: font.medium, fontSize: 15, color: ink.text, marginTop: space(2), marginHorizontal: ink.panel ? 0 : space(2) }}>{children}</Text>;
}
/** Small spaced-out capitals, Shadow's section labels. */
export function Eyebrow({ children, light, style }: { children: ReactNode; light?: boolean; style?: TextStyle }) {
  const ink = useInk();
  return <Text style={[{ fontFamily: font.semibold, fontSize: 10.5, letterSpacing: 1.9, textTransform: 'uppercase', color: light ? 'rgba(255,255,255,.85)' : ink.dim }, light && sceneShadow, style]}>{children}</Text>;
}
export function P({ children, dim, small, style }: { children: ReactNode; dim?: boolean; small?: boolean; style?: TextStyle }) {
  const ink = useInk();
  return <Text style={[{ fontFamily: font.regular, fontSize: small ? 13 : 15, lineHeight: small ? 18 : 21, color: dim ? ink.dim : ink.text }, style]}>{children}</Text>;
}
/** A big light number, as on Shadow's score cards. */
export function Big({ children, of }: { children: ReactNode; of?: string }) {
  const ink = useInk();
  return (
    <Text style={{ fontFamily: font.light, fontSize: 44, letterSpacing: -1.6, color: ink.text, fontVariant: ['tabular-nums'] }}>
      {children}{of ? <Text style={{ fontFamily: font.regular, fontSize: 16, letterSpacing: 0, color: ink.dim }}>  {of}</Text> : null}
    </Text>
  );
}

/** A card: a dark ink panel (Shadow's .card). `light` draws an outlined row on the page instead. */
export function Card({ children, style, onPress, light }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; light?: boolean }) {
  const t = useTheme();
  const base: ViewStyle = light
    ? { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: t.ink, borderRadius: t.radius.sm, paddingVertical: 14, paddingHorizontal: 16, gap: space(1) }
    : { backgroundColor: t.panel, borderRadius: t.radius.lg, padding: 18, gap: space(2.5), borderWidth: t.mode === 'dark' ? 1 : 0, borderColor: t.panelLine };
  const inner = <SurfaceContext.Provider value={light ? 'page' : 'panel'}>{children}</SurfaceContext.Provider>;
  if (onPress) {
    return <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.75 }, style]}>{inner}</Pressable>;
  }
  return <View style={[base, style]}>{inner}</View>;
}

/** Buttons: outlined, small capitals. Primary is solid (the accent inside a card, ink on the page). */
export function Button({ title, onPress, kind = 'primary', disabled, busy, small }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'accent'; disabled?: boolean; busy?: boolean; small?: boolean;
}) {
  const t = useTheme();
  const ink = useInk();
  let bg = 'transparent', fg = ink.text, border = ink.panel ? t.panelLine : t.ink;
  if (kind === 'accent' || (kind === 'primary' && ink.panel)) { bg = t.accent; fg = t.accentInk; border = t.accent; }
  else if (kind === 'primary') { bg = t.ink; fg = t.paper; border = t.ink; }
  else if (kind === 'danger') { bg = t.coral; fg = '#fff'; border = t.coral; }
  return (
    <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [{
        backgroundColor: bg, borderColor: border, borderWidth: 1.5, borderRadius: t.radius.pill,
        paddingVertical: small ? 8 : 14, paddingHorizontal: small ? 13 : 20, alignItems: 'center', justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
      }]}>
      {busy ? <ActivityIndicator color={fg} /> : (
        <Text style={{ fontFamily: font.semibold, fontSize: small ? 11 : 12, letterSpacing: 0.85, textTransform: 'uppercase', color: fg }}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  const t = useTheme();
  const ink = useInk();
  const onBg = ink.panel ? t.accent : t.ink;
  const onFg = ink.panel ? t.accentInk : t.paper;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={[{ paddingVertical: 8, paddingHorizontal: 13, borderRadius: t.radius.pill, borderWidth: 1.5, borderColor: ink.line },
        active && { backgroundColor: onBg, borderColor: onBg }, color && !active ? { borderColor: color } : null]}>
      <Text style={{ fontFamily: font.regular, fontSize: 14, color: active ? onFg : ink.text }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, gap = 2, wrap, style }: { children: ReactNode; gap?: number; wrap?: boolean; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space(gap) }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Field(props: TextInputProps & { label?: string }) {
  const t = useTheme();
  const ink = useInk();
  return (
    <View style={{ gap: 7, flexGrow: 1 }}>
      {props.label ? <Text style={{ fontFamily: font.medium, fontSize: 13, color: ink.dim }}>{props.label}</Text> : null}
      <TextInput placeholderTextColor={ink.dim} {...props}
        style={[{ backgroundColor: ink.fill, color: ink.text, borderRadius: t.radius.sm, borderWidth: 1.5, borderColor: ink.line,
          paddingVertical: 13, paddingHorizontal: 15, fontSize: 16, fontFamily: font.regular }, props.style]} />
    </View>
  );
}

/** A thin progress bar in the theme's colours. */
export function Bar({ value, color }: { value: number; color?: string }) {
  const t = useTheme();
  const ink = useInk();
  return (
    <View style={{ height: 6, backgroundColor: ink.panel ? t.panel2 : t.paper2, borderRadius: t.radius.sm, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, height: 6, backgroundColor: color ?? ink.text }} />
    </View>
  );
}

export const Loading = ({ label }: { label?: string }) => {
  const ink = useInk();
  return (
    <View style={{ padding: space(8), alignItems: 'center', gap: space(2) }}>
      <ActivityIndicator color={ink.text} />
      {label ? <P dim>{label}</P> : null}
    </View>
  );
};

export function ErrorBox({ message }: { message: string | null | undefined }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <View style={{ borderWidth: 1.5, borderColor: t.coral, borderRadius: t.radius.sm, padding: space(3) }}>
      <Text style={{ fontFamily: font.regular, color: t.coral, fontSize: 14 }}>{message}</Text>
    </View>
  );
}

export function Divider() {
  const ink = useInk();
  return <View style={{ height: 1, backgroundColor: ink.line, marginVertical: space(1) }} />;
}
