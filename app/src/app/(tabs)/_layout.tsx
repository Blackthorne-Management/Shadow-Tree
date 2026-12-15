// Bottom tabs, drawn like Shadow's: on dark themes a full-width bar with a hairline on
// top and an accent line over the active tab; on light themes the floating ink pill.
import { Tabs } from 'expo-router/js-tabs';
import { Pressable, Text, View } from 'react-native';
import { font, skyTheme, useTheme } from '../../lib/theme';

interface BarProps {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: { title?: string } }>;
  navigateToTab: (key: string) => void;
  insets: { bottom: number };
}

function ShadowTabBar({ state, descriptors, navigateToTab, insets }: BarProps) {
  const base = useTheme();
  // On the Tree tab the bar joins the night sky.
  const t = state.routes[state.index]?.name === 'index' ? skyTheme(base) : base;
  const light = t.mode === 'light';
  const label = (key: string, name: string) => (descriptors[key]?.options.title ?? name).toUpperCase();
  if (light) {
    return (
      <View style={{ backgroundColor: t.paper, alignItems: 'center', paddingTop: 10, paddingBottom: insets.bottom + 12 }}>
        <View style={{ flexDirection: 'row', gap: 4, padding: 5, backgroundColor: t.panel, borderRadius: 999,
          shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 }}>
          {state.routes.map((r, i) => {
            const on = i === state.index;
            return (
              <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => navigateToTab(r.key)}
                style={{ paddingVertical: 12, paddingHorizontal: 16, borderRadius: 999, backgroundColor: on ? t.accent : 'transparent' }}>
                <Text style={{ fontFamily: font.medium, fontSize: 10, letterSpacing: 1.6, color: on ? t.accentInk : t.onPanel }}>{label(r.key, r.name)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', backgroundColor: t.paper, borderTopWidth: 1, borderTopColor: t.panelLine, paddingBottom: insets.bottom }}>
      {state.routes.map((r, i) => {
        const on = i === state.index;
        return (
          <Pressable key={r.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => navigateToTab(r.key)}
            style={{ flex: 1, alignItems: 'center', paddingTop: 18, paddingBottom: 20, borderTopWidth: 2, borderTopColor: on ? t.accent : 'transparent', marginTop: -1 }}>
            <Text style={{ fontFamily: font.medium, fontSize: 10, letterSpacing: 1.6, color: on ? t.ink : t.inkMuted }}>{label(r.key, r.name)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const t = useTheme();
  return (
    <Tabs tabBar={(p) => <ShadowTabBar {...(p as unknown as BarProps)} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.paper } }}>
      <Tabs.Screen name="index" options={{ title: 'Tree' }} />
      <Tabs.Screen name="train" options={{ title: 'Train' }} />
      <Tabs.Screen name="review" options={{ title: 'Review' }} />
      <Tabs.Screen name="me" options={{ title: 'Me' }} />
    </Tabs>
  );
}
