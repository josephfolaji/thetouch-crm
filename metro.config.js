const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// withNativeWind processes app/global.css at bundle time, generating
// the Tailwind class map that NativeWind uses at runtime.
// The input path must match the CSS file imported in app/_layout.tsx.
module.exports = withNativeWind(config, { input: './app/global.css' });
