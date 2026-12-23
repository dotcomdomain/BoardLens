package org.boardlens.app;

import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.ByteBuffer;
import java.util.*;
import javax.imageio.ImageIO;

// Desktop adapter to inspect the production geometry without a running emulator.
public class DrawCheck extends Hud {
  Graphics2D g;
  ArrayDeque<AffineTransform> stack = new ArrayDeque<>();

  DrawCheck(BufferedImage b) {
    g = b.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    g.setRenderingHint(
        RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_ON);
  }

  void push(float x, float y, float scale) {
    stack.push(g.getTransform());
    g.translate(x, y);
    g.scale(scale, scale);
  }

  void pop() {
    g.setTransform(stack.pop());
  }

  void rect(float x, float y, float w, float h, float r, int color) {
    g.setColor(new Color(color, true));
    g.fill(new RoundRectangle2D.Float(x, y, w, h, 2 * r, 2 * r));
  }

  void text(
      String s, float x, float y, float size, float max, boolean center, boolean bold, int color) {
    g.setFont(new Font("SansSerif", bold ? 1 : 0, 12).deriveFont(size));
    float w = (float) g.getFontMetrics().getStringBounds(s, g).getWidth();
    if (w > max) g.setFont(g.getFont().deriveFont(size * max / w));
    g.setColor(new Color(color, true));
    FontMetrics f = g.getFontMetrics();
    g.drawString(
        s, x - (center ? f.stringWidth(s) * .5f : 0), y + (f.getAscent() - f.getDescent()) * .5f);
  }

  void line(float x, float y, float a, float b, float thick, int color) {
    g.setColor(new Color(color, true));
    g.setStroke(new BasicStroke(thick, 1, 1));
    g.draw(new Line2D.Float(x, y, a, b));
  }

  void polygon(int fill, int edge, float stroke, float... xy) {
    Path2D p = new Path2D.Float();
    p.moveTo(xy[0], xy[1]);
    for (int i = 2; i < xy.length; i += 2) p.lineTo(xy[i], xy[i + 1]);
    p.closePath();
    g.setColor(new Color(edge, true));
    g.setStroke(new BasicStroke(stroke, 1, 1));
    g.draw(p);
    g.setColor(new Color(fill, true));
    g.fill(p);
  }

  static void arrowsTest() {
    for (int size : new int[] {320, 480, 623})
      for (boolean flip : new boolean[] {true, false}) {
        BufferedImage b = new BufferedImage(size, size, BufferedImage.TYPE_INT_RGB);
        DrawCheck h = new DrawCheck(b);
        float unit = size / 8f;
        for (int i = 0; i < 64; i++)
          h.rect(
              i % 8 * unit,
              i / 8 * unit,
              unit,
              unit,
              0,
              (i / 8 + i % 8) % 2 == 0 ? 0xffe8ebd2 : 0xff829c70);
        Motion motion = new Motion();
        ByteBuffer bytes = ByteBuffer.allocate(size * size * 4);
        samples(b, bytes);
        motion.seed(bytes, 4 * size, 0, 0, size, size);
        boolean[] mask = new boolean[4096];
        int i = 0;
        for (String m : new String[] {"b7b3", "d2h6", "e1g1"}) {
          Motion.maskArrow(mask, m, flip);
          float[] pts = new float[4];
          for (int j = 0; j < 4; j++) {
            int v = j % 2 == 0 ? m.charAt(j) - 'a' : '8' - m.charAt(j);
            pts[j] = ((flip ? 7 - v : v) + .5f) * unit;
          }
          h.arrow(pts[0], pts[1], pts[2], pts[3], unit, i++);
        }
        samples(b, bytes);
        motion.update(bytes, 4 * size, 0, 0, size, size, 300, mask);
        assert !motion.pending() : "New arrow leaked into motion samples";
      }
  }

  static void samples(BufferedImage b, ByteBuffer bytes) {
    int size = b.getWidth();
    for (int i = 0; i < 4096; i++) {
      int x = (2 * (i % 64) + 1) * size / 128, y = (2 * (i / 64) + 1) * size / 128;
      bytes.putInt((y * size + x) * 4, b.getRGB(x, y) << 8);
    }
  }

  public static void main(String[] args) throws Exception {
    arrowsTest();
    BufferedImage img = new BufferedImage(928, 912, BufferedImage.TYPE_INT_RGB);
    DrawCheck h = new DrawCheck(img);
    h.g.scale(2, 2);
    h.rect(0, 0, 464, 456, 0, 0xff0e1018);
    h.text("BoardLens", 16, 25, 18, 200, false, true, WHITE);
    h.text("OVERLAY   /   1.6", 382, 25, 10, 130, true, true, MINT);
    h.push(16, 50, 1);
    h.preview(true, true, true, 3, 5, 14, 0, false);
    h.pop();
    h.push(16, 254, 1);
    h.preview(false, true, false, 1, 5, 14, 1, false);
    h.pop();
    ImageIO.write(img, "png", new File("out/preview.png"));
    assert Hud.panelHeight(true, true) == 128 && Hud.panelHeight(false, true) == 70;
    assert Hud.panelHeight(true, false) == 108 && Hud.panelHeight(false, false) == 50;
    h.bestLabel = null;
    BufferedImage detail = new BufferedImage(1050, 960, BufferedImage.TYPE_INT_RGB);
    h = new DrawCheck(detail);
    h.g.scale(2, 2);
    h.rect(0, 0, 525, 480, 0, 0xff343d50);
    for (int i = 0; i < 6; i++) {
      h.push(12 + i % 2 * 255, 10 + i / 2 * 120, 1);
      Move m = new Move();
      m.san = new String[] {"e8=Q+", "Kxe7", "Bxc3", "Rxb7", "Qxh7#", "Nbd2"}[i];
      m.uci = "e7e8";
      m.current = 1 + i % 5;
      m.count = 5;
      m.score = i == 4 ? "#1" : "−12.43";
      m.depth = "24";
      m.nodes = "250.3k";
      m.speed = "135.6k";
      m.estimated = true;
      m.pv = i == 4 ? new String[0] : new String[] {"Qxe4+", "O-O-O", "Nxd3"};
      h.panel(m, true);
      h.pop();
    }
    h.push(12, 370, 1);
    h.status("Check board", false, true);
    h.pop();
    h.push(265, 370, 1);
    h.status("Waiting", true, true);
    h.pop();
    ImageIO.write(detail, "png", new File("out/states.png"));
    System.out.println("HUD fixtures and motion masks passed");
  }
}
