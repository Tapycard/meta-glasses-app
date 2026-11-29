// Expo config: app.json plus values that must not be in the (public) repo.
module.exports = ({ config }) => {
  const mapsKey = process.env.GOOGLE_MAPS_API_KEY;
  if (mapsKey && config.android?.config?.googleMaps) config.android.config.googleMaps.apiKey = mapsKey;
  return config;
};
