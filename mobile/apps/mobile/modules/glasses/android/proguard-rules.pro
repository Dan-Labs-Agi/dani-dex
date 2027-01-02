# Vosk binds its native methods through JNA by name.
-keep class org.vosk.LibVosk { *; }
-keep class com.sun.jna.** { *; }
# JNA has desktop AWT helpers that never run on Android.
-dontwarn java.awt.**
