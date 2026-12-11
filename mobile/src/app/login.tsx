import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Field } from '@/components/ui';
import { loginEmailFor, markWelcomeSeen, onlyPhoneDigits } from '@/lib/account';
import { business, openWhatsApp } from '@/lib/business';
import { LOGO } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

export default function LoginScreen() {
  const [id, setId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [staffMode, setStaffMode] = useState(false);

  async function submit() {
    setError('');
    const email = loginEmailFor(id);
    if (!email) return setError(staffMode ? 'Enter your email.' : 'Enter your 10-digit mobile number.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (err) {
      setError(
        /invalid login/i.test(err.message)
          ? 'Wrong mobile number or password. Please try again.'
          : /network|fetch/i.test(err.message)
            ? 'No internet connection. Please check and try again.'
            : err.message
      );
      return;
    }
    markWelcomeSeen();
    // The app opens the menu automatically once signed in.
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Image source={LOGO} style={styles.logo} contentFit="cover" alt="Cake House logo" />
          <Text style={styles.title}>Welcome back!</Text>
        </View>
        <Card style={{ backgroundColor: C.white }}>
          <Field
            key={staffMode ? 'email' : 'phone'}
            label={staffMode ? 'Email' : 'Mobile number'}
            value={id}
            onChangeText={(t) => setId(staffMode ? t : onlyPhoneDigits(t))}
            keyboardType={staffMode ? 'email-address' : 'number-pad'}
            autoComplete={staffMode ? 'email' : 'tel'}
            textContentType={staffMode ? 'emailAddress' : 'telephoneNumber'}
            autoCapitalize="none"
            placeholder={staffMode ? 'name@example.com' : '10-digit mobile number'}
          />
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            textContentType="password"
            onSubmitEditing={submit}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Log in" onPress={submit} loading={busy} />
        </Card>
        <Button title="New here? Create an account" variant="outline" onPress={() => router.replace('/register')} />
        <Text style={styles.small}>
          Forgot your password? Message us on WhatsApp and we&apos;ll help you.
        </Text>
        <Button title="WhatsApp the shop" variant="whatsapp" onPress={() => openWhatsApp(`Hi ${business.name}! I forgot my app password.`)} />
        <Button
          title={staffMode ? 'Log in with mobile number instead' : 'Log in with email instead (staff / website account)'}
          variant="outline"
          onPress={() => {
            setStaffMode((v) => !v);
            setId('');
            setError('');
          }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 16, paddingBottom: 40, maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 90, height: 90, borderRadius: 45 },
  title: { fontSize: 26, fontWeight: '800', color: C.brown },
  error: { color: C.red, backgroundColor: C.redBg, padding: 12, borderRadius: 12, fontWeight: '600' },
  small: { color: C.muted, fontSize: 14, textAlign: 'center' },
});
