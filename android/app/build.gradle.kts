plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val vikuUrl: String = (System.getenv("VIKU_APP_URL") ?: "https://ais-pre-pujuxc6wrpemr4i6j7wmsb-252265984078.asia-northeast1.run.app").trim()

android {
    namespace = "com.viku.assistant"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.viku.assistant"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "VIKU_APP_URL", "\"$vikuUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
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
}
