package org.boardlens.app;

// Geometry in density-independent pixels. Android and the screenshot tests use this same layout.
abstract class Hud {
  static final int MINT = 0xff7bf5cb,
      WHITE = 0xfff6f8ff,
      GRAY = 0xffb4bed2,
      SOFT = 0xff8c9bb5,
      INK = 0xff101521,
      EDGE = 0xff414c63,
      BASE = 0xfc161c29,
      LAYER = 0xff242e40,
      PEACH = 0xffffc773;
  static final int[] COLORS = {0xff25ffb5, 0xffffbf39, 0xffb38aff};
  static final int FULL = 236, MINI = 150, STATUS = 196;

  static class Move {
    String san, uci, score, depth, nodes, speed;
    String[] pv = {};
    int current, count;
    boolean estimated, black;
  }

  abstract void rect(float x, float y, float w, float h, float radius, int color);

  abstract void text(
      String s, float x, float y, float size, float max, boolean center, boolean bold, int color);

  abstract void line(float x, float y, float a, float b, float thick, int color);

  abstract void polygon(int fill, int edge, float stroke, float... xy);

  void dot(float x, float y, float radius, int color) {
    rect(x - radius, y - radius, 2 * radius, 2 * radius, radius, color);
  }

  void shell(float w, float h, float r) {
    rect(0, 0, w, h, r, EDGE);
    rect(1, 1, w - 2, h - 2, r - 1, BASE);
  }

  void piece(char p, float x, float y, float size, int fill, int accent) {
    // All silhouettes share a 24-unit baseline.
    float[] xy;
    switch (p) {
      case 'N':
        xy =
            new float[] {
              4, 19, 6, 16, 13, 11, 6, 13, 3, 10, 10, 4, 10, 1, 16, 4, 19, 8, 20, 13, 20, 19
            };
        break;
      case 'B':
        xy = new float[] {4, 19, 9, 15, 6, 11, 7, 7, 12, 2, 17, 7, 18, 11, 15, 15, 20, 19};
        break;
      case 'R':
        xy =
            new float[] {
              5, 19, 7, 15, 7, 10, 4, 8, 4, 3, 8, 3, 8, 6, 10, 6, 10, 3, 14, 3, 14, 6, 16, 6, 16, 3,
              20, 3, 20, 8, 17, 10, 17, 15, 19, 19
            };
        break;
      case 'Q':
        xy = new float[] {5, 19, 4, 13, 2, 6, 8, 12, 12, 4, 16, 12, 22, 6, 20, 13, 19, 19};
        break;
      case 'K':
        xy =
            new float[] {
              5, 19, 6, 16, 3, 10, 4, 7, 7, 6, 12, 9, 17, 6, 20, 7, 21, 10, 18, 16, 19, 19
            };
        break;
      default:
        xy = new float[] {5, 19, 9, 14, 9, 9, 15, 9, 15, 14, 19, 19};
    }
    float u = size / 24;
    for (int i = 0; i < xy.length; i++) xy[i] = (i % 2 == 0 ? x : y) + xy[i] * u;
    polygon(fill, fill, .65f * u, xy);
    rect(x + 3 * u, y + 20.5f * u, 18 * u, 2.2f * u, u, fill);
    switch (p) {
      case 'N':
        dot(x + 10 * u, y + 7.5f * u, 1.2f * u, accent);
        break;
      case 'B':
        line(x + 15 * u, y + 6 * u, x + 11 * u, y + 11 * u, 1.7f * u, accent);
        break;
      case 'K':
        line(x + 12 * u, y + u, x + 12 * u, y + 9 * u, 2 * u, fill);
        line(x + 9 * u, y + 3.5f * u, x + 15 * u, y + 3.5f * u, 2 * u, fill);
        break;
      case 'Q':
        for (int i = 0; i < 3; i++)
          dot(x + (2 + i * 10) * u, y + (i == 1 ? 3 : 5) * u, 1.7f * u, fill);
        break;
      case 'R':
        line(x + 7 * u, y + 10 * u, x + 17 * u, y + 10 * u, 1.2f * u, accent);
        break;
      default:
        dot(x + 12 * u, y + 7 * u, 5 * u, fill);
    }
  }

  String bestLabel;
  double bestScore;

  static int panelHeight(boolean expanded, boolean inside) {
    return (expanded ? 108 : 50) + (inside ? 20 : 0);
  }

  static float whiteShare(double score) {
    return (float) (1 / (1 + Math.exp(-score * .55)));
  }

