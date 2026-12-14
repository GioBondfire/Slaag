pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "slaag-android"

// Custom detekt rules (raw colours and dp/sp values are not allowed outside the generated BrandTokens).
includeBuild("build-logic")

include(":designsystem")
