// The shop's PhonePe merchant QR (Terminal 4). The link below is exactly what
// the printed QR encodes — it is signed by PhonePe, so it must not be edited
// (adding an amount would break the signature). The customer types the amount.
export const UPI_ID = "Q003348342@ybl";
export const UPI_PAY_LINK =
  "upi://pay?mode=02&pa=Q003348342@ybl&purpose=00&mc=0000&pn=PhonePeMerchant&orgid=180001&sign=MEYCIQDYiCVwX0fDGuWLzM63162yV5aRZC6J5K6pQ2Vk3XwJdgIhAPAZ/bW9S0zbcW6gtHzpmlUXNSO0x1J2tuCwMkDKx0Jv";
export const UPI_QR_IMAGE = "/images/payment/upi-qr.jpg";
export const ADVANCE_AMOUNT = 100;
