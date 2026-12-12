import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Field, type FocusableInput } from '@/components/ui';
import { birthDate, loginEmailFor, loginWithPhoneAndBirthday, markWelcomeSeen, normalizePhone, onlyPhoneDigits } from '@/lib/account';
import { business, openWhatsApp } from '@/lib/business';
import { LOGO } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

export default function LoginScreen() {
  const [phone, setPhone] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [staffMode, setStaffMode] = useState(false);
  const monthRef = useRef<FocusableInput>(null);
  const yearRef = useRef<FocusableInput>(null);

  // Customers: mobile number + date of birth (no password).
  async function customerLogin() {
    setError('');
    const phone10 = normalizePhone(phone);
    if (!phone10) return setError('Enter your 10-digit mobile number.');
    const dob = birthDate(day, month, year);
    if (!dob) return setError('Enter your date of birth (DD / MM / YYYY).');
    setBusy(true);
    const err = await loginWithPhoneAndBirthday(phone10, dob);
    setBusy(false);
    if (err) return setError(err);
    markWelcomeSeen();
    // The app opens the home screen automatically once signed in.
  }

  // Staff and website accounts: email (or mobile) + password.
  async function passwordLogin() {
    setError('');
    const loginEmail = loginEmailFor(email);
    if (!loginEmail) return setError('Enter your email.');
    if (!password) return setError('Enter your password.');
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email: loginEmail, password });
    setBusy(false);
    if (err) {
      setError(
        /invalid login/i.test(err.message)
          ? 'Wrong email or password. Please try again.'
          : /network|fetch/i.test(err.message)
            ? 'No internet connection. Please check and try again.'
            : err.message
      );
      return;
    }
    markWelcomeSeen();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Image source={LOGO} style={styles.logo} contentFit="cover" alt="Cake House logo" />
          <Text style={styles.title}>Welcome back!</Text>
        </View>
        <Card style={{ backgroundColor: C.white }}>
          {staffMode ? (
            <>
              <Field
                label="Email"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                autoCapitalize="none"
                placeholder="name@example.com"
              />
              <Field
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="current-password"
                textContentType="password"
                onSubmitEditing={passwordLogin}
              />
            </>
          ) : (
            <>
              <Field
                label="Mobile number"
                value={phone}
                onChangeText={(t) => setPhone(onlyPhoneDigits(t))}
                keyboardType="number-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="10-digit mobile number"
              />
              <Text style={styles.label}>Date of birth</Text>
              <View style={styles.dobRow}>
                <View style={styles.dobCell}>
                  <Field
                    label="Day"
                    value={day}
                    onChangeText={(v) => {
                      setDay(v.replace(/\D/g, ''));
                      if (v.length === 2) monthRef.current?.focus();
                    }}
                    keyboardType="number-pad"
                    placeholder="DD"
                    maxLength={2}
                    style={styles.dobInput}
                  />
                </View>
                <View style={styles.dobCell}>
                  <Field
                    ref={monthRef}
                    label="Month"
                    value={month}
                    onChangeText={(v) => {
                      setMonth(v.replace(/\D/g, ''));
                      if (v.length === 2) yearRef.current?.focus();
                    }}
                    keyboardType="number-pad"
                    placeholder="MM"
                    maxLength={2}
                    style={styles.dobInput}
                  />
                </View>
                <View style={styles.dobCell}>
                  <Field
                    ref={yearRef}
                    label="Year"
                    value={year}
                    onChangeText={(v) => setYear(v.replace(/\D/g, ''))}
                    keyboardType="number-pad"
                    placeholder="YYYY"
                    maxLength={4}
                    style={styles.dobInput}
                    onSubmitEditing={customerLogin}
                  />
                </View>
              </View>
            </>
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Log in" onPress={staffMode ? passwordLogin : customerLogin} loading={busy} />
        </Card>
        <Button title="New here? Create an account" variant="outline" onPress={() => router.replace('/register')} />
        <Text style={styles.small}>Can&apos;t log in? Message us on WhatsApp and we&apos;ll help you.</Text>
        <Button title="WhatsApp the shop" variant="whatsapp" onPress={() => openWhatsApp(`Hi ${business.name}! I can't log in to the app.`)} />
        <Button
          title={staffMode ? 'Log in with mobile number instead' : 'Staff / website account? Log in with password'}
          variant="outline"
          onPress={() => {
            setStaffMode((v) => !v);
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
  label: { color: C.brown, fontWeight: '700', fontSize: 15, marginBottom: -6 },
  dobRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  dobCell: { flex: 1, minWidth: 0 },
  dobInput: { width: '100%', minWidth: 0, textAlign: 'center', fontSize: 18, paddingHorizontal: 6 },
  error: { color: C.red, backgroundColor: C.redBg, padding: 12, borderRadius: 12, fontWeight: '600' },
  small: { color: C.muted, fontSize: 14, textAlign: 'center' },
});
