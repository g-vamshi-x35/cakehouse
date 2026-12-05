import { Tabs } from 'expo-router';
import TabBar from '@/components/tab-bar';
import { useActiveOrders } from '@/lib/active-orders';
import { useAuth } from '@/lib/auth';

export default function TabsLayout() {
  const { session, isStaff } = useAuth();
  const active = useActiveOrders(session?.user.id, !isStaff);

  return (
    <Tabs tabBar={(props) => <TabBar {...props} badge={active.length} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="menu" options={{ title: 'Menu' }} />
      <Tabs.Screen name="custom-cake" options={{ title: 'Custom Cake' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}
