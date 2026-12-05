import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { OrderStatus } from './orders';
import { supabase } from './supabase';

export type ActiveOrder = { id: string; order_number: string; order_status: OrderStatus };

/** The signed-in customer's orders that are not delivered or cancelled yet (newest first). */
export function useActiveOrders(userId: string | null | undefined, enabled = true) {
  const [orders, setOrders] = useState<ActiveOrder[]>([]);
  useFocusEffect(
    useCallback(() => {
      if (!userId || !enabled) return;
      let alive = true;
      supabase
        .from('orders')
        .select('id, order_number, order_status')
        .eq('customer_id', userId)
        .not('order_status', 'in', '(delivered,cancelled)')
        .order('created_at', { ascending: false })
        .limit(10)
        .then(({ data }) => {
          if (alive) setOrders((data as ActiveOrder[] | null) ?? []);
        });
      return () => {
        alive = false;
      };
    }, [userId, enabled])
  );
  return orders;
}
