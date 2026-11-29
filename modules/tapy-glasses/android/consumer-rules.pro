# QA test builds (TAPY_QA=1) ship Mock Device Kit in release; keep it intact under R8.
-keep class com.meta.wearable.dat.mockdevice.** { *; }
-dontwarn com.meta.wearable.dat.mockdevice.**

# Glasses camera stream (mwdat-camera).
-keep class com.meta.wearable.dat.camera.** { *; }
-dontwarn com.meta.wearable.dat.camera.**

# Glasses video call (Agora RTC).
-keep class io.agora.** { *; }
-dontwarn io.agora.**

# On-device detector (LiteRT / TensorFlow Lite Java API).
-keep class org.tensorflow.lite.** { *; }
-dontwarn org.tensorflow.lite.**
