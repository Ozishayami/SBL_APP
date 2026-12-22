package org.nbasbl.app;

import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static final long MAX_SPLASH_MS = 6000;
    private boolean ready = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        registerPlugin(SblAppPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) return; // no usable WebView: Capacitor shows its own message

        // Keep the logo up until the first page (or the offline page) is drawn, but never for long.
        splash.setKeepOnScreenCondition(() -> !ready);
        new Handler(Looper.getMainLooper()).postDelayed(() -> ready = true, MAX_SPLASH_MS);
        WebView web = bridge.getWebView();
        web.setBackgroundColor(ContextCompat.getColor(this, R.color.app_background));
        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    ready = true;
                }
            }
        );

        // Back goes to the previous screen; on the first one it leaves the app without closing it, so audio keeps playing.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        if (web.canGoBack()) web.goBack();
                        else moveTaskToBack(true);
                    }
                }
            );
    }
}
