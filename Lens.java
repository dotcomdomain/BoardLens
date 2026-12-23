package org.boardlens.app;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.*;
import android.hardware.display.*;
import android.media.*;
import android.media.projection.*;
import android.os.*;
import android.util.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import org.json.*;

public class Lens extends Service {
  static volatile boolean running;
  // Called on the main thread when the settings activity opens or closes.
  private static Lens activeService;

  static void settingsVisible(boolean visible) {
    Main.viewing = visible;
    Lens service = activeService;
    if (service == null) return;
    if (!visible) service.resumeSettings();
    service.rank.setVisibility(visible ? View.GONE : View.VISIBLE);
    service.bar.setVisibility(visible ? View.GONE : View.VISIBLE);
    service.showArrows();
  }

  // Leave MediaProjection and its virtual display alive. Old frames and UI
  // callbacks must not repopulate the panel while settings are being applied.
  private synchronized void resumeSettings() {
    ready = false;
    epoch++;
    force = true;
    region = sampled = null;
    motion.reset();
    wake();
    state = null;
    index = 0;
    detailed = prefs.getInt("compact", 0) == 0;
    configureBar();
    refresh();
    web.evaluateJavascript("window.applySettings && applySettings(" + epoch + ")", null);
  }

  private void configureBar() {
    boolean nextAxis = prefs.getInt("horizontal", 0) == 1;
    boolean enabled = prefs.getInt("bar", 0) == 0;
    rank.inside = enabled && prefs.getInt("floating", 0) == 0;
    boolean floating = enabled && !rank.inside;
    if (bar.getParent() != null && (!floating || nextAxis != horizontal)) {
      wm.removeViewImmediate(bar);
      bar = new Bar();
    }
    horizontal = nextAxis;
    if (floating && bar.getParent() == null)
      add(
          bar,
          dp(horizontal ? 200 : 40),
          dp(horizontal ? 36 : 166),
          dp(8),
          Math.max(dp(34), height - dp(horizontal ? 100 : 222)),
          false);
  }

  boolean notified;
  CorePlan cores;
  WindowManager wm;
  SharedPreferences prefs;
  MediaProjection mp;
  VirtualDisplay display;
  ImageReader reader;
  Handler main = new Handler(Looper.getMainLooper());
  HandlerThread frames;
  WebView web;
  volatile boolean ready, dead;
  volatile Engine engine;
  volatile int engineId;
  Handler sampler;
  Image held;
  private final FramePixels pixels = new FramePixels();
  private Bitmap crop;

  private static final class JpegBuffer extends ByteArrayOutputStream {
    String encoded() {
      return Base64.encodeToString(buf, 0, count, Base64.NO_WRAP);
    }
  }

  private final JpegBuffer jpeg = new JpegBuffer();
  final Motion motion = new Motion();
  volatile Rect region;
  volatile boolean[] arrowMask;
  Rect sampled;
  volatile int epoch, heat;
  PowerManager power;
  final PowerManager.OnThermalStatusChangedListener listener =
      level -> {
        if (heat >= 3 && level < 3) {
          synchronized (this) {
            motion.reset();
            region = null;
            sampled = null;
            force = true;
            wake();
          }
        }
        heat = level;
        schedule();
        if (!dead && web != null)
          web.evaluateJavascript("window.thermal && thermal(" + level + ")", null);
      };
  boolean force;
  // Full-screen discovery (JPEG encode, WebView decode, multi-scale grid
  // search) is the most expensive path. When no board is on screen, back off
  // instead of rerunning it after every settled screen change.
  int misses;
  long discoverAfter;

  static long discoveryDelay(int misses) {
    return misses < 2 ? 0 : Math.min(2000, 125L << (misses - 2));
  }

  // Look for the board on the next settled frame without waiting out the backoff.
  synchronized void wake() {
    misses = 0;
    discoverAfter = 0;
  }

  final Runnable sample =
      () -> {
        if (!dead && ready && heat < 3) capture();
      };

  private long lastPoll = -110;

  synchronized void schedule() {
    if (!dead && ready && heat < 3 && !sampler.hasCallbacks(sample))
      sampler.postDelayed(
          sample,
          motion.delay(
              SystemClock.elapsedRealtime(),
              lastPoll,
              heat >= 2,
              region == null && !force ? discoverAfter : 0));
  }

