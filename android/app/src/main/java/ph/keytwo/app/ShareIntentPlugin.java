package ph.keytwo.app;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.net.Uri;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

/**
 * "Share to KeyTwo" from the Android share sheet (a bank text, an e-receipt, a receipt photo).
 * Holds the shared text or image until the web app asks for it with take() (src/lib/native.ts),
 * and tells the web app when something new is shared while it is open.
 */
@CapacitorPlugin(name = "ShareIntent")
public class ShareIntentPlugin extends Plugin {

    /** Receipt photos above this size are skipped; the shared text still comes through. */
    private static final int MAX_IMAGE_BYTES = 15 * 1024 * 1024;

    private Intent pending;

    @Override
    public void load() {
        Intent intent = getActivity().getIntent();
        if (isShare(intent)) pending = intent;
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (isShare(intent)) {
            pending = intent;
            notifyListeners("shared", new JSObject(), true);
        }
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSObject result = new JSObject();
        Intent intent = pending;
        pending = null;
        if (intent != null) {
            String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            String joined = join(subject, text);
            if (joined != null) result.put("text", joined);

            String type = intent.getType();
            Uri uri = streamUri(intent);
            if (uri != null && type != null && type.startsWith("image/")) {
                String image = readBase64(uri);
                if (image != null) {
                    result.put("image", image);
                    result.put("mimeType", type);
                }
            }
        }
        call.resolve(result);
    }

    /**
     * Android 17 asks the user before an app can reach other devices on the home network, which Wi-Fi
     * sync with the desktop app needs. Shows that prompt once; does nothing on older Android.
     */
    @PluginMethod
    public void requestLocalNetwork(PluginCall call) {
        String permission = "android.permission.ACCESS_LOCAL_NETWORK";
        JSObject result = new JSObject();
        if (Build.VERSION.SDK_INT >= 37 && ContextCompat.checkSelfPermission(getContext(), permission) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(getActivity(), new String[] { permission }, 4711);
            result.put("requested", true);
        } else {
            result.put("requested", false);
        }
        call.resolve(result);
    }

    private static boolean isShare(Intent intent) {
        return intent != null && Intent.ACTION_SEND.equals(intent.getAction());
    }

    private static String join(String a, String b) {
        boolean hasA = a != null && !a.trim().isEmpty();
        boolean hasB = b != null && !b.trim().isEmpty();
        if (hasA && hasB) return b.contains(a) ? b : a + "\n" + b;
        if (hasA) return a;
        if (hasB) return b;
        return null;
    }

    @SuppressWarnings("deprecation")
    private static Uri streamUri(Intent intent) {
        Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return extra instanceof Uri ? (Uri) extra : null;
    }

    private String readBase64(Uri uri) {
        try (InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            int total = 0;
            int n;
            while ((n = in.read(buffer)) != -1) {
                total += n;
                if (total > MAX_IMAGE_BYTES) return null;
                out.write(buffer, 0, n);
            }
            return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }
}
