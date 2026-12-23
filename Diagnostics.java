package org.boardlens.app;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

// Two bounded segments in the app's private no-backup directory. One process
// serves both the overlay and the activity, so snapshots share the same lock.
final class Diagnostics {
  static final int LIMIT = 192 * 1024;

  static File file(File dir, int index) {
    return new File(dir, "diagnostics-" + index + ".txt");
  }

  static synchronized void append(File dir, String event) throws IOException {
    if (event.length() > 16384 || event.indexOf('\n') >= 0 || event.indexOf('\r') >= 0) return;
    byte[] bytes =
        (System.currentTimeMillis() + " " + event + "\n").getBytes(StandardCharsets.UTF_8);
    File current = file(dir, 0);
    if (current.length() + bytes.length > LIMIT) {
      Files.deleteIfExists(file(dir, 1).toPath());
      if (!current.renameTo(file(dir, 1))) throw new IOException("Log rotation failed");
    }
    try (FileOutputStream out = new FileOutputStream(current, true)) {
      out.write(bytes);
    }
  }

  static synchronized byte[] snapshot(File dir) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (int i = 1; i >= 0; i--) {
      File f = file(dir, i);
      if (f.exists()) out.write(Files.readAllBytes(f.toPath()));
    }
    return out.toByteArray();
  }

  static synchronized void clear(File dir) throws IOException {
    for (int i = 0; i < 2; i++) Files.deleteIfExists(file(dir, i).toPath());
  }
}
