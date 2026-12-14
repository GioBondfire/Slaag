// The Slaag design system for Compose: the same components as packages/ui, built on BrandTokens.
// BrandTokens is generated per brand flavor into src/<brand>/ by packages/brands/build-compose.mjs.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.compose)
}

android {
    namespace = "za.co.slaag.designsystem"
    compileSdk = 37

    defaultConfig {
        minSdk = 26
    }

    flavorDimensions += "brand"
    productFlavors {
        create("slaag") { dimension = "brand" }
    }

    buildFeatures { compose = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    val bom = platform(libs.compose.bom)
    implementation(bom)
    api(libs.compose.foundation)
    api(libs.compose.material3)
    implementation(libs.compose.ui.tooling.preview)
    debugImplementation(libs.compose.ui.tooling)
}
