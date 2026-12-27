package com.viku.assistant

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.NotificationCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class VikuForegroundService : Service() {

    companion object {
        const val CHANNEL_ID = "viku_bg_channel"
        const val NOTIF_ID = 1001
        const val ACTION_LISTEN = "com.viku.assistant.ACTION_LISTEN"
        const val ACTION_STOP = "com.viku.assistant.ACTION_STOP"
        const val ACTION_SPEAK = "com.viku.assistant.ACTION_SPEAK"
        const val ACTION_SET_WAKE = "com.viku.assistant.ACTION_SET_WAKE"
        const val ACTION_SET_VOICE = "com.viku.assistant.ACTION_SET_VOICE"
        const val ACTION_PAUSE_BG = "com.viku.assistant.ACTION_PAUSE_BG"
        const val ACTION_RESUME_BG = "com.viku.assistant.ACTION_RESUME_BG"
        const val EXTRA_SPEAK_TEXT = "speak_text"
        const val EXTRA_WAKE_ENABLED = "wake_enabled"
        const val EXTRA_VOICE_ID = "voice_id"
        const val EXTRA_LANG = "lang"

        @Volatile var isAppVisible = false
        @Volatile var isServiceRunning = false
        @Volatile var wakeWordEnabled = false
        var uiCallback: ((type: String, value: String, level: Float) -> Unit)? = null

        private val WAKE_REGEX = Regex(
            "(?:\\b(?:hey|hay|he|hi|ok|okay|hello|sun|suno|oye|a)?\\s*(?:viku|vicku|vikku|viko|veku|biku|weku|vicky|vee\\s*ku|bi\\s*ku|vi\\s*ku)\\b|(?:हे|है|ओके|सुन|सुनो|अरे)?\\s*(?:विकू|विकु|वीकू|वीकु|बिकू))[,:\\s]*",
            RegexOption.IGNORE_CASE
        )

        private val JOKES = listOf(
            "Teacher ne pucha: Homework kyun nahi kiya? Pappu bola: Sir light nahi thi. Teacher: Mombatti jala lete! Pappu: Matchis nahi thi, mandir me thi!",
            "Ek banda doctor se bola: Doctor saab mujhe bhoolne ki bimari ho gayi hai. Doctor: Kab se? Banda: Kab se kya?",
            "Dost: Bhai tu hamesha khush kaise rehta hai? Main: Tension lene ka nahi, bas chai peene ka aur Viku se kaam karwane ka!"
        )

        private val SHAYARI = listOf(
            "Waqt ne bhi kya khoob khel khela hai, jo kal mushkil tha wahi aaj honsla ban gaya.",
            "Sitaaron se aage jahan aur bhi hain, abhi manzil ke imtehaan aur bhi hain."
        )
    }

    private var speechRecognizer: SpeechRecognizer? = null
    private lateinit var voiceEngine: VikuVoiceEngine
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var isForegroundStarted = false
    private var isPausedForActivity = false
    private var isManualSession = false
    private var isSpeaking = false
    private var lastPartialText = ""
    private var wakeTriggeredThisCycle = false
    private var preferOnDevice = true
    private var consecutiveBgErrors = 0

    override fun onCreate() {
        super.onCreate()
        isServiceRunning = true
        createNotificationChannel()
        voiceEngine = VikuVoiceEngine(this)
        val prefs = getSharedPreferences("viku_prefs", Context.MODE_PRIVATE)
        wakeWordEnabled = prefs.getBoolean("wake_word_enabled", true)
        voiceEngine.setPersona(
            prefs.getString("voice_id", "Zephyr") ?: "Zephyr",
            prefs.getString("voice_lang", "Hinglish") ?: "Hinglish"
        )
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock?.isHeld == true) return
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Viku:WakeWordLock").apply {
                setReferenceCounted(false)
                acquire(2 * 60 * 60 * 1000L)
            }
        } catch (_: Exception) {}
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
    }

    private fun saveWakePref(enabled: Boolean) {
        getSharedPreferences("viku_prefs", Context.MODE_PRIVATE)
            .edit().putBoolean("wake_word_enabled", enabled).apply()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                wakeWordEnabled = false
                saveWakePref(false)
                isManualSession = false
                isServiceRunning = false
                releaseWakeLock()
                destroyRecognizer()
                voiceEngine.stop()
                VikuDynamicIslandService.hide(this)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_PAUSE_BG -> {
                isPausedForActivity = true
                isManualSession = false
                wakeTriggeredThisCycle = false
                destroyRecognizer()
                VikuDynamicIslandService.hide(this)
                return START_STICKY
            }
            ACTION_RESUME_BG -> {
                isPausedForActivity = false
                val prefs = getSharedPreferences("viku_prefs", Context.MODE_PRIVATE)
                wakeWordEnabled = prefs.getBoolean("wake_word_enabled", wakeWordEnabled)
                ensureForeground()
                if (wakeWordEnabled && !isSpeaking && !isAppVisible) {
                    acquireWakeLock()
                    updateNotification("Listening for \"Hey Viku\"")
                    scheduleBgListen(450L)
                }
                return START_STICKY
            }
            ACTION_SET_VOICE -> {
                val vid = intent.getStringExtra(EXTRA_VOICE_ID) ?: "Zephyr"
                val lang = intent.getStringExtra(EXTRA_LANG) ?: "Hinglish"
                getSharedPreferences("viku_prefs", Context.MODE_PRIVATE)
                    .edit().putString("voice_id", vid).putString("voice_lang", lang).apply()
                voiceEngine.setPersona(vid, lang)
                return START_STICKY
            }
            ACTION_SPEAK -> {
                val txt = intent.getStringExtra(EXTRA_SPEAK_TEXT) ?: ""
                if (txt.isNotBlank()) speakBg(txt, null)
                return START_STICKY
            }
            ACTION_SET_WAKE -> {
                wakeWordEnabled = intent.getBooleanExtra(EXTRA_WAKE_ENABLED, false)
                saveWakePref(wakeWordEnabled)
                if (!wakeWordEnabled) {
                    releaseWakeLock()
                    destroyRecognizer()
                    VikuDynamicIslandService.hide(this)
                    if (isForegroundStarted) updateNotification("Tap \"Ask Viku\" anytime")
                } else {
                    consecutiveBgErrors = 0
                    ensureForeground()
                    acquireWakeLock()
                    updateNotification("Listening for \"Hey Viku\"")
                    if (!isAppVisible && !isPausedForActivity) {
                        scheduleBgListen(350L)
                    }
                }
                return START_STICKY
            }
            ACTION_LISTEN -> {
                ensureForeground()
                acquireWakeLock()
                isPausedForActivity = false
                isManualSession = true
                lastPartialText = ""
                VikuVoiceEngine.playSiriChime(rising = true)
                if (!isAppVisible) {
                    VikuDynamicIslandService.show(this, "listening", "Listening...", 0L)
                }
                handler.postDelayed({ startBgRecognizer(manual = true) }, 220L)
                return START_STICKY
            }
            else -> {
                ensureForeground()
                if (wakeWordEnabled) {
                    acquireWakeLock()
                    if (!isAppVisible && !isPausedForActivity) {
                        scheduleBgListen(450L)
                    }
                }
                return START_STICKY
            }
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Keep Hey Viku alive even if user swipes Viku out of recent apps!
        if (wakeWordEnabled) {
            val restart = Intent(applicationContext, VikuForegroundService::class.java).apply {
                action = ACTION_SET_WAKE
                putExtra(EXTRA_WAKE_ENABLED, true)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(restart)
                } else {
                    startService(restart)
                }
            } catch (_: Exception) {}
        }
        super.onTaskRemoved(rootIntent)
    }

    private fun ensureForeground() {
        val notif = buildNotification(
            if (wakeWordEnabled) "Listening for \"Hey Viku\"" else "Tap \"Ask Viku\" anytime"
        )
        if (!isForegroundStarted) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
                } else {
                    startForeground(NOTIF_ID, notif)
                }
                isForegroundStarted = true
            } catch (_: Exception) {}
        }
    }

    private fun scheduleBgListen(delayMs: Long) {
        handler.removeCallbacks(bgListenRunnable)
        handler.postDelayed(bgListenRunnable, delayMs)
    }

    private val bgListenRunnable = Runnable {
        if (wakeWordEnabled && !isAppVisible && !isPausedForActivity && !isSpeaking) {
            acquireWakeLock()
            startBgRecognizer(manual = false)
        }
    }

    private fun destroyRecognizer() {
        handler.removeCallbacks(bgListenRunnable)
        handler.post {
            try { speechRecognizer?.destroy() } catch (_: Exception) {}
            speechRecognizer = null
        }
    }

    private fun createRecognizerForMode(manual: Boolean): SpeechRecognizer? {
        // Prefer Android 12+ On-Device SpeechRecognizer for background wake-word:
        // zero beep, lower latency, works even without hammering online servers!
        if (!manual && preferOnDevice && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                if (SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                    return SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
                }
            } catch (_: Exception) {}
        }
        return if (SpeechRecognizer.isRecognitionAvailable(this)) {
            SpeechRecognizer.createSpeechRecognizer(this)
        } else {
            null
        }
    }

    private fun triggerWakeFromBackground(heard: String) {
        if (wakeTriggeredThisCycle) return
        wakeTriggeredThisCycle = true
        consecutiveBgErrors = 0
        lastPartialText = ""
        try { speechRecognizer?.destroy() } catch (_: Exception) {}
        speechRecognizer = null

        VikuVoiceEngine.playSiriChime(rising = true)
        val cmd = heard.replace(WAKE_REGEX, "").trim()
        if (cmd.length >= 3) {
            handleBackgroundCommand(cmd)
        } else {
            // Instant Siri flow: hear "Hey Viku" -> respond "Haan, bolo!" -> immediately listen for command!
            if (!isAppVisible) {
                VikuDynamicIslandService.show(
                    this@VikuForegroundService, "listening", "Haan, bolo...", 0L
                )
            }
            speakBg("Haan, bolo!") {
                wakeTriggeredThisCycle = false
                handler.postDelayed({ startBgRecognizer(manual = true) }, 180L)
            }
        }
    }

    private fun startBgRecognizer(manual: Boolean) {
        if (!manual && (isAppVisible || isPausedForActivity || isSpeaking || !wakeWordEnabled)) return

        handler.post {
            try {
                speechRecognizer?.destroy()
                speechRecognizer = null
                lastPartialText = ""
                wakeTriggeredThisCycle = false

                val rec = createRecognizerForMode(manual)
                if (rec == null) {
                    updateNotification("Voice service unavailable on this phone")
                    return@post
                }
                speechRecognizer = rec
                isManualSession = manual

                rec.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        consecutiveBgErrors = 0
                    }
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}

                    override fun onPartialResults(partialResults: Bundle?) {
                        val heard = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()?.trim() ?: return
                        if (heard.isEmpty()) return
                        lastPartialText = heard

                        if (manual) {
                            if (!isAppVisible) {
                                VikuDynamicIslandService.show(
                                    this@VikuForegroundService, "listening", heard, 0L
                                )
                            }
                            return
                        }

                        if (WAKE_REGEX.containsMatchIn(heard) && !wakeTriggeredThisCycle) {
                            val cmd = heard.replace(WAKE_REGEX, "").trim()
                            if (!isAppVisible) {
                                VikuDynamicIslandService.show(
                                    this@VikuForegroundService,
                                    "listening",
                                    cmd.ifBlank { "Haan, bolo..." },
                                    0L
                                )
                            }
                            // If user only said "Hey Viku", wake up INSTANTLY without waiting for silence timeout!
                            if (cmd.isEmpty()) {
                                handler.postDelayed({
                                    if (!wakeTriggeredThisCycle && !isSpeaking && !isAppVisible) {
                                        val latest = lastPartialText
                                        if (latest.isNotEmpty() && WAKE_REGEX.containsMatchIn(latest)) {
                                            triggerWakeFromBackground(latest)
                                        }
                                    }
                                }, 420L)
                            }
                        }
                    }

                    override fun onResults(results: Bundle?) {
                        if (wakeTriggeredThisCycle) return
                        val heard = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()?.trim().orEmpty().ifBlank { lastPartialText }
                        lastPartialText = ""
                        speechRecognizer?.destroy()
                        speechRecognizer = null

                        if (manual) {
                            isManualSession = false
                            val cmd = heard.replace(WAKE_REGEX, "").trim().ifBlank { heard }
                            if (cmd.isNotEmpty()) {
                                handleBackgroundCommand(cmd)
                            } else {
                                VikuDynamicIslandService.hide(this@VikuForegroundService)
                                scheduleBgListen(700L)
                            }
                            return
                        }

                        if (heard.isNotEmpty() && WAKE_REGEX.containsMatchIn(heard)) {
                            triggerWakeFromBackground(heard)
                            return
                        }

                        scheduleBgListen(450L)
                    }

                    override fun onError(error: Int) {
                        if (wakeTriggeredThisCycle) return
                        val fallback = lastPartialText
                        lastPartialText = ""
                        speechRecognizer?.destroy()
                        speechRecognizer = null

                        if (manual) {
                            isManualSession = false
                            if (fallback.isNotEmpty()) {
                                handleBackgroundCommand(fallback.replace(WAKE_REGEX, "").trim().ifBlank { fallback })
                            } else {
                                VikuDynamicIslandService.hide(this@VikuForegroundService)
                                scheduleBgListen(1000L)
                            }
                            return
                        }

                        // Recover wake phrase captured in partial results even if Google returned NO_MATCH/TIMEOUT!
                        if (fallback.isNotEmpty() && WAKE_REGEX.containsMatchIn(fallback)) {
                            triggerWakeFromBackground(fallback)
                            return
                        }

                        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                            updateNotification("Allow Microphone permission for Hey Viku")
                            return
                        }

                        consecutiveBgErrors += 1
                        // If on-device recognizer repeatedly fails (missing offline pack), toggle to standard recognizer
                        if (consecutiveBgErrors >= 3 && (
                                error == SpeechRecognizer.ERROR_CLIENT ||
                                    error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                                    error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ||
                                    error == SpeechRecognizer.ERROR_AUDIO
                                )
                        ) {
                            preferOnDevice = !preferOnDevice
                            consecutiveBgErrors = 0
                        }

                        val delay = when (error) {
                            SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> 2200L
                            SpeechRecognizer.ERROR_NO_MATCH,
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> 550L
                            else -> 1800L
                        }
                        scheduleBgListen(delay)
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "en-IN")
                    putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                    if (!manual && preferOnDevice) {
                        putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    }
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, if (manual) 1400L else 1000L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, if (manual) 1100L else 750L)
                }
                rec.startListening(intent)
            } catch (_: Exception) {
                preferOnDevice = !preferOnDevice
                scheduleBgListen(1600L)
            }
        }
    }

    private fun handleBackgroundCommand(command: String) {
        val lower = command.lowercase()

        // 1. WhatsApp message without opening Viku!
        if (lower.contains("whatsapp") && (lower.contains("message") || lower.contains("msg") || lower.contains("bhej") || lower.contains("send"))) {
            val match = Regex("whatsapp\\s*(?:par|pe|to)?\\s+([a-z]+)\\s+(?:ko\\s+)?(.+)", RegexOption.IGNORE_CASE).find(lower)
            val targetName = match?.groupValues?.get(1)?.trim().orEmpty()
            val body = match?.groupValues?.get(2)
                ?.replace(Regex("\\b(bhej|bhejo|send|kr|kar|karo|message|msg|ko)\\b", RegexOption.IGNORE_CASE), "")
                ?.trim().orEmpty().ifBlank { "Hi" }
            val phone = if (targetName.isNotEmpty()) VikuActionExecutor.findContactNumber(this, targetName) else ""
            VikuActionExecutor.sendWhatsApp(this, phone, body)
            finishBgAction(if (targetName.isNotEmpty()) "WhatsApp par $targetName ka message ready hai." else "WhatsApp message khol rahi hoon.")
            return
        }

        // 2. Direct app open (26+ apps, zero popup!)
        val apps = listOf(
            "instagram", "youtube", "whatsapp", "spotify", "maps",
            "camera", "phone", "settings", "chrome", "calculator",
            "clock", "gmail", "calendar", "playstore", "files",
            "telegram", "snapchat", "facebook", "twitter", "netflix",
            "amazon", "flipkart", "swiggy", "zomato", "paytm", "phonepe", "gpay"
        )
        val matchedApp = apps.firstOrNull { lower.contains(it) }
        if (matchedApp != null && (lower.contains("open") || lower.contains("khol") || lower.contains("chala") || lower.split(" ").size <= 2)) {
            val ok = VikuActionExecutor.openApp(this, matchedApp)
            val label = matchedApp.replaceFirstChar { it.uppercase() }
            finishBgAction(if (ok) "Haan, $label khol rahi hoon." else "$label installed nahi hai.")
            return
        }

        // 3. Call saved contact OR real Android phonebook contact OR digits!
        val callMatch = Regex("(?:call|phone\\s*laga(?:o)?|call\\s*kr|call\\s*karo?)\\s+(.+)|(.+?)\\s+(?:ko\\s*)?(?:call|phone)", RegexOption.IGNORE_CASE).find(lower)
        if (callMatch != null) {
            val rawTarget = (callMatch.groupValues[1].ifBlank { callMatch.groupValues[2] })
                .replace(Regex("\\b(ko|please|abhi|jaldi)\\b", RegexOption.IGNORE_CASE), "")
                .trim()
            val digits = rawTarget.replace(Regex("[^0-9+]"), "")
            val number = if (digits.length >= 7) digits else VikuActionExecutor.findContactNumber(this, rawTarget)
            if (number.isNotEmpty()) {
                VikuActionExecutor.makeCall(this, number)
                finishBgAction("Haan, $rawTarget ko call laga rahi hoon.")
            } else {
                finishBgAction("$rawTarget ka number contacts mein nahi mila.")
            }
            return
        }

        // 4. Real Android Timer!
        val timerMatch = Regex("(\\d+)\\s*(min|minute|minutes|sec|second|seconds).*timer|timer.*?(\\d+)\\s*(min|minute|minutes|sec|second|seconds)", RegexOption.IGNORE_CASE).find(lower)
        if (timerMatch != null) {
            val num = (timerMatch.groupValues[1].ifBlank { timerMatch.groupValues[3] }).toIntOrNull() ?: 5
            val isSec = lower.contains("sec")
            val seconds = if (isSec) num else num * 60
            VikuActionExecutor.setTimer(this, seconds, "Viku Timer")
            finishBgAction("$num ${if (isSec) "second" else "minute"} ka timer laga diya.")
            return
        }

        // 5. Real Android Alarm!
        val alarmMatch = Regex("(?:alarm.*?(\\d{1,2})(?::(\\d{2}))?)|(?:(\\d{1,2})(?::(\\d{2}))?.*alarm)", RegexOption.IGNORE_CASE).find(lower)
        if (alarmMatch != null) {
            var hour = (alarmMatch.groupValues[1].ifBlank { alarmMatch.groupValues[3] }).toIntOrNull() ?: 7
            val min = (alarmMatch.groupValues[2].ifBlank { alarmMatch.groupValues[4] }).toIntOrNull() ?: 0
            if ((lower.contains("shaam") || lower.contains("raat") || lower.contains("pm")) && hour < 12) hour += 12
            if ((lower.contains("subah") || lower.contains("am")) && hour == 12) hour = 0
            VikuActionExecutor.setAlarm(this, hour, min, "Viku Alarm")
            finishBgAction(String.format(Locale.US, "%02d:%02d ka alarm laga diya.", hour, min))
            return
        }

        // 6. Torch hardware toggle
        if (lower.contains("torch") || lower.contains("flashlight") || lower.contains("flash")) {
            val on = !lower.contains("off") && !lower.contains("band")
            VikuActionExecutor.setTorch(this, on)
            finishBgAction(if (on) "Torch on kar diya." else "Torch off kar diya.")
            return
        }

        // 7. Wi-Fi & Bluetooth panels
        if (lower.contains("wifi") || lower.contains("wi-fi")) {
            VikuActionExecutor.openWifiPanel(this)
            finishBgAction("Wi-Fi settings khol rahi hoon.")
            return
        }
        if (lower.contains("bluetooth")) {
            VikuActionExecutor.openBluetoothSettings(this)
            finishBgAction("Bluetooth settings khol rahi hoon.")
            return
        }

        // 8. Volume
        if (lower.contains("volume") || lower.contains("awaaz") || lower.contains("sound")) {
            val num = Regex("\\d{1,3}").find(lower)?.value?.toIntOrNull()
            val target = num ?: when {
                lower.contains("mute") || lower.contains("silent") -> 0
                lower.contains("full") || lower.contains("max") -> 100
                lower.contains("kam") || lower.contains("low") || lower.contains("down") -> 30
                else -> 85
            }
            VikuActionExecutor.setVolume(this, target)
            finishBgAction("Volume $target percent kar diya.")
            return
        }

        // 9. Battery, Time, Date
        if (lower.contains("battery") || lower.contains("charge")) {
            val pct = VikuActionExecutor.getBatteryPercent(this)
            finishBgAction(if (pct >= 0) "Battery $pct percent hai." else "Battery check nahi ho paayi.")
            return
        }
        if (lower.contains("time") || lower.contains("kitne baje") || lower.contains("samay")) {
            val t = SimpleDateFormat("h:mm a", Locale("en", "IN")).format(Date())
            finishBgAction("Abhi $t ho rahe hain.")
            return
        }
        if (lower.contains("date") || lower.contains("tarikh")) {
            val d = SimpleDateFormat("EEEE, d MMMM", Locale("en", "IN")).format(Date())
            finishBgAction("Aaj $d hai.")
            return
        }

        // 10. YouTube songs / videos
        if (lower.contains("song") || lower.contains("gana") || lower.contains("gaana") || lower.contains("music")) {
            val q = lower.replace(Regex("(song|gana|gaana|music|play|chala|chalao|baja|bajao|koi|ek)"), "").trim()
            val search = q.ifBlank { "trending hindi songs" }
            VikuActionExecutor.openUrl(this, "https://www.youtube.com/results?search_query=${java.net.URLEncoder.encode(search, "UTF-8")}")
            finishBgAction("Haan, $search chala rahi hoon.")
            return
        }

        // 11. Maps navigation
        if (lower.contains("rasta") || lower.contains("directions") || lower.contains("maps")) {
            val place = lower.replace(Regex("(maps?|rasta|directions?|dikhao|batao|par|pe|ka)"), "").trim()
            if (place.isNotEmpty()) {
                VikuActionExecutor.openUrl(this, "https://www.google.com/maps/search/?api=1&query=${java.net.URLEncoder.encode(place, "UTF-8")}")
                finishBgAction("Maps par $place ka rasta khol rahi hoon.")
                return
            }
        }

        // 12. Jokes, shayari, greetings (spoke directly via Dynamic Island — zero app open!)
        if (lower.contains("joke") || lower.contains("chutkula")) {
            finishBgAction(JOKES.random())
            return
        }
        if (lower.contains("shayari") || lower.contains("sher")) {
            finishBgAction(SHAYARI.random())
            return
        }
        if (lower.contains("kaise ho") || lower.contains("kya haal")) {
            finishBgAction("Main bilkul badiya hoon! Bolo kya kaam hai?")
            return
        }
        if (lower.contains("good morning")) {
            finishBgAction("Good morning! Aaj ka din shandar ho tumhara.")
            return
        }
        if (lower.contains("good night")) {
            finishBgAction("Good night! Achhe se so jana.")
            return
        }
        if (lower.contains("thank") || lower.contains("shukriya")) {
            finishBgAction("Koi baat nahi! Kabhi bhi bolo.")
            return
        }
        if (lower.contains("hello") || lower.contains("hi") || lower.contains("hey")) {
            finishBgAction("Hey! Batao kya help karoon?")
            return
        }

        // 13. Explicit Google search only when asked
        if (lower.contains("google") || lower.contains("search")) {
            val q = lower.replace(Regex("(google|search|par|pe|karo|kr)"), "").trim()
            if (q.isNotEmpty()) {
                VikuActionExecutor.openUrl(this, "https://www.google.com/search?q=${java.net.URLEncoder.encode(q, "UTF-8")}")
                finishBgAction("Google par $q search kar rahi hoon.")
                return
            }
        }

        // 14. Answer directly in Dynamic Island instead of yanking user into app or Google
        finishBgAction("Maine suna \"$command\". Search ke liye bolo Google search $command.")
    }

    private fun finishBgAction(msg: String) {
        updateNotification(msg)
        VikuDynamicIslandService.show(this, "speaking", msg, 4200L)
        speakBg(msg) {
            scheduleBgListen(700L)
        }
    }

    private fun speakBg(text: String, after: (() -> Unit)?) {
        isSpeaking = true
        destroyRecognizer()
        voiceEngine.speak(text) {
            isSpeaking = false
            after?.invoke()
        }
    }

    private fun buildNotification(text: String): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val askIntent = PendingIntent.getService(
            this, 2, Intent(this, VikuForegroundService::class.java).setAction(ACTION_LISTEN), PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this, 1, Intent(this, VikuForegroundService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Viku Assistant")
            .setContentText(text)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openAppIntent)
            .addAction(0, "Ask Viku", askIntent)
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    private fun updateNotification(text: String) {
        try {
            getSystemService(NotificationManager::class.java).notify(NOTIF_ID, buildNotification(text))
        } catch (_: Exception) {}
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID, "Viku Background Assistant", NotificationManager.IMPORTANCE_LOW
            ).apply { description = "Keeps Viku ready in background" }
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        isServiceRunning = false
        isForegroundStarted = false
        releaseWakeLock()
        destroyRecognizer()
        voiceEngine.shutdown()
        VikuDynamicIslandService.hide(this)
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
