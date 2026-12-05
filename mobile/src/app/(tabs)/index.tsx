import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui';
import { useActiveOrders } from '@/lib/active-orders';
import { useAuth } from '@/lib/auth';
import { business } from '@/lib/business';
import { LOGO, imageSource } from '@/lib/images';
import { ORDER_STATUS_LABEL } from '@/lib/orders';
import { couponLabel, fetchCoupons, fetchProducts, type Coupon, type Product } from '@/lib/products';
import { C, F, MAX_W, R } from '@/lib/theme';

const HERO_VIDEO = require('../../../assets/video/hero-berry-cake.mp4');

const CATEGORIES = [
  { slug: 'regular-cakes', name: 'Cakes', img: '/images/products/cakes/black-forest-cake/2.jpg' },
  { slug: 'customized-cakes', name: 'Theme Cakes', img: '/images/menu/menu-doll-barbie-cake.jpg' },
  { slug: 'pizza', name: 'Pizza', img: '/images/products/pizza/cheese-pizza/1.jpg' },
  { slug: 'snacks', name: 'Snacks', img: '/images/products/snacks/samosa/1.jpg' },
];

/** Silent looping background video (pauses when the Home tab isn't showing). */
function HeroVideo({ active }: { active: boolean }) {
  const focused = useIsFocused();
  const player = useVideoPlayer(HERO_VIDEO, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
  });
  useEffect(() => {
    if (focused && active) player.play();
    else player.pause();
  }, [player, focused, active]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
      pointerEvents="none"
      accessible={false}
    />
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { profile, session, isStaff } = useAuth();
  const active = useActiveOrders(session?.user.id, !isStaff);
  const { width, height } = useWindowDimensions();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [heroOnScreen, setHeroOnScreen] = useState(true);

  const load = useCallback(
    () =>
      Promise.all([fetchProducts(), fetchCoupons()]).then(
        ([p, c]) => {
          setProducts(p);
          setCoupon(c[0] ?? null);
        },
        () => setProducts((prev) => prev ?? [])
      ),
    []
  );
  useEffect(() => {
    load();
  }, [load]);

  const contentW = Math.min(width, MAX_W) - 32;
  const cardW = (contentW - 12) / 2;
  const heroH = Math.max(440, Math.min(height * 0.6, 560));
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const latest = active[0];
  const all = products ?? [];
  const featured = all.filter((p) => p.isFeatured && p.categorySlug !== 'customized-cakes');
  const bestsellers = (featured.length >= 4 ? featured : all.filter((p) => p.isCake)).slice(0, 4);
  const pizzaPrices = all.filter((p) => p.categorySlug === 'pizza' && p.price > 0).map((p) => p.price);
  const pizzaFrom = pizzaPrices.length ? Math.min(...pizzaPrices) : null;
  const goMenu = (category?: string) => router.navigate({ pathname: '/menu', params: category ? { category } : {} });

  return (
    <View style={styles.page}>
      <StatusBar style={heroOnScreen ? 'light' : 'dark'} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setHeroOnScreen(e.nativeEvent.contentOffset.y < heroH - 60)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.gold}
            colors={[C.rose]}
            progressViewOffset={insets.top + 20}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }>
        {/* Hero */}
        <View style={[styles.hero, { height: heroH }]}>
          <HeroVideo active={heroOnScreen} />
          <LinearGradient
            colors={['rgba(31,20,17,0.55)', 'rgba(31,20,17,0.1)', 'rgba(31,20,17,0.92)']}
            locations={[0, 0.35, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.heroTop, { paddingTop: insets.top + 8 }]}>
            <Image source={LOGO} style={styles.logo} alt="Cake House logo" />
            <Text style={styles.heroBrand} numberOfLines={1}>
              {firstName ? `Hi, ${firstName}` : business.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isStaff ? 'Open dashboard' : `My orders${active.length ? `, ${active.length} in progress` : ''}`}
              onPress={() => router.push('/orders')}
              style={styles.iconBtn}>
              <Ionicons name={isStaff ? 'speedometer-outline' : 'bag-handle-outline'} size={21} color={C.white} />
              {!isStaff && active.length > 0 ? (
                <View style={styles.dot}>
                  <Text style={styles.dotText}>{active.length > 9 ? '9+' : active.length}</Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <View style={styles.heroBody}>
            <Animated.Text entering={FadeInDown.duration(700).delay(200)} style={styles.heroTitle} accessibilityRole="header">
              Fresh Cakes,{'\n'}Baked With Love.
            </Animated.Text>
            <Animated.Text entering={FadeInDown.duration(700).delay(350)} style={styles.heroSub}>
              100% eggless · Delivered in Berhampur
            </Animated.Text>
            <Animated.View entering={FadeInDown.duration(700).delay(500)}>
              <Pressable accessibilityRole="button" onPress={() => goMenu()} style={({ pressed }) => [styles.cta, pressed && { opacity: 0.85 }]}>
                <Ionicons name="bag-handle-outline" size={20} color={C.white} />
                <Text style={styles.ctaText}>Order Now</Text>
              </Pressable>
            </Animated.View>
          </View>
        </View>

        <View style={styles.wrap}>
          {isStaff ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/orders')} style={({ pressed }) => [styles.track, pressed && styles.pressed]}>
              <View style={styles.trackIcon}>
                <Ionicons name="speedometer" size={20} color={C.espresso} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.trackTitle}>Open dashboard</Text>
                <Text style={styles.trackSub}>See today&apos;s orders and update their status</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.gold} />
            </Pressable>
          ) : latest ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Track order ${latest.order_number}`}
              onPress={() => router.push({ pathname: '/order-placed/[id]', params: { id: latest.id } })}
              style={({ pressed }) => [styles.track, pressed && styles.pressed]}>
              <View style={styles.trackIcon}>
                <Ionicons name="navigate" size={20} color={C.espresso} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.trackTitle}>Track your order</Text>
                <Text style={styles.trackSub}>
                  #{latest.order_number} · {ORDER_STATUS_LABEL[latest.order_status]}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.gold} />
            </Pressable>
          ) : null}

          {coupon ? (
            <View style={styles.offer}>
              <Ionicons name="pricetag" size={18} color={C.gold} />
              <Text style={styles.offerText}>
                <Text style={{ fontFamily: F.bodyBlack, color: C.cream }}>{couponLabel(coupon)}</Text> with code{' '}
                <Text style={{ fontFamily: F.bodyBlack, color: C.gold }} selectable>
                  {coupon.code}
                </Text>
              </Text>
            </View>
          ) : null}

          {/* Categories */}
          <View style={styles.cats}>
            {CATEGORIES.map((c) => (
              <Pressable
                key={c.slug}
                accessibilityRole="button"
                accessibilityLabel={`Browse ${c.name}`}
                onPress={() => goMenu(c.slug)}
                style={({ pressed }) => [styles.cat, pressed && { transform: [{ scale: 0.94 }] }]}>
                <Image source={imageSource(c.img)} style={styles.catImg} contentFit="cover" alt="" />
                <Text style={styles.catName} numberOfLines={1}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Bestsellers */}
          {bestsellers.length > 0 && (
            <View style={{ gap: 12 }}>
              <View style={styles.sectionHead}>
                <View>
                  <Text style={styles.eyebrow}>Most ordered</Text>
                  <Text style={styles.sectionTitle}>Bestsellers</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => goMenu()}>
                  <Text style={styles.sectionAction}>Full menu</Text>
                </Pressable>
              </View>
              <View style={styles.grid}>
                {bestsellers.map((p) => {
                  const src = imageSource(p.image);
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}, from ₹${p.price}`}
                      onPress={() => router.push({ pathname: '/product/[id]', params: { id: p.id } })}
                      style={({ pressed }) => [styles.card, { width: cardW }, pressed && styles.pressed]}>
                      {src ? (
                        <Image source={src} style={{ width: cardW, height: cardW }} contentFit="cover" transition={150} alt={p.name} />
                      ) : (
                        <View style={[styles.noImg, { width: cardW, height: cardW }]}>
                          <Text style={{ fontSize: 34 }}>🎂</Text>
                        </View>
                      )}
                      <View style={{ padding: 10, gap: 2 }}>
                        <Text style={styles.cardName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={styles.cardPrice}>
                          {p.weights.length > 1 ? 'From ' : ''}₹{p.price}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {/* Pizza */}
          <Pressable accessibilityRole="button" accessibilityLabel="Order pizza" onPress={() => goMenu('pizza')} style={({ pressed }) => [styles.pizza, pressed && styles.pressed]}>
            <Image source={imageSource('/images/products/pizza/cheese-burst-pizza/1.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" alt="" />
            <LinearGradient start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} colors={['rgba(31,20,17,0.92)', 'rgba(31,20,17,0.35)']} style={StyleSheet.absoluteFill} />
            <View style={{ padding: 20, gap: 4 }}>
              <Text style={styles.pizzaEyebrow}>Hot from our oven</Text>
              <Text style={styles.pizzaTitle}>Veg Pizzas</Text>
              <Text style={styles.pizzaSub}>{pizzaFrom != null ? `Starting at ₹${pizzaFrom}` : 'Freshly made'}</Text>
              <View style={styles.pizzaBtn}>
                <Text style={styles.pizzaBtnText}>Order Pizza</Text>
                <Ionicons name="arrow-forward" size={15} color={C.espresso} />
              </View>
            </View>
          </Pressable>

          <Button title="Design a custom cake" variant="outline" onPress={() => router.navigate('/custom-cake')} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.page },
  wrap: { padding: 16, paddingTop: 20, paddingBottom: 28, gap: 22, maxWidth: MAX_W, width: '100%', alignSelf: 'center' },
  pressed: { transform: [{ scale: 0.98 }] },

  hero: { backgroundColor: C.espresso, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, maxWidth: MAX_W, width: '100%', alignSelf: 'center' },
  logo: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: 'rgba(240,215,167,0.7)' },
  heroBrand: { flex: 1, fontFamily: F.heading, color: C.white, fontSize: 19 },
  iconBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: C.rose, alignItems: 'center', justifyContent: 'center' },
  dotText: { color: C.white, fontSize: 10, fontFamily: F.bodyBlack },
  heroBody: { position: 'absolute', left: 0, right: 0, bottom: 26, paddingHorizontal: 20, gap: 6, maxWidth: MAX_W, width: '100%', alignSelf: 'center' },
  heroTitle: { color: C.white, fontFamily: F.heading, fontSize: 36, lineHeight: 42 },
  heroSub: { color: C.cream, fontFamily: F.bodyBold, fontSize: 14.5 },
  cta: { marginTop: 12, minHeight: 56, borderRadius: R.pill, backgroundColor: C.rose, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaText: { color: C.white, fontFamily: F.bodyBlack, fontSize: 17 },

  track: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.espresso, borderRadius: R.lg, padding: 14, borderWidth: 1, borderColor: C.goldLine },
  trackIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  trackTitle: { fontFamily: F.bodyBlack, fontSize: 15.5, color: C.cream },
  trackSub: { fontFamily: F.body, fontSize: 13, color: 'rgba(238,225,186,0.8)' },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.espresso, borderRadius: R.lg, paddingHorizontal: 16, paddingVertical: 12 },
  offerText: { flex: 1, color: 'rgba(238,225,186,0.85)', fontFamily: F.body, fontSize: 14 },

  cats: { flexDirection: 'row', justifyContent: 'space-between' },
  cat: { alignItems: 'center', gap: 8, width: '24%' },
  catImg: { width: 70, height: 70, borderRadius: 35, borderWidth: 2, borderColor: C.goldLine },
  catName: { fontFamily: F.bodyBold, fontSize: 13, color: C.ink },

  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  eyebrow: { color: C.gold, fontFamily: F.bodyBold, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase' },
  sectionTitle: { color: C.brown, fontFamily: F.heading, fontSize: 24 },
  sectionAction: { color: C.rose, fontFamily: F.bodyBlack, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { backgroundColor: C.creamLight, borderRadius: R.lg, overflow: 'hidden', borderCurve: 'continuous' },
  noImg: { alignItems: 'center', justifyContent: 'center', backgroundColor: C.cream },
  cardName: { color: C.ink, fontFamily: F.bodyBold, fontSize: 15 },
  cardPrice: { color: C.rose, fontFamily: F.bodyBlack, fontSize: 15 },

  pizza: { height: 170, borderRadius: R.xl, overflow: 'hidden', backgroundColor: C.espresso, justifyContent: 'center' },
  pizzaEyebrow: { color: C.gold, fontFamily: F.bodyBold, fontSize: 10.5, letterSpacing: 2.4, textTransform: 'uppercase' },
  pizzaTitle: { color: C.cream, fontFamily: F.heading, fontSize: 26 },
  pizzaSub: { color: 'rgba(238,225,186,0.85)', fontFamily: F.body, fontSize: 14 },
  pizzaBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: C.gold, borderRadius: R.pill, paddingHorizontal: 16, paddingVertical: 8, marginTop: 8 },
  pizzaBtnText: { color: C.espresso, fontFamily: F.bodyBlack, fontSize: 13.5 },
});
