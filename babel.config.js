module.exports = function (api) {
  api.cache(true);
  return {
    presets: [
      // jsxImportSource: 'nativewind' is the NativeWind v4 way to add className
      // support to every React Native component via the JSX transform.
      // This replaces the old styled() wrapper approach from NativeWind v2.
      ['babel-preset-expo', { jsxImportSource: 'nativewind' }],
    ],
    // worklets/plugin must be last — it transforms animated worklets.
    // Reanimated 4 uses react-native-worklets directly; the old
    // 'react-native-reanimated/plugin' path is deprecated.
    plugins: ['react-native-worklets/plugin'],
  };
};
