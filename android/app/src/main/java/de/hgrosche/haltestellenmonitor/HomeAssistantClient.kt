package de.hgrosche.haltestellenmonitor

import android.util.Log
import java.time.Instant
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject

/**
 * Verbindung zu Home Assistant im Heimnetz über die WebSocket-API.
 *
 * Die App hält die Verbindung (statt der Webseite), weil die Anzeige über
 * HTTPS geladen wird und Home Assistant lokal nur HTTP spricht.
 * Adresse und Token stehen in local.properties (HA_URL, HA_TOKEN).
 *
 * Zustand für die Seite: {status, entities: {entity_id: {s, a}}, error}
 *   status: unconfigured | connecting | ready | error
 */
class HomeAssistantClient(private val baseUrl: String, private val token: String) {

    data class State(
        val status: String,
        val entities: Map<String, JSONObject> = emptyMap(),
        val error: String? = null,
    ) {
        fun toJson(): String = JSONObject()
            .put("status", status)
            .put("entities", JSONObject(entities as Map<*, *>))
            .put("error", error ?: JSONObject.NULL)
            .toString()
    }

    private val configured = baseUrl.isNotBlank() && token.isNotBlank()
    private val _state = MutableStateFlow(State(if (configured) "connecting" else "unconfigured"))
    val state: StateFlow<State> = _state.asStateFlow()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val http = OkHttpClient.Builder()
        .pingInterval(30, TimeUnit.SECONDS) // erkennt tote Verbindungen
        .build()
    private val nextId = AtomicInteger(1)
    private val historyHttp = http.newBuilder()
        .callTimeout(15, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()

    // Only the two ALPSTUGA series may cross the bridge. No arbitrary URLs or raw attributes.
    suspend fun airHistory(): String = withContext(Dispatchers.IO) {
        check(configured)
        val keys = mapOf(
            "sensor.alpstuga_air_quality_monitor_kohlendioxid" to "co2",
            "sensor.alpstuga_air_quality_monitor_pm25" to "pm",
        )
        val end = Instant.now()
        val start = end.minusSeconds(86400)
        val request = Request.Builder()
            .url(baseUrl.trimEnd('/') + "/api/history/period/$start?end_time=$end" +
                "&filter_entity_id=" + keys.keys.joinToString(",") + "&minimal_response&no_attributes")
            .header("Authorization", "Bearer $token").build()
        val groups = historyHttp.newCall(request).execute().use {
            check(it.isSuccessful)
            JSONArray(checkNotNull(it.body).string())
        }
        val result = JSONObject().put("end", end.toEpochMilli())
        for (i in 0 until groups.length()) {
            val rows = groups.optJSONArray(i) ?: continue
            val key = keys[rows.optJSONObject(0)?.optString("entity_id")] ?: continue
            val values = JSONArray()
            for (j in 0 until rows.length()) {
                val row = rows.getJSONObject(j)
                val time = Instant.parse(row.getString("last_changed")).toEpochMilli()
                val value = row.optString("state").toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0 }
                values.put(JSONArray().put(time).put(value ?: JSONObject.NULL))
            }
            result.put(key, values)
        }
        result.toString()
    }
    private val entities = LinkedHashMap<String, JSONObject>()
    @Volatile private var socket: WebSocket? = null
    private var retryJob: Job? = null
    private var backoffMs = 5_000L
    private var started = false

    @Synchronized
    fun reconnect() {
        if (!configured || _state.value.status == "ready") return
        retryJob?.cancel()
        backoffMs = 5_000L
        started = true
        val old = socket
        socket = null
        old?.cancel()
        connect()
    }

    @Synchronized
    fun resumeConnection() {
        if (started && _state.value.status == "error") reconnect()
    }

    @Synchronized
    fun start() {
        if (!configured || started) return
        started = true
        connect()
    }

    /** Dienst aufrufen, z. B. ("media_player", "media_play_pause", {"entity_id": "…"}). */
    fun callService(domain: String, service: String, data: JSONObject) {
        val ws = socket ?: return
        ws.send(
            JSONObject()
                .put("id", nextId.getAndIncrement())
                .put("type", "call_service")
                .put("domain", domain)
                .put("service", service)
                .put("service_data", data)
                .toString(),
        )
    }

