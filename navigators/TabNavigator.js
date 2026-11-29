import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { MaterialIcons, Ionicons } from "@expo/vector-icons";
import { View, StyleSheet, Dimensions, Platform } from "react-native";
import { GlobalColors } from "../styles/global";
import BottomTabBar from "../components/BottomTabBar";

// Screens
import { HomeTab } from "../screens/tabs/HomeTab";
import { HealthTab } from "../screens/tabs/HealthTab";
import { ActivityTab } from "../screens/tabs/ActivityTab";
import { GeofenceTab } from "../screens/tabs/GeofenceTab";
import { FunctionsTab } from "../screens/tabs/FunctionsTab";
import { GlassesTab } from "../src/awareness/GlassesTab";

const Tab = createBottomTabNavigator();
const { width } = Dimensions.get("window");

export const TabNavigator = () => {
  return (
    <View style={styles.container}>
      <Tab.Navigator
        tabBar={(props) => <BottomTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeTab}
          options={{
            headerShown: false,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                <Ionicons name="home" size={size} color={color} />
              </View>
            ),
          }}
        />
        {/* Meta glasses: awareness, video calls and spoken alerts. Android only until the iOS module lands. */}
        {Platform.OS === "android" && (
          <Tab.Screen name="GlassesTab" component={GlassesTab} options={{ headerShown: false }} />
        )}
        {/* <Tab.Screen
          name="HealthTab"
          component={HealthTab}
          options={{
            headerShown: false,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                <Ionicons name="heart" size={size} color={color} />
              </View>
            ),
          }}
        /> */}
        <Tab.Screen
          name="FunctionsTab"
          component={FunctionsTab}
          options={{
            headerShown: false,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                <Ionicons name="apps" size={size} color={color} />
              </View>
            ),
          }}
        />
        <Tab.Screen
          name="ActivityTab"
          component={ActivityTab}
          options={{
            headerShown: false,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                <MaterialIcons
                  name="directions-run"
                  size={size}
                  color={color}
                />
              </View>
            ),
          }}
        />
        <Tab.Screen
          name="GeofenceTab"
          component={GeofenceTab}
          options={{
            headerShown: false,
            tabBarIcon: ({ color, size, focused }) => (
              <View style={[styles.tabIcon, focused && styles.tabIconActive]}>
                <MaterialIcons name="location-on" size={size} color={color} />
              </View>
            ),
          }}
        />
      </Tab.Navigator>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: GlobalColors.background,
  },
  shadow: {
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
  },
  tabIcon: {
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  tabIconActive: {
    backgroundColor: `${GlobalColors.primary}20`,
    borderRadius: 20,
  },
});
