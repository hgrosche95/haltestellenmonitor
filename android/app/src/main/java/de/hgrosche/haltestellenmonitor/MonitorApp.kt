package de.hgrosche.haltestellenmonitor

import android.app.Application

class MonitorApp : Application() {
    /** Einzige Instanz des Home-Clients – Google verlangt ein Singleton. */
    val smartHome: SmartHomeRepository by lazy { SmartHomeRepository(this) }
}
