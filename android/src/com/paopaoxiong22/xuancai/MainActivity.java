package com.paopaoxiong22.xuancai;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** 炫彩导图安卓版的外壳：把软件装进一个网页视图，再管导出、分享、选文件和存密钥。 */
public class MainActivity extends Activity {
  private static final String HOST = "xuancai.local", HOME = "https://" + HOST + "/index.html";
  private static final int PICK = 1;
  private WebView web;
  private ValueCallback<Uri[]> picking;

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    FrameLayout box = new FrameLayout(this);
    box.setBackgroundColor(0xFF12071F);
    web = new WebView(this);
    web.setBackgroundColor(0xFF12071F);
    web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
    box.addView(web, new FrameLayout.LayoutParams(-1, -1));
    setContentView(box);
    // 让开状态栏、导航栏和键盘
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      box.setOnApplyWindowInsetsListener((v, all) -> {
        android.graphics.Insets i = all.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
        v.setPadding(i.left, i.top, i.right, i.bottom);
        return WindowInsets.CONSUMED;
      });
    }
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportZoom(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Shell(), "XuanCai");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        return HOST.equals(r.getUrl().getHost()) ? asset(r.getUrl().getPath()) : null;
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        if (HOST.equals(r.getUrl().getHost())) return false;
        outside(r.getUrl());
        return true;
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
        if (picking != null) picking.onReceiveValue(null);
        picking = done;
        String[] want = p.getAcceptTypes();
        Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(want.length > 0 && want[0].startsWith("image/") ? "image/*" : "*/*");
        try { startActivityForResult(i, PICK); } catch (ActivityNotFoundException e) { picking = null; done.onReceiveValue(null); }
        return true;
      }
    });
    if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
  }

  @Override protected void onActivityResult(int code, int result, Intent data) {
    super.onActivityResult(code, result, data);
    if (code != PICK || picking == null) return;
    Uri u = result == RESULT_OK && data != null ? data.getData() : null;
    picking.onReceiveValue(u == null ? null : new Uri[] {u});
    picking = null;
  }

  @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

  /** 返回键先收起开着的东西，都收好了再退到桌面。 */
  @Override public void onBackPressed() {
    web.evaluateJavascript("!!(window.__host && __host.back())", v -> { if (!"true".equals(v)) moveTaskToBack(true); });
  }

  private void outside(Uri u) {
    String k = u.getScheme();
    if (!"https".equals(k) && !"http".equals(k)) return;
    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) { }
  }

  private WebResourceResponse asset(String path) {
    Map<String, String> head = new HashMap<>();
    head.put("Cache-Control", "no-store");
    try {
      if (path == null || path.contains("..")) throw new IOException(path);
      InputStream in = getAssets().open("web" + path);
      String t = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".css") ? "text/css" : "text/plain";
      return new WebResourceResponse(t, "utf-8", 200, "OK", head, in);
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", head, new ByteArrayInputStream(new byte[0]));
    }
  }

  /** 页面能叫外壳做的几件事。页面只会是应用自带的那一份。 */
  private class Shell {
    private final Map<String, OutputStream> open = new ConcurrentHashMap<>();
    private final Map<String, String> types = new ConcurrentHashMap<>();

    /** 在“下载”里开一个新文件，返回它的地址。 */
    @JavascriptInterface public String begin(String name, String mime) {
      try {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, name);
        v.put(MediaStore.Downloads.MIME_TYPE, mime);
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (u == null) return "";
        OutputStream out = getContentResolver().openOutputStream(u);
        if (out == null) return "";
        open.put(u.toString(), out);
        types.put(u.toString(), mime);
        return u.toString();
      } catch (Exception e) { return ""; }
    }

    @JavascriptInterface public boolean append(String id, String part) {
      OutputStream out = open.get(id);
      if (out == null) return false;
      try { out.write(Base64.decode(part, Base64.DEFAULT)); return true; } catch (Exception e) {
        open.remove(id);
        try { out.close(); } catch (IOException ignored) { }
        getContentResolver().delete(Uri.parse(id), null, null);
        return false;
      }
    }

    /** 写完了，返回真正的文件名（重名时系统会加数字）。 */
    @JavascriptInterface public String finish(String id) {
      OutputStream out = open.remove(id);
      if (out == null) return "";
      try {
        out.close();
        Uri u = Uri.parse(id);
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.IS_PENDING, 0);
        getContentResolver().update(u, v, null, null);
        try (Cursor c = getContentResolver().query(u, new String[] {MediaStore.Downloads.DISPLAY_NAME}, null, null, null)) {
          return c != null && c.moveToFirst() ? c.getString(0) : "文件";
        }
      } catch (Exception e) { return ""; }
    }

    @JavascriptInterface public void share(String id) {
      String mime = types.get(id);
      if (mime == null) return; // 只能分享这次自己导出的
      Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, Uri.parse(id)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      runOnUiThread(() -> startActivity(Intent.createChooser(i, "发给别人")));
    }

    @JavascriptInterface public String getKey() {
      try {
        String v = getPreferences(MODE_PRIVATE).getString("ai", "");
        if (v.isEmpty()) return "";
        String[] p = v.split(":");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, lock(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
      } catch (Exception e) { return ""; }
    }

    @JavascriptInterface public boolean setKey(String key) {
      if (key == null || key.isEmpty()) return getPreferences(MODE_PRIVATE).edit().remove("ai").commit();
      try {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, lock());
        String v = Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(key.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        return getPreferences(MODE_PRIVATE).edit().putString("ai", v).commit();
      } catch (Exception e) { return false; }
    }

    /** 锁密钥用的钥匙，由手机系统保管，拿不出来。 */
    private SecretKey lock() throws Exception {
      KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
      ks.load(null);
      java.security.Key old = ks.getKey("ai", null);
      if (old instanceof SecretKey) return (SecretKey) old;
      KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
      g.init(new KeyGenParameterSpec.Builder("ai", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
      return g.generateKey();
    }
  }
}
