package com.morad.jeopardy;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * The show exists once, as the web build, and every app is a window onto it.
 * Nothing below decides how anything looks or sounds — it finds the build in the
 * assets, hands it to a webview, and gets out of the way.
 *
 * This is the Android reading of `App/ShowWebView.swift`, and it keeps the same
 * two promises that file makes: the game plays itself without waiting to be
 * tapped, and the window is a stage rather than a document.
 */
public class MainActivity extends Activity {

    /** Where the staged tree lives, and therefore the origin the page runs from. */
    private static final String SHOW_URL =
            "https://appassets.androidplatform.net/assets/Web/index.html";
    private static final String TAG = "Jeopardy";

    private WebView show;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        // A game show runs for an hour without anybody touching the screen.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        goFullScreen();

        show = new WebView(this);
        dressStage(show);
        arrange(show);
        show.addJavascriptInterface(new AndroidUpdater(), "GeniusAndroidUpdater");

        setContentView(show);
        show.loadUrl(SHOW_URL);
    }

    /**
     * A game show is not a web page. The theme and the host's line start on their
     * own, so the webview must not sit on them waiting for a tap that the app
     * never asks anybody for — the same reason the Swift shell clears
     * `mediaTypesRequiringUserActionForPlayback`.
     */
    private void arrange(WebView view) {
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);

        // The page is served by the loader below, so it has no business reaching
        // the filesystem — not its own, and not the device's.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        // Honor the responsive `<meta name="viewport" content="width=device-width,
        // initial-scale=1, viewport-fit=cover">` tag across every Android phone
        // and tablet density while keeping pinch-zoom disabled on the game stage.
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
    }

    /** A stage, not a document: no bouncing, no zooming, no long-press menu. */
    private void dressStage(WebView view) {
        view.setBackgroundColor(Color.BLACK);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        view.setLongClickable(false);
        view.setHapticFeedbackEnabled(false);
        // The controls are chosen with a thumb landing on a plate; a selection
        // handle appearing instead would be the wrong answer to the same gesture.
        view.setOnLongClickListener(v -> true);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        view.setWebViewClient(new WebViewClientCompat() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView webView, @NonNull WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    @NonNull WebView webView, @NonNull WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost();
                if ("appassets.androidplatform.net".equalsIgnoreCase(host)) return false;
                String scheme = uri.getScheme();
                if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (Exception ignored) {}
                    return true;
                }
                return false;
            }
        });

        // Not for the player: a webview has no console anywhere else, and a silent
        // failure inside the show is the one thing this shell could hide.
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(@NonNull ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }
        });
    }

    private void goFullScreen() {
        getWindow().setFlags(
                WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        showImmersive();
    }

    /** Sticky, so the bars stay gone for as long as the show is running. */
    private void showImmersive() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) showImmersive();
    }

    /**
     * The back gesture belongs to the show before it belongs to the system.
     *
     * Without this the default ran, the activity finished, and a match in
     * progress went with it — mid-clue, mid-Final, no warning. Android's one
     * universal control was the one control that destroyed the game, and a phone
     * has no Escape key to have learned otherwise on.
     *
     * So the press is offered to the page, which answers `true` when it took it —
     * a menu to close or open, a screen to step back from — and `false` only when
     * the player is standing on the front door with nothing behind her. The page
     * decides because the page is the only thing that knows where it is; this
     * class goes on deciding nothing about how the show behaves, exactly as its
     * opening note says.
     *
     * Deprecated on API 33 in favour of `OnBackInvokedCallback`, and still the
     * right call here: an app is only routed to the new dispatcher if it opts in
     * with `android:enableOnBackInvokedCallback`, and this one does not, so the
     * old method is the one that runs on every version the app installs on.
     */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (show == null) {
            super.onBackPressed();
            return;
        }
        show.evaluateJavascript(
                "window.JeopardyBack ? window.JeopardyBack() : false",
                taken -> {
                    // `super` cannot be reached from a lambda, and the default
                    // implementation is only finishing the activity.
                    if (!"true".equals(taken)) finish();
                });
    }

    @Override
    protected void onPause() {
        super.onPause();
        // A show that keeps playing to an empty room. The page holds its own
        // place, so it is only the sound that has to stop.
        if (show != null) {
            show.onPause();
            show.pauseTimers();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (show != null) {
            show.resumeTimers();
            show.onResume();
        }
    }

    @Override
    protected void onDestroy() {
        if (show != null) {
            show.loadUrl("about:blank");
            show.destroy();
            show = null;
        }
        super.onDestroy();
    }

    /**
     * Native 1-click in-app APK self-updater exposed to Web/update.js as
     * `window.GeniusAndroidUpdater.installUpdate(apkUrl, checksumsUrl, assetName)`.
     */
    private final class AndroidUpdater {
        private boolean isAllowedReleaseUrl(String raw) {
            if (raw == null || raw.isEmpty()) return false;
            try {
                URL u = new URL(raw);
                if (!"https".equalsIgnoreCase(u.getProtocol())) return false;
                String host = u.getHost() == null ? "" : u.getHost().toLowerCase();
                if ("github.com".equals(host)) {
                    return u.getPath() != null && u.getPath().startsWith("/aghamorad/jeopardy-iranian-edition/releases/");
                }
                return host.equals("objects.githubusercontent.com")
                        || host.equals("release-assets.githubusercontent.com");
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void installUpdate(final String apkUrl, final String checksumsUrl, final String assetName) {
            if (!isAllowedReleaseUrl(apkUrl)) {
                postStatus("error", "Refused untrusted update URL.");
                return;
            }
            if (checksumsUrl != null && !checksumsUrl.isEmpty() && !isAllowedReleaseUrl(checksumsUrl)) {
                postStatus("error", "Refused untrusted checksum URL.");
                return;
            }
            new Thread(() -> {
                try {
                    postStatus("updating", "Downloading Genius! update…");
                    File updatesDir = new File(getCacheDir(), "updates");
                    if (!updatesDir.exists()) updatesDir.mkdirs();
                    File apk = new File(updatesDir, "genius-update.apk");
                    downloadToFile(apkUrl, apk);

                    if (checksumsUrl != null && !checksumsUrl.isEmpty()) {
                        postStatus("updating", "Verifying download integrity (SHA-256)…");
                        String sums = downloadText(checksumsUrl);
                        String expected = parseExpectedSha256(sums, assetName);
                        if (expected == null || expected.isEmpty()) {
                            apk.delete();
                            postStatus("error", "Could not verify SHA-256 checksum; update aborted safely.");
                            return;
                        }
                        String actual = sha256File(apk);
                        if (!expected.equalsIgnoreCase(actual)) {
                            apk.delete();
                            postStatus("error", "Update failed SHA-256 verification and was discarded.");
                            return;
                        }
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            && !getPackageManager().canRequestPackageInstalls()) {
                        Intent perm = new Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName())
                        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        try { startActivity(perm); } catch (Exception ignored) {}
                        postStatus("error", "Allow 'Install unknown apps' for Genius!, then tap Update again.");
                        return;
                    }

                    postStatus("updating", "Opening Android installer… Confirm Install on screen.");
                    PackageInstaller installer = getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    int sessionId = installer.createSession(params);
                    try (PackageInstaller.Session session = installer.openSession(sessionId);
                         FileInputStream in = new FileInputStream(apk);
                         OutputStream out = session.openWrite("genius_update", 0, apk.length())) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        session.fsync(out);
                        Intent cb = new Intent(MainActivity.this, MainActivity.class);
                        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                            flags |= PendingIntent.FLAG_MUTABLE;
                        }
                        PendingIntent pi = PendingIntent.getActivity(MainActivity.this, sessionId, cb, flags);
                        session.commit(pi.getIntentSender());
                    }
                } catch (Exception e) {
                    postStatus("error", "Update failed: " + (e.getMessage() != null ? e.getMessage() : "network error"));
                }
            }).start();
        }

        private void postStatus(final String status, final String message) {
            runOnUiThread(() -> {
                if (show == null) return;
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("status", status);
                    obj.put("message", message);
                    show.evaluateJavascript(
                            "window.__geniusUpdateStatus && window.__geniusUpdateStatus(" + obj.toString() + ");",
                            null
                    );
                } catch (Exception ignored) {}
            });
        }

        private void downloadToFile(String urlStr, File dest) throws Exception {
            HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(90000);
            conn.setRequestProperty("User-Agent", "Genius-Android");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) throw new Exception("HTTP " + code);
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(dest)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
            } finally {
                conn.disconnect();
            }
        }

        private String downloadText(String urlStr) {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(15000);
                conn.setRequestProperty("User-Agent", "Genius-Android");
                if (conn.getResponseCode() != 200) return "";
                try (InputStream in = conn.getInputStream()) {
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) bos.write(buf, 0, n);
                    return new String(bos.toByteArray(), StandardCharsets.UTF_8);
                } finally {
                    conn.disconnect();
                }
            } catch (Exception ignored) {
                return "";
            }
        }

        private String parseExpectedSha256(String sumsText, String assetName) {
            if (sumsText == null || sumsText.isEmpty() || assetName == null) return null;
            for (String raw : sumsText.split("\\r?\\n")) {
                String[] parts = raw.trim().split("\\s+");
                if (parts.length < 2) continue;
                String hash = parts[0].trim().toLowerCase();
                String file = parts[parts.length - 1].trim().replace("*", "");
                if (hash.length() == 64 && (file.equalsIgnoreCase(assetName) || file.toLowerCase().endsWith("/" + assetName.toLowerCase()))) {
                    return hash;
                }
            }
            return null;
        }

        private String sha256File(File file) throws Exception {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            try (FileInputStream fis = new FileInputStream(file)) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = fis.read(buf)) != -1) md.update(buf, 0, n);
            }
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        }
    }
}
