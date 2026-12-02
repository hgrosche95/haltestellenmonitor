package de.hgrosche.haltestellenmonitor

import android.content.Context
import android.util.Log
import androidx.activity.ComponentActivity
import com.google.home.DeviceType
import com.google.home.FactoryRegistry
import com.google.home.Home
import com.google.home.HomeClient
import com.google.home.HomeConfig
import com.google.home.HomeDevice
import com.google.home.HomeException
import com.google.home.Id
import com.google.home.PermissionsResultStatus
import com.google.home.PermissionsState
import com.google.home.google.Volume
import com.google.home.google.GoogleTVDevice
import com.google.home.matter.standard.FanDevice
import com.google.home.matter.standard.GenericSwitchDevice
import com.google.home.matter.standard.OnOffSensorDevice
import com.google.home.matter.standard.ThermostatDevice
import com.google.home.matter.standard.ContactSensorDevice
import com.google.home.matter.standard.TemperatureSensorDevice
import com.google.home.matter.standard.WindowCoveringDevice
import com.google.home.matter.standard.ColorTemperatureLightDevice
import com.google.home.matter.standard.ColorDimmerSwitchDevice
import com.google.home.matter.standard.DimmableLightDevice
import com.google.home.matter.standard.DimmablePlugInUnitDevice
import com.google.home.matter.standard.DimmerSwitchDevice
import com.google.home.matter.standard.ExtendedColorLightDevice
import com.google.home.matter.standard.LevelControl
import com.google.home.matter.standard.LevelControlTrait
import com.google.home.matter.standard.MediaPlayback
import com.google.home.matter.standard.MediaPlaybackTrait
import com.google.home.matter.standard.OnOff
import com.google.home.matter.standard.OnOffLightDevice
import com.google.home.matter.standard.OnOffLightSwitchDevice
import com.google.home.matter.standard.OnOffPluginUnitDevice
import com.google.home.matter.standard.SpeakerDevice
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/** Ein Gerät, wie es die Web-Oberfläche sieht. */
data class SmartDevice(
    val id: String,
    val name: String,
    val room: String?,
    val kind: String, // "light" | "plug" | "speaker"
    val on: Boolean?,
    val level: Int?, // 0–100, nur bei dimmbaren Lampen
    val playing: Boolean? = null, // nur Lautsprecher
    val volume: Int? = null, // 0–100, nur Lautsprecher
    val media: Boolean = false, // Wiedergabe steuerbar (Play/Pause/Weiter)
) {
    fun toJson(): JSONObject = JSONObject()
        .put("id", id)
        .put("name", name)
        .put("room", room ?: JSONObject.NULL)
        .put("kind", kind)
        .put("on", on ?: JSONObject.NULL)
        .put("level", level ?: JSONObject.NULL)
        .put("dimmable", kind != "speaker" && level != null)
        .put("playing", playing ?: JSONObject.NULL)
        .put("volume", volume ?: JSONObject.NULL)
        .put("media", media)
}

/** Diagnose: was Google zu einem Gerät meldet und ob es angezeigt wird. */
data class DeviceDiag(
    val name: String,
    val room: String?,
    val types: List<String>,
    val traits: List<String>,
    val shown: Boolean,
    val reason: String,
) {
    fun toJson(): JSONObject = JSONObject()
        .put("name", name)
        .put("room", room ?: JSONObject.NULL)
        .put("types", JSONArray(types))
        .put("traits", JSONArray(traits))
        .put("shown", shown)
        .put("reason", reason)
}

data class SmartState(
    /** unavailable | loading | no_permission | no_home | ready | error */
    val status: String,
    val devices: List<SmartDevice> = emptyList(),
    val error: String? = null,
    val diagnostics: List<DeviceDiag> = emptyList(),
) {
    fun toJson(): String = JSONObject()
        .put("status", status)
        .put("devices", JSONArray(devices.map { it.toJson() }))
        .put("error", error ?: JSONObject.NULL)
        .put("diagnostics", JSONArray(diagnostics.map { it.toJson() }))
        .toString()
}

/**
 * Liest Lampen und Steckdosen aus Google Home (Device + Structure API)
 * und schaltet sie. Der Zustand kommt live über Flows zurück.
 */
class SmartHomeRepository(context: Context) {

