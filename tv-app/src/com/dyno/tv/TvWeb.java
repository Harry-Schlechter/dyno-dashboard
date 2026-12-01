package com.dyno.tv;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Shared WebView setup for the activity and the screensaver (same process => same login storage). */
final class TvWeb {
    static final String DEFAULT_URL = "https://dyno.harryschlechter.com/tv";

    static WebView create(Context ctx) {
        final WebView w = new WebView(ctx);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        w.setBackgroundColor(Color.BLACK);
        w.setFocusable(true);
        w.setFocusableInTouchMode(true);
        WebView.setWebContentsDebuggingEnabled(true);
        final Handler h = new Handler(Looper.getMainLooper());
        w.setWebViewClient(new WebViewClient() {
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {          // offline / server down: retry quietly
                    final String u = r.getUrl().toString();
                    h.postDelayed(new Runnable() { public void run() { w.loadUrl(u); } }, 10000);
                }
            }
        });
        w.requestFocus();
        return w;
    }

    static String savedUrl(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences("dyno", Context.MODE_PRIVATE);
        return sp.getString("url", DEFAULT_URL);
    }

    /** Persist the base URL WITHOUT any #fragment: pairing tokens must never be replayed on restart. */
    static void saveUrl(Context ctx, String url) {
        int i = url.indexOf('#');
        String clean = i >= 0 ? url.substring(0, i) : url;
        ctx.getSharedPreferences("dyno", Context.MODE_PRIVATE).edit().putString("url", clean).apply();
    }
}
