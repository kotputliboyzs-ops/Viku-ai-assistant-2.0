package com.viku.assistant

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private lateinit var voiceEngine: VikuVoiceEngine
    private val localStartUrl = "https://appassets.androidplatform.net/assets/www/index.html"
    private val handler = Handler(Looper.getMainLooper())

    private var fgRecognizer: SpeechRecognizer? = null
    private var fgListening = false
    private var lastPartialText = ""
    private var currentLangCode = "en-IN"
    private var currentVoiceId = "Zephyr"
    private var currentLanguageName = "Hinglish"
    private var wakeWordWanted = false
    private var triedSystemFallback = false

    private val systemSpeechLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        fgListening = false
        pushEventToWebView("rms", "", 0f)
        if (result.resultCode == Activity.RESULT_OK) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val heard = matches?.firstOrNull()?.trim() ?: ""
            if (heard.isNotEmpty()) {
                pushEventToWebView("command", heard)
                return@registerForActivityResult
            }
        }
        pushEventToWebView("state", "idle")
    }

    inner class VikuBridge {
        @JavascriptInterface
        fun openApp(appId: String, fallbackUrl: String): Boolean {
            return VikuActionExecutor.openApp(this@MainActivity, appId, fallbackUrl)
        }

        @JavascriptInterface
        fun makeCall(phone: String): Boolean {
            return VikuActionExecutor.makeCall(this@MainActivity, phone)
        }

        @JavascriptInterface
        fun findContact(name: String): String {
            return VikuActionExecutor.findContactNumber(this@MainActivity, name)
        }

        @JavascriptInterface
        fun syncContacts(contactsJson: String) {
            VikuActionExecutor.saveContactsJson(this@MainActivity, contactsJson)
        }

        @JavascriptInterface
        fun getBatteryPercent(): Int {
            return VikuActionExecutor.getBatteryPercent(this@MainActivity)
        }

        @JavascriptInterface
        fun openUrl(url: String): Boolean {
            return VikuActionExecutor.openUrl(this@MainActivity, url)
        }

        @JavascriptInterface
        fun setTorch(enabled: Boolean): Boolean {
            return VikuActionExecutor.setTorch(this@MainActivity, enabled)
        }

        @JavascriptInterface
        fun setVolume(percent: Int) {
            VikuActionExecutor.setVolume(this@MainActivity, percent)
        }

        @JavascriptInterface
        fun setAlarm(hour: Int, minute: Int, label: String) {
            VikuActionExecutor.setAlarm(this@MainActivity, hour, minute, label)
        }

        @JavascriptInterface
        fun showIsland(mode: String, text: String) {
            if (!VikuForegroundService.isAppVisible) {
                VikuDynamicIslandService.show(this@MainActivity, mode, text)
            }
        }

        @JavascriptInterface
        fun speak(text: String) {
            runOnUiThread {
                stopForegroundRecognition()
                voiceEngine.speak(text)
            }
        }

        @JavascriptInterface
        fun stopSpeaking() {
            runOnUiThread {
                voiceEngine.stop()
            }
        }

        @JavascriptInterface
        fun setVoicePersona(voiceId: String, language: String) {
            currentVoiceId = voiceId
            currentLanguageName = language
            currentLangCode = when (language) {
                "Hindi" -> "hi-IN"
                "English" -> "en-US"
                else -> "en-IN"
            }
            runOnUiThread {
                voiceEngine.setPersona(voiceId, language)
            }
            sendServiceAction(VikuForegroundService.ACTION_SET_VOICE) {
                putExtra(VikuForegroundService.EXTRA_VOICE_ID, voiceId)
                putExtra(VikuForegroundService.EXTRA_LANG, language)
            }
        }

        @JavascriptInterface
        fun openVoiceSettings() {
            VikuVoiceEngine.openSystemTtsSettings(this@MainActivity)
        }

        @JavascriptInterface
        fun startManualListen() {
            runOnUiThread {
                startForegroundRecognition()
            }
        }

        @JavascriptInterface
        fun stopListening() {
            runOnUiThread {
                stopForegroundRecognition()
                pushEventToWebView("state", "idle")
            }
        }

        @JavascriptInterface
        fun setWakeWordEnabled(enabled: Boolean) {
            wakeWordWanted = enabled
            getSharedPreferences("viku_prefs", MODE_PRIVATE)
                .edit().putBoolean("wake_word_enabled", enabled).apply()
            if (enabled) {
                ensureOverlayPermissionOnce()
                requestBatteryExemptionOnce()
            }
            sendServiceAction(VikuForegroundService.ACTION_SET_WAKE) {
                putExtra(VikuForegroundService.EXTRA_WAKE_ENABLED, enabled)
            }
        }

        @JavascriptInterface
        fun startBackgroundService() {
            if (wakeWordWanted) {
                sendServiceAction(null)
            }
        }
    }

    private fun startForegroundRecognition() {
        val hasMic = ContextCompat.checkSelfPermission(
            this, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasMic) {
            requestRuntimePermissions()
            pushEventToWebView("error", "Allow Microphone permission, then tap the orb again.")
            return
        }

        // Stop TTS and pause background service listener so Activity owns mic 100% cleanly!
        voiceEngine.stop()
        sendServiceActionIfRunning(VikuForegroundService.ACTION_PAUSE_BG)

        lastPartialText = ""
        triedSystemFallback = false
        fgListening = true
        VikuVoiceEngine.playSiriChime(rising = true)
        pushEventToWebView("state", "listening")

        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            launchSystemVoiceDialog()
            return
        }

        // Wait 220ms after the chime before activating mic so Google Speech never aborts on speaker beep
        handler.postDelayed({
            if (!fgListening) return@postDelayed
            createAndStartRecognizer()
        }, 220L)
    }

    private fun createAndStartRecognizer() {
        try {
            fgRecognizer?.destroy()
        } catch (_: Exception) {}
        fgRecognizer = null

        try {
            val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
            fgRecognizer = recognizer
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    pushEventToWebView("state", "listening")
                }

                override fun onBeginningOfSpeech() {}

                override fun onRmsChanged(rmsdB: Float) {
                    val norm = ((rmsdB + 2f) / 10f).coerceIn(0f, 1f)
                    pushEventToWebView("rms", "", norm)
                }

                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}

                override fun onPartialResults(partialResults: Bundle?) {
                    val text = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim() ?: return
                    if (text.isNotEmpty()) {
                        lastPartialText = text
                        pushEventToWebView("partial", text)
                    }
                }

                override fun onResults(results: Bundle?) {
                    fgListening = false
                    pushEventToWebView("rms", "", 0f)
                    val heard = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                        .orEmpty()
                        .ifBlank { lastPartialText }

                    lastPartialText = ""
                    destroyRecognizer()

                    if (heard.isNotEmpty()) {
                        pushEventToWebView("command", heard)
                    } else {
                        pushEventToWebView("error", "Awaz nahi sun paayi. Dobara tap karke thoda clearly bolo.")
                    }
                }

                override fun onError(error: Int) {
                    val fallbackText = lastPartialText
                    lastPartialText = ""
                    fgListening = false
                    pushEventToWebView("rms", "", 0f)
                    destroyRecognizer()

                    // If we already captured partial speech, execute it instead of dropping it!
                    if (fallbackText.isNotEmpty()) {
                        pushEventToWebView("command", fallbackText)
                        return
                    }

                    // On OEM ROMs (Vivo/Oppo/Realme/Xiaomi) inline SpeechRecognizer sometimes returns ERROR_CLIENT/AUDIO.
                    // Seamlessly fall back to the native Android voice dialog so listening ALWAYS works!
                    if (!triedSystemFallback && (
                            error == SpeechRecognizer.ERROR_CLIENT ||
                                error == SpeechRecognizer.ERROR_AUDIO ||
                                error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                            )
                    ) {
                        triedSystemFallback = true
                        launchSystemVoiceDialog()
                        return
                    }

                    val msg = when (error) {
                        SpeechRecognizer.ERROR_NO_MATCH,
                        SpeechRecognizer.ERROR_SPEECH_TIMEOUT ->
                            "Kuch sunai nahi diya. Orb tap karke dobara bolo."
                        SpeechRecognizer.ERROR_NETWORK,
                        SpeechRecognizer.ERROR_NETWORK_TIMEOUT ->
                            "Voice recognition ke liye internet check karo."
                        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
                            "Microphone permission Settings me allow karo."
                        else ->
                            "Google voice service busy ($error). Dobara tap karo."
                    }
                    pushEventToWebView("error", msg)
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLangCode)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, currentLangCode)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
            }
            recognizer.startListening(intent)
        } catch (_: Exception) {
            fgListening = false
            launchSystemVoiceDialog()
        }
    }

    private fun launchSystemVoiceDialog() {
        try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLangCode)
                putExtra(RecognizerIntent.EXTRA_PROMPT, "Bolo, main sun rahi hoon...")
            }
            fgListening = true
            systemSpeechLauncher.launch(intent)
        } catch (_: Exception) {
            fgListening = false
            pushEventToWebView("error", "Is phone par Google Speech Recognition enable karo.")
        }
    }

    private fun destroyRecognizer() {
        try {
            fgRecognizer?.destroy()
        } catch (_: Exception) {}
        fgRecognizer = null
    }

    private fun stopForegroundRecognition() {
        fgListening = false
        lastPartialText = ""
        destroyRecognizer()
        pushEventToWebView("rms", "", 0f)
    }

    private fun sendServiceActionIfRunning(action: String) {
        if (!VikuForegroundService.isServiceRunning) return
        val svc = Intent(this, VikuForegroundService::class.java).apply {
            this.action = action
        }
        try { startService(svc) } catch (_: Exception) {}
    }

    private fun sendServiceAction(action: String?, configure: (Intent.() -> Unit)? = null) {
        val hasMic = ContextCompat.checkSelfPermission(
            this, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (!hasMic) {
            requestRuntimePermissions()
            return
        }
        val svc = Intent(this, VikuForegroundService::class.java).apply {
            if (action != null) this.action = action
            configure?.invoke(this)
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc)
            } else {
                startService(svc)
            }
        } catch (_: Exception) {}
    }

    private fun ensureOverlayPermissionOnce() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            val prefs = getSharedPreferences("viku_prefs", MODE_PRIVATE)
            if (!prefs.getBoolean("asked_overlay", false)) {
                prefs.edit().putBoolean("asked_overlay", true).apply()
                val overlayIntent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                )
                try { startActivity(overlayIntent) } catch (_: Exception) {}
            }
        }
    }

    private fun requestBatteryExemptionOnce() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val pm = getSystemService(android.os.PowerManager::class.java) ?: return
            if (!pm.isIgnoringBatteryOptimizations(packageName)) {
                val prefs = getSharedPreferences("viku_prefs", MODE_PRIVATE)
                if (!prefs.getBoolean("asked_battery", false)) {
                    prefs.edit().putBoolean("asked_battery", true).apply()
                    val intent = Intent(
                        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:$packageName")
                    )
                    try { startActivity(intent) } catch (_: Exception) {}
                }
            }
        }
    }

    private fun pushEventToWebView(type: String, value: String = "", level: Float = 0f) {
        if (!::webView.isInitialized) return
        val json = JSONObject().apply {
            put("type", type)
            put("value", value)
            put("level", level.toDouble())
        }.toString()
        val js = "window.__vikuNativeEvent && window.__vikuNativeEvent($json);"
        runOnUiThread {
            try { webView.evaluateJavascript(js, null) } catch (_: Exception) {}
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val prefs = getSharedPreferences("viku_prefs", MODE_PRIVATE)
        wakeWordWanted = prefs.getBoolean("wake_word_enabled", true)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#06070B")
        window.navigationBarColor = Color.parseColor("#06070B")
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        voiceEngine = VikuVoiceEngine(this) {
            pushEventToWebView("speak_done", "")
        }

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        VikuForegroundService.uiCallback = { type, value, level ->
            pushEventToWebView(type, value, level)
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#06070B"))
            addJavascriptInterface(VikuBridge(), "VikuAndroid")
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                mediaPlaybackRequiresUserGesture = false
                databaseEnabled = true
                cacheMode = WebSettings.LOAD_DEFAULT
                allowFileAccess = true
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            }

            webChromeClient = WebChromeClient()

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    if (uri.host == "appassets.androidplatform.net") {
                        val path = uri.path ?: ""
                        val mappedUri = if (!path.startsWith("/assets/")) {
                            uri.buildUpon().path("/assets/www$path").build()
                        } else {
                            uri
                        }
                        return assetLoader.shouldInterceptRequest(mappedUri)
                    }
                    return super.shouldInterceptRequest(view, request)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    val scheme = uri.scheme?.lowercase() ?: return false

                    if (scheme in listOf("tel", "sms", "mailto", "intent")) {
                        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                        return true
                    }

                    val host = uri.host?.lowercase() ?: ""
                    if (scheme in listOf("http", "https") && host != "appassets.androidplatform.net") {
                        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
                        return true
                    }
                    return false
                }
            }

            loadUrl(localStartUrl)
        }

        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }

        setContentView(webView)
        requestRuntimePermissions()
        // Pre-anchor microphone foreground service while Activity is visible (required by Android 14/15)
        if (wakeWordWanted && ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            sendServiceAction(VikuForegroundService.ACTION_SET_WAKE) {
                putExtra(VikuForegroundService.EXTRA_WAKE_ENABLED, true)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else moveTaskToBack(true)
            }
        })
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val pendingCmd = intent.getStringExtra("viku_pending_command")
        if (!pendingCmd.isNullOrBlank()) {
            pushEventToWebView("command", pendingCmd)
        }
    }

    override fun onResume() {
        super.onResume()
        VikuForegroundService.isAppVisible = true
        VikuDynamicIslandService.hide(this)
        // Pause background listener while app is open so foreground Activity owns mic with zero conflict!
        sendServiceActionIfRunning(VikuForegroundService.ACTION_PAUSE_BG)
        VikuForegroundService.uiCallback = { type, value, level ->
            pushEventToWebView(type, value, level)
        }
    }

    override fun onPause() {
        super.onPause()
        VikuForegroundService.isAppVisible = false
        stopForegroundRecognition()
        val shouldListenBg = wakeWordWanted ||
            getSharedPreferences("viku_prefs", MODE_PRIVATE).getBoolean("wake_word_enabled", false)
        if (shouldListenBg) {
            wakeWordWanted = true
            sendServiceAction(VikuForegroundService.ACTION_RESUME_BG)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 101) {
            val micGranted = ContextCompat.checkSelfPermission(
                this, Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED
            if (micGranted && wakeWordWanted) {
                ensureOverlayPermissionOnce()
                requestBatteryExemptionOnce()
                sendServiceAction(VikuForegroundService.ACTION_SET_WAKE) {
                    putExtra(VikuForegroundService.EXTRA_WAKE_ENABLED, true)
                }
            }
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA,
            Manifest.permission.CALL_PHONE,
            Manifest.permission.READ_CONTACTS
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), 101)
        }
    }

    override fun onDestroy() {
        stopForegroundRecognition()
        voiceEngine.shutdown()
        VikuForegroundService.uiCallback = null
        webView.destroy()
        super.onDestroy()
    }
}
