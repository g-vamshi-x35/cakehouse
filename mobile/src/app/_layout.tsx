import { Lato_400Regular, Lato_700Bold, Lato_900Black } from '@expo-google-fonts/lato';
import { PlayfairDisplay_700Bold, useFonts } from '@expo-google-fonts/playfair-display';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';

SplashScreen.preventAutoHideAsync();

function RootStack() {
  const { session, loading, welcomePending } = useAuth();
  const [fontsLoaded, fontError] = useFonts({ PlayfairDisplay_700Bold, Lato_400Regular, Lato_700Bold, Lato_900Black });
  const ready = !loading && (fontsLoaded || !!fontError);

  // Keep the splash screen up until we know whether the customer is signed in
  // (and the brand fonts are ready), so a returning customer goes straight to
  // the home screen with no flicker.
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  const signedIn = !!session && !welcomePending;

  return (
    <Stack
      screenOptions={{
        headerTintColor: C.brown,
        headerStyle: { backgroundColor: C.page },
        headerTitleStyle: { fontWeight: '800' },
        contentStyle: { backgroundColor: C.page },
        headerBackButtonDisplayMode: 'minimal',
      }}>
      {/* The shop: only for signed-in customers and staff. */}
      <Stack.Protected guard={signedIn} redirectTo="/welcome">
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="product/[id]" options={{ title: '' }} />
        <Stack.Screen name="order-placed/[id]" options={{ title: 'Your Order', headerBackVisible: false, gestureEnabled: false }} />
        <Stack.Screen name="staff-order/[id]" options={{ title: 'Order' }} />
        <Stack.Screen name="orders" options={{ title: 'My Orders' }} />
      </Stack.Protected>

      {/* First open / signed out: Welcome → Register or Login. */}
      <Stack.Protected guard={!signedIn} redirectTo="/">
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ title: 'Create account' }} />
        <Stack.Screen name="login" options={{ title: 'Log in' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RootStack />
    </AuthProvider>
  );
}