    private class Handle(
        val onOff: OnOff?,
        val level: LevelControl?,
        val media: MediaPlayback? = null,
        val volume: Volume? = null,
    )

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    private val client: HomeClient? = runCatching {
        Home.getClient(
            context.applicationContext,
            HomeConfig(
                coroutineContext = Dispatchers.IO,
                factoryRegistry = FactoryRegistry(
                    traits = listOf(OnOff, LevelControl, MediaPlayback, Volume),
                    types = listOf(
                        OnOffLightDevice,
                        DimmableLightDevice,
                        ColorTemperatureLightDevice,
                        ExtendedColorLightDevice,
                        OnOffPluginUnitDevice,
                        DimmablePlugInUnitDevice,
                        // Cloud-Geräte (z. B. Tuya/LSC) melden Steckdosen teils als Schalter
                        OnOffLightSwitchDevice,
                        DimmerSwitchDevice,
                        ColorDimmerSwitchDevice,
                        SpeakerDevice, // Sonos, Nest-Lautsprecher …
                        // nur für die Diagnose, damit Google auch diese Typen meldet:
                        GoogleTVDevice,
                        FanDevice,
                        GenericSwitchDevice,
                        OnOffSensorDevice,
                        ThermostatDevice,
                        ContactSensorDevice,
                        TemperatureSensorDevice,
                        WindowCoveringDevice,
                    ),
                ),
            ),
        )
    }.onFailure { Log.e(TAG, "Home-Client nicht verfügbar", it) }.getOrNull()

    private val _state = MutableStateFlow(SmartState(if (client == null) "unavailable" else "loading"))
    val state: StateFlow<SmartState> = _state.asStateFlow()

    private val devices = ConcurrentHashMap<String, SmartDevice>()
    private val handles = ConcurrentHashMap<String, Handle>()
    private val diag = ConcurrentHashMap<String, DeviceDiag>()
    private var job: Job? = null

    /** Muss in onCreate() der Activity aufgerufen werden (vor STARTED). */
    fun registerActivity(activity: ComponentActivity) {
        client?.registerActivityResultCallerForPermissions(activity)
    }

    fun start() {
        val c = client ?: return
        if (job != null) return
        job = scope.launch {
            c.hasPermissions().collectLatest { p ->
                when (p) {
                    PermissionsState.GRANTED -> observeHome(c)
                    PermissionsState.PERMISSIONS_STATE_UNINITIALIZED -> Unit
                    else -> _state.value = SmartState("no_permission")
                }
            }
        }
    }

    /** Startet den Google-Dialog „Zugriff auf Zuhause erlauben“. */
    fun requestAccess() {
        val c = client ?: return
        scope.launch(Dispatchers.Main) {
            try {
                val result = c.requestPermissions()
                if (result.status != PermissionsResultStatus.SUCCESS) {
                    Log.w(TAG, "Berechtigung: ${result.status} ${result.errorMessage}")
                }
            } catch (e: HomeException) {
                _state.update { it.copy(status = "error", error = e.message) }
            }
        }
    }

    fun setOn(id: String, on: Boolean) {
        val h = handles[id] ?: return
        val onOff = h.onOff ?: return
        optimistic(id) { it.copy(on = on) }
        scope.launch {
            try {
                if (on) onOff.on() else onOff.off()
            } catch (e: HomeException) {
                fail(e)
            }
        }
    }

    fun setLevel(id: String, percent: Int) {
        val h = handles[id] ?: return
        val level = h.level ?: return setOn(id, percent > 0)
        val p = percent.coerceIn(1, 100)
        optimistic(id) { it.copy(on = true, level = p) }
        scope.launch {
            try {
                level.moveToLevelWithOnOff(
                    level = (p * 254 / 100).coerceIn(1, 254).toUByte(),
                    transitionTime = null,
                    optionsMask = LevelControlTrait.OptionsBitmap(),
                    optionsOverride = LevelControlTrait.OptionsBitmap(),
                )
            } catch (e: HomeException) {
                fail(e)
            }
        }
    }

    /** Lautsprecher: Wiedergabe starten/anhalten */
    fun setPlaying(id: String, play: Boolean) {
        val media = handles[id]?.media ?: return
        optimistic(id) { it.copy(playing = play) }
        scope.launch {
            try {
                if (play) media.play() else media.pause()
            } catch (e: HomeException) {
                fail(e)
            }
        }
    }

    /** Lautsprecher: nächster (+1) bzw. vorheriger (-1) Titel */
    fun skip(id: String, direction: Int) {
        val media = handles[id]?.media ?: return
        scope.launch {
            try {
                if (direction >= 0) media.next() else media.previous()
            } catch (e: HomeException) {
                fail(e)
            }
        }
    }

    /** Lautsprecher: Lautstärke 0–100 */
    fun setVolume(id: String, percent: Int) {
        val h = handles[id] ?: return
        val p = percent.coerceIn(0, 100)
        optimistic(id) { it.copy(volume = p) }
        scope.launch {
            try {
                when {
                    h.volume != null -> h.volume.moveToVolume(p.toUByte())
                    h.level != null -> h.level.moveToLevelWithOnOff(
                        level = p.toUByte(),
                        transitionTime = null,
                        optionsMask = LevelControlTrait.OptionsBitmap(),
                        optionsOverride = LevelControlTrait.OptionsBitmap(),
                    )
                }
            } catch (e: HomeException) {
                fail(e)
            }
        }
    }

    // ---------------------------------------------------------------

