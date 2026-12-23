package org.boardlens.app;
import java.io.*;
import java.nio.file.Files;
import java.nio.charset.StandardCharsets;
public class LogCheck {
  public static void main(String[] args) throws Exception {
    File dir = Files.createTempDirectory("lens-logs").toFile();
    assert Diagnostics.snapshot(dir).length == 0;
    Diagnostics.append(dir,"bad\nline");
    assert Diagnostics.snapshot(dir).length == 0;
    String payload = "x".repeat(2000);
    for(int i=0;i<310;i++) Diagnostics.append(dir,"{\"i\":"+i+",\"padding\":\""+payload+"\"}");
    byte[] log=Diagnostics.snapshot(dir);
    assert log.length<=2*Diagnostics.LIMIT;
    String text=new String(log,StandardCharsets.UTF_8);
    assert text.contains("{\"i\":309,") && !text.contains("{\"i\":1,");
    assert text.indexOf("{\"i\":260,")<text.indexOf("{\"i\":309,");
    Diagnostics.clear(dir);
    assert Diagnostics.snapshot(dir).length==0;
    Files.delete(dir.toPath());
    System.out.println("Private log rotation, export snapshot and clear passed");
  }
}
