package com.dyno.tv;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.WebView;

public class MainActivity extends Activity {
    private WebView web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = TvWeb.create(this);
        setContentView(web);
        handle(getIntent());
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); handle(i); }

    /** `adb shell am start -n com.dyno.tv/.MainActivity --es url <url>` loads (and remembers) a URL. */
    private void handle(Intent i) {
        String u = i != null ? i.getStringExtra("url") : null;
        if (u != null && (u.startsWith("https://") || u.startsWith("http://"))) {
            TvWeb.saveUrl(this, u);
            web.loadUrl(u);
        } else if (web.getUrl() == null) {
            web.loadUrl(TvWeb.savedUrl(this));
        }
    }

    private void js(String key) {
        web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{key:'" + key + "',bubbles:true}));", null);
    }

    /** Back and Menu never leave the app (Home does): forward them to the page as Escape / ContextMenu. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_BACK || k == KeyEvent.KEYCODE_MENU) {
            if (e.getAction() == KeyEvent.ACTION_DOWN && e.getRepeatCount() == 0)
                js(k == KeyEvent.KEYCODE_BACK ? "Escape" : "ContextMenu");
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); web.requestFocus(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
}
