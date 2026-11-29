import React, { useEffect, useState } from 'react';
import { View, StyleSheet, Alert, Text, Button } from 'react-native';
// import { ZegoUIKitPrebuiltCall, ONE_ON_ONE_VIDEO_CALL_CONFIG } from '@zegocloud/zego-uikit-prebuilt-call-rn';
import { Camera } from 'expo-camera';
import { Audio } from 'expo-av';

const VideoCallScreen = ({ route, navigation }) => {
  // const { userID, userName, callID } = route.params || {};
  // const [permissionsGranted, setPermissionsGranted] = useState(false);

  // useEffect(() => {
  //   const requestPermissions = async () => {
  //     try {
  //       const { status: cameraStatus } = await Camera.requestCameraPermissionsAsync();
  //       const { status: audioStatus } = await Audio.requestPermissionsAsync();
  //       console.log("Camera permission:", cameraStatus);
  //       console.log("Audio permission:", audioStatus);

  //       if (cameraStatus !== 'granted' || audioStatus !== 'granted') {
  //         Alert.alert(
  //           "Permissions Required",
  //           "Camera and microphone access are needed for video calls.",
  //           [{ text: "OK", onPress: () => navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' }) }]
  //         );
  //         return;
  //       }
  //       setPermissionsGranted(true);
  //     } catch (error) {
  //       console.error("Permission request error:", error);
  //       Alert.alert("Error", "Failed to request permissions.", [
  //         { text: "OK", onPress: () => navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' }) }
  //       ]);
  //     }
  //   };
  //   requestPermissions();
  // }, [navigation]);

  // useEffect(() => {
  //   console.log("ZegoUIKitPrebuiltCall component mounted");
  //   return () => {
  //     console.log("ZegoUIKitPrebuiltCall component unmounted");
  //   };
  // }, []);

  // console.log("VideoCallScreen params:", { userID, userName, callID });
  // console.log("Navigation state:", navigation.getState());

  // if (!permissionsGranted) {
  //   return (
  //     <View style={styles.container}>
  //       <Text>Requesting permissions...</Text>
  //     </View>
  //   );
  // }

  // if (!userID || !userName || !callID) {
  //   console.error("Invalid params:", { userID, userName, callID });
  //   Alert.alert("Error", "Invalid call parameters.", [
  //     { text: "OK", onPress: () => navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' }) }
  //   ]);
  //   return (
  //     <View style={styles.container}>
  //       <Text>Invalid call parameters</Text>
  //     </View>
  //   );
  // }

  // const confirmLeaveCall = () => {
  //   console.log("confirmLeaveCall triggered");
  //   return new Promise((resolve) => {
  //     Alert.alert(
  //       "Leave Call",
  //       "Are you sure you want to end the call?",
  //       [
  //         { text: "Cancel", onPress: () => resolve(false), style: "cancel" },
  //         {
  //           text: "End Call",
  //           onPress: () => {
  //             resolve(true);
  //             try {
  //               navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' });
  //               console.log("Navigation to TabNavigator/FunctionActionTab completed (confirmLeaveCall)");
  //             } catch (navError) {
  //               console.error("Navigation error in confirmLeaveCall:", navError);
  //               Alert.alert("Navigation Error", "Failed to navigate to FunctionActionTab.");
  //             }
  //           }
  //         }
  //       ],
  //       { cancelable: false }
  //     );
  //   });
  // };

  // const callConfig = {
  //   ...ONE_ON_ONE_VIDEO_CALL_CONFIG,
  //   turnOnCameraWhenJoining: true,
  //   turnOnMicrophoneWhenJoining: true,
  //   useSpeakerWhenJoining: true,
  //   audioVideoViewConfig: {
  //     showMicrophoneStateOnView: false,
  //     showCameraStateOnView: false,
  //   },
  //   layout: {
  //     mode: 'Grid',
  //   },
  //   onLeaveConfirmation: async () => {
  //     console.log("onLeaveConfirmation triggered");
  //     return await confirmLeaveCall();
  //   },
  //   onHangUpConfirmation: async () => {
  //     console.log("onHangUpConfirmation triggered");
  //     return await confirmLeaveCall();
  //   },
  //   onHangUp: () => {
  //     console.log("onHangUp triggered, navigating to TabNavigator/FunctionActionTab");
  //     try {
  //       navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' });
  //       console.log("Navigation to TabNavigator/FunctionActionTab completed");
  //     } catch (navError) {
  //       console.error("Navigation error in onHangUp:", navError);
  //       Alert.alert("Navigation Error", "Failed to navigate to FunctionActionTab.");
  //     }
  //   },
  //   onRoomStateChanged: (state, errorCode, extendedData) => {
  //     console.log("Room state changed:", { state, errorCode, extendedData });
  //     if (state === 7 || errorCode !== 0) {
  //       console.log("Room disconnected or error, navigating to TabNavigator/FunctionActionTab");
  //       try {
  //         navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' });
  //         console.log("Navigation to TabNavigator/FunctionActionTab completed (room state)");
  //       } catch (navError) {
  //         console.error("Navigation error in onRoomStateChanged:", navError);
  //         Alert.alert("Navigation Error", "Failed to navigate to FunctionActionTab.");
  //       }
  //     }
  //   },
  //   onPublisherStateUpdate: (state, errorCode, extendedData) => {
  //     console.log("Publisher state:", { state, errorCode, extendedData });
  //     if (state === 'PUBLISHING') {
  //       console.log("Stream is actively publishing");
  //     } else if (state === 'NO_PUBLISH') {
  //       console.log("Stream failed to publish");
  //     }
  //   },
  //   onError: (error) => {
  //     console.error("ZegoUIKitPrebuiltCall error:", error);
  //     Alert.alert("Call Error", `Video call failed: ${error.message || JSON.stringify(error)}`, [
  //       { text: "OK", onPress: () => navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' }) }
  //     ]);
  //   },
  // };

  // console.log("ZegoUIKitPrebuiltCall config:", callConfig);

  return (
    <View style={styles.container}>
      <Button
        title="Test Navigation"
        onPress={() => {
          console.log("Test navigation to TabNavigator/FunctionActionTab");
          try {
            navigation.navigate('TabNavigator', { screen: 'FunctionActionTab' });
            console.log("Test navigation completed");
          } catch (error) {
            console.error("Test navigation error:", error);
            Alert.alert("Navigation Error", "Failed to navigate to FunctionActionTab.");
          }
        }}
      />
      {/* ZEGOCLOUD call UI removed (unused; its keys must not be in the repo). */}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});

export default VideoCallScreen;