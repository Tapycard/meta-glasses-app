import { TextInput, StyleSheet, Text, View } from "react-native";
import { GlobalColors } from "../styles/global";

export default CustomInput = (props) => {
  return (
    <View style={styles.inputWrapper}>
      <TextInput
        {...props}
        style={[
          styles.inputContainer,
          props.error && styles.borderRed,
          props.style,
        ]}
        placeholderTextColor={GlobalColors.mediumGrey}
      />
      {props.errorText && (
        <Text style={styles.errorText}>{props.errorText}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  inputWrapper: {
    width: "100%",
    marginBottom: 15,
  },
  inputContainer: {
    backgroundColor: "rgba(255, 255, 255, 0.9)",
    borderRadius: 12,
    height: 55,
    paddingHorizontal: 20,
    fontSize: 16,
    fontFamily: "Tajawal-Regular",
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.1)",
  },
  borderRed: {
    borderWidth: 1,
    borderColor: GlobalColors.error,
  },
  errorText: {
    color: GlobalColors.error,
    fontSize: 12,
    fontFamily: "Tajawal-Regular",
    marginTop: 5,
    marginLeft: 10,
    textAlign: "left",
  },
});
