import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Centered, Row } from '@/components/ui';
import { business, openWhatsApp } from '@/lib/business';
import { UPI_ID, UPI_PAY_LINK } from '@/lib/delivery';
import { formatDate, paymentLabel, type PaymentMethod, type PaymentStatus } from '@/lib/orders';
import { supabase } from '@/lib/supabase';
import { C, R } from '@/lib/theme';

const QR = require('../../../assets/images/upi-qr.jpg');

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

export default function OrderPlacedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Confirmation | null>(null);
  const [loading, setLoading] = useState(true);
  const [upiError, setUpiError] = useState('');

  useEffect(() => {
    supabase
      .rpc('get_order_confirmation', { p_order_id: id })
      .then(({ data }) => setOrder((data as Confirmation | null) ?? null))
      .then(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <Centered>
        <Text style={styles.muted}>Loading your order…</Text>
      </Centered>
    );
  }

  const payLater = order?.payment_method === 'cod';
  const needsAdvance = order?.payment_status === 'advance_pending';
  const remaining = order ? Math.max(0, Number(order.total) - Number(order.advance_amount)) : 0;

  async function openUpi() {
    setUpiError('');
    try {
      await Linking.openURL(UPI_PAY_LINK);
    } catch {
      setUpiError('No UPI app found. Please scan the QR from another phone, or pay to the UPI ID.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Text style={{ fontSize: 54 }}>🎉</Text>
        <Text style={styles.title}>Thank you!</Text>
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          {payLater
            ? 'Your order is confirmed. Please pay the full amount when it is delivered.'
            : needsAdvance
              ? `Your order is placed. Pay the ₹${order?.advance_amount ?? 100} advance below — we confirm it once we see your payment.`
              : 'Your order has been placed.'}
        </Text>
      </View>

      {order && (
        <Card>
          <Row label="Order" value={`#${order.order_number}`} strong />
          {order.items.map((i, n) => (
            <Row key={n} label={[i.product_name, i.weight_label, i.flavour].filter(Boolean).join(' · ')} value={`× ${i.quantity}`} />
          ))}
          {order.event_date ? <Row label="Delivery date" value={formatDate(order.event_date)} /> : null}
          <Row label="Delivery charge" value={`₹${order.delivery_charge}`} />
          <Row label="Total" value={`₹${order.total}`} strong />
          <Row label={payLater ? 'Pay on delivery' : 'Advance'} value={payLater ? `₹${order.total}` : `₹${order.advance_amount}`} />
          {!payLater && <Row label="Pay on delivery" value={`₹${remaining}`} />}
          <Row label="Payment" value={paymentLabel(order.payment_status, order.payment_method)} />
        </Card>
      )}

      {needsAdvance && (
        <Card style={{ backgroundColor: C.white, alignItems: 'center' }}>
          <Text style={styles.payTitle}>Pay ₹{order?.advance_amount} advance</Text>
          <Button title="Open UPI app to pay" onPress={openUpi} style={{ alignSelf: 'stretch', backgroundColor: '#5f259f', borderColor: '#5f259f' }} />
          {upiError ? <Text style={styles.error}>{upiError}</Text> : null}
          <Text style={styles.muted}>or scan this QR from another phone</Text>
          <Image source={QR} style={styles.qr} contentFit="contain" alt="Cake House UPI QR code" />
          <Text style={styles.body} selectable>
            UPI ID: <Text style={{ fontWeight: '800' }}>{UPI_ID}</Text>
          </Text>
          <View style={styles.steps}>
            <Text style={styles.stepText}>1. Open PhonePe or Google Pay → Scan QR</Text>
            <Text style={styles.stepText}>2. Enter ₹{order?.advance_amount} and pay to “{business.name}”</Text>
            <Text style={styles.stepText}>3. Send the payment screenshot on WhatsApp</Text>
          </View>
        </Card>
      )}

      <Button
        title={needsAdvance ? 'Send payment screenshot on WhatsApp' : 'Message us on WhatsApp'}
        variant="whatsapp"
        onPress={() =>
          openWhatsApp(
            needsAdvance
              ? `Hi ${business.name}! I placed order #${order?.order_number ?? ''} in the app and paid the ₹${order?.advance_amount ?? 100} advance. Sending the screenshot.`
              : `Hi ${business.name}! I placed order #${order?.order_number ?? ''} in the app.`
          )
        }
      />
      <Button title="Back to menu" variant="outline" onPress={() => router.dismissTo('/')} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16, paddingBottom: 40, maxWidth: 700, width: '100%', alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: C.brown },
  muted: { color: C.muted, fontSize: 15 },
  payTitle: { fontSize: 20, fontWeight: '800', color: C.brown },
  body: { fontSize: 15, color: C.ink, lineHeight: 22 },
  qr: { width: 240, height: 320, borderRadius: R.md },
  steps: { alignSelf: 'stretch', gap: 4, backgroundColor: C.page, borderRadius: R.md, padding: 12 },
  stepText: { fontSize: 14, color: C.ink },
  error: { color: C.red, fontSize: 13, textAlign: 'center' },
});
