package com.viku.assistant

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale
import kotlin.math.sin

class VikuVoiceEngine(
    private val context: Context,
    private val onSpeakDone: (() -> Unit)? = null
) : TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = null
    @Volatile var isReady = false
    private var currentVoiceId = "Zephyr"
    private var currentLang = "Hinglish"
    private val handler = Handler(Looper.getMainLooper())
    private var pendingSpeak: Pair<String, (() -> Unit)?>? = null

    init {
        try {
            // Prefer Google Speech Recognition & Synthesis (ships HD neural Hindi/Indian English voices)
            val pm = context.packageManager
            val hasGoogleTts = try {
                pm.getPackageInfo("com.google.android.tts", 0)
                true
            } catch (_: Exception) {
                false
            }
            tts = if (hasGoogleTts) {
                TextToSpeech(context, this, "com.google.android.tts")
            } else {
                TextToSpeech(context, this)
            }
        } catch (_: Exception) {
            tts = TextToSpeech(context, this)
        }
    }

    override fun onInit(status: Int) {
        if (status != TextToSpeech.SUCCESS) return
        isReady = true
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
                handler.post {
                    onSpeakDone?.invoke()
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                handler.post {
                    onSpeakDone?.invoke()
                }
            }
        })
        applyBestVoice(currentVoiceId, currentLang)
        pendingSpeak?.let { (txt, cb) ->
            pendingSpeak = null
            speak(txt, cb)
        }
    }

    fun setPersona(voiceId: String, language: String) {
        currentVoiceId = voiceId
        currentLang = language
        if (isReady) applyBestVoice(voiceId, language)
    }

    private fun applyBestVoice(voiceId: String, language: String) {
        val engine = tts ?: return
        val wantsMale = voiceId == "Puck" || voiceId == "Charon"
        val wantsDeep = voiceId == "Charon"
        val wantsAltFemale = voiceId == "Kore"

        val targetLocale = when (language) {
            "Hindi" -> Locale("hi", "IN")
            "English" -> Locale("en", "US")
            else -> Locale("en", "IN")
        }

        try {
            val allVoices = engine.voices?.toList().orEmpty()
            if (allVoices.isNotEmpty()) {
                val scored = allVoices
                    .filter { v ->
                        val l = v.locale.language.lowercase()
                        l == "en" || l == "hi"
                    }
                    .sortedByDescending { v -> scoreVoice(v, targetLocale, wantsMale, wantsAltFemale, language) }

                val best = scored.firstOrNull()
                if (best != null) {
                    engine.voice = best
                } else {
                    engine.language = targetLocale
                }
            } else {
                engine.language = targetLocale
            }

            // Natural human conversational pacing (NOT squeaky robotic 1.04+)
            when {
                wantsDeep -> {
                    engine.setSpeechRate(0.91f)
                    engine.setPitch(0.90f)
                }
                wantsMale -> {
                    engine.setSpeechRate(0.96f)
                    engine.setPitch(0.95f)
                }
                wantsAltFemale -> {
                    engine.setSpeechRate(0.96f)
                    engine.setPitch(1.01f)
                }
                else -> {
                    engine.setSpeechRate(0.95f)
                    engine.setPitch(1.0f)
                }
            }
        } catch (_: Exception) {
            try { engine.language = targetLocale } catch (_: Exception) {}
        }
    }

    private fun scoreVoice(
        v: Voice,
        targetLocale: Locale,
        wantsMale: Boolean,
        wantsAltFemale: Boolean,
        language: String
    ): Int {
        var score = 0
        val name = v.name.lowercase()
        val lang = v.locale.language.lowercase()
        val country = v.locale.country.uppercase()

        // Prefer HD network / neural voices dramatically over robotic local voices
        if (v.isNetworkConnectionRequired || name.contains("network") || name.contains("neural") || name.contains("wavenet")) {
            score += 45
        }
        if (v.quality >= Voice.QUALITY_VERY_HIGH) score += 35
        else if (v.quality >= Voice.QUALITY_HIGH) score += 22
        else if (v.quality >= Voice.QUALITY_NORMAL) score += 8

        // Locale fit
        if (lang == targetLocale.language.lowercase() && country == targetLocale.country.uppercase()) {
            score += 40
        } else if (language == "Hinglish" && ((lang == "en" && country == "IN") || (lang == "hi" && country == "IN"))) {
            score += 36
        } else if (lang == targetLocale.language.lowercase()) {
            score += 18
        }

        // Known warm Indian/English Google neural voice hints
        val looksMale = name.contains("end") || name.contains("ene") || name.contains("cfn") ||
            name.contains("hie") || name.contains("male") || name.contains("rishi") || name.contains("iad")
        val looksFemale = name.contains("ena") || name.contains("enc") || name.contains("ahp") ||
            name.contains("hid") || name.contains("female") || name.contains("samantha") || name.contains("tpf")

        if (wantsMale) {
            if (looksMale) score += 18
            if (looksFemale) score -= 10
        } else {
            if (looksFemale) score += 18
            if (wantsAltFemale && (name.contains("enc") || name.contains("ahp") || name.contains("tpf"))) {
                score += 6
            }
        }

        // Avoid legacy low-latency espeak/compact robotic voices
        if (name.contains("espeak") || name.contains("compact")) score -= 60
        return score
    }

    fun speak(text: String, onComplete: (() -> Unit)? = null) {
        val clean = text
            .replace(Regex("[\"*_`#]"), "")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (clean.isEmpty()) {
            onComplete?.invoke()
            return
        }
        if (!isReady) {
            pendingSpeak = clean to onComplete
            return
        }
        val engine = tts ?: run {
            onComplete?.invoke()
            return
        }
        val uttId = "viku_${System.currentTimeMillis()}"
        if (onComplete != null) {
            val origListener = object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) {
                    if (utteranceId == uttId) handler.post { onComplete() }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    if (utteranceId == uttId) handler.post { onComplete() }
                }
            }
            engine.setOnUtteranceProgressListener(origListener)
        } else {
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) {
                    handler.post { onSpeakDone?.invoke() }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    handler.post { onSpeakDone?.invoke() }
                }
            })
        }

        val params = Bundle().apply {
            putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
        }
        engine.speak(clean, TextToSpeech.QUEUE_FLUSH, params, uttId)
    }

    fun stop() {
        try { tts?.stop() } catch (_: Exception) {}
    }

    fun shutdown() {
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {}
        tts = null
        isReady = false
    }

    companion object {
        fun openSystemTtsSettings(ctx: Context) {
            try {
                val intent = Intent("com.android.settings.TTS_SETTINGS").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                ctx.startActivity(intent)
            } catch (_: Exception) {}
        }

        // Soft, warm Siri-style dual chime synthesized cleanly via AudioTrack
        fun playSiriChime(rising: Boolean = true) {
            Thread {
                try {
                    val sampleRate = 24000
                    val durMs = 190
                    val numSamples = (sampleRate * durMs) / 1000
                    val pcm = ShortArray(numSamples)
                    val f1 = if (rising) 520.0 else 760.0
                    val f2 = if (rising) 780.0 else 520.0
                    val half = numSamples / 2
                    for (i in 0 until numSamples) {
                        val freq = if (i < half) f1 else f2
                        val localT = (if (i < half) i else i - half).toDouble() / half
                        val env = sin(Math.PI * localT).coerceIn(0.0, 1.0)
                        val sample = sin(2.0 * Math.PI * freq * i / sampleRate) * env * 0.24
                        pcm[i] = (sample * Short.MAX_VALUE).toInt().toShort()
                    }
                    val track = AudioTrack(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build(),
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build(),
                        pcm.size * 2,
                        AudioTrack.MODE_STATIC,
                        android.media.AudioManager.AUDIO_SESSION_ID_GENERATE
                    )
                    track.write(pcm, 0, pcm.size)
                    track.play()
                    Thread.sleep(240)
                    track.release()
                } catch (_: Exception) {}
            }.start()
        }
    }
}
