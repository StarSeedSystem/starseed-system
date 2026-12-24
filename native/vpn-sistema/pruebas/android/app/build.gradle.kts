import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    compileSdk = 37
    namespace = "app.starseed.prueba"
    defaultConfig {
        applicationId = "app.starseed.prueba"
        minSdk = 24
        targetSdk = 37
        versionCode = 1
        versionName = "1"
    }
    buildTypes {
        // Como la app de verdad: reducida por R8. La firma de pruebas basta para instalarla en el emulador.
        getByName("release") {
            isMinifyEnabled = true
            signingConfig = signingConfigs.getByName("debug")
            proguardFiles(*fileTree(".") { include("**/*.pro"); exclude("build/**") }.files.toTypedArray())
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_1_8
    }
}

dependencies {
}
