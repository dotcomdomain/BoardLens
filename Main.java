package org.boardlens.app;

import android.app.*;
import android.content.*;
import android.media.projection.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;
import android.widget.Toast;
import java.util.*;
import org.json.*;

public class Main extends Activity {
  static volatile boolean viewing;
  static final java.util.concurrent.atomic.AtomicReference<String> pending =
      new java.util.concurrent.atomic.AtomicReference<>("");
  SharedPreferences prefs;

  String failures() {
    return getSharedPreferences("failures", 0).getString("history", "[]");
  }

  WebView page;
  List<Integer> ids;
  boolean ready;
  final Handler ui = new Handler(Looper.getMainLooper());

  void startCapture() {
    if (!Settings.canDrawOverlays(this)) {
      Toast.makeText(
              this, "Allow BoardLens to display over apps, then return here.", Toast.LENGTH_LONG)
          .show();
      startActivity(
          new Intent(
              Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
      return;
    }
    if (Build.VERSION.SDK_INT >= 33
        && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != 0
        && !prefs.getBoolean("askedForNotifications", false)) {
      prefs.edit().putBoolean("askedForNotifications", true).apply();
      requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 9);
      return;
    }
    MediaProjectionManager m = getSystemService(MediaProjectionManager.class);
    startActivityForResult(
        Build.VERSION.SDK_INT >= 34
            ? m.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
            : m.createScreenCaptureIntent(),
        7);
  }

  public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
    super.onRequestPermissionsResult(code, permissions, grants);
    if (code == 9) startCapture();
  }

  // Preview rendering and PNG encoding take tens of milliseconds. Run them off
  // the page's JavaScript thread so slider drags stay smooth, draw only the
  // newest request, and reuse one bitmap instead of allocating per change.
  private HandlerThread previewThread;
  private Handler previewHandler;
  private Object[] previewRequest;
  private android.graphics.Bitmap previewImage;
  private android.graphics.Canvas previewCanvas;
  private final CanvasHud previewInk = new CanvasHud();
  private final java.io.ByteArrayOutputStream previewBytes = new java.io.ByteArrayOutputStream();

