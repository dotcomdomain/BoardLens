package org.boardlens.app;

import java.io.*;
import java.nio.ByteBuffer;

public class Harness {
  public static void main(String[] args) throws Exception {
    Motion motion = new Motion();
    ByteBuffer buf = ByteBuffer.allocate(100 * 100 * 4);
    motion.update(buf, 400, 20, 20, 64, 64, 0);
    assert motion.delay(0, 0, false, 0) == 110;
    assert motion.delay(110, 110, false, 0) == 90;
    assert motion.delay(110, 110, true, 0) == 230;
    // A stationary screen during discovery backoff used to poll with zero delay
    // for the remaining 1.8 seconds. No poll should spin or miss the deadline.
    long poll = 0;
    while (poll < 2000) {
      long delay = motion.delay(poll, poll, false, 2000);
      assert delay == Math.min(110, 2000 - poll);
      if (delay <= 0) throw new AssertionError("busy loop");
      poll += delay;
    }
    assert poll == 2000;
    assert motion.delay(110, 110, false, 125) == 90;
    assert motion.delay(110, 110, true, 2000) == 230;
    assert !motion.settled(199);
    assert motion.settled(200);
    assert !motion.settled(600);
    assert motion.delay(600, 200, false, 0) == 0;
    assert motion.delay(600, 570, false, 0) == 80;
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
    boolean batches = args.length > 0 && args[0].equals("--batches");
    try (Engine engine =
        new Engine(
            "out/lib/host", line -> System.out.println(batches ? line.replace('\n', '|') : line))) {
      BufferedReader in = new BufferedReader(new InputStreamReader(System.in));
      String line;
      while ((line = in.readLine()) != null) engine.send(line);
    }
  }
}
