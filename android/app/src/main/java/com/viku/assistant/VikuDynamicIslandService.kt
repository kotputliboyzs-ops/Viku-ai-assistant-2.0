package com.viku.assistant

import android.animation.ValueAnimator
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.*
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.*
import android.view.animation.LinearInterpolator
import android.widget.FrameLayout
import android.widget.TextView

class VikuDynamicIslandService : Service() {

    companion object {
        const val EXTRA_MODE = "mode"
        const val EXTRA_TEXT = "text"
        const val EXTRA_AUTO_HIDE_MS = "auto_hide_ms"
        const val MODE_HIDE = "hide"

        fun show(ctx: Context, mode: String, text: String, autoHideMs: Long = 3500L) {
            if (mode == MODE_HIDE || mode == "idle") {
                hide(ctx)
                return
            }
            // Never overlap the overlay pill while the Viku app itself is visible!
            if (VikuForegroundService.isAppVisible) {
                hide(ctx)
                return
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
                return
            }
            val intent = Intent(ctx, VikuDynamicIslandService::class.java).apply {
                putExtra(EXTRA_MODE, mode)
                putExtra(EXTRA_TEXT, text)
                putExtra(EXTRA_AUTO_HIDE_MS, autoHideMs)
            }
            try { ctx.startService(intent) } catch (_: Exception) {}
        }

        fun hide(ctx: Context) {
            try { ctx.stopService(Intent(ctx, VikuDynamicIslandService::class.java)) } catch (_: Exception) {}
        }
    }

    private lateinit var windowManager: WindowManager
    private var rootView: IslandView? = null
    private val handler = Handler(Looper.getMainLooper())
    private val hideRunnable = Runnable {
        removeOverlay()
        stopSelf()
    }

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val mode = intent?.getStringExtra(EXTRA_MODE) ?: MODE_HIDE
        if (mode == MODE_HIDE || mode == "idle" || VikuForegroundService.isAppVisible) {
            removeOverlay()
            stopSelf()
            return START_NOT_STICKY
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            removeOverlay()
            stopSelf()
            return START_NOT_STICKY
        }

        if (rootView == null) {
            val view = IslandView(this)
            view.setOnClickListener {
                // Tapping active overlay opens Viku and dismisses the floating pill
                val launch = Intent(this, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
                startActivity(launch)
                removeOverlay()
                stopSelf()
            }
            view.setOnLongClickListener {
                // Long press dismisses overlay immediately
                removeOverlay()
                stopSelf()
                true
            }

            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                @Suppress("DEPRECATION")
                WindowManager.LayoutParams.TYPE_PHONE
            }

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
                y = dp(12)
            }

            try {
                windowManager.addView(view, params)
                rootView = view
            } catch (_: Exception) {
                stopSelf()
                return START_NOT_STICKY
            }
        }

        val text = intent?.getStringExtra(EXTRA_TEXT) ?: "Viku"
        val autoHideMs = intent?.getLongExtra(EXTRA_AUTO_HIDE_MS, 3500L) ?: 3500L

        rootView?.setState(mode, text)
        handler.removeCallbacks(hideRunnable)
        if (autoHideMs > 0) {
            handler.postDelayed(hideRunnable, autoHideMs)
        }

        return START_NOT_STICKY
    }

    private fun removeOverlay() {
        handler.removeCallbacks(hideRunnable)
        rootView?.let {
            it.stopAnim()
            try { windowManager.removeView(it) } catch (_: Exception) {}
        }
        rootView = null
    }

    override fun onDestroy() {
        removeOverlay()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

    private class IslandView(ctx: Context) : FrameLayout(ctx) {
        private val label = TextView(ctx)
        private val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor("#040508") }
        private val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
        private val wavePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            strokeCap = Paint.Cap.ROUND
            color = Color.parseColor("#60A5FA")
        }
        private val rect = RectF()
        private var animPhase = 0f
        private val animator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 2000L
            repeatCount = ValueAnimator.INFINITE
            interpolator = LinearInterpolator()
            addUpdateListener {
                animPhase = it.animatedFraction
                invalidate()
            }
        }

        init {
            setWillNotDraw(false)
            label.setTextColor(Color.WHITE)
            label.textSize = 13f
            label.maxLines = 1
            label.ellipsize = android.text.TextUtils.TruncateAt.END
            label.maxWidth = dp(240)
            val lp = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.CENTER_VERTICAL)
            addView(label, lp)
            animator.start()
        }

        private fun dp(v: Int): Int =
            TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

        fun setState(newMode: String, text: String) {
            label.text = text
            setPadding(dp(38), dp(10), dp(18), dp(10))
            label.textSize = 13f
            requestLayout()
            invalidate()
        }

        fun stopAnim() {
            animator.cancel()
        }

        override fun onDraw(canvas: Canvas) {
            val inset = dp(2).toFloat()
            rect.set(inset, inset, width - inset, height - inset)
            val radius = height / 2f

            canvas.drawRoundRect(rect, radius, radius, pillPaint)

            ringPaint.strokeWidth = dp(2).toFloat()
            val matrix = Matrix()
            matrix.setRotate(animPhase * 360f, width / 2f, height / 2f)
            val sweep = SweepGradient(
                width / 2f,
                height / 2f,
                intArrayOf(
                    Color.parseColor("#60A5FA"),
                    Color.parseColor("#A78BFA"),
                    Color.parseColor("#F472B6"),
                    Color.parseColor("#FB923C"),
                    Color.parseColor("#60A5FA")
                ),
                null
            )
            sweep.setLocalMatrix(matrix)
            ringPaint.shader = sweep
            canvas.drawRoundRect(rect, radius, radius, ringPaint)

            val startX = dp(14).toFloat()
            val centerY = height / 2f
            wavePaint.strokeWidth = dp(2.2f.toInt()).toFloat()
            val colors = intArrayOf(
                Color.parseColor("#60A5FA"),
                Color.parseColor("#A78BFA"),
                Color.parseColor("#F472B6"),
                Color.parseColor("#FB923C")
            )
            for (i in 0 until 4) {
                val x = startX + i * dp(5)
                val wave = kotlin.math.abs(kotlin.math.sin((animPhase * 6.283 + i * 1.1)))
                val halfH = dp(3) + (wave * dp(7)).toFloat()
                wavePaint.color = colors[i]
                canvas.drawLine(x, centerY - halfH, x, centerY + halfH, wavePaint)
            }

            super.onDraw(canvas)
        }
    }
}
