package com.viku.assistant

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private val localStartUrl = "https://appassets.androidplatform.net/assets/www/index.html"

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
            VikuDynamicIslandService.show(this@MainActivity, mode, text)
        }

        @JavascriptInterface
        fun speak(text: String) {
            val svc = Intent(this@MainActivity, VikuForegroundService::class.java).apply {
                action = VikuForegroundService.ACTION_SPEAK
                putExtra(VikuForegroundService.EXTRA_SPEAK_TEXT, text)
            }
            try {
                startService(svc)
            } catch (_: Exception) {}
        }

        @JavascriptInterface
        fun startBackgroundService() {
            val svc = Intent(this@MainActivity, VikuForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc)
            } else {
                startService(svc)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, true)
        window.statusBarColor = Color.parseColor("#06070B")
        window.navigationBarColor = Color.parseColor("#06070B")
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        // Serve bundled React app 100% locally — ZERO "Webpage not available" error!
        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        requestRuntimePermissions()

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

            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        request.grant(request.resources)
                    }
                }
            }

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
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {}
                        return true
                    }

                    val host = uri.host?.lowercase() ?: ""
                    if (scheme in listOf("http", "https") && host != "appassets.androidplatform.net") {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, uri))
                        } catch (_: Exception) {}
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
        startVikuServicesIfPermitted()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    moveTaskToBack(true)
                }
            }
        })
    }

    private fun startVikuServicesIfPermitted() {
        val hasMic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (hasMic) {
            val svc = Intent(this, VikuForegroundService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc)
            } else {
                startService(svc)
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) {
            val overlayIntent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            try { startActivity(overlayIntent) } catch (_: Exception) {}
        } else {
            VikuDynamicIslandService.show(this, "idle", "Viku", 0L)
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA,
            Manifest.permission.CALL_PHONE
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

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 101) startVikuServicesIfPermitted()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }
}
