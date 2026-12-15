import { Redirect, useSegments } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { InterTight_300Light, InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold, useFonts } from '@expo-google-fonts/inter-tight';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading, P, Screen } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { CatalogProvider } from '../lib/catalog';
import { configured } from '../lib/supabase';
import { font, useTheme } from '../lib/theme';
import { ThemeProvider } from '../lib/themeProvider';

function Gate() {
  const { session, profile, loading } = useAuth();
  const t = useTheme();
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
    <>
    <StatusBar style={t.mode === 'light' ? 'dark' : 'light'} />
    <Stack screenOptions={{
      headerStyle: { backgroundColor: t.paper }, headerTintColor: t.ink, headerShadowVisible: false,
      headerTitleStyle: { fontFamily: font.medium, fontSize: 15 }, headerBackButtonDisplayMode: 'minimal',
      contentStyle: { backgroundColor: t.paper },
    }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="placement" options={{ title: 'Find your starting point' }} />
      <Stack.Screen name="skill/[id]" options={{ title: 'Skill' }} />
      <Stack.Screen name="film/[id]" options={{ title: 'Film your video' }} />
      <Stack.Screen name="session/[id]" options={{ title: 'Workout' }} />
      <Stack.Screen name="log-activity" options={{ title: 'Log cardio or a class' }} />
      <Stack.Screen name="review/[id]" options={{ title: 'Review' }} />
      <Stack.Screen name="settings" options={{ title: 'Settings' }} />
    </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsReady] = useFonts({ InterTight_300Light, InterTight_400Regular, InterTight_500Medium, InterTight_600SemiBold });
  if (!fontsReady) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <AuthProvider>
        <ThemeProvider>
          <CatalogProvider>
            <Gate />
          </CatalogProvider>
        </ThemeProvider>
      </AuthProvider>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
