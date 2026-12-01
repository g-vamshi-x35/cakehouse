import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '@/components/ui';
import { markWelcomeSeen, welcomeSeen } from '@/lib/account';
import { business } from '@/lib/business';
import { LOGO } from '@/lib/images';
import { C } from '@/lib/theme';

export default function WelcomeScreen() {
  // Welcome is only for the very first open; after logging out, show Login.
  if (welcomeSeen()) return <Redirect href="/login" />;

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.center}>
        <Image source={LOGO} style={styles.logo} contentFit="cover" alt="Cake House logo" />
        <Text style={styles.title}>Welcome to {business.name}</Text>
        <Text style={styles.sub}>Fresh, 100% eggless cakes, pizza & snacks — order in a few taps.</Text>
      </View>
      <View style={{ gap: 12 }}>
        <Button
          title="Get started"
          onPress={() => {
            markWelcomeSeen();
            router.push('/register');
          }}
        />
        <Button
          title="I already have an account"
          variant="outline"
          onPress={() => {
            markWelcomeSeen();
            router.push('/login');
          }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page, padding: 24, justifyContent: 'space-between' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  logo: { width: 140, height: 140, borderRadius: 70 },
  title: { fontSize: 30, fontWeight: '800', color: C.brown, textAlign: 'center' },
  sub: { fontSize: 17, color: C.muted, textAlign: 'center', lineHeight: 24, maxWidth: 320 },
});
