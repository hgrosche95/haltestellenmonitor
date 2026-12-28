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

    @JavascriptInterface
    fun setPlaying(id: String, play: Boolean) = repo.setPlaying(id, play)

    @JavascriptInterface
    fun skip(id: String, direction: Int) = repo.skip(id, direction)

    @JavascriptInterface
    fun setVolume(id: String, percent: Int) = repo.setVolume(id, percent)
}

/**
 * window.HaBridge – Home Assistant im Heimnetz.
 * Zustandsänderungen kommen zusätzlich als Event `homeassistant` (detail = Zustand).
 */
class HomeAssistantBridge(private val ha: HomeAssistantClient, private val requestHistory: () -> Unit) {
    @JavascriptInterface
    fun reconnect() = ha.reconnect()

    @JavascriptInterface
    fun requestAirHistory() = requestHistory()

    @JavascriptInterface
    fun getState(): String = ha.state.value.toJson()

    /** data = JSON-Text, z. B. {"entity_id":"media_player.wohnzimmer"} */
    @JavascriptInterface
    fun callService(domain: String, service: String, data: String) {
        val json = runCatching { org.json.JSONObject(data) }.getOrNull() ?: return
        ha.callService(domain, service, json)
    }
}

/** window.Kiosk – Bildschirmsteuerung für den Nachtmodus. */
class KioskBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun setDimmed(dimmed: Boolean) = activity.setDimmed(dimmed)

    @JavascriptInterface
    fun reload() = activity.reloadPage()
}
