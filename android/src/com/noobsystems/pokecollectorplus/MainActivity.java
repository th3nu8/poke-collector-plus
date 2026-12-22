package com.noobsystems.pokecollectorplus;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the bundled app and gives it a camera, location, sharing and pictures from its one server. */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/index.html", AGENT = "PokeCollectorPlus/1.1 (Android)";
    static final int ASK_CAMERA = 1, ASK_PLACE = 2, ASK_SHOOT = 3, PICK = 4;

    private String server; // the only address this app fetches from, set in server.json
    private WebView web;
    private PermissionRequest camera;
    private String placeOrigin;
    private GeolocationPermissions.Callback place;
    private ValueCallback<Uri[]> chooser;
    private File shot;
    private boolean wantShot;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            server = new JSONObject(new String(all(getAssets().open("www/server.json"), 10000), "UTF-8")).getString("server");
        } catch (IOException e) { throw new IllegalStateException(e); } catch (JSONException e) { throw new IllegalStateException(e); }
        web = new WebView(this);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " PokeCollectorPlus/1.1");
        web.addJavascriptInterface(new Bridge(), "Native");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        setContentView(web);
        paint();
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    private void paint() {
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = night ? 0xff171112 : 0xffffffff;
        getWindow().setStatusBarColor(bg);
        getWindow().setNavigationBarColor(bg);
        web.setBackgroundColor(bg);
        // 0x10 is the light navigation bar flag, added after the platform this is compiled against
        getWindow().getDecorView().setSystemUiVisibility(night ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | 0x10);
    }

    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); paint(); }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.appBack&&appBack())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private void open(Uri u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (ActivityNotFoundException e) { /* nothing on this phone opens it */ }
    }

    static byte[] all(InputStream in, int max) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) { o.write(b, 0, n); if (o.size() > max) throw new IOException("too large"); }
            return o.toByteArray();
        } finally { in.close(); }
    }

    static WebResourceResponse answer(int code, String type, InputStream body, String cache) {
        Map<String, String> h = new HashMap<String, String>();
        h.put("Cache-Control", cache);
        h.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse(type, type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null, code, code == 200 ? "OK" : "Error", h, body);
    }

    static WebResourceResponse none(int code) { return answer(code, "text/plain", new ByteArrayInputStream(new byte[0]), "no-store"); }

    private byte[] fetch(String url, String token, int max) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(12000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent", AGENT);
        c.setRequestProperty("Authorization", "Bearer " + token);
        try {
            if (c.getResponseCode() != 200) throw new IOException("status " + c.getResponseCode());
            return all(c.getInputStream(), max);
        } finally { c.disconnect(); }
    }

    private static String sha(String s) {
        try {
            StringBuilder o = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-256").digest(s.getBytes("UTF-8"))) o.append(String.format("%02x", b));
            return o.toString();
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    /** A card picture or map piece from the server, kept on the phone. Map pieces are refreshed after a week. */
    private WebResourceResponse picture(String path, String token) throws IOException {
        File d = new File(getCacheDir(), "cards"), f = new File(d, sha(path));
        d.mkdirs();
        boolean old = path.startsWith("/tile/") && System.currentTimeMillis() - f.lastModified() > 604800000L;
        if (!f.exists() || old) {
            try {
                byte[] b = fetch(server + path, token, 6000000);
                File t = File.createTempFile("get", null, d);
                FileOutputStream o = new FileOutputStream(t);
                try { o.write(b); } finally { o.close(); }
                if (!t.renameTo(f)) t.delete();
            } catch (IOException e) { if (!f.exists()) throw e; }
        }
        byte[] b = all(new FileInputStream(f), 6000000);
        String type = b.length > 3 && b[0] == (byte) 0x89 ? "image/png" : b.length > 3 && b[0] == (byte) 0xff ? "image/jpeg" : "image/webp";
        return answer(200, type, new ByteArrayInputStream(b), "max-age=31536000, immutable");
    }

    static String type(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "text/plain";
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String p = u.getPath() == null ? "/" : u.getPath();
            try {
                if (p.equals("/srv")) {
                    String path = String.valueOf(u.getQueryParameter("p")), token = String.valueOf(u.getQueryParameter("t"));
                    if (!path.matches("/(img|tile)/[A-Za-z0-9%~_./:!-]{1,200}") || path.contains("..") || !token.matches("[A-Za-z0-9_-]{20,100}")) return none(403);
                    return picture(path, token);
                }
                if (p.equals("/")) p = "/index.html";
                if (p.contains("..")) return none(404);
                return answer(200, type(p), getAssets().open("www" + p), "no-cache");
            } catch (IOException e) { return none(404); }
        }

        // replaces the String version from Android 7 on; no @Override because the compile platform is older
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return leave(r.getUrl()); }
        @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return leave(Uri.parse(url)); }

        private boolean leave(Uri u) {
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme()) || "tel".equals(u.getScheme())) open(u);
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean ours = HOST.equals(r.getOrigin().getHost()), video = Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
            if (!ours || !video) { r.deny(); return; }
            if (has(Manifest.permission.CAMERA)) { r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
            camera = r;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, ASK_CAMERA);
        }

        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback c) {
            if (has(Manifest.permission.ACCESS_COARSE_LOCATION)) { c.invoke(origin, true, false); return; }
            placeOrigin = origin;
            place = c;
            requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, ASK_PLACE);
        }

        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (chooser != null) chooser.onReceiveValue(null);
            chooser = cb;
            wantShot = p.isCaptureEnabled();
            if (wantShot && !has(Manifest.permission.CAMERA)) requestPermissions(new String[]{Manifest.permission.CAMERA}, ASK_SHOOT);
            else choose(p.getAcceptTypes());
            return true;
        }
    }

    private void choose(String[] accept) {
        shot = null;
        Intent i;
        if (wantShot) {
            shot = new File(Files.dir(this), "photo-" + System.currentTimeMillis() + ".jpg");
            Uri u = Files.uri(shot);
            i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u);
            i.setClipData(ClipData.newRawUri("", u));
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } else {
            boolean image = accept != null && accept.length > 0 && accept[0] != null && accept[0].startsWith("image");
            i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image ? "image/*" : "*/*");
        }
        try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picked(null); } catch (SecurityException e) { picked(null); }
    }

    private void picked(Uri u) {
        if (chooser != null) chooser.onReceiveValue(u == null ? null : new Uri[]{u});
        chooser = null;
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK) return;
        if (result != RESULT_OK) picked(null);
        else if (shot != null) picked(shot.length() > 0 ? Files.uri(shot) : null);
        else picked(data == null ? null : data.getData());
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] got) {
        boolean ok = false;
        for (int g : got) ok |= g == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_CAMERA && camera != null) {
            if (ok) camera.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camera.deny();
            camera = null;
        }
        if (code == ASK_PLACE && place != null) { place.invoke(placeOrigin, ok, false); place = null; }
        if (code == ASK_SHOOT) { if (ok) choose(null); else { wantShot = false; choose(new String[]{"image/*"}); } }
    }

    /** Called from the page. */
    private class Bridge {
        @JavascriptInterface public void share(String name, final String mime, String base64) {
            try {
                File d = Files.dir(MainActivity.this);
                File[] old = d.listFiles();
                if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600000) f.delete();
                final File f = new File(d, name.replaceAll("[^A-Za-z0-9 ._-]", "_"));
                FileOutputStream o = new FileOutputStream(f);
                try { o.write(Base64.decode(base64, Base64.DEFAULT)); } finally { o.close(); }
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        Uri u = Files.uri(f);
                        Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        i.setClipData(ClipData.newRawUri("", u));
                        startActivity(Intent.createChooser(i, null));
                    }
                });
            } catch (IOException e) { /* the page already told the person it is preparing the file */ }
        }
    }
}
