package com.viku.assistant

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class VikuBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val prefs = context.getSharedPreferences("viku_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("wake_word_enabled", false)) return

        val svc = Intent(context, VikuForegroundService::class.java).apply {
            action = VikuForegroundService.ACTION_SET_WAKE
            putExtra(VikuForegroundService.EXTRA_WAKE_ENABLED, true)
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc)
            } else {
                context.startService(svc)
            }
        } catch (_: Exception) {}
    }
}
