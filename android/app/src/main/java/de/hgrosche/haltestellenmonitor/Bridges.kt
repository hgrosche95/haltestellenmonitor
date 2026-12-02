package de.hgrosche.haltestellenmonitor

import android.webkit.JavascriptInterface

/**
 * window.HomeBridge in der Web-Oberfläche.
 * Zustandsänderungen kommen zusätzlich als Event `smarthome` (detail = Zustand).
 */
class SmartHomeBridge(private val repo: SmartHomeRepository) {
    @JavascriptInterface
    fun getState(): String = repo.state.value.toJson()

    @JavascriptInterface
    fun requestAccess() = repo.requestAccess()

    @JavascriptInterface
    fun setOn(id: String, on: Boolean) = repo.setOn(id, on)

    @JavascriptInterface
    fun setLevel(id: String, percent: Int) = repo.setLevel(id, percent)
}

/** window.Kiosk – Bildschirmsteuerung für den Nachtmodus. */
class KioskBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun setDimmed(dimmed: Boolean) = activity.setDimmed(dimmed)

    @JavascriptInterface
    fun reload() = activity.reloadPage()
}
