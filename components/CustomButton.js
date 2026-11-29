import { Text, StyleSheet, TouchableOpacity } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { GlobalColors } from "../styles/global";

export default CustomButton = ({ title, pressHandler, disabled, style }) => {
  return (
    <TouchableOpacity
      style={[styles.buttonContainer, style]}
      onPress={pressHandler}
      disabled={disabled}
    >
      <LinearGradient
        colors={[GlobalColors.primary,GlobalColors.primary]}
        style={styles.gradient}
      >
        <Text style={styles.buttonText}>{title}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  buttonContainer: {
    width: "100%",
    height: 55,
    borderRadius: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 5,
  },
  gradient: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: {
    color: "white",
    fontSize: 18,
    fontFamily: "Tajawal-Bold",
  },
});