  void frame(float w, boolean expanded) {
    shell(w, panelHeight(expanded, bestLabel != null), expanded ? 18 : 16);
    if (bestLabel == null) return;
    float y = expanded ? 112 : 54;
    text(bestLabel, 28, y, 11, 37, true, true, MINT);
    float left = 51, length = w - left - 13;
    boolean known = !"–".equals(bestLabel);
    float extent = known ? length * whiteShare(bestScore) : 0;
    rect(left, y - 4, length, 8, 4, 0xff48566e);
    if (!known) return;
    rect(left, y - 4, extent, 8, Math.min(extent / 2, 4), WHITE);
    float middle = left + length / 2;
    line(middle, y - 3, middle, y + 3, 1, SOFT);
    rect(left + extent - 2.5f, y - 7, 5, 14, 2.5f, INK);
    rect(left + extent - 1.25f, y - 6, 2.5f, 12, 1.25f, MINT);
  }

  void panel(Move m, boolean full) {
    int w = full ? FULL : MINI;
    frame(w, full);
    float tile = full ? 36 : 32, x = full ? 11 : 9;
    rect(x, 10 - (full ? 0 : 1), tile, tile, 11, MINT);
    char pc = m.san.startsWith("O") ? 'K' : m.san.charAt(0);
    piece(pc, x + 5, full ? 15 : 14, tile - 10, INK, MINT);
    float badgeX = x + tile - 2, badgeY = full ? 43 : 38;
    dot(badgeX, badgeY, 6, BASE);
    dot(badgeX, badgeY, 4.5f, WHITE);
    if (m.black) dot(badgeX, badgeY, 3.5f, INK);
    float left = full ? 56 : 49;
    text(m.san, left, full ? 20 : 18, full ? 21 : 17, full ? 64 : 52, false, true, WHITE);
    String coords = m.uci.substring(0, 2) + " → " + m.uci.substring(2, 4);
    text(coords, left, full ? 39 : 35, 11, 58, false, false, GRAY);
    if (full) {
      rect(123, 10, 52, 21, 8, 0xff183b37);
      text(m.score, 149, 20.5f, 13, 46, true, true, MINT);
    }
    text(
        (m.estimated ? "≈" : "") + m.current + "/" + m.count,
        w - 35,
        full ? 20 : 19,
        12,
        34,
        true,
        true,
        WHITE);
    int count = Math.max(1, m.count);
    float start = full ? 124 : 105,
        end = w - 25,
        gap = 3,
        seg = (end - start - (count - 1) * gap) / count;
    for (int i = 0; i < count; i++)
      rect(
          start + i * (seg + gap),
          full ? 38 : 33,
          seg,
          3,
          1.5f,
          i + 1 == m.current ? MINT : 0xff48546b);
    if (count > 1) {
      line(w - 16, full ? 21 : 20, w - 11, full ? 26 : 25, 2, MINT);
      line(w - 11, full ? 26 : 25, w - 16, full ? 31 : 30, 2, MINT);
    }
    if (!full) return;
    rect(10, 54, w - 20, 25, 8, LAYER);
    int n = Math.min(3, m.pv.length);
    if (n == 0) text("End of line", 118, 66.5f, 11, 180, true, false, GRAY);
    for (int i = 0; i < n; i++) {
      float span = 216f / n, cx = 10 + (i + .5f) * span;
      boolean light = (i % 2 == 0) == m.black;
      dot(cx - 23, 66.5f, 3.7f, GRAY);
      dot(cx - 23, 66.5f, 2.8f, light ? WHITE : INK);
      text(m.pv[i], cx + 6, 66.5f, 12, span - 26, true, true, WHITE);
      if (i > 0) rect(cx - span / 2, 61, 1, 11, .5f, EDGE);
    }
    // Depth, visited nodes, search speed.
    for (int i = 0; i < 3; i++) rect(15, 89 + i * 3, 11 - i * 2, 1.5f, .75f, SOFT);
    text("D" + m.depth, 31, 93, 11, 35, false, true, GRAY);
    line(80, 90, 86, 96, 1, SOFT);
    line(86, 96, 90, 89, 1, SOFT);
    dot(80, 90, 2, SOFT);
    dot(86, 96, 2, SOFT);
    dot(90, 89, 2, SOFT);
    text(m.nodes, 97, 93, 11, 48, false, true, GRAY);
    polygon(SOFT, SOFT, .5f, 160, 87, 154, 94, 158, 94, 157, 99, 164, 91, 160, 91);
    text(m.speed + "/s", 169, 93, 11, 56, false, true, GRAY);
  }

