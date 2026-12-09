// Android 11+ hides other apps unless we declare them. Declare the UPI apps
// the payment screen opens, so "Pay with PhonePe / Google Pay" can launch them.
const { withAndroidManifest } = require('expo/config-plugins');

const PACKAGES = ['com.phonepe.app', 'com.google.android.apps.nbu.paisa.user', 'net.one97.paytm', 'in.org.npci.upiapp'];

module.exports = function withUpiAppQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    manifest.queries = manifest.queries || [{}];
    const q = manifest.queries[0];
    q.package = q.package || [];
    for (const name of PACKAGES) {
      if (!q.package.some((p) => p.$['android:name'] === name)) q.package.push({ $: { 'android:name': name } });
    }
    q.intent = q.intent || [];
    q.intent.push({ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }], data: [{ $: { 'android:scheme': 'upi' } }] });
    return cfg;
  });
};