    private fun connect() {
        val wsUrl = baseUrl.trimEnd('/').replaceFirst(Regex("^http"), "ws") + "/api/websocket"
        _state.value = State("connecting")
        entities.clear()
        val ws = http.newWebSocket(Request.Builder().url(wsUrl).build(), Listener())
        socket = ws
        retryJob = scope.launch {
            delay(15_000)
            synchronized(this@HomeAssistantClient) {
                if (socket === ws && _state.value.status == "connecting") {
                    scheduleReconnect("Zeitüberschreitung")
                    ws.cancel()
                }
            }
        }
    }

    private fun scheduleReconnect(reason: String) {
        socket = null
        _state.value = _state.value.copy(status = "error", error = reason)
        retryJob?.cancel()
        retryJob = scope.launch {
            delay(backoffMs)
            synchronized(this@HomeAssistantClient) {
                if (started && socket == null && _state.value.status == "error") {
                    backoffMs = (backoffMs * 2).coerceAtMost(60_000L)
                    connect()
                }
            }
        }
    }

    private fun publish() {
        _state.value = State("ready", LinkedHashMap(entities), null)
    }

    private inner class Listener : WebSocketListener() {
        override fun onMessage(webSocket: WebSocket, text: String) {
            synchronized(this@HomeAssistantClient) {
                if (socket !== webSocket) return
                handleMessage(webSocket, text)
            }
        }

        private fun handleMessage(webSocket: WebSocket, text: String) {
            val msg = runCatching { JSONObject(text) }.getOrNull() ?: return
            when (msg.optString("type")) {
                "auth_required" -> webSocket.send(
                    JSONObject().put("type", "auth").put("access_token", token).toString(),
                )
                "auth_ok" -> {
                    webSocket.send(
                        JSONObject().put("id", nextId.getAndIncrement()).put("type", "subscribe_entities").toString(),
                    )
                }
                "auth_invalid" -> {
                    // falsches Token: nicht dauernd neu versuchen
                    _state.value = State("error", error = "Home Assistant: Token ungültig")
                    webSocket.close(1000, null)
                    retryJob?.cancel()
                    socket = null
                    started = false
                }
                "event" -> {
                    retryJob?.cancel()
                    backoffMs = 5_000L
                    applyDiff(msg.optJSONObject("event") ?: return)
                    publish()
                }
                "result" -> if (!msg.optBoolean("success", true)) {
                    Log.w(TAG, "Fehler: ${msg.optJSONObject("error")}")
                }
            }
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            webSocket.close(1000, null)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            synchronized(this@HomeAssistantClient) {
                if (started && socket === webSocket) scheduleReconnect("Verbindung geschlossen")
            }
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            Log.w(TAG, "Verbindung fehlgeschlagen", t)
            synchronized(this@HomeAssistantClient) {
                if (started && socket === webSocket) scheduleReconnect("Home Assistant nicht erreichbar")
            }
        }
    }

    /**
     * subscribe_entities schickt erst alle Zustände ("a"), danach nur Änderungen:
     * "c" = {id: {"+": {s, a}, "-": {a: [Attributnamen]}}}, "r" = entfernte IDs.
     */
    private fun applyDiff(event: JSONObject) {
        event.optJSONObject("a")?.let { added ->
            for (id in added.keys()) {
                val e = added.getJSONObject(id)
                entities[id] = JSONObject().put("s", e.opt("s")).put("a", e.optJSONObject("a") ?: JSONObject())
            }
        }
        event.optJSONObject("c")?.let { changed ->
            for (id in changed.keys()) {
                val cur = entities[id] ?: continue
                val diff = changed.getJSONObject(id)
                // neue Objekte bauen: der zuletzt veröffentlichte Zustand teilt sich die alten
                val attrs = JSONObject(cur.getJSONObject("a").toString())
                var s = cur.opt("s")
                diff.optJSONObject("+")?.let { plus ->
                    if (plus.has("s")) s = plus.get("s")
                    plus.optJSONObject("a")?.let { a -> for (k in a.keys()) attrs.put(k, a.get(k)) }
                }
                diff.optJSONObject("-")?.optJSONArray("a")?.let { gone: JSONArray ->
                    for (i in 0 until gone.length()) attrs.remove(gone.getString(i))
                }
                entities[id] = JSONObject().put("s", s).put("a", attrs)
            }
        }
        event.optJSONArray("r")?.let { removed ->
            for (i in 0 until removed.length()) entities.remove(removed.getString(i))
        }
    }

    companion object {
        private const val TAG = "HomeAssistant"
    }
}
