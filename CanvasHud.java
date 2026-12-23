package org.boardlens.app;

import android.graphics.*;

final class CanvasHud extends Hud {
  private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private final Path path = new Path();
  private final Typeface medium = Typeface.create("sans-serif-medium", Typeface.NORMAL);
  private Canvas canvas;

  CanvasHud on(Canvas c) {
    canvas = c;
    return this;
  }

  void rect(float x, float y, float w, float h, float r, int color) {
    paint.setColor(color);
    paint.setStyle(Paint.Style.FILL);
    canvas.drawRoundRect(x, y, x + w, y + h, r, r, paint);
  }

  void line(float x, float y, float a, float b, float thick, int color) {
    paint.setColor(color);
    paint.setStrokeWidth(thick);
    paint.setStrokeCap(Paint.Cap.ROUND);
    paint.setStyle(Paint.Style.STROKE);
    canvas.drawLine(x, y, a, b, paint);
  }

  void text(
      String s, float x, float y, float size, float max, boolean center, boolean bold, int color) {
    paint.setTypeface(bold ? Typeface.DEFAULT_BOLD : medium);
    paint.setTextSize(size);
    paint.setTextAlign(center ? Paint.Align.CENTER : Paint.Align.LEFT);
    paint.setColor(color);
    paint.setStyle(Paint.Style.FILL);
    float width = paint.measureText(s);
    if (width > max) paint.setTextSize(size * max / width);
    canvas.drawText(s, x, y - (paint.ascent() + paint.descent()) * .5f, paint);
  }

  void polygon(int fill, int edge, float stroke, float... xy) {
    path.rewind();
    path.moveTo(xy[0], xy[1]);
    for (int i = 2; i < xy.length; i += 2) path.lineTo(xy[i], xy[i + 1]);
    path.close();
    paint.setStrokeJoin(Paint.Join.ROUND);
    paint.setStrokeWidth(stroke);
    paint.setColor(edge);
    paint.setStyle(Paint.Style.FILL_AND_STROKE);
    canvas.drawPath(path, paint);
    paint.setStyle(Paint.Style.FILL);
    paint.setColor(fill);
    canvas.drawPath(path, paint);
  }

  void push(float x, float y, float scale) {
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(scale, scale);
  }

  void pop() {
    canvas.restore();
  }
}
