import { Image } from 'expo-image';
import { useState } from 'react';
import { router } from 'expo-router';
import { Alert, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Row } from '@/components/ui';
import { isPhoneLoginEmail } from '@/lib/account';
import { formatDate } from '@/lib/orders';
import { useAuth } from '@/lib/auth';
import { business, callPhone, openWhatsApp } from '@/lib/business';
import { LOGO } from '@/lib/images';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

const ROLE_LABEL: Record<string, string> = { owner: 'Owner', employee: 'Employee', delivery: 'Delivery', customer: 'Customer' };

export default function AccountScreen() {
  const { session, profile, signOut, isStaff } = useAuth();

  const [deletionSent, setDeletionSent] = useState(false);

  async function requestDeletion() {
    const { error } = await supabase.rpc('request_my_account_deletion', { p_source: 'app' });
    if (error) {
      const msg = /^(Staff|Please)/.test(error.message) ? error.message : 'Could not send the request. Please check your internet and try again.';
      if (Platform.OS === 'web') globalThis.alert?.(msg);
      else Alert.alert('Not sent', msg);
      return;
    }
    setDeletionSent(true);
  }

  function confirmDelete() {
    const text = 'Your account, saved details and custom cake photos will be permanently deleted within 7 days. This cannot be undone.';
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`Delete your account?\n\n${text}`)) requestDeletion();
      return;
    }
    Alert.alert('Delete your account?', text, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: requestDeletion },
    ]);
  }

  function confirmLogout() {
    const run = () => {
      signOut().then(() => router.replace('/login'));
    };
    if (Platform.OS === 'web') return run();
    Alert.alert('Log out?', isStaff ? 'You will need your email and password to log in again.' : 'You can log in again with your mobile number and date of birth.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: run },
    ]);
  }

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', gap: 8 }}>
            <Image source={LOGO} style={styles.logo} alt="Cake House logo" />
            <Text style={styles.title}>{business.name}</Text>
            <Text style={styles.muted}>{business.tagline}</Text>
          </View>

          {session && (
            <Card>
              <Row label="Name" value={profile?.full_name || ''} strong />
              {profile?.phone ? <Row label="Mobile" value={profile.phone} /> : null}
              {!isPhoneLoginEmail(session.user.email) && session.user.email ? <Row label="Email" value={session.user.email} /> : null}
              {profile?.birthday ? <Row label="Birthday" value={formatDate(profile.birthday)} /> : null}
              <Row label="Account" value={ROLE_LABEL[profile?.role ?? 'customer']} />
              <Button title={isStaff ? 'Open dashboard' : 'My orders'} onPress={() => router.push('/orders')} />
              <Button title="Log out" variant="outline" onPress={confirmLogout} />
              {profile?.role === 'customer' && (
                <Button title={deletionSent ? 'Deletion requested ✓' : 'Delete my account'} variant="danger" disabled={deletionSent} onPress={confirmDelete} />
              )}
              {deletionSent ? (
                <Text style={styles.small}>
                  We will delete your account and personal data within 7 days. Order records are kept for accounts, without your
                  name, phone or address.
                </Text>
              ) : null}
            </Card>
          )}

          <Card>
            <Text style={styles.section}>Contact the shop</Text>
            <Text style={styles.body}>{business.address}</Text>
            <Text style={styles.muted}>{business.hours}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Call" variant="outline" onPress={() => callPhone(business.phones[0])} style={{ flex: 1 }} />
              <Button title="WhatsApp" variant="whatsapp" onPress={() => openWhatsApp(`Hi ${business.name}!`)} style={{ flex: 1 }} />
            </View>
            <Button title="Open in Maps" variant="outline" onPress={() => Linking.openURL(business.mapsUrl)} />
            <Button title="Privacy Policy" variant="outline" onPress={() => Linking.openURL('https://cakehousekmp.in/privacy-policy')} />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  wrap: { padding: 16, gap: 16, paddingBottom: 40, maxWidth: 700, width: '100%', alignSelf: 'center' },
  logo: { width: 84, height: 84, borderRadius: 42 },
  title: { fontSize: 26, fontWeight: '800', color: C.brown },
  section: { fontSize: 17, fontWeight: '800', color: C.brown },
  body: { fontSize: 15, color: C.ink, lineHeight: 21 },
  muted: { color: C.muted, fontSize: 15 },
  small: { color: C.muted, fontSize: 13 },
});
