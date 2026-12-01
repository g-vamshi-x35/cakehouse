import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Centered, Row } from '@/components/ui';
import { business, openWhatsApp } from '@/lib/business';
import { UPI_ID, UPI_PAY_LINK } from '@/lib/delivery';
import { formatDate, paymentLabel, type PaymentMethod, type PaymentStatus } from '@/lib/orders';
import { supabase } from '@/lib/supabase';
import { C, R } from '@/lib/theme';

const QR = require('../../../assets/images/upi-qr.jpg');
const CHECK_EVERY_MS = 8000;

type Confirmation = {
  order_number: string;
  customer_name: string;
  total: number;
  advance_amount: number;
  delivery_charge: number;
  delivery_address: string;
  event_date: string | null;
  event_time?: string | null;
  payment_status: PaymentStatus;
  payment_method?: PaymentMethod;
  items: { product_name: string; weight_label: string | null; flavour: string | null; quantity: number }[];
};

// The same signed PhonePe merchant QR, opened in a specific app (falls back to
// the phone's UPI app chooser if that app isn't installed).
const UPI_QUERY = UPI_PAY_LINK.slice(UPI_PAY_LINK.indexOf('?'));
const APP_LINKS = {
  phonepe: `phonepe://pay${UPI_QUERY}`,
  gpay: `tez://upi/pay${UPI_QUERY}`,
  any: UPI_PAY_LINK,
};

