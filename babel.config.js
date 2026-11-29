module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      "react-native-worklets-core/plugin", // on-device awareness frame processors
      "react-native-reanimated/plugin", // must stay last
    ],
  };
};