  private final Runnable renderPreview =
      new Runnable() {
        public void run() {
          Object[] a;
          synchronized (Main.this) {
            a = previewRequest;
            previewRequest = null;
          }
          if (a == null) return;
          if (previewImage == null) {
            previewImage =
                android.graphics.Bitmap.createBitmap(
                    864, 368, android.graphics.Bitmap.Config.ARGB_8888);
            previewCanvas = new android.graphics.Canvas(previewImage);
          }
          previewImage.eraseColor(0);
          previewCanvas.save();
          previewCanvas.scale(2, 2);
          previewInk
              .on(previewCanvas)
              .preview(
                  (Boolean) a[0],
                  (Boolean) a[1],
                  (Boolean) a[2],
                  (Integer) a[3],
                  (Integer) a[4],
                  (Integer) a[5],
                  (Integer) a[6],
                  (Boolean) a[7]);
          previewCanvas.restore();
          synchronized (Main.this) {
            // A pending request already has a runnable. Skip encoding this obsolete image.
            if (previewHandler == null || previewRequest != null) return;
          }
          previewBytes.reset();
          previewImage.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, previewBytes);
          String data =
              android.util.Base64.encodeToString(
                  previewBytes.toByteArray(), android.util.Base64.NO_WRAP);
          synchronized (Main.this) {
            if (previewHandler == null || previewRequest != null) return;
          }
          ui.post(
              () -> {
                if (page != null)
                  page.evaluateJavascript("showPreview(" + a[8] + ",'" + data + "')", null);
              });
        }
      };

  class Controls {
    @JavascriptInterface
    public void requestPreview(
        boolean full,
        boolean bar,
        boolean horizontal,
        int arrows,
        int moves,
        int depth,
        int selected,
        boolean floating,
        int requestId) {
      synchronized (Main.this) {
        if (previewHandler == null) return;
        // Only the empty-to-pending transition schedules work. While queued,
        // replace the arguments in place so a slider drag cannot build a backlog.
        boolean enqueue = previewRequest == null;
        previewRequest =
            new Object[] {
              full, bar, horizontal, arrows, moves, depth, selected, floating, requestId
            };
        if (enqueue) previewHandler.post(renderPreview);
      }
    }

    @JavascriptInterface
    public String read() {
      JSONObject data = new JSONObject(prefs.getAll());
      data.remove("checkpoint");
      try {
        data.put("ids", new JSONArray(ids));
        data.put("active", Lens.running);
        data.put("allowed", Settings.canDrawOverlays(Main.this));
      } catch (JSONException ignored) {
      }
      return data.toString();
    }

    @JavascriptInterface
    public void save(String key, int value) {
      if (!key.matches(
          "count|compact|horizontal|bar|floating|saver|millis|plies|lines|percent|side|turn|forget|diagnostics|manualCores|core[0-9]+"))
        return;
      SharedPreferences.Editor e = prefs.edit().putInt(key, value);
      if (key.equals("forget") && value == 1) e.remove("checkpoint");
      e.apply();
    }

    @JavascriptInterface
    public void fen(String value) {
      prefs.edit().putString("fen", value.trim()).apply();
    }

    @JavascriptInterface
    public String history() {
      return failures();
    }

    @JavascriptInterface
    public void correct(String fen, boolean flip, String id) {
      try {
        JSONArray list = new JSONArray(failures());
        for (int i = 0; i < list.length(); i++) {
          JSONObject record = list.getJSONObject(i);
          if (!id.equals(record.getString("id"))) continue;
          pending.set(
              new JSONObject()
                  .put("fen", fen)
                  .put("flip", flip)
                  .put("ink", record.getJSONArray("ink"))
                  .put("expires", System.currentTimeMillis() + 180000)
                  .toString());
          ui.post(
              () -> {
                if (Lens.running) moveTaskToBack(true);
                else startCapture();
              });
          return;
        }
      } catch (JSONException ignored) {
      }
      notice("Scan expired. Open the latest failed scan.");
    }

    @JavascriptInterface
    public void clearHistory() {
      ui.post(
          () ->
              new AlertDialog.Builder(Main.this)
                  .setTitle("Delete failed scans?")
                  .setMessage(
                      "This removes all saved failed positions. Your regular diagnostic log stays"
                          + " intact.")
                  .setNegativeButton("Cancel", null)
                  .setPositiveButton(
                      "Delete scans",
                      (d, w) -> {
                        getSharedPreferences("failures", 0).edit().clear().apply();
                        pending.set("");
                        if (page != null) page.evaluateJavascript("loadFailures(true)", null);
                      })
                  .show());
    }

    @JavascriptInterface
    public void exportHistory() {
      ui.post(
          () -> {
            try {
              startActivityForResult(
                  new Intent(Intent.ACTION_CREATE_DOCUMENT)
                      .addCategory(Intent.CATEGORY_OPENABLE)
                      .setType("text/plain")
                      .putExtra(
                          Intent.EXTRA_TITLE,
                          "BoardLens-scans-" + System.currentTimeMillis() + ".txt"),
                  13);
            } catch (Exception e) {
              notice("Could not open the file picker.");
            }
          });
    }

    @JavascriptInterface
    public void exportLog() {
      ui.post(
          () -> {
            try {
              if (Diagnostics.snapshot(getNoBackupFilesDir()).length == 0) {
                notice("No log yet. Enable logging and scan a board first.");
                return;
              }
              startActivityForResult(
                  new Intent(Intent.ACTION_CREATE_DOCUMENT)
                      .addCategory(Intent.CATEGORY_OPENABLE)
                      .setType("text/plain")
                      .putExtra(
                          Intent.EXTRA_TITLE, "BoardLens-" + System.currentTimeMillis() + ".txt"),
                  12);
            } catch (Exception e) {
              notice("Could not open the file picker.");
            }
          });
    }

    @JavascriptInterface
    public void clearLog() {
      ui.post(
          () -> {
            if (isFinishing() || isDestroyed()) return;
            new AlertDialog.Builder(Main.this)
                .setTitle("Clear diagnostic log?")
                .setMessage(
                    "This permanently deletes the local log. Files you already exported will stay"
                        + " on your phone.")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Delete log", (dialog, which) -> deleteLog())
                .show();
          });
    }

    private void deleteLog() {
      try {
        Diagnostics.clear(getNoBackupFilesDir());
        notice("Local log cleared");
      } catch (java.io.IOException e) {
        notice("Could not clear the log");
      }
    }

    @JavascriptInterface
    public void forget() {
      prefs
          .edit()
          .remove("checkpoint")
          .putLong("forgetRevision", System.currentTimeMillis())
          .apply();
    }

    @JavascriptInterface
    public void returnToBoard() {
      ui.post(
          () -> {
            if (Lens.running && !isFinishing() && !isDestroyed()) moveTaskToBack(true);
          });
    }

    @JavascriptInterface
    public void toggle() {
      ui.post(
          () -> {
            if (isFinishing() || isDestroyed()) return;
            if (Lens.running) stopService(new Intent(Main.this, Lens.class));
            else startCapture();
          });
    }
  }

  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    prefs = getSharedPreferences("lens", 0);
    ids = CorePlan.available();
    if (WebView.getCurrentWebViewPackage() == null) {
      Toast.makeText(this, "Install Android System WebView to use BoardLens", Toast.LENGTH_LONG)
          .show();
      finish();
      return;
    }
    previewThread = new HandlerThread("preview");
    previewThread.start();
    previewHandler = new Handler(previewThread.getLooper());
    page = new WebView(this);
    page.setBackgroundColor(0xff101118);
    android.widget.FrameLayout surface = new android.widget.FrameLayout(this);
    surface.setBackgroundColor(0xff101118);
    surface.addView(page, new android.widget.FrameLayout.LayoutParams(-1, -1));
    surface.setOnApplyWindowInsetsListener(
        (view, i) -> {
          view.setPadding(
              i.getSystemWindowInsetLeft(),
              i.getSystemWindowInsetTop(),
              i.getSystemWindowInsetRight(),
              i.getSystemWindowInsetBottom());
          return i.consumeSystemWindowInsets();
        });
    page.getSettings().setJavaScriptEnabled(true);
    page.getSettings().setAllowFileAccess(false);
    page.getSettings().setAllowContentAccess(false);
    page.addJavascriptInterface(new Controls(), "Controls");
    page.setWebViewClient(
        new WebViewClient() {
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
          }

          public void onPageFinished(WebView view, String url) {
            ready = true;
            sync();
          }
        });
    setContentView(surface);
    page.loadUrl("file:///android_asset/settings.html");
  }

  void sync() {
    if (ready && page != null)
      page.evaluateJavascript(
          "syncStatus("
              + Lens.running
              + ","
              + Settings.canDrawOverlays(this)
              + ","
              + prefs.getInt("horizontal", 0)
              + ","
              + prefs.getInt("compact", 0)
              + ")",
          null);
  }

  final Runnable poll =
      new Runnable() {
        public void run() {
          sync();
          ui.postDelayed(this, 1200);
        }
      };

  protected void onResume() {
    super.onResume();
    Lens.settingsVisible(true);
    if (ready && page != null) page.evaluateJavascript("loadFailures()", null);
    ui.post(poll);
  }

  protected void onPause() {
    ui.removeCallbacks(poll);
    Lens.settingsVisible(false);
    super.onPause();
  }

  protected void onDestroy() {
    if (page != null) {
      page.destroy();
      page = null;
    }
    synchronized (this) {
      previewHandler = null;
      previewRequest = null;
    }
    if (previewThread != null) {
      HandlerThread thread = previewThread;
      previewThread = null;
      // Release the bitmap on its own thread once any render in progress ends.
      new Handler(thread.getLooper())
          .post(
              () -> {
                if (previewImage != null) previewImage.recycle();
                previewImage = null;
                thread.quit();
              });
    }
    super.onDestroy();
  }

  void notice(String message) {
    ui.post(() -> Toast.makeText(getApplicationContext(), message, Toast.LENGTH_LONG).show());
  }

  protected void onActivityResult(int req, int code, Intent data) {
    super.onActivityResult(req, code, data);
    if ((req == 12 || req == 13) && code == RESULT_OK && data != null && data.getData() != null) {
      Uri target = data.getData();
      new Thread(
              () -> {
                try {
                  byte[] log =
                      req == 13
                          ? failures().getBytes(java.nio.charset.StandardCharsets.UTF_8)
                          : Diagnostics.snapshot(getNoBackupFilesDir());
                  if (log.length == 0) {
                    notice("Log is empty");
                    return;
                  }
                  String header =
                      "BoardLens 1.8.10 | Android API "
                          + Build.VERSION.SDK_INT
                          + (req == 13
                              ? " | Failed scans JSON array | screen cells in row order from top"
                              : " | Unix milliseconds + JSON | screen cells in row order from top")
                          + " left\n";
                  try (java.io.OutputStream out =
                      getContentResolver().openOutputStream(target, "wt")) {
                    if (out == null) throw new java.io.IOException();
                    out.write(header.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    out.write(log);
                  }
                  notice("Log saved. Attach the text file in chat.");
                } catch (Exception e) {
                  notice("Could not save log. Try a different folder.");
                }
              },
              "export-log")
          .start();
    }
    if (req == 7 && code != RESULT_OK) pending.set("");
    if (req == 7 && code == RESULT_OK && data != null) {
      startForegroundService(new Intent(this, Lens.class).putExtra("capture", data));
      moveTaskToBack(true);
    }
  }
}
