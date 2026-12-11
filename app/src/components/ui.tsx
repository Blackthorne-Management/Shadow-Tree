// Small building blocks. Function first; the visual pass comes later.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, space } from '../lib/theme';

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const inner = <View style={[padded && { padding: space(4) }, { gap: space(3) }]}>{children}</View>;
  return (
    <SafeAreaView style={s.screen} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: space(16) }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const P = ({ children, dim, small, style }: { children: ReactNode; dim?: boolean; small?: boolean; style?: object }) =>
  <Text style={[s.p, dim && { color: colors.dim }, small && { fontSize: 13 }, style]}>{children}</Text>;

export function Card({ children, style, onPress }: { children: ReactNode; style?: ViewStyle; onPress?: () => void }) {
  if (onPress) return <Pressable onPress={onPress} style={({ pressed }) => [s.card, pressed && { backgroundColor: colors.cardHi }, style]}>{children}</Pressable>;
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy }: {
  title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; busy?: boolean;
}) {
  const bg = kind === 'primary' ? colors.accent : kind === 'danger' ? '#5a1b1b' : 'transparent';
  return (
    <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, borderColor: kind === 'ghost' ? colors.line : bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 }]}>
      {busy ? <ActivityIndicator color={colors.text} /> : <Text style={s.btnText}>{title}</Text>}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, color }: { label: string; active?: boolean; onPress?: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
      style={[s.chip, active && { backgroundColor: colors.accent, borderColor: colors.accent }, color ? { borderColor: color } : null]}>
      <Text style={[s.chipText, active && { color: colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, gap = 2, wrap, style }: { children: ReactNode; gap?: number; wrap?: boolean; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space(gap) }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Field(props: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: space(1), flexGrow: 1 }}>
      {props.label ? <Text style={s.label}>{props.label}</Text> : null}
      <TextInput placeholderTextColor={colors.faint} {...props} style={[s.input, props.style]} />
    </View>
  );
}

export const Loading = ({ label }: { label?: string }) => (
  <View style={{ padding: space(8), alignItems: 'center', gap: space(2) }}>
    <ActivityIndicator color={colors.accent} />
    {label ? <P dim>{label}</P> : null}
  </View>
);

export const ErrorBox = ({ message }: { message: string | null | undefined }) =>
  message ? <View style={s.error}><Text style={{ color: '#ffb4b4' }}>{message}</Text></View> : null;

export const Divider = () => <View style={{ height: 1, backgroundColor: colors.line, marginVertical: space(2) }} />;

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text, fontSize: 26, fontWeight: '700' },
  h2: { color: colors.text, fontSize: 18, fontWeight: '600', marginTop: space(2) },
  p: { color: colors.text, fontSize: 15, lineHeight: 21 },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: space(3), borderWidth: 1, borderColor: colors.line, gap: space(1) },
  btn: { paddingVertical: space(3), paddingHorizontal: space(4), borderRadius: 10, alignItems: 'center', borderWidth: 1 },
  btnText: { color: colors.text, fontWeight: '600', fontSize: 16 },
  chip: { paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 999, borderWidth: 1, borderColor: colors.line },
  chipText: { color: colors.dim, fontSize: 14 },
  label: { color: colors.dim, fontSize: 13 },
  input: { backgroundColor: colors.card, color: colors.text, borderRadius: 10, borderWidth: 1, borderColor: colors.line, padding: space(3), fontSize: 16 },
  error: { backgroundColor: '#3a1414', borderRadius: 10, padding: space(3) },
});