  void watchReader() {
    reader.setOnImageAvailableListener(source -> schedule(), sampler);
  }

  int width, height, fw, fh;
  float density;
  Arrows arrows;
  Bar bar;
  boolean horizontal, detailed;
  MovePanel rank;
  JSONObject state;
  int index;

  public IBinder onBind(Intent i) {
    return null;
  }

  int dp(int n) {
    return Math.round(n * density);
  }

  public int onStartCommand(Intent intent, int flags, int id) {
    if (intent == null || mp != null) {
      stopSelf();
      return START_NOT_STICKY;
    }
    NotificationManager nm = getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel("session", "Screen analysis", 2));
    PendingIntent stop =
        PendingIntent.getService(
            this, 0, new Intent(this, Lens.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
    startForeground(
        1,
        new Notification.Builder(this, "session")
            .setContentTitle("BoardLens is reading your screen")
            .setContentText("Tap to stop analysis")
            .setContentIntent(stop)
            .setSmallIcon(getResources().getIdentifier("status", "drawable", getPackageName()))
            .build(),
        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
    if ("stop".equals(intent.getAction())) {
      stopSelf();
      return START_NOT_STICKY;
    }
    try {
      prefs = getSharedPreferences("lens", 0);
      wm = getSystemService(WindowManager.class);
      DisplayMetrics metrics = new DisplayMetrics();
      wm.getDefaultDisplay().getRealMetrics(metrics);
      width = metrics.widthPixels;
      height = metrics.heightPixels;
      density = metrics.density;
      fw = Math.round(width * Math.min(1f, 640f / Math.min(width, height)));
      fh = Math.round(height * fw / (float) width);
      mp =
          getSystemService(MediaProjectionManager.class)
              .getMediaProjection(-1, (Intent) intent.getParcelableExtra("capture"));
      mp.registerCallback(
          new MediaProjection.Callback() {
            public void onStop() {
              stopSelf();
            }
          },
          main);
      frames = new HandlerThread("frames");
      frames.start();
      reader = ImageReader.newInstance(fw, fh, PixelFormat.RGBA_8888, 3);
      sampler = new Handler(frames.getLooper());
      watchReader();
      display =
          mp.createVirtualDisplay(
              "BoardLens",
              fw,
              fh,
              metrics.densityDpi,
              DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
              reader.getSurface(),
              null,
              main);
      arrows = new Arrows();
      add(arrows, -1, -1, 0, 0, true);
      showArrows();
      detailed = prefs.getInt("compact", 0) == 0;
      rank = new MovePanel();
      int rw = dp(detailed ? Hud.STATUS : Hud.MINI);
      add(rank, rw, dp(50), width - rw - dp(12), dp(46), false);
      bar = new Bar();
      configureBar();
      web = new WebView(this);
      web.getSettings().setJavaScriptEnabled(true);
      web.getSettings().setAllowFileAccess(false);
      web.getSettings().setAllowContentAccess(false);
      web.addJavascriptInterface(new Bridge(), "Lens");
      web.setWebViewClient(
          new WebViewClient() {
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
              String path = r.getUrl().getLastPathSegment();
              if ("lens.invalid".equals(r.getUrl().getHost())
                  && path != null
                  && path.matches("[A-Za-z0-9.-]+"))
                try {
                  return new WebResourceResponse(
                      path.endsWith(".wasm")
                          ? "application/wasm"
                          : path.endsWith(".js") ? "application/javascript" : "text/html",
                      null,
                      getAssets().open(path));
                } catch (Exception ignored) {
                }
              return new WebResourceResponse("text/plain", "UTF-8", null);
            }
          });
      power = getSystemService(PowerManager.class);
      heat = power.getCurrentThermalStatus();
      power.addThermalStatusListener(listener);
      running = true;
      activeService = this;
      if (Main.viewing) settingsVisible(true);
      web.loadUrl("https://lens.invalid/index.html");
    } catch (Exception e) {
      Log.e("BoardLens", "Session", e);
      Toast.makeText(this, "Could not start screen capture", 1).show();
      stopSelf();
    }
    return START_NOT_STICKY;
  }

  // Called on the WebView bridge thread. Only per-worker limits and CPU
  // affinity live in the process environment. Other limits use UCI.
  private synchronized void configureEngine() throws IOException {
    if (dead) return;
    boolean custom = prefs.getInt("manualCores", 0) == 1;
    CorePlan next =
        new CorePlan(CorePlan.available(), coreId -> custom ? prefs.getInt("core" + coreId, 0) : 0);
    if (engine != null && cores.spec.equals(next.spec)) return;
    if (custom && next.spec.isEmpty())
      main.post(
          () ->
              Toast.makeText(
                      this,
                      "Selected cores unavailable. Using automatic CPU control.",
                      Toast.LENGTH_LONG)
                  .show());
    final int id = engineId + 1;
    Engine replacement =
        new Engine(
            getApplicationInfo().nativeLibraryDir,
            next.spec,
            line ->
                main.post(
                    () -> {
                      if (dead || id != engineId) return;
                      if (line.equals("affinity unavailable")) {
                        if (!dead && !notified)
                          Toast.makeText(
                                  this,
                                  "Android chose the cores. Worker limits still apply.",
                                  Toast.LENGTH_LONG)
                              .show();
                        notified = true;
                        return;
                      }
                      if (!dead)
                        web.evaluateJavascript(
                            "engineMessage(" + JSONObject.quote(line) + "," + id + ")", null);
                    }));
    Engine previous = engine;
    engineId = id;
    engine = replacement;
    cores = next;
    if (previous != null) previous.close();
  }

  // Keep one buffer for a final settled sample when the compositor stops sending images.
  synchronized void capture() {
    if (dead || reader == null) return;
    lastPoll = SystemClock.elapsedRealtime();
    try {
      Image newer = reader.acquireLatestImage();
      if (newer != null) {
        if (held != null) held.close();
        held = newer;
      }
      if (held == null) return;
      // Never analyze the preview or correction board in our own activity.
      if (Main.viewing) {
        force = true;
        return;
      }
      Rect roi = region;
      boolean forced = force;
      boolean changed = forced || roi != sampled;
      force = false;
      if (changed) {
        motion.reset();
        sampled = roi;
      }
      Rect area = roi != null ? roi : new Rect(0, 0, fw, fh);
      Image.Plane plane = held.getPlanes()[0];
      java.nio.ByteBuffer buf = plane.getBuffer().duplicate();
      int stride = plane.getRowStride();
      long now = SystemClock.elapsedRealtime();
      if (changed || newer != null)
        motion.update(
            buf,
            stride,
            area.left,
            area.top,
            area.width(),
            area.height(),
            now,
            roi == null ? null : arrowMask);
      // Keep draining frames and tracking motion during the backoff so the
      // eventual scan uses the latest settled screen.
      if (roi == null && !forced && now < discoverAfter && motion.pending()) {
        schedule();
        return;
      }
      if (!motion.settled(now)) {
        if (motion.pending()) schedule();
        return;
      }
      int w = area.width(), h = area.height();
      if (crop == null || crop.getWidth() != w || crop.getHeight() != h) {
        if (crop != null) crop.recycle();
        crop = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
      }
      crop.copyPixelsFromBuffer(pixels.crop(buf, stride, area.left, area.top, w, h));
      jpeg.reset();
      if (!crop.compress(Bitmap.CompressFormat.JPEG, 90, jpeg))
        throw new IOException("Screen encoding failed");
      String data = jpeg.encoded();
      int version = epoch;
      ready = false;
      main.post(
          () -> {
            if (!dead && version == epoch)
              web.evaluateJavascript(
                  "frame('"
                      + data
                      + "',"
                      + area.left
                      + ","
                      + area.top
                      + ","
                      + (roi != null)
                      + ","
                      + version
                      + ","
                      + prefs.getInt("diagnostics", 0)
                      + ")",
                  null);
          });
    } catch (Exception e) {
      motion.reset();
      ready = true;
      schedule();
      Log.w("BoardLens", "Frame", e);
    }
  }

  public class Bridge {
    @JavascriptInterface
    public int generation() {
      return epoch;
    }

    @JavascriptInterface
    public int temperature() {
      return heat;
    }

    @JavascriptInterface
    public void command(String cmd) {
      if (!dead && engine != null) engine.send(cmd);
    }

    @JavascriptInterface
    public String correction() {
      return Main.viewing ? "" : Main.pending.getAndSet("");
    }

    @JavascriptInterface
    public void failure(String json) {
      if (dead || Main.viewing || json == null || json.length() > 20000) return;
      try {
        SharedPreferences db = getSharedPreferences("failures", 0);
        JSONArray old = new JSONArray(db.getString("history", "[]"));
        JSONObject row =
            new JSONObject(json)
                .put("time", System.currentTimeMillis())
                .put("id", java.util.UUID.randomUUID().toString());
        JSONArray updated = new JSONArray().put(row);
        for (int i = 0; i < old.length() && updated.length() < 10; i++) updated.put(old.get(i));
        db.edit().putString("history", updated.toString()).apply();
      } catch (JSONException e) {
        Log.w("BoardLens", "Could not record failed scan", e);
      }
    }

    @JavascriptInterface
    public void diagnostic(String event) {
      if (dead || prefs.getInt("diagnostics", 0) != 1 || event == null) return;
      try {
        Diagnostics.append(getNoBackupFilesDir(), event);
      } catch (java.io.IOException e) {
        Log.w("BoardLens", "Diagnostic write failed", e);
      }
    }

    @JavascriptInterface
    public void retryScan(int version) {
      synchronized (Lens.this) {
        if (version != epoch || dead) return;
        force = true;
        region(0, 0, 0, version);
        wake();
      }
    }

    @JavascriptInterface
    public void region(double x, double y, double s, int version) {
      synchronized (Lens.this) {
        if (version != epoch || dead) return;
        Rect next =
            s > 0
                ? new Rect(
                    Math.max(0, (int) x),
                    Math.max(0, (int) y),
                    Math.min(fw, (int) Math.ceil(x + 8 * s)),
                    Math.min(fh, (int) Math.ceil(y + 8 * s)))
                : null;
        if (next == null) {
          misses = Math.min(misses + 1, 6);
          discoverAfter = SystemClock.elapsedRealtime() + discoveryDelay(misses);
        } else wake();
        if (!java.util.Objects.equals(region, next)) {
          region = next;
          // held is the exact frame used to discover the board. Seed from
          // that image before the first arrow enters the capture stream.
          if (next != null && held != null && !next.isEmpty()) {
            Image.Plane plane = held.getPlanes()[0];
            motion.seed(
                plane.getBuffer().duplicate(),
                plane.getRowStride(),
                next.left,
                next.top,
                next.width(),
                next.height());
            sampled = next;
          }
        }
        ready = true;
        schedule();
      }
    }

    @JavascriptInterface
    public void remember(String checkpoint, int version) {
      if (version != epoch || Main.viewing) return;
      if (!dead && prefs.getInt("forget", 0) == 0 && checkpoint.length() < 64000)
        prefs.edit().putString("checkpoint", checkpoint).apply();
    }

    @JavascriptInterface
    public String config() {
      JSONObject settings = new JSONObject(prefs.getAll());
      try {
        configureEngine();
        if (dead) return "{}";
        settings.put("engineId", engineId);
        settings.put("workers", cores.threads);
        settings.put("perCore", !cores.spec.isEmpty());
      } catch (IOException error) {
        Log.e("BoardLens", "Cannot start engine", error);
        return "{\"engineError\":true}";
      } catch (JSONException ignored) {
      }
      return settings.toString();
    }

    @JavascriptInterface
    public void done(int version) {
      synchronized (Lens.this) {
        if (dead || version != epoch) return;
        ready = true;
        schedule();
      }
    }

    @JavascriptInterface
    public void show(String json, int version) {
      main.post(
          () -> {
            if (dead || version != epoch || Main.viewing) return;
            try {
              state = new JSONObject(json);
              if (state.optBoolean("reset")) index = 0;
              refresh();
            } catch (Exception e) {
              Log.e("BoardLens", "Result", e);
            }
          });
    }
  }

  JSONArray lines() {
    return state == null ? null : state.optJSONArray("moves");
  }

  int visibleCount(JSONArray a) {
    return Math.min(a.length() - index, 1 + prefs.getInt("count", 0));
  }

  String shortNumber(long n) {
    if (n < 1000) return Long.toString(n);
    return String.format(
        java.util.Locale.US, "%.1f%s", n >= 1000000 ? n / 1e6 : n / 1e3, n >= 1000000 ? "M" : "k");
  }

  Hud.Move selection(JSONArray moves) {
    if (moves == null || moves.length() == 0) return null;
    index %= moves.length();
    Hud.Move m = new Hud.Move();
    m.current = index + 1;
    m.count = moves.length();
    m.estimated = state.optBoolean("estimated");
    m.black = state.optBoolean("flip");
    m.uci = moves.optString(index);
    if (m.uci.length() < 4) return null;
    JSONArray stats = state.optJSONArray("stats");
    JSONObject info = stats == null ? null : stats.optJSONObject(index);
    if (info == null) info = new JSONObject();
    JSONArray pv = info.optJSONArray("san");
    m.san = pv == null || pv.length() == 0 ? m.uci : pv.optString(0, m.uci);
    if (m.san.isEmpty()) m.san = m.uci;
    m.score = info.optString("label", "–");
    if (info.has("score") && !m.score.startsWith("#"))
      m.score = String.format(java.util.Locale.US, "%+.2f", info.optDouble("score"));
    m.depth = info.optString("depth", "–");
    m.nodes = shortNumber(info.optLong("nodes"));
    m.speed = shortNumber(info.optLong("nps"));
    if (pv != null && pv.length() > 1) {
      m.pv = new String[Math.min(3, pv.length() - 1)];
      for (int i = 0; i < m.pv.length; i++) m.pv[i] = pv.optString(i + 1);
    }
    return m;
  }

  class MovePanel extends View {
    final CanvasHud ink = new CanvasHud();
    Hud.Move move;
    String message = "Loading";

    MovePanel() {
      super(Lens.this);
      setContentDescription(message);
    }

    boolean inside;

    void update(Hud.Move next) {
      move = next;
      message = state == null ? "Loading" : state.optString("status", "Scanning");
      int w = detailed ? (move == null ? Hud.STATUS : Hud.FULL) : Hud.MINI;
      ink.bestLabel = inside ? (state == null ? "–" : state.optString("label", "–")) : null;
      ink.bestScore = state == null ? 0 : state.optDouble("score", 0);
      int h = Hud.panelHeight(detailed && move != null, inside);
      setContentDescription(
          move == null
              ? message
              : move.current + " of " + move.count + ", " + move.san + ", " + move.score);
      WindowManager.LayoutParams p = (WindowManager.LayoutParams) getLayoutParams();
      int nw = Math.min(width, dp(w)), nh = Math.min(height, dp(h));
      if (p != null && (p.width != nw || p.height != nh)) {
        // Preserve the edge nearest the user’s chosen corner as the card folds.
        if (2 * p.x + p.width > width) p.x += p.width - nw;
        if (2 * p.y + p.height > height) p.y += p.height - nh;
        p.x = Math.max(0, Math.min(width - nw, p.x));
        p.y = Math.max(0, Math.min(height - nh, p.y));
        p.width = nw;
        p.height = nh;
        wm.updateViewLayout(this, p);
      }
      invalidate();
    }

    protected void onDraw(Canvas c) {
      c.save();
      c.scale(
          getWidth() / (float) (detailed ? (move == null ? Hud.STATUS : Hud.FULL) : Hud.MINI),
          getHeight() / (float) Hud.panelHeight(detailed && move != null, inside));
      if (move != null) ink.on(c).panel(move, detailed);
      else {
        ink.failureTitle = state == null ? "" : state.optString("reason", "");
        ink.on(c).status(message, state != null && state.optBoolean("estimated"), detailed);
      }
      c.restore();
    }
  }

  void refresh() {
    JSONArray a = lines();
    rank.update(selection(a));
    boolean[] mask = null;
    if (a != null && a.length() > 0) {
      mask = new boolean[4096];
      for (int j = 0; j < visibleCount(a); j++) {
        String move = a.optString(index + j);
        if (move.length() >= 4) Motion.maskArrow(mask, move, state.optBoolean("flip"));
      }
    }
    arrowMask = mask;
    showArrows();
    arrows.invalidate();
    bar.invalidate();
  }

  // A visible full-screen translucent window costs compositor work on every
  // frame of every app, even when it is blank. Detach its surface when empty.
  void showArrows() {
    if (arrows == null) return;
    JSONArray a = lines();
    boolean show = !Main.viewing && a != null && a.length() > 0;
    int next = show ? View.VISIBLE : View.GONE;
    if (arrows.getVisibility() != next) arrows.setVisibility(next);
  }

  void add(View v, int w, int h, int x, int y, boolean pass) {
    int flags =
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
            | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN;
    if (pass) flags |= WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
    WindowManager.LayoutParams p =
        new WindowManager.LayoutParams(w, h, 2038, flags, PixelFormat.TRANSLUCENT);
    p.gravity = Gravity.TOP | Gravity.LEFT;
    p.layoutInDisplayCutoutMode =
        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    if (Build.VERSION.SDK_INT >= 30) p.setFitInsetsTypes(0);
    if (pass)
      p.alpha =
          Build.VERSION.SDK_INT >= 31
              ? Math.min(
                  .75f,
                  getSystemService(android.hardware.input.InputManager.class)
                      .getMaximumObscuringOpacityForTouch())
              : .75f;
    else {
      String k = v == rank ? "rank" : "bar";
      boolean swap = v == bar && prefs.getInt("barAxis", 0) != (horizontal ? 1 : 0);
      p.width = Math.min(width, v == rank ? w : prefs.getInt(k + (swap ? "h" : "w"), w));
      p.height = Math.min(height, v == rank ? h : prefs.getInt(k + (swap ? "w" : "h"), h));
      if (v == bar && horizontal) p.width = Math.min(width, Math.max(dp(112), p.width));
      p.x = Math.max(0, Math.min(width - p.width, prefs.getInt(k + "x", x)));
      p.y = Math.max(0, Math.min(height - p.height, prefs.getInt(k + "y", y)));
      v.setOnTouchListener(
          new View.OnTouchListener() {
            int sx, sy, ox, oy, ow, oh;
            boolean resize, moved;

            public boolean onTouch(View view, MotionEvent e) {
              int dx = (int) e.getRawX() - sx, dy = (int) e.getRawY() - sy;
              switch (e.getActionMasked()) {
                case 0:
                  sx = (int) e.getRawX();
                  sy = (int) e.getRawY();
                  ox = p.x;
                  oy = p.y;
                  ow = p.width;
                  oh = p.height;
                  moved = false;
                  resize =
                      v == bar && (horizontal ? e.getX() > ow - dp(28) : e.getY() > oh - dp(28));
                  break;
                case 2:
                  if (!moved && Math.hypot(dx, dy) < dp(5)) break;
                  moved = true;
                  if (resize) {
                    p.width = Math.min(width - ox, Math.max(dp(horizontal ? 112 : 28), ow + dx));
                    p.height = Math.min(height - oy, Math.max(dp(horizontal ? 28 : 80), oh + dy));
                  } else {
                    p.x = Math.max(0, Math.min(width - ow, ox + dx));
                    p.y = Math.max(0, Math.min(height - oh, oy + dy));
                  }
                  wm.updateViewLayout(v, p);
                  break;
                case 1:
                  if (v == bar) {
                    if (!moved && !resize) {
                      horizontal = !horizontal;
                      p.width = Math.min(width, Math.max(dp(horizontal ? 112 : 28), oh));
                      p.height = Math.min(height, Math.max(dp(horizontal ? 28 : 80), ow));
                      p.x = Math.max(0, Math.min(width - p.width, ox + (ow - p.width) / 2));
                      p.y = Math.max(0, Math.min(height - p.height, oy + (oh - p.height) / 2));
                      wm.updateViewLayout(v, p);
                      bar.invalidate();
                      prefs.edit().putInt("horizontal", horizontal ? 1 : 0).apply();
                    }
                    prefs.edit().putInt("barAxis", horizontal ? 1 : 0).apply();
                  }
                  prefs
                      .edit()
                      .putInt(k + "x", p.x)
                      .putInt(k + "y", p.y)
                      .putInt(k + "w", p.width)
                      .putInt(k + "h", p.height)
                      .apply();
                  if (v == rank && !moved) {
                    if (e.getEventTime() - e.getDownTime() > 600) stopSelf();
                    else if (lines() != null && lines().length() > 0) {
                      if (sx - ox < dp(46)) {
                        detailed = !detailed;
                        prefs.edit().putInt("compact", detailed ? 0 : 1).apply();
                      } else index++;
                      refresh();
                    } else if (state != null && state.optString("status").equals("Check board"))
                      web.evaluateJavascript("rescan()", null);
                    else if (state != null && state.optString("status").equals("Find board")) {
                      synchronized (Lens.this) {
                        force = true;
                        wake();
                      }
                      sampler.post(sample);
                    }
                  }
                  break;
              }
              return true;
            }
          });
    }
    wm.addView(v, p);
  }

  class Arrows extends View {
    final CanvasHud ink = new CanvasHud();

    Arrows() {
      super(Lens.this);
    }

    protected void onDraw(Canvas c) {
      JSONArray a = lines();
      if (a == null || a.length() == 0) return;
      float scale = getWidth() / (float) fw, s = (float) state.optDouble("s") * scale;

      boolean flip = state.optBoolean("flip");
      for (int j = visibleCount(a) - 1; j >= 0; j--) {
        String m = a.optString(index + j);
        if (m.length() < 4) continue;
        ink.on(c)
            .moveArrow(
                m,
                (float) state.optDouble("x") * scale,
                (float) state.optDouble("y") * scale,
                s,
                flip,
                j);
      }
    }
  }

  class Bar extends View {
    final CanvasHud ink = new CanvasHud();

    Bar() {
      super(Lens.this);
      setContentDescription("Evaluation. Tap to rotate, drag end to resize");
    }

    protected void onDraw(Canvas c) {
      c.save();
      c.scale(density, density);
      ink.on(c)
          .meter(
              getWidth() / density,
              getHeight() / density,
              horizontal,
              state != null && state.optBoolean("flip"),
              state == null ? 0 : state.optDouble("score", 0),
              state == null ? "–" : state.optString("label", "–"));
      c.restore();
    }
  }

  public synchronized void onConfigurationChanged(android.content.res.Configuration c) {
    super.onConfigurationChanged(c);
    DisplayMetrics m = new DisplayMetrics();
    wm.getDefaultDisplay().getRealMetrics(m);
    if (m.widthPixels == width && m.heightPixels == height) return;
    if (display == null || dead) return;
    ready = false;
    epoch++;
    region = null;
    sampled = null;
    motion.reset();
    wake();
    width = m.widthPixels;
    height = m.heightPixels;
    fw = Math.round(width * Math.min(1f, 640f / Math.min(width, height)));
    fh = Math.round(height * fw / (float) width);
    if (held != null) {
      held.close();
      held = null;
    }
    ImageReader old = reader;
    reader = ImageReader.newInstance(fw, fh, PixelFormat.RGBA_8888, 3);
    watchReader();
    display.resize(fw, fh, m.densityDpi);
    display.setSurface(reader.getSurface());
    old.close();
    for (View v : new View[] {rank, bar})
      if (v != null && v.isAttachedToWindow()) {
        WindowManager.LayoutParams p = (WindowManager.LayoutParams) v.getLayoutParams();
        p.width = Math.min(width, p.width);
        p.height = Math.min(height, p.height);
        p.x = Math.min(width - p.width, p.x);
        p.y = Math.min(height - p.height, p.y);
        wm.updateViewLayout(v, p);
      }
    state = null;
    refresh();
    web.evaluateJavascript("window.boardResize && boardResize(" + epoch + ")", null);
  }

  public void onDestroy() {
    if (activeService == this) activeService = null;
    running = false;
    synchronized (this) {
      dead = true;
      if (crop != null) crop.recycle();
      if (held != null) held.close();
    }
    if (power != null) power.removeThermalStatusListener(listener);
    if (engine != null) engine.close();
    if (display != null) display.release();
    if (mp != null) mp.stop();
    if (frames != null) frames.quitSafely();
    if (reader != null) reader.close();
    for (View v : new View[] {rank, bar, arrows})
      if (v != null && v.isAttachedToWindow()) wm.removeViewImmediate(v);
    if (web != null) web.destroy();
    super.onDestroy();
  }
}