    private suspend fun observeHome(c: HomeClient) {
        _state.update { it.copy(status = "loading", error = null) }
        c.structures().collectLatest { structures ->
            // Es wird nur ein Zuhause freigegeben (Auswahl im Google-Dialog)
            val structure = structures.firstOrNull()
            if (structure == null) {
                _state.value = SmartState("no_home")
                return@collectLatest
            }
            combine(structure.rooms(), structure.devices()) { rooms, devs -> rooms to devs }
                .collectLatest { (rooms, devs) ->
                    val roomNames: Map<Id, String> = rooms.associate { it.id to it.name }
                    val ids = devs.map { it.id.id }.toSet()
                    devices.keys.retainAll(ids)
                    handles.keys.retainAll(ids)
                    diag.keys.retainAll(ids)
                    for (d in devs) {
                        val relevant = d.has(OnOff) || d.has(MediaPlayback) || d.has(Volume)
                        diag[d.id.id] = DeviceDiag(
                            name = d.name,
                            room = d.roomId?.let { roomNames[it] },
                            types = emptyList(),
                            traits = emptyList(),
                            shown = false,
                            reason = if (relevant) "warte auf Gerätetyp …" else "kein An/Aus und keine Wiedergabe gemeldet",
                        )
                    }
                    publish()
                    coroutineScope {
                        // alle Geräte beobachten – auch unbekannte, damit die Diagnose sie zeigt
                        for (d in devs) {
                            launch {
                                d.types().collect { types -> onTypes(d, types, d.roomId?.let { roomNames[it] }) }
                            }
                        }
                    }
                }
        }
    }

    private fun onTypes(d: HomeDevice, types: Set<DeviceType>, room: String?) {
        val traits = types.flatMap { it.traits() }
        Log.i(TAG, "Gerät \"${d.name}\": Typen=${types.map { it.factory }} Traits=${traits.map { it.factory }}")
        val onOff = traits.filterIsInstance<OnOff>().firstOrNull()
        val level = traits.filterIsInstance<LevelControl>().firstOrNull()
        val media = traits.filterIsInstance<MediaPlayback>().firstOrNull()
        val volume = traits.filterIsInstance<Volume>().firstOrNull()
        val kind = when {
            types.any { it is GoogleTVDevice } && types.none { it is SpeakerDevice } -> null // Fernseher nicht anzeigen
            types.any { it is SpeakerDevice } || media != null || volume != null -> "speaker"
            types.any {
                it is OnOffLightDevice || it is DimmableLightDevice ||
                    it is ColorTemperatureLightDevice || it is ExtendedColorLightDevice
            } -> "light"
            types.any {
                it is OnOffPluginUnitDevice || it is DimmablePlugInUnitDevice ||
                    it is OnOffLightSwitchDevice || it is DimmerSwitchDevice || it is ColorDimmerSwitchDevice
            } -> "plug"
            else -> null // TV usw. nicht anzeigen
        }
        val id = d.id.id
        val shown = kind != null && (kind == "speaker" || onOff != null)
        diag[id] = DeviceDiag(
            name = d.name,
            room = room,
            types = types.map { it.factory.toString().substringAfterLast('.') },
            traits = traits.map { it.factory.toString().substringAfterLast('.') },
            shown = shown,
            reason = when {
                shown -> "angezeigt als ${kind}"
                types.isEmpty() -> "Google meldet keinen bekannten Gerätetyp"
                kind == null -> "Gerätetyp wird nicht angezeigt"
                else -> "kein An/Aus"
            },
        )
        if (!shown) {
            devices.remove(id)
            handles.remove(id)
            publish()
            return
        }
        if (kind == null) return // nur für den Compiler (shown setzt kind voraus)
        handles[id] = Handle(onOff, level, media, volume)
        devices[id] = if (kind == "speaker") {
            SmartDevice(
                id = id,
                name = d.name,
                room = room,
                kind = kind,
                on = onOff?.onOff,
                level = null,
                playing = media?.currentState?.let { it == MediaPlaybackTrait.PlaybackStateEnum.Playing },
                volume = volume?.currentVolumePercent?.toInt() ?: level?.currentLevel?.toInt()?.coerceIn(0, 100),
                media = media != null,
            )
        } else {
            SmartDevice(
                id = id,
                name = d.name,
                room = room,
                kind = kind,
                on = onOff?.onOff,
                level = level?.currentLevel?.toInt()?.let { (it * 100 + 127) / 254 }?.coerceIn(0, 100),
            )
        }
        publish()
    }

    private fun optimistic(id: String, change: (SmartDevice) -> SmartDevice) {
        devices.computeIfPresent(id) { _, d -> change(d) }
        publish()
    }

    private fun fail(e: HomeException) {
        Log.w(TAG, "Befehl fehlgeschlagen", e)
        _state.update { it.copy(error = e.message ?: "Befehl fehlgeschlagen") }
    }

    private fun publish() {
        val list = devices.values.sortedWith(compareBy({ it.room ?: "~" }, { it.name.lowercase() }))
        val diagList = diag.values.sortedWith(compareBy({ !it.shown }, { it.name.lowercase() }))
        _state.value = SmartState("ready", list, diagnostics = diagList)
    }

    companion object {
        private const val TAG = "SmartHome"
    }
}
