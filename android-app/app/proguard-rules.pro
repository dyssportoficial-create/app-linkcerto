# Manter modelos de rede e DTOs para Retrofit + Gson em builds Release (R8)
-keep class com.linkcertotvhd.app.network.** { *; }
-keepattributes Signature,InnerClasses,EnclosingMethod
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations
-dontwarn okhttp3.**
-dontwarn okio.**
