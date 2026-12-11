// One Supabase client for the whole app: the same project and login as The Shadow Routine.
// Tree's tables live in the `tree` schema, so that's the default here.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const configured = url.length > 0 && key.length > 0;

export const supabase = createClient(url || 'https://example.invalid', key || 'missing-key', {
  db: { schema: 'tree' },
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Turn database error codes (raised as plain text) into plain-English messages. */
export function explain(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  const known: Record<string, string> = {
    SKILL_LOCKED: 'This skill is still locked. Pass its requirements first.',
    VIDEO_TOO_OLD: 'Videos must be recorded in the last 7 days.',
    VIDEO_NOT_YOURS: 'That video upload failed. Try again.',
    WEIGH_IN_NEEDED: 'This standard uses your bodyweight. Log a weigh-in (within 14 days of the video) first.',
    SKILL_HIDDEN_IN_CALISTHENICS_MODE: 'Barbell skills are hidden in calisthenics-only mode.',
    NOT_ASSIGNED: "This video isn't assigned to you.",
    COACH_ONLY: 'Only a coach can decide this one.',
    REASON_NEEDED: 'Pick a reason.',
    OWN_VIDEO: "You can't review your own video.",
    CANNOT_APPEAL: 'This video can no longer be appealed.',
    SESSION_NOT_FOUND: 'That workout was not found.',
    NOT_SIGNED_IN: 'Please sign in again.',
  };
  for (const [code, text] of Object.entries(known)) if (msg.includes(code)) return text;
  if (/schema must be one of|Invalid schema/i.test(msg)) return 'The Tree database is not switched on for the app yet (the owner needs to expose the "tree" schema in Supabase).';
  return msg;
}
