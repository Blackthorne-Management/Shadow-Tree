// Applies the member's Shadow theme. The last theme is kept on the device so the
// app opens in it straight away; once signed in, Shadow's current choice is read
// (tree.my_shadow_theme) and wins. Change it in Shadow: Me > Theme.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { isThemeId, ThemeContext, themeFor, type ThemeId } from './theme';

const KEY = 'shadow-tree-theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [id, setId] = useState<ThemeId>('washi');

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (isThemeId(v)) setId(v); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!session) return;
    supabase.rpc('my_shadow_theme').then(({ data }) => {
      if (isThemeId(data)) {
        setId(data);
        AsyncStorage.setItem(KEY, data).catch(() => {});
      }
    });
  }, [session?.user.id]);

  return <ThemeContext.Provider value={themeFor(id)}>{children}</ThemeContext.Provider>;
}
