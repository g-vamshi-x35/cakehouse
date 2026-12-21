"use client";

import { onlyNameChars, onlyPhoneDigits } from "@/lib/forms/fieldRules";
import { isValidName, isValidPhone, normalizePhone } from "@/lib/security/validate";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import toast from "react-hot-toast";
import { FiMinus, FiPlus, FiClock, FiX, FiTag, FiCheck, FiCheckCircle, FiMapPin } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import { SiPhonepe, SiGooglepay } from "react-icons/si";
import type { Product } from "@/data/products";
import { useQuickOrder } from "./QuickOrderContext";
import {
  placeQuickOrderAction,
  validateCouponAction,
  calculateDeliveryChargeAction,
  calculateDeliveryChargeFromCoordsAction,
} from "@/lib/actions/orders";
import { QUICK_ORDER_ADVANCE_AMOUNT, MIN_LEAD_HOURS, MAX_LEAD_HOURS_NOTICE } from "@/lib/orders/constants";
import PaymentQrCard from "@/components/checkout/PaymentQrCard";
import RazorpayPayButton from "@/components/checkout/RazorpayPayButton";
import PhonePePayButton from "@/components/checkout/PhonePePayButton";
import { business } from "@/data/business";
import { buildWhatsAppLink, orderOnWhatsAppLink } from "@/lib/whatsapp";

const inputClasses =
  "w-full rounded-xl border border-brown/20 bg-cream-light px-4 py-3 text-sm text-ink placeholder:text-ink/40 focus:outline-none focus:ring-2 focus:ring-rose/60 transition-shadow";

function minAdvanceLeadHours() {
  return (MIN_LEAD_HOURS + MAX_LEAD_HOURS_NOTICE) / 2;
}

export default function QuickOrderModal() {
  const { openProduct, initialSelection, hydrated, close } = useQuickOrder();

  // Esc closes the popup, like every other dialog.
  useEffect(() => {
    if (!openProduct) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openProduct, close]);

  if (!openProduct) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-ink/60 backdrop-blur-sm p-4 animate-[fadeIn_0.2s_ease-out]"
      role="dialog"
      aria-modal="true"
      aria-label={`Order ${openProduct.name}`}
      onClick={close}
    >
      <QuickOrderModalInner
        key={`${openProduct.id}-${hydrated ? "ready" : "loading"}`}
        product={openProduct}
        initialSelection={initialSelection}
        onClose={close}
      />
    </div>
  );
}

type SuccessInfo = {
  orderId: string;
  orderNumber: string;
  total: number;
  advanceAmount: number;
  deliveryDate?: string;
};

