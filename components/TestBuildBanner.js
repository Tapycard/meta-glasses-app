import { View, Text, StyleSheet } from "react-native";
import { isMockAvailable } from "../modules/tapy-glasses";

// Shown only in QA test builds (release APK built with TAPY_QA=1), which ship simulated
// glasses and test buttons. Never visible in a store build or in development.
export const IS_TEST_BUILD = !__DEV__ && isMockAvailable();

export function TestBuildBanner() {
  if (!IS_TEST_BUILD) return null;
  return (
    <View pointerEvents="none" style={styles.banner}>
      <Text style={styles.text}>TEST BUILD · simulated glasses</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    top: 30,
    alignSelf: "center",
    backgroundColor: "#F97316",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 3,
    opacity: 0.92,
  },
  text: { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
});
