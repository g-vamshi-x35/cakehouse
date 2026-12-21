import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as IntentLauncher from 'expo-intent-launcher';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Centered, Chip, Row } from '@/components/ui';
import { SITE_URL } from '@/lib/account';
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

// PhonePe and Google Pay block payments that another app starts with a
// pre-filled link to a shop's QR ("payment declined for security reasons").
// So we copy the shop's UPI ID and open the app itself: the customer pastes
// the ID and types ₹100, the same as paying any shop — this always works.
const UPI_APPS = {
  phonepe: { name: 'PhonePe', pkg: 'com.phonepe.app', how: 'tap “To Mobile Number / UPI ID”' },
  gpay: { name: 'Google Pay', pkg: 'com.google.android.apps.nbu.paisa.user', how: 'tap “Pay UPI ID or number”' },
} as const;

const CANCEL_REASONS = ['Ordered by mistake', 'Change of plans', 'Want to change the order', "Delivery time doesn't suit me"] as const;

export default function OrderPlacedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Confirmation | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [claimedPaid, setClaimedPaid] = useState(false);
  const [upiError, setUpiError] = useState('');
  const [payHelp, setPayHelp] = useState('');
  const [copied, setCopied] = useState(false);
  const [onlinePay, setOnlinePay] = useState<'phonepe' | 'razorpay' | null>(null);
  const [payingOnline, setPayingOnline] = useState(false);
  const [onlineError, setOnlineError] = useState('');

  // Online payment (PhonePe gateway: any UPI app or card, confirmed
  // automatically). Shown only once the shop has switched it on.
  useEffect(() => {
    fetch(`${SITE_URL}/api/payments/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setOnlinePay(c?.phonepe ? 'phonepe' : c?.razorpay ? 'razorpay' : null))
      .catch(() => setOnlinePay(null));
  }, []);


  const load = useCallback(
    () =>
      supabase
        .rpc('get_order_confirmation', { p_order_id: id })
        .then(({ data }) => {
          if (data) setOrder(data as Confirmation);
        })
        .then(() => supabase.from('orders').select('order_status').eq('id', id).maybeSingle())
        .then(({ data }) => setStatus((data?.order_status as string | undefined) ?? null))
        .then(() => setLoading(false)),
    [id]
  );

  useEffect(() => {
    load();
  }, [load]);

  async function cancelOrder() {
    setCancelling(true);
    setCancelError('');
    const { error } = await supabase.rpc('cancel_my_order', { p_order_id: id, p_reason: cancelReason });
    setCancelling(false);
    if (error) return setCancelError(error.message || 'Could not cancel. Please call the shop.');
    setCancelOpen(false);
    load();
  }

  async function payOnline() {
    if (onlinePay !== 'phonepe') {
      await WebBrowser.openBrowserAsync(`${SITE_URL}/checkout/success/${id}`);
      return load();
    }
    setPayingOnline(true);
    setOnlineError('');
    try {
      const res = await fetch(`${SITE_URL}/api/payments/phonepe/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.redirectUrl) {
        setOnlineError(data.error ?? 'Could not start payment. Please try again or use the QR below.');
        return;
      }
      // PhonePe's page opens in the browser; it hands off to PhonePe / GPay /
      // any UPI app and comes back. Then we ask the server to check with PhonePe.
      await WebBrowser.openBrowserAsync(data.redirectUrl);
      const check = await fetch(`${SITE_URL}/api/payments/phonepe/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: id }),
      })
        .then((r) => r.json())
        .catch(() => ({ state: 'pending' }));
      if (check.state === 'failed') setOnlineError("The payment didn't go through and no money was taken. Please try again.");
      else if (check.state !== 'paid') setOnlineError("We're still waiting for PhonePe to confirm. If money was taken, your order confirms automatically — please don't pay twice.");
    } catch {
      setOnlineError('Could not open PhonePe. Please check your internet and try again.');
    } finally {
      setPayingOnline(false);
      load();
    }
  }

  // While the advance is waiting for staff to check it, look again every few
  // seconds so the confirmation appears as soon as they verify the payment.
  const cancelled = status === 'cancelled';
  const canCancel = status === 'pending' || status === 'confirmed';
  const waiting = order?.payment_status === 'advance_pending' && !cancelled;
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

  async function copyUpiId() {
    await Clipboard.setStringAsync(UPI_ID).catch(() => {});
    setCopied(true);
  }

  async function openApp(which: keyof typeof UPI_APPS) {
    const app = UPI_APPS[which];
    setUpiError('');
    await copyUpiId();
    setPayHelp(`UPI ID copied. In ${app.name}, ${app.how}, paste ${UPI_ID}, enter ₹${advance} and pay. Then come back here.`);
    try {
      if (Platform.OS !== 'android') throw new Error('not android');
      IntentLauncher.openApplication(app.pkg);
    } catch {
      try {
        await Linking.openURL(UPI_PAY_LINK);
      } catch {
        setUpiError(`${app.name} isn't installed. Open any UPI app, pay ₹${advance} to the UPI ID below, or scan the QR from another phone.`);
      }
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {/* Heading: success is only shown for Pay Later or a payment staff have verified. */}
      {cancelled ? (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Text style={styles.title}>Order #{order.order_number}</Text>
        </View>
      ) : payLater || verified ? (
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
          {onlinePay && (
            <>
              <Button
                title={payingOnline ? 'Opening payment…' : `Pay ₹${advance} online (UPI / Card)`}
                onPress={payOnline}
                disabled={payingOnline}
                style={{ alignSelf: 'stretch' }}
              />
              {onlineError ? <Text style={styles.error}>{onlineError}</Text> : null}
              <Text style={styles.muted}>confirmed instantly · or pay by UPI ID / QR below</Text>
            </>
          )}
          <Button title="Pay with PhonePe" onPress={() => openApp('phonepe')} style={{ alignSelf: 'stretch', backgroundColor: '#5f259f', borderColor: '#5f259f' }} />
          <Button title="Pay with Google Pay" onPress={() => openApp('gpay')} style={{ alignSelf: 'stretch', backgroundColor: '#1a73e8', borderColor: '#1a73e8' }} />
          {payHelp ? <Text style={styles.help}>{payHelp}</Text> : null}
          {upiError ? <Text style={styles.error}>{upiError}</Text> : null}
          <Text style={styles.muted}>or scan this QR from another phone</Text>
          <Image source={QR} style={styles.qr} contentFit="contain" alt="Cake House UPI QR code" />
          <Text style={styles.body} selectable>
            UPI ID: <Text style={{ fontWeight: '800' }}>{UPI_ID}</Text>
          </Text>
          <Button title={copied ? 'UPI ID copied ✓' : 'Copy UPI ID'} variant="outline" onPress={copyUpiId} style={styles.full} />
          <View style={styles.steps}>
            <Text style={styles.stepText}>1. Tap PhonePe or Google Pay (the UPI ID is copied for you)</Text>
            <Text style={styles.stepText}>2. Choose “Pay to UPI ID”, paste it, enter ₹{advance} and pay</Text>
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

      {cancelled && (
        <Card style={{ backgroundColor: C.redBg }}>
          <Text style={[styles.payTitle, { color: C.red }]}>This order was cancelled</Text>
          {(order.payment_status === 'advance_paid' || order.payment_status === 'paid_full') && (
            <Text style={[styles.body, { textAlign: 'center' }]}>Your payment will be refunded by the shop.</Text>
          )}
        </Card>
      )}

      {canCancel && !cancelOpen && (
        <Button title="Cancel order" variant="outline" onPress={() => setCancelOpen(true)} style={{ borderColor: C.red }} />
      )}
      {canCancel && cancelOpen && (
        <Card style={{ backgroundColor: C.white, gap: 10 }}>
          <Text style={styles.payTitle}>Cancel this order?</Text>
          <Text style={styles.muted}>Why are you cancelling?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {CANCEL_REASONS.map((r) => (
              <Chip key={r} label={r} selected={cancelReason === r} onPress={() => setCancelReason(r)} />
            ))}
          </View>
          {(order.payment_status === 'advance_paid' || order.payment_status === 'paid_full') && (
            <Text style={styles.body}>Your advance will be refunded by the shop.</Text>
          )}
          {cancelError ? <Text style={styles.error}>{cancelError}</Text> : null}
          <Button title="Yes, cancel order" onPress={cancelOrder} loading={cancelling} style={{ backgroundColor: C.red, borderColor: C.red }} />
          <Button title="Keep my order" variant="outline" onPress={() => setCancelOpen(false)} disabled={cancelling} />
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
  help: { fontSize: 14, color: C.brown, fontWeight: '700', textAlign: 'center', backgroundColor: C.amberBg, borderRadius: R.md, padding: 10, alignSelf: 'stretch' },
  steps: { alignSelf: 'stretch', gap: 4, backgroundColor: C.page, borderRadius: R.md, padding: 12 },
  stepText: { fontSize: 14, color: C.ink },
  error: { color: C.red, fontSize: 13, textAlign: 'center' },
});
