package org.boardlens.app;

import java.io.*;
import java.util.*;
import java.util.function.ToIntFunction;

// Read the process cpuset instead of assuming that CPU IDs are contiguous.
final class CorePlan {
  static List<Integer> parse(String list) {
    Set<Integer> ids = new TreeSet<>();
    for (String part : list.trim().split(",")) {
      String[] ends = part.trim().split("-");
      int first = Integer.parseInt(ends[0]), last = Integer.parseInt(ends[ends.length - 1]);
      if (first < 0 || last < first || last >= 1024) throw new IllegalArgumentException();
      for (int id = first; id <= last; id++) ids.add(id);
    }
    return new ArrayList<>(ids);
  }

  static List<Integer> available() {
    try (BufferedReader r = new BufferedReader(new FileReader("/proc/self/status"))) {
      String line;
      while ((line = r.readLine()) != null)
        if (line.startsWith("Cpus_allowed_list:"))
          return parse(line.substring(line.indexOf(':') + 1));
    } catch (IOException | IllegalArgumentException ignored) {
    }
    return Collections.emptyList();
  }

  final int threads;
  final String spec;

  CorePlan(List<Integer> ids, ToIntFunction<Integer> percent) {
    StringJoiner selected = new StringJoiner(",");
    int count = 0;
    for (int id : ids) {
      int cap = percent.applyAsInt(id);
      if (cap >= 10) {
        selected.add(id + ":" + Math.min(cap, 100));
        count++;
      }
    }
    threads = Math.max(1, count);
    spec = selected.toString();
  }
}
