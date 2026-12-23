package org.boardlens.app;

import java.nio.ByteBuffer;
import java.nio.file.*;

public class Flicker {
  static ByteBuffer image(int f, String name) throws Exception {
    return ByteBuffer.wrap(Files.readAllBytes(Paths.get("/tmp/boardlens-" + f + name)));
  }

  public static void main(String[] args) throws Exception {
    for (int f = 0; f <= 1; f++) {
      Motion motion = new Motion();
      int stride = 623 * 4;
      motion.seed(image(f, "base"), stride, 0, 0, 623, 623);
      motion.update(image(f, "rook"), stride, 0, 0, 623, 623, 1);
      assert motion.pending() : "unfiltered arrow did not trigger the original problem";
      motion.seed(image(f, "base"), stride, 0, 0, 623, 623);
      long now = 500;
      for (String name : new String[] {"rook", "queen", "three", "rook", "moved"}) {
        boolean[] mask = new boolean[4096];
        Motion.maskArrow(mask, name.equals("queen") ? "d2h6" : "b7b3", f == 1);
        if (name.equals("three")) {
          Motion.maskArrow(mask, "d2h6", f == 1);
          Motion.maskArrow(mask, "e1g1", f == 1);
        }
        motion.update(image(f, name), stride, 0, 0, 623, 623, now, mask);
        assert motion.settled(now + 210) == name.equals("moved") : name;
        now += 500;
      }
    }
    System.out.println("Arrow changes ignored and rook move detected in both orientations");
  }
}
