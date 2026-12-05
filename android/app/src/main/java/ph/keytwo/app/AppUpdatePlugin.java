package ph.keytwo.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * Updates the Android app from GitHub Releases without the browser.
 *
 * download({ url, shaUrl, version }) fetches KeyTwo.apk into the app's cache, sending "progress"
 * events, and checks it against the SHA-256 the release workflow publishes next to it. A file that
 * doesn't match is deleted. install({ path }) hands the verified APK to Android's package
 * installer; the first time, Android asks the user to allow KeyTwo to install apps, so it returns
 * { needsPermission: true } after opening that screen. Android itself refuses an APK that isn't
 * signed with the same key as the installed app, so a tampered file can't replace KeyTwo.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final int TIMEOUT_MS = 30_000;

    private HttpURLConnection open(String url) throws Exception {
        if (!url.startsWith("https://")) throw new Exception("Updates are only downloaded over https");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(TIMEOUT_MS);
        c.setReadTimeout(TIMEOUT_MS);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "KeyTwo-android");
        int code = c.getResponseCode();
        if (code < 200 || code >= 300) throw new Exception("Download failed (" + code + ")");
        return c;
    }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format(Locale.ROOT, "%02x", x));
        return s.toString();
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String shaUrl = call.getString("shaUrl");
        String version = call.getString("version", "new").replaceAll("[^0-9A-Za-z.-]", "");
        if (url == null || shaUrl == null) {
            call.reject("Missing download address");
            return;
        }
        new Thread(() -> {
            File file = null;
            try {
                String expected;
                HttpURLConnection s = open(shaUrl);
                try (InputStream in = s.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buf = new byte[1024];
                    int n;
                    while ((n = in.read(buf)) > 0 && out.size() < 4096) out.write(buf, 0, n);
                    expected = out.toString("UTF-8").trim().split("\\s+")[0].toLowerCase(Locale.ROOT);
                } finally {
                    s.disconnect();
                }
                if (!expected.matches("[0-9a-f]{64}")) throw new Exception("The update's checksum is missing.");

                File dir = new File(getContext().getCacheDir(), "updates");
                if (dir.exists()) {
                    File[] old = dir.listFiles();
                    if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                        f.delete();
                } else if (!dir.mkdirs()) throw new Exception("Can't make the download folder");
                file = new File(dir, "KeyTwo-" + version + ".apk");

                HttpURLConnection c = open(url);
                long total = c.getContentLengthLong();
                MessageDigest sha = MessageDigest.getInstance("SHA-256");
                long got = 0;
                long lastSent = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        sha.update(buf, 0, n);
                        got += n;
                        long now = System.currentTimeMillis();
                        if (total > 0 && now - lastSent > 250) {
                            lastSent = now;
                            JSObject p = new JSObject();
                            p.put("progress", (double) got / total);
                            notifyListeners("progress", p);
                        }
                    }
                } finally {
                    c.disconnect();
                }
                if (!hex(sha.digest()).equals(expected)) {
                    //noinspection ResultOfMethodCallIgnored
                    file.delete();
                    throw new Exception("The downloaded update didn't match its checksum, so it wasn't installed.");
                }
                JSObject res = new JSObject();
                res.put("path", file.getAbsolutePath());
                call.resolve(res);
            } catch (Exception e) {
                if (file != null) //noinspection ResultOfMethodCallIgnored
                    file.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : "Download failed");
            }
        }).start();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        File updates = new File(getContext().getCacheDir(), "updates");
        File file = path == null ? null : new File(path);
        try {
            if (file == null || !file.exists() || !file.getCanonicalPath().startsWith(updates.getCanonicalPath() + File.separator)) {
                call.reject("The downloaded update is gone. Download it again.");
                return;
            }
        } catch (Exception e) {
            call.reject("The downloaded update is gone. Download it again.");
            return;
        }
        JSObject res = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent allow = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            allow.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(allow);
            res.put("needsPermission", true);
            call.resolve(res);
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        res.put("needsPermission", false);
        call.resolve(res);
    }
}