  String failureTitle = "";

  void status(String state, boolean estimated, boolean full) {
    float w = full ? STATUS : MINI;
    frame(w, false);
    String title = state, sub = "Stockfish 19 Lite";
    int color = MINT;
    switch (state) {
      case "Loading":
        title = "Starting";
        break;
      case "Find board":
      case "Scanning":
        title = "Looking for a board";
        sub = "Open a 2D chessboard";
        break;
      case "Thinking":
        title = "Analyzing";
        sub = "Comparing moves";
        break;
      case "Waiting":
        title = "Opponent’s turn";
        sub = "Watching for a move";
        break;
      case "Check board":
        color = PEACH;
        title = failureTitle.isEmpty() ? "Check board" : failureTitle;
        sub = "Tap to scan again";
        break;
      case "Cooling":
        color = PEACH;
        title = "Cooling down";
        sub = "Resumes automatically";
        break;
      case "Checkmate":
      case "Draw":
        sub = "Game over";
        break;
      default:
        color = PEACH;
        sub = "Check settings";
    }
    rect(9, 9, 32, 32, 11, color == MINT ? 0xff193a38 : 0xff433229);
    if (state.equals("Find board") || state.equals("Check board")) {
      for (int u : new int[] {-1, 1})
        for (int v : new int[] {-1, 1}) {
          line(25 + u * 4, 25 + v * 8, 25 + u * 8, 25 + v * 8, 1.8f, color);
          line(25 + u * 8, 25 + v * 4, 25 + u * 8, 25 + v * 8, 1.8f, color);
        }
      dot(25, 25, 2, color);
    } else if (state.equals("Waiting")) {
      dot(25, 25, 9, color);
      dot(25, 25, 7, 0xff193a38);
      line(25, 21, 25, 25, 1.6f, color);
      line(25, 25, 29, 27, 1.6f, color);
    } else piece("Checkmate".equals(state) ? 'K' : 'N', 15, 15, 20, color, INK);
    text((estimated ? "≈ " : "") + title, 50, full ? 17 : 25, 14, w - 58, false, true, WHITE);
    if (full) text(sub, 50, 34, 11, w - 58, false, false, GRAY);
  }

  void meter(float w, float h, boolean horizontal, boolean flip, double score, String label) {
    float r = Math.min(16, Math.min(w, h) / 2);
    shell(w, h, r);
    float fraction = whiteShare(score);
    float thick = horizontal ? h : w;
    float length = horizontal ? w : h;
    float gap = Math.max(5, Math.min(10, thick * .21f)),
        start = horizontal ? 49 : 29,
        end = length - 24;
    float breadth = thick - 2 * gap;
    float split = (horizontal || flip ? fraction : 1 - fraction) * (end - start) + start;
    int dark = 0xff404c62;
    text(
        label,
        horizontal ? 25 : w / 2,
        horizontal ? h / 2 : 16,
        13,
        horizontal ? 41 : w - 6,
        true,
        true,
        MINT);
    if (horizontal) {
      rect(start, gap, end - start, breadth, breadth / 2, dark);
      rect(start, gap, split - start, breadth, Math.min(breadth, split - start) / 2, WHITE);
    } else {
      rect(gap, start, breadth, end - start, breadth / 2, dark);
      float extent = flip ? split - start : end - split;
      rect(gap, flip ? start : split, breadth, extent, Math.min(breadth, extent) / 2, WHITE);
    }
    for (int i = 1; i <= 3; i++) {
      float pos = start + (end - start) * i / 4, mark = i == 2 ? .34f : .2f;
      int c = ((horizontal || flip) ? pos < split : pos > split) ? 0xff8d98ab : 0xffa0afc6;
      if (horizontal) line(pos, gap + 1, pos, gap + mark * breadth, 1.3f, c);
      else line(gap + 1, pos, gap + mark * breadth, pos, 1.3f, c);
    }
    if (!"–".equals(label)) {
      if (horizontal) {
        rect(split - 2.5f, gap - 2, 5, breadth + 4, 2.5f, INK);
        rect(split - 1.3f, gap - 1, 2.6f, breadth + 2, 1.3f, MINT);
      } else {
        rect(gap - 2, split - 2.5f, breadth + 4, 5, 2.5f, INK);
        rect(gap - 1, split - 1.3f, breadth + 2, 2.6f, 1.3f, MINT);
      }
    }
    for (int i = -1; i <= 1; i++)
      for (int j = 0; j < 2; j++) {
        float a = length - 14 + j * 4, b = thick / 2 + i * 4;
        dot(horizontal ? a : b, horizontal ? b : a, 1.12f, SOFT);
      }
  }

