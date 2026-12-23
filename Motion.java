package org.boardlens.app;

import java.nio.ByteBuffer;

// Work on a fixed number of luma samples, even on high resolution displays.
final class Motion {
  private final int[] baseline = new int[4096], current = new int[4096];
  // A baseline may still contain the old arrows when the selected rank changes.
  private boolean[] baselineMask;
  private boolean initialized, pending;

  // Coordinates are in squares relative to the top-left of the board. Include
  // the stroke and a small margin for projection resampling and rounding.
  static void maskArrow(boolean[] mask, String move, boolean flip) {
    double x = move.charAt(0) - 'a' + .5, y = '8' - move.charAt(1) + .5;
    double dx = move.charAt(2) - move.charAt(0), dy = move.charAt(1) - move.charAt(3);
    double length = Math.hypot(dx, dy);
    if (length == 0) return;
    for (int i = 0; i < 4096; i++) {
      double u = (i % 64 + .5) / 8 - x, v = (i / 64 + .5) / 8 - y;
      double along = (u * dx + v * dy) / length;
      double across = Math.abs(u * dy - v * dx) / length;
      if (along >= .08
          && along <= length + .09
          && (across <= .15 || (along >= length - .43 && across <= .28)))
        mask[flip ? 4095 - i : i] = true;
    }
  }

  void seed(ByteBuffer buf, int stride, int x, int y, int w, int h) {
    reset();
    update(buf, stride, x, y, w, h, 0, null);
    pending = false;
  }

  private static final long SETTLE_MS = 200;
  private long changed;

  // Charge the normal sampling interval from the last poll, not the next
  // image notification. An idle board can therefore wake immediately.
  long delay(long now, long lastPoll, boolean hot, long scanAfter) {
    if (hot) return 230;
    long next = lastPoll + 110;
    // Poll for new motion at the normal cadence. Only shorten a poll when
    // both the stability window and the discovery cooldown will be over.
    if (pending) next = Math.min(next, Math.max(changed + SETTLE_MS, scanAfter));
    return Math.max(0, next - now);
  }

  void reset() {
    baselineMask = null;
    initialized = false;
    pending = false;
  }

  void update(ByteBuffer buf, int stride, int x, int y, int w, int h, long now) {
    update(buf, stride, x, y, w, h, now, null);
  }

  void update(ByteBuffer buf, int stride, int x, int y, int w, int h, long now, boolean[] mask) {
    int changes = 0;
    for (int row = 0; row < 64; row++) {
      int start = (y + (2 * row + 1) * h / 128) * stride + x * 4;
      for (int col = 0; col < 64; col++) {
        int offset = start + 4 * ((2 * col + 1) * w / 128);
        int gray =
            ((buf.get(offset) & 255) * 3
                    + (buf.get(offset + 1) & 255) * 6
                    + (buf.get(offset + 2) & 255))
                / 10;
        int i = row * 64 + col;
        current[i] = gray;
        if ((mask == null || !mask[i])
            && (baselineMask == null || !baselineMask[i])
            && Math.abs(baseline[i] - gray) > 15) changes++;
      }
    }
    if (!initialized || changes >= 7) {
      System.arraycopy(current, 0, baseline, 0, current.length);
      baselineMask = mask;
      changed = now;
      pending = true;
      initialized = true;
    }
  }

  boolean pending() {
    return pending;
  }

  boolean settled(long now) {
    if (!pending || now - changed < SETTLE_MS) return false;
    pending = false;
    return true;
  }
}
