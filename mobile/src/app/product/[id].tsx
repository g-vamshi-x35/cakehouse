import { isValidName, normalizePhone, onlyNameChars, onlyPhoneDigits } from '@/lib/account';
import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Centered, Chip, Field, Row } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { business, openWhatsApp } from '@/lib/business';
import { ADVANCE_AMOUNT, quoteDelivery } from '@/lib/delivery';
import { imageSource } from '@/lib/images';
import { fetchProduct, type Product } from '@/lib/products';
import { supabase } from '@/lib/supabase';
import { C, R } from '@/lib/theme';

const MIN_LEAD_HOURS = 3;
const SLOTS = ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function slotLabel(t: string) {
  const [h] = t.split(':').map(Number);
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <View style={styles.stepNum}>
          <Text style={styles.stepNumText}>{n}</Text>
        </View>
        <Text style={styles.stepTitle}>{title}</Text>
      </View>
      <View style={{ gap: 12 }}>{children}</View>
    </View>
  );
}

function PayOption({
  selected,
  title,
  sub,
  onPress,
}: {
  selected: boolean;
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.payOpt, selected && styles.payOptOn]}>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.payTitle}>{title}</Text>
        <Text style={styles.paySub}>{sub}</Text>
      </View>
    </Pressable>
  );
}

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, session } = useAuth();
  const insets = useSafeAreaInsets();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);

  const [weight, setWeight] = useState<string | null>(null);
  const [flavour, setFlavour] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [message, setMessage] = useState('');
  // null = not typed yet, so the signed-in customer's details show as defaults.
  const [nameInput, setName] = useState<string | null>(null);
  const [phoneInput, setPhone] = useState<string | null>(null);
  const name = nameInput ?? profile?.full_name ?? '';
  const phone = phoneInput ?? profile?.phone ?? '';
  const [now] = useState(() => Date.now());
  const [address, setAddress] = useState('');
  const [instructions, setInstructions] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [coupon, setCoupon] = useState('');
  const [payMode, setPayMode] = useState<'advance' | 'later'>('advance');
  const [quote, setQuote] = useState<{ charge: number; location: string | null; for: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchProduct(id)
      .then((p) => {
        setProduct(p);
        if (p?.weights.length) setWeight(p.weights[0].label);
        if (p?.flavours.length) setFlavour(p.flavours[0]);
      })
      .catch(() => setProduct(null))
      .finally(() => setLoading(false));
  }, [id]);

  // Delivery charge from the owner's list (database), checked shortly after typing stops.
  useEffect(() => {
    const a = address.trim();
    if (!a) return;
    const t = setTimeout(() => {
      quoteDelivery(a).then((q) => q && setQuote({ ...q, for: a }));
    }, 600);
    return () => clearTimeout(t);
  }, [address]);

  const days = useMemo(() => {
    const out: { value: string; label: string; sub: string }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      out.push({
        value: ymd(d),
        label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
        sub: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      });
    }
    return out;
  }, [now]);

  const slotOk = (d: string, t: string) => new Date(`${d}T${t}:00`).getTime() - now >= MIN_LEAD_HOURS * 3600 * 1000;

  if (loading) {
    return (
      <Centered>
        <Text style={styles.muted}>Loading…</Text>
      </Centered>
    );
  }
  if (!product) {
    return (
      <Centered>
        <Text style={styles.muted}>This item is no longer available.</Text>
        <Button title="Back to menu" onPress={() => router.back()} />
      </Centered>
    );
  }

  const unit = product.weights.length ? product.weights.find((w) => w.label === weight)?.price ?? 0 : product.price;
  const subtotal = unit * qty;
  const quoteReady = quote != null && quote.for === address.trim();
  const delivery = address.trim() && quoteReady ? quote.charge : 0;
  const total = subtotal + delivery;
  const advance = payMode === 'later' ? 0 : Math.min(ADVANCE_AMOUNT, total);
  const needsSchedule = product.isCake;
  const src = imageSource(product.image);

  async function placeOrder() {
    if (!product) return;
    setError('');
    if (!name.trim() || !phone.trim() || !address.trim()) {
      setError('Please fill in your name, phone number and delivery address.');
      return;
    }
    if (!isValidName(name)) {
      setError('Please enter your name using letters only.');
      return;
    }
    if (!normalizePhone(phone)) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (needsSchedule && (!date || !time)) {
      setError('Please choose a delivery date and time.');
      return;
    }
    setSubmitting(true);
    const { data, error: rpcError } = await supabase.rpc('place_quick_order', {
      p_product_id: product.id,
      p_weight_label: weight ?? '',
      p_flavour: flavour ?? '',
      p_custom_message: message,
      p_qty: qty,
      p_customer_name: name.trim(),
      p_phone: normalizePhone(phone) ?? phone.trim(),
      p_address: address.trim(),
      p_instructions: instructions,
      p_event_date: date,
      p_event_time: time,
      p_payment_method: payMode === 'later' ? 'pay_later' : 'qr_manual',
      p_coupon_code: coupon,
      p_delivery_charge: 0, // the database applies the owner's delivery charges
      p_distance_km: null,
      p_lat: null,
      p_lng: null,
    });
    setSubmitting(false);
    const row = Array.isArray(data) ? data[0] : data;
    if (rpcError || !row) {
      const msg = rpcError?.message ?? '';
      setError(/^(Please|Quantity|This item|Too many)/.test(msg) ? msg : 'Could not place your order. Please check your internet and try again.');
      return;
    }
    router.replace({ pathname: '/order-placed/[id]', params: { id: row.order_id } });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: product.name }} />
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
        <View style={styles.headRow}>
          {src ? (
            <Image source={src} style={styles.thumb} contentFit="cover" alt={product.name} transition={150} />
          ) : (
            <View style={[styles.thumb, styles.noImg]}>
              <Text style={{ fontSize: 40 }}>🎂</Text>
            </View>
          )}
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.title}>{product.name}</Text>
            <Text style={styles.price}>₹{unit}</Text>
            <Text style={styles.badge}>100% Eggless</Text>
          </View>
        </View>
        {product.description ? <Text style={styles.desc}>{product.description}</Text> : null}
        {product.note ? <Text style={styles.note}>{product.note}</Text> : null}

        <Step n={1} title={product.isCake ? 'Choose your cake' : 'Choose quantity'}>
          {product.weights.length > 0 && (
            <View style={styles.wrapRow}>
              {product.weights.map((w) => (
                <Chip key={w.label} label={w.label} sub={`₹${w.price}`} selected={weight === w.label} onPress={() => setWeight(w.label)} />
              ))}
            </View>
          )}
          {product.flavours.length > 1 && (
            <View style={styles.wrapRow}>
              {product.flavours.map((f) => (
                <Chip key={f} label={f} selected={flavour === f} onPress={() => setFlavour(f)} />
              ))}
            </View>
          )}
          <View style={styles.qtyRow}>
            <Text style={styles.label}>Quantity</Text>
            <View style={styles.qtyBox}>
              <Pressable accessibilityLabel="Decrease quantity" style={styles.qtyBtn} onPress={() => setQty((q) => Math.max(1, q - 1))}>
                <Text style={styles.qtyBtnText}>−</Text>
              </Pressable>
              <Text style={styles.qty}>{qty}</Text>
              <Pressable accessibilityLabel="Increase quantity" style={styles.qtyBtn} onPress={() => setQty((q) => Math.min(50, q + 1))}>
                <Text style={styles.qtyBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
          {product.isCake && (
            <Field label="Message on cake (optional)" value={message} onChangeText={setMessage} placeholder='e.g. "Happy Birthday Aarav"' maxLength={60} />
          )}
        </Step>

        <Step n={2} title="Your details">
          <Field label="Your name" value={name} onChangeText={(t) => setName(onlyNameChars(t))} maxLength={60} autoComplete="name" textContentType="name" />
          <Field label="Mobile number" value={phone} onChangeText={(t) => setPhone(onlyPhoneDigits(t))} keyboardType="number-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="10-digit mobile number" />
          <Field label="Delivery address" value={address} onChangeText={setAddress} multiline placeholder="House, street, village / area" autoComplete="street-address" />
          {address.trim() ? (
            <Text style={styles.deliveryNote}>
              {quoteReady ? (quote.location ? `Delivery to ${quote.location}: ₹${quote.charge}` : `Delivery: ₹${quote.charge}`) : 'Checking delivery charge…'}
            </Text>
          ) : null}
        </Step>

        {needsSchedule && (
          <Step n={3} title="When do you need it?">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((d) => (
                <Chip
                  key={d.value}
                  label={d.label}
                  sub={d.sub}
                  selected={date === d.value}
                  onPress={() => {
                    setDate(d.value);
                    if (time && !slotOk(d.value, time)) setTime(null);
                  }}
                />
              ))}
            </ScrollView>
            {date ? (
              <>
                <View style={styles.wrapRow}>
                  {SLOTS.filter((t) => slotOk(date, t)).map((t) => (
                    <Chip key={t} label={slotLabel(t)} selected={time === t} onPress={() => setTime(t)} />
                  ))}
                </View>
                {SLOTS.every((t) => !slotOk(date, t)) && (
                  <Text style={styles.note}>No times left today — please order at least {MIN_LEAD_HOURS} hours ahead.</Text>
                )}
              </>
            ) : (
              <Text style={styles.muted}>Pick a day, then a time.</Text>
            )}
          </Step>
        )}

        <Step n={needsSchedule ? 4 : 3} title="How would you like to pay?">
          <PayOption
            selected={payMode === 'advance'}
            title={`Pay ₹${Math.min(ADVANCE_AMOUNT, total)} advance now`}
            sub="UPI QR · PhonePe · Google Pay — rest on delivery"
            onPress={() => setPayMode('advance')}
          />
          <PayOption
            selected={payMode === 'later'}
            title="Pay Later"
            sub={`No advance — pay the full ₹${total} on delivery`}
            onPress={() => setPayMode('later')}
          />
          <Card>
            <Row label={`${product.name}${weight ? ` (${weight})` : ''} × ${qty}`} value={`₹${subtotal}`} />
            <Row label="Delivery" value={address.trim() ? (quoteReady ? `₹${delivery}` : '…') : 'Add address'} />
            <Row label="Total" value={`₹${total}`} strong />
            <Row label="Pay now" value={`₹${advance}`} />
            <Row label="Pay on delivery" value={`₹${total - advance}`} />
          </Card>
          <Field label="Special instructions (optional)" value={instructions} onChangeText={setInstructions} />
          <Field label="Coupon code (optional)" value={coupon} onChangeText={setCoupon} autoCapitalize="characters" />
        </Step>

        {!session && <Text style={styles.muted}>Ordering as a guest. Log in from the Account tab to see your orders in the app.</Text>}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Button
          title="Order on WhatsApp instead"
          variant="outline"
          onPress={() =>
            openWhatsApp(
              `Hi ${business.name}! I'd like to order ${product.name}${weight ? ` (${weight})` : ''}${flavour ? `, ${flavour}` : ''} × ${qty}.`
            )
          }
        />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.footTotal}>₹{total}</Text>
          <Text style={styles.footSub}>{payMode === 'later' ? 'Pay on delivery' : `Pay ₹${advance} now`}</Text>
        </View>
        <Button
          title={payMode === 'later' ? 'Place order' : `Place order · Pay ₹${advance}`}
          onPress={placeOrder}
          loading={submitting}
          style={{ flex: 1.6 }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 16, paddingBottom: 32, maxWidth: 700, width: '100%', alignSelf: 'center' },
  headRow: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  thumb: { width: 110, height: 110, borderRadius: R.lg, borderCurve: 'continuous' },
  noImg: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.cream },
  title: { fontSize: 22, fontWeight: '800', color: C.ink },
  price: { fontSize: 22, fontWeight: '800', color: C.rose },
  badge: { alignSelf: 'flex-start', backgroundColor: C.greenBg, color: C.green, fontSize: 12, fontWeight: '800', paddingHorizontal: 10, paddingVertical: 3, borderRadius: R.pill, overflow: 'hidden' },
  desc: { fontSize: 15, color: C.ink, lineHeight: 22 },
  note: { fontSize: 14, color: C.amber, fontWeight: '600' },
  muted: { color: C.muted, fontSize: 14 },
  label: { color: C.brown, fontWeight: '700', fontSize: 15 },
  step: { backgroundColor: C.white, borderRadius: R.lg, padding: 16, gap: 14, borderCurve: 'continuous', borderWidth: 1, borderColor: C.border },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.rose, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: C.white, fontWeight: '800', fontSize: 15 },
  stepTitle: { fontSize: 18, fontWeight: '800', color: C.brown },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  qtyBox: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  qtyBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: C.border, alignItems: 'center', justifyContent: 'center', backgroundColor: C.creamLight },
  qtyBtnText: { fontSize: 22, fontWeight: '800', color: C.brown },
  qty: { fontSize: 20, fontWeight: '800', color: C.ink, minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
  deliveryNote: { color: C.green, fontWeight: '700', fontSize: 14 },
  payOpt: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: R.md, borderWidth: 2, borderColor: C.border, backgroundColor: C.creamLight },
  payOptOn: { borderColor: C.rose, backgroundColor: '#fbefe9' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.muted, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: C.rose },
  radioDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.rose },
  payTitle: { fontSize: 16, fontWeight: '800', color: C.ink },
  paySub: { fontSize: 13, color: C.muted },
  error: { color: C.red, backgroundColor: C.redBg, padding: 12, borderRadius: 12, fontWeight: '600' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.border,
    boxShadow: '0 -6px 20px rgba(43,26,21,0.08)',
  },
  footTotal: { fontSize: 22, fontWeight: '800', color: C.brown, fontVariant: ['tabular-nums'] },
  footSub: { fontSize: 13, color: C.muted },
});
