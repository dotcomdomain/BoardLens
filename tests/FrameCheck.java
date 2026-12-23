package org.boardlens.app;

import java.nio.ByteBuffer;

public class FrameCheck {
  public static void main(String[] args) {
    FramePixels pixels = new FramePixels();
    for (int stride : new int[] {32, 48}) {
      ByteBuffer image = ByteBuffer.allocateDirect(stride * 5 + 32);
      for (int start : new int[] {0, 1, 2, 0}) {
        for (int i = 0; i < image.capacity(); i++) image.put(i, (byte) (i + start));
        int w = 8 - start;
        ByteBuffer region = pixels.crop(image.asReadOnlyBuffer(), stride, start, 1, w, 5);
        assert region.remaining() == w * 20;
        for (int row = 1; row <= 5; row++)
          for (int i = start * 4; i < 32; i++) assert region.get() == image.get(row * stride + i);
        assert image.position() == 0 && image.limit() == image.capacity();
      }
    }
    System.out.println("Packed, padded and overlapping frame crops passed");
  }
}
