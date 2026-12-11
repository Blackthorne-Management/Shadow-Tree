import { Tabs } from 'expo-router/js-tabs';
import { Text } from 'react-native';
import { colors } from '../../lib/theme';

import type { ColorValue } from 'react-native';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: colors.bg, borderTopColor: colors.line },
      tabBarActiveTintColor: colors.text,
      tabBarInactiveTintColor: colors.faint,
    }}>
      <Tabs.Screen name="index" options={{ title: 'Tree', tabBarIcon: icon('木') }} />
      <Tabs.Screen name="train" options={{ title: 'Train', tabBarIcon: icon('鍛') }} />
      <Tabs.Screen name="review" options={{ title: 'Review', tabBarIcon: icon('審') }} />
      <Tabs.Screen name="me" options={{ title: 'Me', tabBarIcon: icon('我') }} />
    </Tabs>
  );
}
