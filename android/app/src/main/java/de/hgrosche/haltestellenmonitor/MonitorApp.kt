package de.hgrosche.haltestellenmonitor

import android.app.Application

class MonitorApp : Application() {
    /** Einzige Instanz des Home-Clients – Google verlangt ein Singleton. */
    val smartHome: SmartHomeRepository by lazy { SmartHomeRepository(this) }

    /** Home Assistant im Heimnetz (Adresse und Token aus local.properties). */
    val homeAssistant: HomeAssistantClient by lazy {
        HomeAssistantClient(BuildConfig.HA_URL, BuildConfig.HA_TOKEN)
    }
}
