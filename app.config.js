/**
 * Expo dynamic config.
 * app.json tetap menjadi sumber konfigurasi utama.
 *
 * Peta Birela memakai OpenStreetMap (Leaflet di dalam react-native-webview),
 * sehingga TIDAK membutuhkan Google Maps API key maupun plugin react-native-maps.
 *
 * Plugin expo-image ditambahkan untuk kompatibilitas SDK 58.
 * Izin lokasi Android/iOS tetap diatur oleh expo-location di app.json.
 */

const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const plugins = config.plugins ?? [];
  const googleServicesPath = path.join(__dirname, 'google-services.json');
  const hasGoogleServicesFile = fs.existsSync(googleServicesPath);

  const hasExpoImagePlugin = plugins.some((plugin) => {
    if (typeof plugin === 'string') {
      return plugin === 'expo-image';
    }

    return Array.isArray(plugin) && plugin[0] === 'expo-image';
  });

  const android = { ...(config.android ?? {}) };
  if (hasGoogleServicesFile) {
    android.googleServicesFile = './google-services.json';
  } else {
    delete android.googleServicesFile;
  }

  return {
    ...config,
    android,
    plugins: hasExpoImagePlugin
      ? plugins
      : [...plugins, 'expo-image'],
  };
};
