package com.dyno.tv;

import android.service.dreams.DreamService;
import android.webkit.WebView;

/** The Fire Stick screensaver: the same TV page, forced to its ambient scene (?mode=ambient). */
public class ScreensaverService extends DreamService {
    private WebView web;

    @Override public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);   // any key wakes the stick out of the screensaver
        setFullscreen(true);
        web = TvWeb.create(this);
        setContentView(web);
        String base = TvWeb.savedUrl(this);
        int q = base.indexOf('?');
        if (q >= 0) base = base.substring(0, q);
        web.loadUrl(base + "?mode=ambient");
    }

    @Override public void onDetachedFromWindow() {
        if (web != null) { web.destroy(); web = null; }
        super.onDetachedFromWindow();
    }
}
