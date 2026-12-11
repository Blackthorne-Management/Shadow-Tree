import { Redirect, useSegments } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading, P, Screen } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { CatalogProvider } from '../lib/catalog';
import { configured } from '../lib/supabase';
import { colors } from '../lib/theme';

function Gate() {
  const { session, profile, loading } = useAuth();
  const segments = useSegments();
  const first = segments[0] as string | undefined;
  if (!configured) {
    return <Screen><P>Shadow Tree isn't connected yet. Copy app/.env.example to app/.env and fill in the Supabase URL and publishable key.</P></Screen>;
  }
  if (loading) return <Screen><Loading /></Screen>;
  if (!session && first !== 'sign-in') return <Redirect href="/sign-in" />;
  if (session && (!profile || !profile.placement_completed_at) && first !== 'onboarding') return <Redirect href="/onboarding" />;
  if (session && profile?.placement_completed_at && (first === 'sign-in' || first === 'onboarding')) return <Redirect href="/" />;
  return (
    <Stack screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.text, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="skill/[id]" options={{ title: 'Skill' }} />
      <Stack.Screen name="film/[id]" options={{ title: 'Film your video' }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Workout' }} />
      <Stack.Screen name="log-activity" options={{ title: 'Log cardio or a class' }} />
      <Stack.Screen name="review/[id]" options={{ title: 'Review' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <AuthProvider>
        <CatalogProvider>
          <Gate />
        </CatalogProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
