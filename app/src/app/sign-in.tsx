import { useState } from 'react';
import { Button, ErrorBox, Field, P, Screen } from '../components/ui';
import { supabase } from '../lib/supabase';

// Same accounts as The Shadow Routine. New accounts join through Shadow's invite flow.
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setBusy(true); setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) setError(error.message === 'Invalid login credentials' ? 'That email and password don\'t match a Shadow Routine account.' : error.message);
  };

  return (
    <Screen title="Shadow Tree" eyebrow="The Shadow Routine">
      <P dim>Sign in with your Shadow Routine account. Your workouts and points count in both apps.</P>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="emailAddress" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password" />
      <ErrorBox message={error} />
      <Button title="Sign in" onPress={signIn} busy={busy} disabled={!email || !password} />
      <P dim small>No account yet? Join The Shadow Routine first; the same login works here.</P>
    </Screen>
  );
}
