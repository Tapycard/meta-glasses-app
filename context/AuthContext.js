const fetchUserDataAndIMEI = async () => {
  try {
    const token = await AsyncStorage.getItem("userToken");
    const currentRoute = navigation.getCurrentRoute()?.name;

    // Don't fetch if no token or on auth screens
    if (!token || currentRoute === "Login" || currentRoute === "Signup") {
      return;
    }

    // Proceed with fetching user data and IMEI
    await getUserData();
    await getDeviceIMEI();
  } catch (error) {
    // Handle errors silently on auth screens
    if (error.message === "No auth token found") {
    } else {
      console.error(error);
    }
  }
};
