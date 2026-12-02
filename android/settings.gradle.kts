pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

@Suppress("UnstableApiUsage")
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        // Das Google-Home-SDK (play-services-home*) lädt man von
        // developers.home.google.com herunter und legt es nach ~/.m2/repository
        // (siehe docs/android-app.md). Deshalb zuerst mavenLocal().
        mavenLocal()
        google()
        mavenCentral()
    }
}

rootProject.name = "Haltestellenmonitor"
include(":app")
