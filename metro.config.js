const { getDefaultConfig } = require("expo/metro-config");

module.exports = (() => {
  const config = getDefaultConfig(__dirname);

  const { transformer, resolver } = config;

  config.transformer = {
    ...transformer,
    unstable_disableBabelTransform: true, // Fully disable Bridgeless Mode
    babelTransformerPath: require.resolve("react-native-svg-transformer"),
  };
  config.resolver = {
    ...resolver,
    assetExts: [...resolver.assetExts.filter((ext) => ext !== "svg"), "tflite"], // tflite: on-device awareness model
    sourceExts: [...resolver.sourceExts, "svg"],
  };

  return config;
})();
