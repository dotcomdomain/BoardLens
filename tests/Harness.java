package org.boardlens.app;

import java.io.*;
import java.nio.ByteBuffer;

public class Harness {
  public static void main(String[] args) throws Exception {
    Motion motion = new Motion();
    ByteBuffer buf = ByteBuffer.allocate(100 * 100 * 4);
    motion.update(buf, 400, 20, 20, 64, 64, 0);
    assert !motion.settled(199);
    assert motion.settled(200);
    assert !motion.settled(600);
    for (int i = 0; i < 4000; i++) buf.put(i, (byte) 255);
    motion.update(buf, 400, 20, 20, 64, 64, 700);
    assert !motion.settled(1000);
    for (int frame = 1; frame <= 5; frame++) {
      for (int i = 0; i < 32; i++) buf.put(400 * 40 + 100 + i, (byte) (35 * frame));
      motion.update(buf, 400, 20, 20, 64, 64, 1000 + frame * 110);
      assert !motion.settled(1000 + frame * 110);
    }
    assert !motion.settled(1749);
    assert motion.settled(1750);
    assert !motion.settled(2000);
    try (Engine engine = new Engine("out/lib/host", System.out::println)) {
      BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
      String line;
      while ((line = in.readLine()) != null) engine.send(line);
    }
  }
}
