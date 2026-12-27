package com.viku.assistant

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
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
import java.util.Locale

class VikuForegroundService : Service(), TextToSpeech.OnInitListener {

    companion object {
        const val CHANNEL_ID = "viku_bg_channel"
        const val NOTIF_ID = 1001
        const val ACTION_LISTEN = "com.viku.assistant.ACTION_LISTEN"
        const val ACTION_STOP = "com.viku.assistant.ACTION_STOP"
        const val ACTION_SPEAK = "com.viku.assistant.ACTION_SPEAK"
        const val EXTRA_SPEAK_TEXT = "speak_text"
        private val WAKE_REGEX = Regex("\\b(?:hey|hi|ok|okay|hello|sun|suno|oye)?\\s*(?:viku|vicku|viko|veku|biku)\\b[,:\\s]*", RegexOption.IGNORE_CASE)
    }

    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val handler = Handler(Looper.getMainLooper())
    private var isRunning = false
    private var isHandlingCommand = false

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        tts = TextToSpeech(this, this)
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

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            isRunning = false
            stopListening()
            stopService(Intent(this, VikuDynamicIslandService::class.java))
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }

        if (intent?.action == ACTION_SPEAK) {
            val txt = intent.getStringExtra(EXTRA_SPEAK_TEXT) ?: ""
            if (txt.isNotBlank()) speak(txt)
            return START_STICKY
        }

        val notif = buildNotification("Say \"Hey Viku\" anytime...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        } else {
            startForeground(NOTIF_ID, notif)
        }

        isRunning = true
        VikuDynamicIslandService.show(this, "idle", "Viku", 0L)

        if (intent?.action == ACTION_LISTEN) {
            VikuDynamicIslandService.show(this, "listening", "Listening...", 0L)
        }

        startListening()
        return START_STICKY
    }

    private fun initSpeechRecognizer() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) return
        handler.post {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this).apply {
                setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}

                    override fun onError(error: Int) {
                        if (isRunning && !isHandlingCommand) {
                            handler.postDelayed({ startListening() }, 500L)
                        }
                    }

                    override fun onResults(results: Bundle?) {
                        val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val heard = matches?.firstOrNull()?.trim() ?: ""
                        if (heard.isNotEmpty() && WAKE_REGEX.containsMatchIn(heard)) {
                            val command = heard.replace(WAKE_REGEX, "").trim()
                            if (command.isNotEmpty()) {
                                handleLocalCommand(command)
                                return
                            } else {
                                VikuDynamicIslandService.show(this@VikuForegroundService, "listening", "Haan, bolo...", 4000L)
                                speak("Haan, bolo!")
                            }
                        }
                        if (isRunning && !isHandlingCommand) {
                            handler.postDelayed({ startListening() }, 350L)
                        }
                    }

                    override fun onPartialResults(partialResults: Bundle?) {
                        val heard = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                        if (WAKE_REGEX.containsMatchIn(heard)) {
                            val cmd = heard.replace(WAKE_REGEX, "").trim()
                            VikuDynamicIslandService.show(
                                this@VikuForegroundService,
                                "listening",
                                if (cmd.isNotEmpty()) cmd else "Hey Viku...",
                                0L
                            )
                        }
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })
            }
        }
    }

    private fun startListening() {
        if (!isRunning || isHandlingCommand) return
        handler.post {
            try {
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                }
                speechRecognizer?.startListening(intent)
            } catch (_: Exception) {}
        }
    }

    private fun stopListening() {
        handler.post {
            try { speechRecognizer?.cancel() } catch (_: Exception) {}
        }
    }

    private fun handleLocalCommand(command: String) {
        isHandlingCommand = true
        stopListening()
        VikuDynamicIslandService.show(this, "thinking", command, 0L)
        updateNotification("Heard: $command")

        val lower = command.lowercase()
        val apps = listOf(
            "instagram", "youtube", "whatsapp", "spotify", "maps",
            "camera", "phone", "settings", "chrome", "calculator",
            "clock", "gmail", "calendar", "playstore", "files"
        )

        // Direct instant app opening — zero popup tap!
        val matchedApp = apps.firstOrNull { lower.contains(it) }
        if (matchedApp != null && (lower.contains("open") || lower.contains("khol") || lower.contains("chala") || lower.split(" ").size <= 2)) {
            val ok = VikuActionExecutor.openApp(this, matchedApp)
            val label = matchedApp.replaceFirstChar { it.uppercase() }
            val msg = if (ok) "Haan, $label khol rahi hoon." else "$label installed nahi hai."
            VikuDynamicIslandService.show(this, "speaking", msg, 3800L)
            updateNotification(msg)
            speak(msg)
            finishCommand()
            return
        }

        // Direct torch hardware toggle
        if (lower.contains("torch") || lower.contains("flashlight") || lower.contains("flash light")) {
            val on = !lower.contains("off") && !lower.contains("band")
            VikuActionExecutor.setTorch(this, on)
            val msg = if (on) "Ho gaya, torch on kar diya." else "Ho gaya, torch off kar diya."
            VikuDynamicIslandService.show(this, "speaking", msg, 3500L)
            updateNotification(msg)
            speak(msg)
            finishCommand()
            return
        }

        // Direct volume adjust
        if (lower.contains("volume") || lower.contains("awaaz") || lower.contains("sound")) {
            val num = Regex("\\d{1,3}").find(lower)?.value?.toIntOrNull()
            val target = num ?: if (lower.contains("kam") || lower.contains("low") || lower.contains("down")) 30 else 85
            VikuActionExecutor.setVolume(this, target)
            val msg = "Volume $target percent kar diya."
            VikuDynamicIslandService.show(this, "speaking", msg, 3500L)
            updateNotification(msg)
            speak(msg)
            finishCommand()
            return
        }

        // Direct song launch on YouTube/Spotify
        if (lower.contains("song") || lower.contains("gana") || lower.contains("music") || lower.contains("gaana")) {
            val q = lower.replace(Regex("(song|gana|gaana|music|play|chala|chalao|baja|bajao|koi|ek)"), "").trim()
            val search = q.ifBlank { "trending hindi songs" }
            VikuActionExecutor.openUrl(this, "https://www.youtube.com/results?search_query=${java.net.URLEncoder.encode(search, "UTF-8")}")
            val msg = "Haan, song chala rahi hoon."
            VikuDynamicIslandService.show(this, "speaking", msg, 3500L)
            updateNotification(msg)
            speak(msg)
            finishCommand()
            return
        }

        // Direct phone call by digits
        val digits = command.replace(Regex("[^0-9+]"), "")
        if ((lower.contains("call") || lower.contains("phone")) && digits.length >= 7) {
            VikuActionExecutor.makeCall(this, digits)
            val msg = "Call laga rahi hoon."
            VikuDynamicIslandService.show(this, "speaking", msg, 3500L)
            updateNotification(msg)
            speak(msg)
            finishCommand()
            return
        }

        // Fallback: open main Viku app with feedback
        val msg = "Haan, Viku khol rahi hoon."
        VikuDynamicIslandService.show(this, "speaking", command, 3500L)
        updateNotification(command)
        speak(msg)
        val launch = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        startActivity(launch)
        finishCommand()
    }

    private fun finishCommand() {
        handler.postDelayed({
            isHandlingCommand = false
            startListening()
        }, 1600L)
    }

    private fun speak(text: String) {
        if (ttsReady) {
            tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "viku_utt")
        }
    }

    private fun buildNotification(text: String): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this, 1, Intent(this, VikuForegroundService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("Viku is listening in background")
            .setContentText(text)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openAppIntent)
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    private fun updateNotification(text: String) {
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.notify(NOTIF_ID, buildNotification(text))
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                CHANNEL_ID, "Viku Background Assistant", NotificationManager.IMPORTANCE_LOW
            ).apply { description = "Keeps Viku listening for Hey Viku" }
            getSystemService(NotificationManager::class.java).createNotificationChannel(ch)
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        isRunning = false
        speechRecognizer?.destroy()
        tts?.shutdown()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
