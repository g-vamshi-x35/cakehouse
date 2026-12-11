import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Chip, Field } from '@/components/ui';
import { isValidName, normalizePhone, onlyNameChars, onlyPhoneDigits } from '@/lib/account';
import { useAuth } from '@/lib/auth';
import { business, openWhatsApp } from '@/lib/business';
import { supabase } from '@/lib/supabase';
import { C, F, MAX_W, R } from '@/lib/theme';

// Same choices as the website's custom cake form.
const SHAPES = ['Round', 'Square', 'Heart', 'Number / Letter', 'Custom Sculpted'];
const SIZES = ['0.5 kg', '1 kg', '1.5 kg', '2 kg', '3 kg+'];
const FLAVOURS = ['Vanilla', 'Chocolate', 'Butterscotch', 'Black Forest', 'Red Velvet', 'Pineapple'];
const CREAMS = ['Whipped Cream', 'Fondant', 'Buttercream', 'Ganache'];
const TIMES = ['10:00', '12:00', '14:00', '16:00', '18:00', '20:00'];
const MAX_PHOTOS = 6;
const MAX_BYTES = 10 * 1024 * 1024;

type Photo = { uri: string; mimeType: string; status: 'uploading' | 'done' | 'error'; path?: string };

function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const timeLabel = (t: string) => {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
};