  void moveArrow(String move, float x, float y, float s, boolean flip, int rank) {
    float[] pt = new float[4];
    for (int i = 0; i < 4; i++) {
      int q = i % 2 == 0 ? move.charAt(i) - 97 : 56 - move.charAt(i);
      pt[i] = (i % 2 == 0 ? x : y) + ((flip ? 7 - q : q) + .5f) * s;
    }
    arrow(pt[0], pt[1], pt[2], pt[3], s, rank);
  }

  void arrow(float x, float y, float tx, float ty, float size, int rank) {
    float dx = tx - x, dy = ty - y, len = (float) Math.hypot(dx, dy);
    if (len < .5f * size) return;
    float u = dx / len, v = dy / len;
    int color = COLORS[rank], edge = 0xff11232e;
    float weight = rank == 0 ? .112f : .085f, tail = .29f * size, base = len - .24f * size;
    float a = x + tail * u, b = y + tail * v;
    line(a, b, x + base * u, y + base * v, size * (weight + .062f), edge);
    line(a, b, x + base * u, y + base * v, size * weight, color);
    float[] head = {
      len - .015f * size,
      0,
      len - .352f * size,
      -.187f * size,
      len - .284f * size,
      0,
      len - .352f * size,
      .187f * size
    };
    for (int i = 0; i < head.length; i += 2) {
      float along = head[i], across = head[i + 1];
      head[i] = x + u * along - v * across;
      head[i + 1] = y + v * along + u * across;
    }
    polygon(color, edge, size * .054f, head);
    line(
        x + (base - .12f * size) * u,
        y + (base - .12f * size) * v,
        x + base * u,
        y + base * v,
        size * weight,
        color);
    dot(a, b, .105f * size, edge);
    dot(a, b, .08f * size, color);
    dot(a, b, .034f * size, edge);
  }

  abstract void push(float x, float y, float scale);

  abstract void pop();

  // Sample moves share the exact paths, typography and colors used during play.
  void preview(
      boolean full,
      boolean bar,
      boolean horizontal,
      int shown,
      int count,
      int depth,
      int index,
      boolean floating) {
    rect(0, 0, 432, 184, 0, 0xff303b51);
    for (int i = 0; i < 4; i++)
      for (int j = 0; j < 4; j++) {
        rect(264 + i * 42, 8 + j * 42, 42, 42, 0, ((i + j) & 1) == 0 ? 0xff64758e : 0xff43536b);
      }
    for (int i = 0; i < 4; i++) if (i != 1) piece('P', 270 + i * 42, 14, 30, INK, GRAY);
    piece('N', 351, 137, 36, WHITE, INK);
    float[] xx = {327, 411, 285}, yy = {71, 71, 113};
    int k = index % count;
    for (int i = Math.min(shown, count - k) - 1; i >= 0; i--) {
      int t = (k + i) % 3;
      arrow(369, 155, xx[t], yy[t], 42, i);
    }
    int n = k % 3;
    Move m = new Move();
    m.san = new String[] {"Nf3", "Nh3", "Ne2"}[n];
    m.uci = new String[] {"g1f3", "g1h3", "g1e2"}[n];
    m.score = new String[] {"+0.32", "+0.08", "−0.12"}[n];
    m.current = k + 1;
    m.count = count;
    m.depth = Integer.toString(depth);
    m.nodes = "24.6k";
    m.speed = "86k";
    m.pv = new String[][] {{"d5", "g3", "Nf6"}, {"e5", "g3", "d5"}, {"Nf6", "d4", "e6"}}[n];
    bestLabel = bar && !floating ? "+0.3" : null;
    bestScore = .32;
    bar = bar && floating;
    boolean vertical = bar && !horizontal;
    float scale = vertical && full ? .84f : 1;
    float left = vertical ? 50 : 0;
    push(
        left + (264 - left - scale * (full ? FULL : MINI)) / 2,
        ((bar && horizontal ? 140 : 184) - scale * panelHeight(full, bestLabel != null)) / 2,
        scale);
    panel(m, full);
    pop();
    if (bar) {
      push(horizontal ? 14 : 10, horizontal ? 136 : 12, 1);
      meter(horizontal ? 236 : 38, horizontal ? 36 : 160, horizontal, false, .32, "+0.3");
      pop();
    }
  }
}
