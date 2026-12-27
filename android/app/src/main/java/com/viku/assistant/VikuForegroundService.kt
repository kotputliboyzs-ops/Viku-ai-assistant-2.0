package com.viku.assistant

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import androidx.core.app.NotificationCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class VikuForegroundService : Service(), TextToSpeech.OnInitListener {

    companion object {
        const val CHANNEL_ID = "viku_bg_channel"
        const val NOTIF_ID = 1001
        const val ACTION_LISTEN = "com.viku.assistant.ACTION_LISTEN"
        const val ACTION_STOP = "com.viku.assistant.ACTION_STOP"
        const val ACTION_SPEAK = "com.viku.assistant.ACTION_SPEAK"
        const val ACTION_SET_WAKE = "com.viku.assistant.ACTION_SET_WAKE"
        const val ACTION_STOP_LISTEN = "com.viku.assistant.ACTION_STOP_LISTEN"
        const val EXTRA_SPEAK_TEXT = "speak_text"
        const val EXTRA_WAKE_ENABLED = "wake_enabled"

        @Volatile var isAppVisible = false
        @Volatile var wakeWordEnabled = false
        var uiCallback: ((type: String, value: String, level: Float) -> Unit)? = null

        private val WAKE_REGEX = Regex(
            "\\b(?:hey|hi|ok|okay|hello|sun|suno|oye)?\\s*(?:viku|vicku|viko|veku|biku|weku)\\b[,:\\s]*",
            RegexOption.IGNORE_CASE
        )
    }

    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val handler = Handler(Looper.getMainLooper())
    private var isServiceAlive = false
    private var isManualSession = false
    private var isListeningActive = false
    private var isSpeaking = false
    private var toneGen: ToneGenerator? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        tts = TextToSpeech(this, this)
        try {
            toneGen = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 40)
        } catch (_: Exception) {}
        initSpeechRecognizer()
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            tts?.language = Locale("en", "IN")
            tts?.setSpeechRate(0.98f)
            tts?.setPitch(1.04f)
            ttsReady = true
        }
    }

    private fun playSiriChime() {
        try {
            toneGen?.startTone(ToneGenerator.TONE_PROP_BEEP, 110)
        } catch (_: Exception) {}
    }

    private fun emitUi(type: String, value: String = "", level: Float = 0f) {
        handler.post {
            uiCallback?.invoke(type, value, level)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                wakeWordEnabled = false
                isManualSession = false
                isServiceAlive = false
                stopListeningInternal()
                VikuDynamicIslandService.hide(this)
                emitUi("state", "idle")
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SPEAK -> {
                val txt = intent.getStringExtra(EXTRA_SPEAK_TEXT) ?: ""
                if (txt.isNotBlank()) speak(txt)
                return START_STICKY
            }
            ACTION_STOP_LISTEN -> {
                isManualSession = false
                stopListeningInternal()
                emitUi("state", "idle")
                if (!isAppVisible) VikuDynamicIslandService.hide(this)
                return START_STICKY
            }
            ACTION_SET_WAKE -> {
                wakeWordEnabled = intent.getBooleanExtra(EXTRA_WAKE_ENABLED, false)
                if (!wakeWordEnabled && !isManualSession) {
                    stopListeningInternal()
                    VikuDynamicIslandService.hide(this)
                    updateNotification("Tap \"Ask Viku\" to speak")
                } else if (wakeWordEnabled) {
                    ensureForeground()
                    updateNotification("Listening for \"Hey Viku\"...")
                    if (!isListeningActive && !isSpeaking) startListening(manual = false)
                }
                return START_STICKY
            }
            ACTION_LISTEN -> {
                ensureForeground()
                playSiriChime()
                isManualSession = true
                if (!isAppVisible) {
                    VikuDynamicIslandService.show(this, "listening", "Listening...", 0L)
                }
                emitUi("state", "listening")
                startListening(manual = true)
                return START_STICKY
            }
            else -> {
                ensureForeground()
                if (wakeWordEnabled && !isListeningActive && !isSpeaking) {
                    startListening(manual = false)
                }
                return START_STICKY
            }
        }
    }

    private fun ensureForeground() {
        val notif = buildNotification(
            if (wakeWordEnabled) "Listening for \"Hey Viku\"..." else "Tap \"Ask Viku\" anytime"
        )
        if (!isServiceAlive) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            } else {
                startForeground(NOTIF_ID, notif)
            }
            isServiceAlive = true
        }
    }

    private fun initSpeechRecognizer() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) return
        handler.post {
            try {
                speechRecognizer?.destroy()
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
                    setRecognitionListener(object : RecognitionListener {
                        override fun onReadyForSpeech(params: Bundle?) {
                            isListeningActive = true
                            if (isManualSession) emitUi("state", "listening")
                        }

                        override fun onBeginningOfSpeech() {}

                        override fun onRmsChanged(rmsdB: Float) {
                            if (isManualSession || isAppVisible) {
                                val norm = ((rmsdB + 2f) / 10f).coerceIn(0f, 1f)
                                emitUi("rms", "", norm)
                            }
                        }

                        override fun onBufferReceived(buffer: ByteArray?) {}
                        override fun onEndOfSpeech() {
                            isListeningActive = false
                        }

                        override fun onError(error: Int) {
                            isListeningActive = false
                            if (isManualSession) {
                                isManualSession = false
                                emitUi("rms", "", 0f)
                                val msg = when (error) {
                                    SpeechRecognizer.ERROR_NO_MATCH,
                                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> ""
                                    SpeechRecognizer.ERROR_AUDIO -> "Mic audio busy. Try again."
                                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Allow Microphone permission in Settings."
                                    SpeechRecognizer.ERROR_NETWORK,
                                    SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Check internet for voice recognition."
                                    else -> ""
                                }
                                if (msg.isNotEmpty()) emitUi("error", msg) else emitUi("state", "idle")
                                if (!isAppVisible) VikuDynamicIslandService.hide(this@VikuForegroundService)
                            }
                            if (wakeWordEnabled && !isSpeaking && !isManualSession) {
                                val delay = if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) 1200L else 600L
                                handler.postDelayed({
                                    if (wakeWordEnabled && !isManualSession && !isSpeaking) startListening(false)
                                }, delay)
                            }
                        }

                        override fun onPartialResults(partialResults: Bundle?) {
                            val heard = partialResults
                                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                ?.firstOrNull()
                                ?.trim() ?: return
                            if (heard.isEmpty()) return

                            if (isManualSession) {
                                emitUi("partial", heard)
                            } else if (WAKE_REGEX.containsMatchIn(heard)) {
                                val cmd = heard.replace(WAKE_REGEX, "").trim()
                                if (!isAppVisible) {
                                    VikuDynamicIslandService.show(
                                        this@VikuForegroundService,
                                        "listening",
                                        if (cmd.isNotEmpty()) cmd else "Haan, bolo...",
                                        0L
                                    )
                                } else {
                                    emitUi("wake", cmd)
                                }
                            }
                        }

                        override fun onResults(results: Bundle?) {
                            isListeningActive = false
                            val heard = results
                                ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                ?.firstOrNull()
                                ?.trim() ?: ""

                            if (isManualSession) {
                                isManualSession = false
                                emitUi("rms", "", 0f)
                                val cleanCmd = heard.replace(WAKE_REGEX, "").trim().ifBlank { heard }
                                if (cleanCmd.isNotEmpty()) {
                                    if (isAppVisible) {
                                        emitUi("command", cleanCmd)
                                    } else {
                                        handleBackgroundCommand(cleanCmd)
                                    }
                                } else {
                                    emitUi("state", "idle")
                                    if (!isAppVisible) VikuDynamicIslandService.hide(this@VikuForegroundService)
                                }
                                scheduleWakeRestart(1200L)
                                return
                            }

                            // Wake-word mode
                            if (heard.isNotEmpty() && WAKE_REGEX.containsMatchIn(heard)) {
                                playSiriChime()
                                val command = heard.replace(WAKE_REGEX, "").trim()
                                if (command.isNotEmpty()) {
                                    if (isAppVisible) {
                                        emitUi("command", command)
                                        scheduleWakeRestart(1500L)
                                    } else {
                                        handleBackgroundCommand(command)
                                    }
                                    return
                                } else {
                                    // Heard just "Hey Viku" -> prompt user & immediately listen for command!
                                    isManualSession = true
                                    if (!isAppVisible) {
                                        VikuDynamicIslandService.show(
                                            this@VikuForegroundService,
                                            "listening",
                                            "Haan, bolo...",
                                            0L
                                        )
                                    } else {
                                        emitUi("wake", "")
                                    }
                                    speakAndThen("Haan, bolo!") {
                                        startListening(manual = true)
                                    }
                                    return
                                }
                            }

                            scheduleWakeRestart(400L)
                        }

                        override fun onEvent(eventType: Int, params: Bundle?) {}
                    })
                }
            } catch (_: Exception) {}
        }
    }

    private fun scheduleWakeRestart(delayMs: Long) {
        if (!wakeWordEnabled) return
        handler.postDelayed({
            if (wakeWordEnabled && !isManualSession && !isSpeaking && !isListeningActive) {
                startListening(manual = false)
            }
        }, delayMs)
    }

    private fun startListening(manual: Boolean) {
        handler.post {
            try {
                speechRecognizer?.cancel()
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                }
                isManualSession = manual
                speechRecognizer?.startListening(intent)
            } catch (_: Exception) {
                isListeningActive = false
            }
        }
    }

    private fun stopListeningInternal() {
        isListeningActive = false
        handler.post {
            try { speechRecognizer?.cancel() } catch (_: Exception) {}
        }
    }

    private fun handleBackgroundCommand(command: String) {
        val lower = command.lowercase()
        val apps = listOf(
            "instagram", "youtube", "whatsapp", "spotify", "maps",
            "camera", "phone", "settings", "chrome", "calculator",
            "clock", "gmail", "calendar", "playstore", "files",
            "telegram", "snapchat", "facebook", "netflix", "amazon",
            "flipkart", "swiggy", "zomato", "paytm", "phonepe", "gpay"
        )

        // 1. Direct app open
        val matchedApp = apps.firstOrNull { lower.contains(it) }
        if (matchedApp != null && (lower.contains("open") || lower.contains("khol") || lower.contains("chala") || lower.split(" ").size <= 2)) {
            val ok = VikuActionExecutor.openApp(this, matchedApp)
            val label = matchedApp.replaceFirstChar { it.uppercase() }
            val msg = if (ok) "Haan, $label khol rahi hoon." else "$label installed nahi hai."
            finishBgAction(msg)
            return
        }

        // 2. Call saved contact OR real Android phonebook contact OR digits
        val callRegex = Regex("(?:call|phone\\s*laga(?:o)?|call\\s*kr|call\\s*karo?)\\s+(.+)|(.+?)\\s+(?:ko\\s*)?(?:call|phone)", RegexOption.IGNORE_CASE)
        val callMatch = callRegex.find(lower)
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

        // 3. Torch
        if (lower.contains("torch") || lower.contains("flashlight") || lower.contains("flash")) {
            val on = !lower.contains("off") && !lower.contains("band")
            VikuActionExecutor.setTorch(this, on)
            finishBgAction(if (on) "Torch on kar diya." else "Torch off kar diya.")
            return
        }

        // 4. Volume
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

        // 5. Battery
        if (lower.contains("battery") || lower.contains("charge")) {
            val pct = VikuActionExecutor.getBatteryPercent(this)
            finishBgAction(if (pct >= 0) "Battery $pct percent hai." else "Battery check nahi ho paayi.")
            return
        }

        // 6. Time & Date
        if (lower.contains("time") || lower.contains("kitne baje") || lower.contains("samay")) {
            val t = SimpleDateFormat("h:mm a", Locale("en", "IN")).format(Date())
            finishBgAction("Abhi $t ho rahe hain.")
            return
        }
        if (lower.contains("date") || lower.contains("tarikh") || lower.contains("aaj kya din")) {
            val d = SimpleDateFormat("EEEE, d MMMM", Locale("en", "IN")).format(Date())
            finishBgAction("Aaj $d hai.")
            return
        }

        // 7. Music / YouTube song
        if (lower.contains("song") || lower.contains("gana") || lower.contains("gaana") || lower.contains("music")) {
            val q = lower.replace(Regex("(song|gana|gaana|music|play|chala|chalao|baja|bajao|koi|ek)"), "").trim()
            val search = q.ifBlank { "trending hindi songs" }
            VikuActionExecutor.openUrl(this, "https://www.youtube.com/results?search_query=${java.net.URLEncoder.encode(search, "UTF-8")}")
            finishBgAction("Haan, $search chala rahi hoon.")
            return
        }

        // 8. Explicit Google search only when asked!
        if (lower.contains("google") || lower.contains("search")) {
            val q = lower.replace(Regex("(google|search|par|pe|karo|kr)"), "").trim()
            if (q.isNotEmpty()) {
                VikuActionExecutor.openUrl(this, "https://www.google.com/search?q=${java.net.URLEncoder.encode(q, "UTF-8")}")
                finishBgAction("Google par $q search kar rahi hoon.")
                return
            }
        }

        // 9. Greetings / conversational reply WITHOUT opening Google!
        if (lower.contains("kaise ho") || lower.contains("kya haal")) {
            finishBgAction("Main bilkul badiya hoon! Bolo kya kaam hai?")
            return
        }
        if (lower.contains("hello") || lower.contains("hi") || lower.contains("hey")) {
            finishBgAction("Hey! Batao kya help karoon?")
            return
        }

        // 10. Bring Viku forward & hand command to smart local assistant
        val launch = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra("viku_pending_command", command)
        }
        startActivity(launch)
        VikuDynamicIslandService.hide(this)
        scheduleWakeRestart(1800L)
    }

    private fun finishBgAction(msg: String) {
        updateNotification(msg)
        VikuDynamicIslandService.show(this, "speaking", msg, 3600L)
        speakAndThen(msg) {
            scheduleWakeRestart(600L)
        }
    }

    private fun speak(text: String) {
        speakAndThen(text, null)
    }

    private fun speakAndThen(text: String, after: (() -> Unit)?) {
        if (!ttsReady) {
            after?.invoke()
            return
        }
        isSpeaking = true
        stopListeningInternal()
        tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "viku_utt")
        val waitMs = (text.length * 62L).coerceIn(1100L, 5500L)
        handler.postDelayed({
            isSpeaking = false
            after?.invoke()
        }, waitMs)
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
        isServiceAlive = false
        wakeWordEnabled = false
        VikuDynamicIslandService.hide(this)
        try { speechRecognizer?.destroy() } catch (_: Exception) {}
        try { tts?.shutdown() } catch (_: Exception) {}
        try { toneGen?.release() } catch (_: Exception) {}
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
