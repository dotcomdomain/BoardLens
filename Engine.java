package org.boardlens.app;

import java.io.*;
import java.util.function.Consumer;

// One local UCI process per projection session. Only forward the latest line per rank.
final class Engine implements AutoCloseable {
  private final java.lang.Process process;
  private final PrintWriter input;
  private volatile boolean closed;

  Engine(String dir, Consumer<String> callback) throws IOException {
    this(dir, "", callback);
  }

  Engine(String dir, String cores, Consumer<String> callback) throws IOException {
    ProcessBuilder builder = new ProcessBuilder(dir + "/libstockfish.so").redirectErrorStream(true);
    if (!cores.isEmpty()) builder.environment().put("BOARDLENS_CORES", cores);
    process = builder.start();
    input = new PrintWriter(process.getOutputStream(), true);
    new Thread(
            () -> {
              String[] lines = new String[5];
              try (BufferedReader out =
                  new BufferedReader(new InputStreamReader(process.getInputStream()))) {
                for (String line; (line = out.readLine()) != null; ) {
                  if (line.equals("affinity unavailable")) {
                    callback.accept(line);
                    continue;
                  }
                  int at = line.indexOf(" multipv ");
                  if (at >= 0 && line.contains(" pv ")) {
                    int rank = line.charAt(at + 9) - '1';
                    if (rank >= 0 && rank < 5) lines[rank] = line;
                  } else if (line.startsWith("bestmove ")) {
                    // Deliver a completed search in one UI task and WebView call.
                    StringBuilder batch = new StringBuilder();
                    for (String pv : lines) if (pv != null) batch.append(pv).append('\n');
                    java.util.Arrays.fill(lines, null);
                    callback.accept(batch.append(line).toString());
                  } else if (line.equals("uciok") || line.equals("readyok")) callback.accept(line);
                }
              } catch (IOException ignored) {
              } finally {
                if (!closed) callback.accept("failed");
              }
            },
            "UCI")
        .start();
  }

  void send(String line) {
    if (!closed
        && line.matches(
            "uci|isready|stop|position fen [a-zA-Z0-9/ -]+|go movetime [0-9]+ depth"
                + " [0-9]+|setoption name (Threads|CpuBudget|MultiPV|Hash) value [0-9]+"))
      input.println(line);
  }

  public void close() {
    closed = true;
    process.destroy();
    input.close();
  }
}
