// Build logic for the Android project, buildable on its own (no Android SDK needed):
//   cd android/build-logic && gradle test
rootProject.name = "build-logic"

dependencyResolutionManagement {
    repositories { mavenCentral() }
}

include(":detekt-rules")