/** Uploads to the PRIVATE cake-photos bucket (only staff can view), like the website form. */
async function uploadPhoto(uri: string, mimeType: string): Promise<string> {
  const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : mimeType.includes('heic') ? 'heic' : 'jpg';
  const path = `requests/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const body = await (await fetch(uri)).arrayBuffer();
  if (body.byteLength < 1024) throw new Error('empty file');
  const { error } = await supabase.storage.from('cake-photos').upload(path, body, { contentType: mimeType, upsert: false });
  if (error) throw error;
  return path;
}

export default function CustomCakeScreen() {
  const { profile, session } = useAuth();
  const [now] = useState(() => Date.now());
  const [shape, setShape] = useState('Round');
  const [size, setSize] = useState('1 kg');
  const [flavour, setFlavour] = useState('Chocolate');
  const [cream, setCream] = useState('Whipped Cream');
  const [theme, setTheme] = useState('');
  const [instructions, setInstructions] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [nameInput, setName] = useState<string | null>(null);
  const [phoneInput, setPhone] = useState<string | null>(null);
  const name = nameInput ?? profile?.full_name ?? '';
  const phone = phoneInput ?? profile?.phone ?? '';
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const days = useMemo(() => {
    const out: { value: string; label: string; sub: string }[] = [];
    for (let i = 1; i <= 14; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      out.push({
        value: ymd(d),
        label: i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
        sub: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      });
    }
    return out;
  }, [now]);

  async function addPhotos(source: 'library' | 'camera') {
    setError('');
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) return setError(`You can add up to ${MAX_PHOTOS} photos.`);
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      return setError(source === 'camera' ? 'Please allow camera access to take a photo.' : 'Please allow photo access to choose a picture.');
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, exif: false };
    const res =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync({ ...opts, allowsMultipleSelection: true, selectionLimit: room });
    if (res.canceled) return;
    const picked = res.assets.slice(0, room).filter((a) => {
      if (a.fileSize && a.fileSize > MAX_BYTES) {
        setError('A photo was too large (over 10 MB) and was skipped.');
        return false;
      }
      return true;
    });
    const added: Photo[] = picked.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg', status: 'uploading' }));
    setPhotos((list) => [...list, ...added]);
    for (const p of added) {
      uploadPhoto(p.uri, p.mimeType).then(
        (path) => setPhotos((list) => list.map((x) => (x.uri === p.uri ? { ...x, status: 'done', path } : x))),
        () => {
          setPhotos((list) => list.map((x) => (x.uri === p.uri ? { ...x, status: 'error' } : x)));
          setError("A photo couldn't be uploaded. Remove it and try again.");
        }
      );
    }
  }

  async function submit() {
    setError('');
    if (!session) return setError('Please log in first.');
    if (!isValidName(name)) return setError('Please enter your name using letters only.');
    const phone10 = normalizePhone(phone);
    if (!phone10) return setError('Please enter a valid 10-digit mobile number.');
    if (!date || !time) return setError('Please choose the day and time you need the cake.');
    if (photos.some((p) => p.status === 'uploading')) return setError('Please wait for your photos to finish uploading.');
    setBusy(true);
    const { error: err } = await supabase.from('custom_cake_requests').insert({
      customer_id: session.user.id,
      customer_name: name.trim().slice(0, 80),
      customer_phone: phone10,
      shape,
      size,
      flavour,
      cream_type: cream,
      theme: theme.trim().slice(0, 120) || null,
      instructions: instructions.trim().slice(0, 1000) || null,
      event_date: date,
      event_time: time,
      photo_paths: photos.filter((p) => p.status === 'done' && p.path).map((p) => p.path as string),
    });
    setBusy(false);
    if (err) {
      return setError(/^(Too many|Please)/.test(err.message) ? err.message : 'Could not send your request. Please check your internet and try again.');
    }
    setSent(true);
  }

  if (sent) {
    return (
      <SafeAreaView style={[styles.page, styles.center]}>
        <Text style={{ fontSize: 60 }}>🎂</Text>
        <Text style={styles.title}>Request sent!</Text>
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          Thank you. Our team will look at your idea and send you a price on WhatsApp or a call to {phone}.
        </Text>
        <Button
          title="Design another cake"
          variant="outline"
          onPress={() => {
            setSent(false);
            setPhotos([]);
            setTheme('');
            setInstructions('');
            setDate(null);
            setTime(null);
          }}
          style={{ alignSelf: 'stretch' }}
        />
        <Button title="Back to home" onPress={() => router.navigate('/')} style={{ alignSelf: 'stretch' }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 4 }}>
            <Text style={styles.eyebrow}>Made for your moment</Text>
            <Text style={styles.title}>Design your cake</Text>
            <Text style={styles.muted}>Tell us your idea and add photos. We&apos;ll send you a price — no payment now.</Text>
          </View>

          <Card style={styles.card}>
            <Text style={styles.label}>Shape</Text>
            <View style={styles.row}>{SHAPES.map((s) => <Chip key={s} label={s} selected={shape === s} onPress={() => setShape(s)} />)}</View>
            <Text style={styles.label}>Size</Text>
            <View style={styles.row}>{SIZES.map((s) => <Chip key={s} label={s} selected={size === s} onPress={() => setSize(s)} />)}</View>
            <Text style={styles.label}>Flavour</Text>
            <View style={styles.row}>{FLAVOURS.map((s) => <Chip key={s} label={s} selected={flavour === s} onPress={() => setFlavour(s)} />)}</View>
            <Text style={styles.label}>Cream</Text>
            <View style={styles.row}>{CREAMS.map((s) => <Chip key={s} label={s} selected={cream === s} onPress={() => setCream(s)} />)}</View>
            <Field label="Theme (optional)" value={theme} onChangeText={setTheme} placeholder='e.g. "Spider-Man", "Unicorn"' maxLength={120} />
          </Card>

          <Card style={styles.card}>
            <Text style={styles.label}>Reference photos (optional)</Text>
            <View style={styles.row}>
              {photos.map((p) => (
                <View key={p.uri} style={styles.thumb}>
                  <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" alt="Your reference photo" />
                  {p.status !== 'done' ? (
                    <View style={[styles.thumbCover, p.status === 'error' && { backgroundColor: 'rgba(179,38,30,0.75)' }]}>
                      <Text style={styles.thumbText}>{p.status === 'uploading' ? 'Uploading…' : 'Failed'}</Text>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityLabel="Remove photo"
                    onPress={() => setPhotos((list) => list.filter((x) => x.uri !== p.uri))}
                    style={styles.thumbX}>
                    <Ionicons name="close" size={14} color={C.white} />
                  </Pressable>
                </View>
              ))}
            </View>
            {photos.length < MAX_PHOTOS && (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Choose photos" variant="outline" onPress={() => addPhotos('library')} style={{ flex: 1 }} />
                {Platform.OS !== 'web' && <Button title="Take photo" variant="outline" onPress={() => addPhotos('camera')} style={{ flex: 1 }} />}
              </View>
            )}
            <Text style={styles.small}>Up to {MAX_PHOTOS} photos. Only our team can see them.</Text>
          </Card>

          <Card style={styles.card}>
            <Text style={styles.label}>When do you need it?</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {days.map((d) => <Chip key={d.value} label={d.label} sub={d.sub} selected={date === d.value} onPress={() => setDate(d.value)} />)}
            </ScrollView>
            <View style={styles.row}>{TIMES.map((t) => <Chip key={t} label={timeLabel(t)} selected={time === t} onPress={() => setTime(t)} />)}</View>
            <Field label="Anything else? (optional)" value={instructions} onChangeText={setInstructions} multiline placeholder="Message on cake, colours, candles…" maxLength={1000} />
          </Card>

          <Card style={styles.card}>
            <Field label="Your name" value={name} onChangeText={(t) => setName(onlyNameChars(t))} autoComplete="name" maxLength={60} />
            <Field label="Mobile number" value={phone} onChangeText={(t) => setPhone(onlyPhoneDigits(t))} keyboardType="number-pad" autoComplete="tel" placeholder="10-digit mobile number" />
          </Card>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button title="Send request" onPress={submit} loading={busy} />
          <Button
            title="Ask on WhatsApp instead"
            variant="whatsapp"
            onPress={() => openWhatsApp(`Hi ${business.name}! I'd like a custom ${size} ${flavour} cake${theme ? ` (${theme})` : ''}.`)}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  wrap: { padding: 16, gap: 16, paddingBottom: 32, maxWidth: MAX_W, width: '100%', alignSelf: 'center' },
  eyebrow: { color: C.gold, fontFamily: F.bodyBold, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase' },
  title: { color: C.brown, fontFamily: F.heading, fontSize: 28 },
  muted: { color: C.muted, fontSize: 15, fontFamily: F.body, lineHeight: 21 },
  small: { color: C.muted, fontSize: 13 },
  card: { backgroundColor: C.white, gap: 12 },
  label: { color: C.brown, fontFamily: F.bodyBlack, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 84, height: 84, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.cream },
  thumbCover: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  thumbText: { color: C.white, fontSize: 11, fontWeight: '700' },
  thumbX: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  error: { color: C.red, backgroundColor: C.redBg, padding: 12, borderRadius: 12, fontWeight: '600' },
});
