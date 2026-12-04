package ph.keytwo.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Cloud-folder sync (src/lib/cloudSync.ts): the person picks or creates one sync file with Android's
 * file picker, in Google Drive, OneDrive, Dropbox or any other storage app. KeyTwo keeps permission to
 * that one file and reads and writes it. The file's content is already encrypted by the web app.
 */
@CapacitorPlugin(name = "CloudFile")
public class CloudFilePlugin extends Plugin {

    private static final int MAX_BYTES = 40 * 1024 * 1024;

    /** pick({ create: boolean }) → { uri, name } */
    @PluginMethod
    public void pick(PluginCall call) {
        boolean create = Boolean.TRUE.equals(call.getBoolean("create", false));
        Intent intent = new Intent(create ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(create ? "application/octet-stream" : "*/*");
        if (create) intent.putExtra(Intent.EXTRA_TITLE, "KeyTwo-sync.keytwo");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri uri = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (SecurityException e) {
            // Some storage apps don't offer lasting access; the file still works until the app restarts.
        }
        JSObject ret = new JSObject();
        ret.put("uri", uri.toString());
        ret.put("name", uri.getLastPathSegment());
        call.resolve(ret);
    }

    /** read({ uri }) → { text } */
    @PluginMethod
    public void read(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null) {
            call.reject("No file");
            return;
        }
        try (InputStream in = getContext().getContentResolver().openInputStream(Uri.parse(uri))) {
            if (in == null) throw new Exception("Can't open the sync file");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[64 * 1024];
            int n;
            int total = 0;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > MAX_BYTES) throw new Exception("The sync file is too large");
                out.write(buf, 0, n);
            }
            JSObject ret = new JSObject();
            ret.put("text", new String(out.toByteArray(), StandardCharsets.UTF_8));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Can't read the sync file");
        }
    }

    /** write({ uri, text }) */
    @PluginMethod
    public void write(PluginCall call) {
        String uri = call.getString("uri");
        String text = call.getString("text", "");
        if (uri == null) {
            call.reject("No file");
            return;
        }
        // "wt" truncates first, so a shorter file never keeps old bytes at the end.
        try (OutputStream out = getContext().getContentResolver().openOutputStream(Uri.parse(uri), "wt")) {
            if (out == null) throw new Exception("Can't write the sync file");
            out.write(text.getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Can't write the sync file");
        }
    }
}