function QuickOrderModalInner({
  product,
  initialSelection,
  onClose,
}: {
  product: Product;
  initialSelection: { weight?: string; flavour?: string; qty?: number; customMessage?: string; eventDate?: string; eventTime?: string } | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const { savedInfo, setSavedInfo } = useQuickOrder();

  const weightOptions = product.weightOptions;
  const [weight, setWeight] = useState(initialSelection?.weight ?? weightOptions?.[0]?.label);
  const [flavour, setFlavour] = useState(initialSelection?.flavour ?? product.flavours?.[0]);
  const [qty, setQty] = useState(initialSelection?.qty ?? 1);
  const [customMessage, setCustomMessage] = useState(initialSelection?.customMessage ?? "");
  const [eventDate, setEventDate] = useState(initialSelection?.eventDate ?? "");
  const [eventTime, setEventTime] = useState(initialSelection?.eventTime ?? "");
  const [leadTimeWarning, setLeadTimeWarning] = useState(false);

  // Saved details from an older visit may contain spaces or +91 — clean them.
  const [name, setName] = useState(onlyNameChars(savedInfo.name ?? ""));
  const [phone, setPhone] = useState(onlyPhoneDigits(normalizePhone(savedInfo.phone ?? "")));
  const [address, setAddress] = useState(savedInfo.address);
  const [instructions, setInstructions] = useState(savedInfo.deliveryInstructions);

  const [couponCode, setCouponCode] = useState("");
  const [discount, setDiscount] = useState(0);
  const [couponMsg, setCouponMsg] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [couponPending, setCouponPending] = useState(false);

  const [delivery, setDelivery] = useState<{
    charge: number;
    location: string | null;
    distanceKm: number | null;
    lat: number | null;
    lng: number | null;
  } | null>(null);
  // "advance" = pay ₹100 now by UPI; "later" = pay the whole amount on delivery.
  const [payMode, setPayMode] = useState<"advance" | "later">("advance");
  const [deliveryStatus, setDeliveryStatus] = useState<"idle" | "loading" | "done" | "failed">("idle");
  const [lastCheckedAddress, setLastCheckedAddress] = useState("");
  const [locating, setLocating] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [qrPendingOrder, setQrPendingOrder] = useState<SuccessInfo | null>(null);

  const selectedWeightOption = weightOptions?.find((w) => w.label === weight);
  const isCustomWeight = weight === "Custom" || (selectedWeightOption && selectedWeightOption.price == null);
  const unitPrice = isCustomWeight ? null : selectedWeightOption?.price ?? product.price;
  const subtotal = unitPrice != null ? unitPrice * qty : null;
  const deliveryCharge = delivery?.charge ?? 0;
  const total = subtotal != null ? Math.max(0, subtotal - discount) + deliveryCharge : null;
  const advanceAmount = total != null ? (payMode === "later" ? 0 : Math.min(QUICK_ORDER_ADVANCE_AMOUNT, total)) : null;
  const remaining = total != null && advanceAmount != null ? total - advanceAmount : null;

  // Shared by the address-field blur handler and the submit button — the
  // blur is just an early head start so the charge is usually already
  // showing by the time someone reaches the pay button; this function is
  // what actually guarantees the charge is resolved before an order can be
  // placed, regardless of whether blur fired (e.g. address filled via
  // autofill, or the field never lost focus).
  async function resolveDeliveryCharge(trimmedAddress: string) {
    setLastCheckedAddress(trimmedAddress);
    setDeliveryStatus("loading");
    const result = await calculateDeliveryChargeAction(trimmedAddress);
    if (!result.ok) {
      setDelivery(null);
      setDeliveryStatus("failed");
      return null;
    }
    const resolved = {
      charge: result.charge,
      location: result.location,
      distanceKm: result.distanceKm,
      lat: result.lat,
      lng: result.lng,
    };
    setDelivery(resolved);
    setDeliveryStatus("done");
    return resolved;
  }

  async function handleAddressBlur() {
    const trimmed = address.trim();
    if (!trimmed || trimmed === lastCheckedAddress) return;
    await resolveDeliveryCharge(trimmed);
  }

  // The free text geocoder has repeatedly mismatched or failed on typed
  // addresses (wrong same-named towns, unparsed verbose locality chains).
  // The device's own GPS location sidesteps that entirely — no address
  // text to misread, so it's the most reliable way to "verify" the
  // delivery location and charge.
  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      toast.error("Location isn't available on this device or browser.");
      return;
    }
    setLocating(true);
    setDeliveryStatus("loading");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const result = await calculateDeliveryChargeFromCoordsAction(latitude, longitude);
        setLocating(false);
        if (!result.ok) {
          setDelivery(null);
          setDeliveryStatus("failed");
          toast.error("Couldn't verify a delivery charge for your location — please type your address instead.");
          return;
        }
        if (result.address) setAddress(result.address);
        setLastCheckedAddress(result.address ?? address.trim());
        setDelivery({
          charge: result.charge,
          location: result.location,
          distanceKm: result.distanceKm,
          lat: result.lat,
          lng: result.lng,
        });
        setDeliveryStatus("done");
        toast.success("Location detected — delivery charge updated.");
      },
      () => {
        setLocating(false);
        setDeliveryStatus("failed");
        toast.error("Couldn't get your location. Please allow location access, or type your address.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const isUnavailable = product.available === false;
  const missingSchedule = product.type === "cake" && (!eventDate || !eventTime);
  const canOrder = !isCustomWeight && !isUnavailable && !missingSchedule;

  function checkLeadTime(date: string, time: string) {
    if (!date || !time) {
      setLeadTimeWarning(false);
      return;
    }
    const target = new Date(`${date}T${time}`);
    if (Number.isNaN(target.getTime())) {
      setLeadTimeWarning(false);
      return;
    }
    const hoursAway = (target.getTime() - Date.now()) / (1000 * 60 * 60);
    setLeadTimeWarning(hoursAway < minAdvanceLeadHours() && hoursAway >= 0);
  }

  async function handleApplyCoupon() {
    if (subtotal == null) return;
    setCouponPending(true);
    setCouponMsg(null);
    const result = await validateCouponAction(couponCode, subtotal);
    setCouponPending(false);
    if (!result.ok) {
      setDiscount(0);
      setCouponMsg({ type: "error", text: result.error });
      return;
    }
    setDiscount(result.discount);
    setCouponMsg({ type: "ok", text: `Coupon applied — you saved ₹${result.discount}!` });
  }

  async function handleSubmit() {
    setError("");
    if (!name.trim() || !phone.trim() || !address.trim()) {
      setError("Please fill in your name, phone number and delivery address.");
      return;
    }
    if (!isValidName(name)) {
      setError("Please enter your name using letters only.");
      return;
    }
    if (!isValidPhone(phone)) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }
    if (unitPrice == null) return;

    setSubmitting(true);
    setSavedInfo({ name, phone, address, deliveryInstructions: instructions });

    // Guarantee the charge reflects the current address even if blur never
    // fired (autofill, or the field kept focus right up to submit).
    const trimmedAddress = address.trim();
    let currentDelivery = delivery;
    if (trimmedAddress !== lastCheckedAddress || !currentDelivery) {
      currentDelivery = await resolveDeliveryCharge(trimmedAddress);
    }

    const paymentMethod: "qr_manual" | "pay_later" = payMode === "later" ? "pay_later" : "qr_manual";

    const result = await placeQuickOrderAction({
      productId: product.id,
      productName: product.name,
      weightLabel: weight,
      flavour,
      customMessage: customMessage || undefined,
      qty,
      unitPrice,
      customerName: name,
      phone,
      address,
      deliveryInstructions: instructions || undefined,
      eventDate: eventDate || undefined,
      eventTime: eventTime || undefined,
      paymentMethod,
      couponCode: couponCode || undefined,
      deliveryDistanceKm: currentDelivery?.distanceKm ?? undefined,
      deliveryLat: currentDelivery?.lat ?? undefined,
      deliveryLng: currentDelivery?.lng ?? undefined,
    });

    if (!result.ok) {
      setSubmitting(false);
      toast.error(result.error);
      return;
    }

    setSubmitting(false);
    if (paymentMethod === "pay_later") {
      onClose();
      router.push(`/checkout/success/${result.orderId}?method=later`);
      return;
    }
    // Advance: show the UPI payment screen next.
    setQrPendingOrder({
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      total: result.total,
      advanceAmount: result.advanceAmount,
      deliveryDate: eventDate || undefined,
    });
  }

  function handleQrConfirm() {
    if (!qrPendingOrder) return;
    onClose();
    router.push(
      `/checkout/success/${qrPendingOrder.orderId}?method=qr&amount=${qrPendingOrder.advanceAmount}`
    );
  }

  const whatsappHref = orderOnWhatsAppLink({
    name: product.name,
    weightLabel: weight,
    flavour,
    qty,
    priceLabel: total != null ? `₹${total}` : "price on request",
    customMessage,
    eventDate,
    eventTime,
    customerName: name,
    phone,
    address,
    deliveryInstructions: instructions,
  });

  return (
    <div
      className="bg-cream-light rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl animate-[popIn_0.3s_cubic-bezier(0.34,1.56,0.64,1)]"
      onClick={(e) => e.stopPropagation()}
      data-lenis-prevent
    >
      {qrPendingOrder ? (
        <div className="p-6 md:p-8 text-center space-y-5">
          <div className="mx-auto w-16 h-16 rounded-full bg-rose/15 flex items-center justify-center">
            <FiCheckCircle className="text-rose text-4xl" />
          </div>
          <div>
            <h2 className="font-heading text-xl text-brown">Order received — pay the advance</h2>
            <p className="text-sm text-ink/70 mt-1">
              Order #{qrPendingOrder.orderNumber} is saved. Pay ₹{qrPendingOrder.advanceAmount} now; the remaining ₹
              {Math.max(0, qrPendingOrder.total - qrPendingOrder.advanceAmount)} is paid on delivery.
            </p>
          </div>
          <PhonePePayButton orderId={qrPendingOrder.orderId} amount={qrPendingOrder.advanceAmount} />
          <RazorpayPayButton
            orderId={qrPendingOrder.orderId}
            amount={qrPendingOrder.advanceAmount}
            onPaid={() => {
              onClose();
              router.push(`/checkout/success/${qrPendingOrder.orderId}?method=razorpay`);
            }}
          />
          <PaymentQrCard amount={qrPendingOrder.advanceAmount} orderNumber={qrPendingOrder.orderNumber} />
          <button
            onClick={handleQrConfirm}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-rose text-white font-semibold py-3.5 hover:bg-brown transition-colors"
          >
            <FiCheck /> I&apos;ve Paid — Continue
          </button>
          <p className="text-xs text-ink/50">
            Our team will check your payment and confirm. Didn&apos;t pay yet? You can still pay later from this order&apos;s
            confirmation page.
          </p>
        </div>
      ) : (
        <div className="p-5 md:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-cream shrink-0">
                {product.images[0] ? (
                  <Image src={product.images[0]} alt={product.name} fill sizes="64px" className="object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-2xl">🎂</div>
                )}
              </div>
              <div>
                <h2 className="font-heading text-lg text-brown leading-snug">{product.name}</h2>
                <p className="text-rose font-bold">
                  {isCustomWeight ? "Price on request" : `₹${total}`}
                  {!isCustomWeight && qty > 1 && (
                    <span className="text-xs text-ink/50 font-normal ml-1">(₹{unitPrice} each)</span>
                  )}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-brown/50 hover:text-rose transition-colors p-1 shrink-0"
            >
              <FiX size={22} />
            </button>
          </div>

          {weightOptions && weightOptions.length > 0 && (
            <div>
              <p className="text-sm font-semibold text-brown mb-2">Weight</p>
              <div className="flex flex-wrap gap-2">
                {weightOptions.map((w) => (
                  <button
                    key={w.label}
                    onClick={() => setWeight(w.label)}
                    className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border-2 transition-colors ${
                      weight === w.label
                        ? "bg-brown text-cream-light border-brown"
                        : "bg-cream text-brown border-brown/20 hover:border-rose"
                    }`}
                  >
                    {w.label}
                    {w.price != null && <span className="ml-1 font-normal opacity-80">₹{w.price}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}

          {product.flavours && product.flavours.length > 1 && (
            <div>
              <p className="text-sm font-semibold text-brown mb-2">Flavour</p>
              <div className="flex flex-wrap gap-2">
                {product.flavours.map((f) => (
                  <button
                    key={f}
                    onClick={() => setFlavour(f)}
                    className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border-2 transition-colors ${
                      flavour === f
                        ? "bg-brown text-cream-light border-brown"
                        : "bg-cream text-brown border-brown/20 hover:border-rose"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-brown">Quantity</p>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="w-8 h-8 flex items-center justify-center rounded-full border-2 border-brown/20 text-brown hover:border-rose hover:text-rose transition-colors"
                aria-label="Decrease quantity"
              >
                <FiMinus size={14} />
              </button>
              <span className="w-6 text-center font-semibold">{qty}</span>
              <button
                onClick={() => setQty((q) => q + 1)}
                className="w-8 h-8 flex items-center justify-center rounded-full border-2 border-brown/20 text-brown hover:border-rose hover:text-rose transition-colors"
                aria-label="Increase quantity"
              >
                <FiPlus size={14} />
              </button>
            </div>
          </div>

          {product.type === "cake" && (
            <input
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              placeholder='Message on cake (optional), e.g. "Happy Birthday Aarav!"'
              maxLength={60}
              className={inputClasses}
            />
          )}

          <input
            value={name}
            onChange={(e) => setName(onlyNameChars(e.target.value))}
            placeholder="Your Name"
            type="text"
            autoComplete="name"
            maxLength={60}
            aria-label="Your name"
            className={inputClasses}
          />
          <input
            value={phone}
            onChange={(e) => setPhone(onlyPhoneDigits(e.target.value))}
            placeholder="10-digit mobile number"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            aria-label="Phone number"
            className={inputClasses}
          />
          <div>
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={handleAddressBlur}
              placeholder="Delivery Address"
              rows={2}
              className={`${inputClasses} resize-none`}
            />
            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-rose hover:text-brown transition-colors disabled:opacity-50"
            >
              <FiMapPin size={12} /> {locating ? "Detecting location…" : "Use My Current Location"}
            </button>
            {deliveryStatus === "loading" && (
              <p className="text-xs text-ink/50 mt-1">Calculating delivery charge…</p>
            )}
            {deliveryStatus === "failed" && (
              <p className="text-xs text-brown/70 mt-1">
                Couldn&apos;t check the delivery charge right now — it will be added when your order is placed.
              </p>
            )}
            {deliveryStatus === "done" && delivery && (
              <p className="text-xs text-green-700 mt-1">
                {delivery.location ? `Delivery to ${delivery.location}: ₹${delivery.charge}` : `Delivery: ₹${delivery.charge}`}
              </p>
            )}
          </div>

          {product.type === "cake" && (
            <div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  value={eventDate}
                  onChange={(e) => {
                    setEventDate(e.target.value);
                    checkLeadTime(e.target.value, eventTime);
                  }}
                  className={inputClasses}
                  aria-label="Delivery date"
                />
                <input
                  type="time"
                  value={eventTime}
                  onChange={(e) => {
                    setEventTime(e.target.value);
                    checkLeadTime(eventDate, e.target.value);
                  }}
                  className={inputClasses}
                  aria-label="Delivery time"
                />
              </div>
              <p className="flex items-center gap-1.5 text-xs text-brown/70 mt-2">
                <FiClock className="shrink-0" /> Please order at least 3–4 hours in advance.
              </p>
              {leadTimeWarning && (
                <p className="text-xs text-red-600 mt-1">
                  That&apos;s less than 3–4 hours away — please call us to confirm we can make it in time.
                </p>
              )}
            </div>
          )}

          <input
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Special instructions (optional)"
            className={inputClasses}
          />

          <div className="flex gap-2">
            <input
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="Coupon code (optional)"
              className={`${inputClasses} flex-1`}
            />
            <button
              onClick={handleApplyCoupon}
              disabled={couponPending || !couponCode.trim()}
              className="shrink-0 rounded-xl border-2 border-brown/20 text-brown px-4 text-sm font-semibold hover:border-rose hover:text-rose transition-colors flex items-center gap-1.5 disabled:opacity-40"
            >
              <FiTag size={14} /> Apply
            </button>
          </div>
          {couponMsg && (
            <p className={`text-xs -mt-3 ${couponMsg.type === "ok" ? "text-green-700" : "text-red-600"}`}>
              {couponMsg.text}
            </p>
          )}

          {missingSchedule && (
            <p className="text-xs text-brown/70 bg-cream rounded-lg px-4 py-2">
              Please choose a delivery date and time above to continue.
            </p>
          )}

          {!isCustomWeight && !isUnavailable && (
            <div className="bg-cream rounded-2xl p-4 space-y-1.5 text-sm">
              <div className="flex justify-between text-ink/70">
                <span>Cake Price</span>
                <span>₹{subtotal}</span>
              </div>
              <div className="flex justify-between text-ink/70">
                <span>
                  Delivery Charge
                  {delivery?.distanceKm != null && (
                    <span className="text-ink/40"> ({delivery.distanceKm.toFixed(1)} km)</span>
                  )}
                </span>
                <span>₹{deliveryCharge}</span>
              </div>
              <div className="flex justify-between font-semibold text-ink pt-1 border-t border-brown/15 mt-1">
                <span>Total Amount</span>
                <span>₹{total}</span>
              </div>
            </div>
          )}

          {!isCustomWeight && !isUnavailable && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-brown mb-2">How would you like to pay?</legend>
              <label
                className={`flex items-start gap-3 rounded-2xl border-2 p-3.5 cursor-pointer transition-colors ${
                  payMode === "advance" ? "border-rose bg-rose/5" : "border-brown/15 bg-cream"
                }`}
              >
                <input
                  type="radio"
                  name="payMode"
                  checked={payMode === "advance"}
                  onChange={() => setPayMode("advance")}
                  className="mt-1 accent-rose w-4 h-4"
                />
                <span className="flex-1">
                  <span className="block font-semibold text-ink text-sm">
                    Pay ₹{total != null ? Math.min(QUICK_ORDER_ADVANCE_AMOUNT, total) : QUICK_ORDER_ADVANCE_AMOUNT} advance now
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-ink/60 mt-0.5">
                    UPI QR · <SiPhonepe /> PhonePe · <SiGooglepay size={18} /> GPay — rest on delivery
                  </span>
                </span>
              </label>
              <label
                className={`flex items-start gap-3 rounded-2xl border-2 p-3.5 cursor-pointer transition-colors ${
                  payMode === "later" ? "border-rose bg-rose/5" : "border-brown/15 bg-cream"
                }`}
              >
                <input
                  type="radio"
                  name="payMode"
                  checked={payMode === "later"}
                  onChange={() => setPayMode("later")}
                  className="mt-1 accent-rose w-4 h-4"
                />
                <span className="flex-1">
                  <span className="block font-semibold text-ink text-sm">Pay Later</span>
                  <span className="block text-xs text-ink/60 mt-0.5">No advance — pay the full ₹{total ?? ""} on delivery</span>
                </span>
              </label>
              <div className="flex justify-between text-sm px-1 pt-1">
                <span className="text-ink/70">Pay now</span>
                <span className="font-semibold">₹{advanceAmount}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-brown px-1">
                <span>Remaining (on delivery)</span>
                <span>₹{remaining}</span>
              </div>
            </fieldset>
          )}

          {error && <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{error}</p>}

          <button
            onClick={handleSubmit}
            disabled={!canOrder || submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-rose text-white font-semibold py-3.5 hover:bg-brown transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                Processing…
              </>
            ) : (
              payMode === "later" ? "Confirm Order — Pay Later" : `Confirm Order & Pay ₹${advanceAmount ?? QUICK_ORDER_ADVANCE_AMOUNT}`
            )}
          </button>

          {isCustomWeight && (
            <p className="text-xs text-center text-ink/50">
              Custom sizing needs a quick chat —{" "}
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="text-rose font-semibold">
                message us on WhatsApp
              </a>{" "}
              for a quote.
            </p>
          )}
          {isUnavailable && (
            <p className="text-xs text-center text-red-600">
              This item is currently unavailable for online ordering — message us on WhatsApp to check.
            </p>
          )}

          <a
            href={buildWhatsAppLink(`Hi ${business.name}! I have a question about the ${product.name}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 text-sm text-brown/60 hover:text-rose transition-colors"
          >
            <FaWhatsapp /> Questions? Chat on WhatsApp
          </a>
        </div>
      )}
    </div>
  );
}
