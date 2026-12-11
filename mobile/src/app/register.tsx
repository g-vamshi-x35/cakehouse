import { Image } from 'expo-image';
import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Field, type FocusableInput } from '@/components/ui';
import { birthDate, isValidName, markWelcomeSeen, MIN_PASSWORD, normalizePhone, onlyNameChars, onlyPhoneDigits, phoneLoginEmail } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { business } from '@/lib/business';
import { LOGO } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { C, R } from '@/lib/theme';

type Step = 'phone' | 'name' | 'dob' | 'password' | 'done';
const STEPS: Step[] = ['phone', 'name', 'dob', 'password'];

export default function RegisterScreen() {
  const { setWelcomePending } = useAuth();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const monthRef = useRef<FocusableInput>(null);
  const yearRef = useRef<FocusableInput>(null);

  const go = (s: Step) => {
    setError('');
    setStep(s);
  };

  function next() {
    setError('');
    if (step === 'phone') {
      if (!normalizePhone(phone)) return setError('Please enter a valid 10-digit mobile number.');
      return go('name');
    }
    if (step === 'name') {
      if (!isValidName(name)) return setError('Please enter your name using letters only.');
      return go('dob');
    }
    if (step === 'dob') {
      if (!birthDate(day, month, year)) return setError('Please enter a valid date of birth (DD / MM / YYYY).');
      return go('password');
    }
  }

  function back() {
    const i = STEPS.indexOf(step);
    if (i <= 0) router.back();
    else go(STEPS[i - 1]);
  }

  async function createAccount() {
    setError('');
    setAlreadyRegistered(false);
    const phone10 = normalizePhone(phone);
    const dob = birthDate(day, month, year);
    if (!phone10 || !dob || !isValidName(name)) return setError('Some details are missing — please go back and check.');
    if (password.length < MIN_PASSWORD) return setError(`Please use at least ${MIN_PASSWORD} characters for your password.`);
    if (password !== confirm) return setError("The two passwords don't match.");

    setBusy(true);
    // Keep this screen open for the Thank You step after the account is created.
    setWelcomePending(true);
    const { data, error: err } = await supabase.auth.signUp({
      email: phoneLoginEmail(phone10),
      password,
      options: { data: { full_name: name.trim(), phone: phone10 } },
    });
    if (err || !data.session) {
      setBusy(false);
      setWelcomePending(false);
      if (err && /already registered|already exists/i.test(err.message)) {
        setAlreadyRegistered(true);
        return setError('This mobile number already has an account. Please log in.');
      }
      if (err && /network|fetch/i.test(err.message)) return setError('No internet connection. Please check and try again.');
      return setError(err?.message || 'Could not create your account. Please try again.');
    }
    // Save the date of birth on the profile (used for birthday wishes).
    await supabase.from('profiles').update({ birthday: dob, full_name: name.trim(), phone: phone10 }).eq('id', data.session.user.id);
    markWelcomeSeen();
    setBusy(false);
    setStep('done');
  }

  if (step === 'done') {
    return (
      <View style={[styles.page, { justifyContent: 'center', alignItems: 'center', gap: 16 }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={{ fontSize: 64 }}>🎉</Text>
        <Text style={styles.big}>Thank you, {name.trim().split(' ')[0]}!</Text>
        <Text style={[styles.sub, { textAlign: 'center' }]}>Your {business.name} account is ready. Next time you open the app, you go straight to the menu.</Text>
        <Button title="Start ordering" onPress={() => setWelcomePending(false)} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  const stepNo = STEPS.indexOf(step) + 1;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Image source={LOGO} style={styles.logo} contentFit="cover" alt="Cake House logo" />
          <Text style={styles.stepLabel}>Step {stepNo} of {STEPS.length}</Text>
          <View style={styles.dots}>
            {STEPS.map((s, i) => (
              <View key={s} style={[styles.dot, i < stepNo && styles.dotOn]} />
            ))}
          </View>
        </View>

        <Card style={{ backgroundColor: C.white }}>
          {step === 'phone' && (
            <>
              <Text style={styles.q}>What is your mobile number?</Text>
              <Field
                label="Mobile number"
                value={phone}
                onChangeText={(t) => setPhone(onlyPhoneDigits(t))}
                keyboardType="number-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="10-digit mobile number"
                autoFocus
                onSubmitEditing={next}
              />
              <Text style={styles.hint}>You will use this number to log in.</Text>
            </>
          )}
          {step === 'name' && (
            <>
              <Text style={styles.q}>What is your name?</Text>
              <Field label="Your name" value={name} onChangeText={(t) => setName(onlyNameChars(t))} autoComplete="name" textContentType="name" autoFocus maxLength={60} onSubmitEditing={next} />
            </>
          )}
          {step === 'dob' && (
            <>
              <Text style={styles.q}>When is your birthday?</Text>
              <Text style={styles.hint}>We send you a birthday treat every year 🎂</Text>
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
                    autoFocus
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
                    onSubmitEditing={next}
                  />
                </View>
              </View>
            </>
          )}
          {step === 'password' && (
            <>
              <Text style={styles.q}>Create a password</Text>
              <Field
                label={`Password (at least ${MIN_PASSWORD} characters)`}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                autoFocus
              />
              <Field
                label="Type the password again"
                value={confirm}
                onChangeText={setConfirm}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                onSubmitEditing={createAccount}
              />
            </>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {alreadyRegistered && <Button title="Go to Log in" variant="outline" onPress={() => router.replace('/login')} />}

          {step === 'password' ? (
            <Button title="Create account" onPress={createAccount} loading={busy} />
          ) : (
            <Button title="Next" onPress={next} />
          )}
          <Button title="Back" variant="outline" onPress={back} disabled={busy} />
        </Card>

        <Button title="Already have an account? Log in" variant="outline" onPress={() => router.replace('/login')} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page, padding: 24 },
  wrap: { padding: 20, gap: 16, paddingBottom: 40, maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { width: 72, height: 72, borderRadius: 36 },
  stepLabel: { color: C.muted, fontWeight: '700', fontSize: 14 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 28, height: 6, borderRadius: R.pill, backgroundColor: C.border },
  dotOn: { backgroundColor: C.rose },
  q: { fontSize: 22, fontWeight: '800', color: C.brown },
  hint: { color: C.muted, fontSize: 14 },
  big: { fontSize: 28, fontWeight: '800', color: C.brown, textAlign: 'center' },
  sub: { fontSize: 16, color: C.muted, lineHeight: 23 },
  dobRow: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  dobCell: { flex: 1, minWidth: 0 },
  dobInput: { width: '100%', minWidth: 0, textAlign: 'center', fontSize: 18, paddingHorizontal: 6 },
  error: { color: C.red, backgroundColor: C.redBg, padding: 12, borderRadius: 12, fontWeight: '600' },
});
