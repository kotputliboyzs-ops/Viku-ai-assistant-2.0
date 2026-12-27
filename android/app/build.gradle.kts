plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.viku.assistant"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.viku.assistant"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "2.0.0"
        buildConfigField("boolean", "BUNDLE_LOCAL_UI", "true")
    }

    signingConfigs {
        create("release") {
            val ksPath = System.getenv("VIKU_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank()) {
                storeFile = rootProject.file(ksPath)
                storePassword = System.getenv("VIKU_KEYSTORE_PASS") ?: "vikuassistant"
                keyAlias = System.getenv("VIKU_KEY_ALIAS") ?: "viku"
                keyPassword = System.getenv("VIKU_KEY_PASS") ?: "vikuassistant"
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            val releaseSign = signingConfigs.getByName("release")
            signingConfig = if (releaseSign.storeFile != null) releaseSign else signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.1")
    implementation("androidx.webkit:webkit:1.11.0")
}
