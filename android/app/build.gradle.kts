import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

fun quoted(value: String) = "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "de.hgrosche.haltestellenmonitor"
    compileSdk = 36

    defaultConfig {
        applicationId = "de.hgrosche.haltestellenmonitor"
        minSdk = 29 // Home APIs: Android 10+
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"

        buildConfigField(
            "String",
            "MONITOR_URL",
            quoted(localProps.getProperty("MONITOR_URL") ?: "https://haltestellenmonitorapp.vercel.app/"),
        )
        // Home Assistant im Heimnetz; leer = aus
        buildConfigField("String", "HA_URL", quoted(localProps.getProperty("HA_URL") ?: ""))
        buildConfigField("String", "HA_TOKEN", quoted(localProps.getProperty("HA_TOKEN") ?: ""))
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Für den Eigengebrauch reicht der Debug-Schlüssel – dessen SHA-1
            // ist im OAuth-Client in der Google Cloud eingetragen.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("androidx.activity:activity-ktx:1.12.4")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0") // WebSocket zu Home Assistant

    // Google Home APIs (lokal aus ~/.m2, siehe docs/android-app.md)
    implementation("com.google.android.gms:play-services-home:17.12.0")
    implementation("com.google.android.gms:play-services-home-types:17.12.0")
}