export default function OrderPlacedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Confirmation | null>(null);
  const [loading, setLoading] = useState(true);
  const [claimedPaid, setClaimedPaid] = useState(false);
  const [upiError, setUpiError] = useState('');

  const load = useCallback(
    () =>
      supabase
        .rpc('get_order_confirmation', { p_order_id: id })
        .then(({ data }) => {
          if (data) setOrder(data as Confirmation);
        })
        .then(() => setLoading(false)),
    [id]
  );

  useEffect(() => {
    load();
  }, [load]);

  // While the advance is waiting for staff to check it, look again every few
  // seconds so the confirmation appears as soon as they verify the payment.
  const waiting = order?.payment_status === 'advance_pending';
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(load, CHECK_EVERY_MS);
    return () => clearInterval(t);
  }, [waiting, load]);

  if (loading) {
    return (
      <Centered>
        <Text style={styles.muted}>Loading your order…</Text>
      </Centered>
    );
  }
  if (!order) {
    return (
      <Centered>
        <Text style={styles.muted}>We couldn&apos;t load this order. Check your internet and try again.</Text>
        <Button title="Try again" onPress={load} />
      </Centered>
    );
  }

  const total = Number(order.total);
  const advance = Number(order.advance_amount);
  const payLater = order.payment_method === 'cod';
  const verified = order.payment_status === 'advance_paid' || order.payment_status === 'paid_full';
  const remaining = order.payment_status === 'paid_full' ? 0 : payLater ? total : Math.max(0, total - advance);

  async function openApp(which: keyof typeof APP_LINKS) {
    setUpiError('');
    try {
      await Linking.openURL(APP_LINKS[which]);
    } catch {
      try {
        await Linking.openURL(APP_LINKS.any);
      } catch {
        setUpiError('No UPI app found on this phone. Scan the QR from another phone, or pay to the UPI ID below.');
      }
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {/* Heading: success is only shown for Pay Later or a payment staff have verified. */}
      {payLater || verified ? (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 54 }}>🎉</Text>
          <Text style={styles.title}>Thank you!</Text>
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            {verified
              ? `We received your ₹${advance} advance. Your order is confirmed.`
              : 'Your order is confirmed. Please pay the full amount when it is delivered.'}
          </Text>
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 46 }}>💳</Text>
          <Text style={styles.title}>Pay ₹{advance} to confirm</Text>
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            Order #{order.order_number} is saved. It is confirmed after we receive your ₹{advance} advance.
          </Text>
        </View>
      )}

      <Card>
        <Row label="Order" value={`#${order.order_number}`} strong />
        {order.items.map((i, n) => (
          <Row key={n} label={[i.product_name, i.weight_label, i.flavour].filter(Boolean).join(' · ')} value={`× ${i.quantity}`} />
        ))}
        {order.event_date ? <Row label="Delivery date" value={formatDate(order.event_date)} /> : null}
        <Row label="Delivery charge" value={`₹${order.delivery_charge}`} />
        <Row label="Total" value={`₹${total}`} strong />
        {payLater ? (
          <Row label="Advance" value="₹0 (Pay Later)" />
        ) : (
          <Row label={verified ? 'Advance received' : 'Advance to pay now'} value={`₹${advance}`} />
        )}
        <Row label="Pay on delivery" value={`₹${remaining}`} strong />
        <Row label="Payment" value={paymentLabel(order.payment_status, order.payment_method)} />
      </Card>

      {waiting && !claimedPaid && (
        <Card style={{ backgroundColor: C.white, alignItems: 'center' }}>
          <Text style={styles.payTitle}>Pay ₹{advance} advance</Text>
          <Button title="Pay with PhonePe" onPress={() => openApp('phonepe')} style={{ alignSelf: 'stretch', backgroundColor: '#5f259f', borderColor: '#5f259f' }} />
          <Button title="Pay with Google Pay" onPress={() => openApp('gpay')} style={{ alignSelf: 'stretch', backgroundColor: '#1a73e8', borderColor: '#1a73e8' }} />
          <Button title="Other UPI app" variant="outline" onPress={() => openApp('any')} style={styles.full} />
          {upiError ? <Text style={styles.error}>{upiError}</Text> : null}
          <Text style={styles.muted}>or scan this QR from another phone</Text>
          <Image source={QR} style={styles.qr} contentFit="contain" alt="Cake House UPI QR code" />
          <Text style={styles.body} selectable>
            UPI ID: <Text style={{ fontWeight: '800' }}>{UPI_ID}</Text>
          </Text>
          <View style={styles.steps}>
            <Text style={styles.stepText}>1. Tap PhonePe or Google Pay (or scan the QR)</Text>
            <Text style={styles.stepText}>2. Enter ₹{advance} and pay to “{business.name}”</Text>
            <Text style={styles.stepText}>3. Come back here and tap “I&apos;ve paid”</Text>
          </View>
          <Button title="I've paid" onPress={() => setClaimedPaid(true)} style={styles.full} />
        </Card>
      )}

      {waiting && claimedPaid && (
        <Card style={{ backgroundColor: C.amberBg, alignItems: 'center' }}>
          <ActivityIndicator color={C.amber} />
          <Text style={[styles.payTitle, { color: C.amber }]}>Waiting for payment verification</Text>
          <Text style={[styles.body, { textAlign: 'center' }]}>
            Our team is checking your ₹{advance} payment. This screen updates by itself — you can also find it later in
            the Orders tab.
          </Text>
          <Button title="Send payment screenshot on WhatsApp" variant="whatsapp" style={styles.full}
            onPress={() => openWhatsApp(`Hi ${business.name}! I paid the ₹${advance} advance for order #${order.order_number}. Sending the screenshot.`)} />
          <Button title="I haven't paid yet — show QR again" variant="outline" style={styles.full} onPress={() => setClaimedPaid(false)} />
        </Card>
      )}

      {!waiting && (
        <Button
          title="Message us on WhatsApp"
          variant="whatsapp"
          onPress={() => openWhatsApp(`Hi ${business.name}! About my order #${order.order_number}.`)}
        />
      )}
      <Button title="Back to menu" variant="outline" onPress={() => router.dismissTo('/')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16, paddingBottom: 40, maxWidth: 700, width: '100%', alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: C.brown, textAlign: 'center' },
  muted: { color: C.muted, fontSize: 15 },
  payTitle: { fontSize: 20, fontWeight: '800', color: C.brown, textAlign: 'center' },
  body: { fontSize: 15, color: C.ink, lineHeight: 22 },
  full: { alignSelf: 'stretch' },
  qr: { width: 240, height: 320, borderRadius: R.md },
  steps: { alignSelf: 'stretch', gap: 4, backgroundColor: C.page, borderRadius: R.md, padding: 12 },
  stepText: { fontSize: 14, color: C.ink },
  error: { color: C.red, fontSize: 13, textAlign: 'center' },
});
