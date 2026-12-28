package de.hgrosche.haltestellenmonitor

import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.sample
import kotlinx.coroutines.launch

/**
 * Vollbild-Anzeige der Web-Oberfläche (ersetzt Fully Kiosk):
 * Bildschirm bleibt an, Systemleisten ausgeblendet, Neuladen bei Netzfehlern,
 * plus Brücke zu Google Home für Lampen und Steckdosen.
 */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private val handler = Handler(Looper.getMainLooper())
    private val retry = Runnable { web.reload() }
    private var pageReady = false

    private val smartHome get() = (application as MonitorApp).smartHome
    private val homeAssistant get() = (application as MonitorApp).homeAssistant

    @OptIn(FlowPreview::class)
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // muss vor STARTED registriert sein (Google-Berechtigungsdialog)
        smartHome.registerActivity(this)

        // Handy (kleinste Seite unter 600 dp): Hochformat, Bildschirm darf ausgehen.
        // Tablet an der Wand: Querformat und Bildschirm bleibt an (wie bisher).
        val phone = resources.configuration.smallestScreenWidthDp < 600
        if (phone) {
            requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        WindowCompat.setDecorFitsSystemWindows(window, false)

        web = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = true
            setBackgroundColor(0xFF0F1115.toInt())
            addJavascriptInterface(SmartHomeBridge(smartHome), "HomeBridge")
            addJavascriptInterface(KioskBridge(this@MainActivity), "Kiosk")
            addJavascriptInterface(HomeAssistantBridge(homeAssistant, ::requestAirHistory), "HaBridge")
            webViewClient = MonitorClient()
        }
        setContentView(web)
        hideSystemBars()

        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(BuildConfig.MONITOR_URL)

        // Zurück-Taste blättert nur innerhalb der Seite, schließt die Anzeige nicht
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack()
            }
        })

        // Zustand der Geräte an die Seite schicken
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                smartHome.state.collect { pushState() }
            }
        }
        // Home Assistant: höchstens jede Sekunde, Sensoren melden sich oft
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                homeAssistant.state.sample(1_000).collect { pushHaState() }
            }
        }
        smartHome.start()
        homeAssistant.start()
        askForAutostartOnce()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        homeAssistant.resumeConnection()
        pushHaState()
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    private var historyJob: kotlinx.coroutines.Job? = null

    private fun requestAirHistory() {
        runOnUiThread {
            if (isDestroyed || historyJob?.isActive == true) return@runOnUiThread
            historyJob = lifecycleScope.launch {
                val data = runCatching { homeAssistant.airHistory() }.getOrNull() ?: "null"
                if (!isDestroyed && pageReady) web.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('airhistory',{detail:$data}))", null,
                )
            }
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        web.destroy()
        super.onDestroy()
    }

    /** Aktuellen Zustand als Event `smarthome` in die Seite geben. */
    fun pushState() {
        if (!pageReady) return
        val json = smartHome.state.value.toJson()
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('smarthome',{detail:$json}))",
            null,
        )
    }

    /** Zustand von Home Assistant als Event `homeassistant` in die Seite geben. */
    fun pushHaState() {
        if (!pageReady) return
        val json = homeAssistant.state.value.toJson()
        web.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('homeassistant',{detail:$json}))",
            null,
        )
    }

    /** Nachtmodus: Hintergrundbeleuchtung auf Minimum bzw. zurück auf System. */
    fun setDimmed(dimmed: Boolean) {
        runOnUiThread {
            val lp = window.attributes
            lp.screenBrightness = if (dimmed) 0f else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            window.attributes = lp
        }
    }

    fun reloadPage() = runOnUiThread { web.reload() }

    private fun hideSystemBars() {
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    /** Für den Start nach dem Einschalten braucht Android 10+ „Über anderen Apps einblenden“. */
    private fun askForAutostartOnce() {
        if (Settings.canDrawOverlays(this)) return
        val prefs = getSharedPreferences("app", MODE_PRIVATE)
        if (prefs.getBoolean("overlayAsked", false)) return
        prefs.edit().putBoolean("overlayAsked", true).apply()
        Toast.makeText(this, R.string.overlay_hint, Toast.LENGTH_LONG).show()
        startActivity(
            Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")),
        )
    }

    private inner class MonitorClient : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String) {
            pageReady = true
            pushState()
            pushHaState()
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) {
                pageReady = false
                handler.removeCallbacks(retry)
                handler.postDelayed(retry, 30_000) // ohne Netz alle 30 s neu versuchen
            }
        }

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            // nur die eigene Anzeige im Kiosk öffnen, alles andere ignorieren
            val host = request.url.host ?: return true
            return host != Uri.parse(BuildConfig.MONITOR_URL).host
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            recreate() // WebView abgestürzt: Activity neu aufbauen statt App-Absturz
            return true
        }
    }
}
