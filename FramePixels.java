package org.boardlens.app;

import java.nio.ByteBuffer;

// Owned by the capture thread. The caller copies the result into its bitmap
// before closing the Image or requesting another crop.
final class FramePixels {
  private ByteBuffer scratch;

  ByteBuffer crop(ByteBuffer image, int stride, int x, int y, int width, int height) {
    int rowBytes = width * 4, size = rowBytes * height;
    int offset = y * stride + x * 4;
    ByteBuffer src = image.duplicate();
    if (stride == rowBytes && x == 0) {
      src.limit(offset + size);
      src.position(offset);
      return src.slice();
    }
    if (scratch == null || scratch.capacity() != size) scratch = ByteBuffer.allocate(size);
    scratch.clear();
    for (int row = 0; row < height; row++, offset += stride) {
      src.limit(offset + rowBytes);
      src.position(offset);
      scratch.put(src);
    }
    scratch.flip();
    return scratch;
  }
}
