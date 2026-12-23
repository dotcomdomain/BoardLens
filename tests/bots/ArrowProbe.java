package org.boardlens.app;

import java.awt.image.BufferedImage;
import java.io.*;
import javax.imageio.ImageIO;

// Render through the same coordinate transform and paths as Android.
public class ArrowProbe {
  public static void main(String[] args) throws Exception {
    BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
    String row;
    while ((row = reader.readLine()) != null) {
      String[] fields = row.split(" ");
      BufferedImage image =
          new BufferedImage(
              Integer.parseInt(fields[0]),
              Integer.parseInt(fields[1]),
              BufferedImage.TYPE_INT_ARGB);
      new DrawCheck(image)
          .moveArrow(
              fields[2],
              Float.parseFloat(fields[3]),
              Float.parseFloat(fields[4]),
              Float.parseFloat(fields[5]),
              Boolean.parseBoolean(fields[6]),
              0);
      ByteArrayOutputStream bytes = new ByteArrayOutputStream();
      ImageIO.write(image, "png", bytes);
      System.out.println(java.util.Base64.getEncoder().encodeToString(bytes.toByteArray()));
    }
  }
}
