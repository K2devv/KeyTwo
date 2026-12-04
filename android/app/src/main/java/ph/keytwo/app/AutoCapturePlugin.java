package ph.keytwo.app;

import android.content.ComponentName;
import android.content.Intent;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

/** Bridge for auto-capture (src/lib/autoCapture.ts): permission, on/off, and the captured messages. */
@CapacitorPlugin(name = "AutoCapture")
public class AutoCapturePlugin extends Plugin {

    private static AutoCapturePlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    static void notifyCaptured() {
        AutoCapturePlugin p = instance;
        if (p != null) p.notifyListeners("captured", new JSObject(), true);
    }

    private boolean hasAccess() {
        return NotificationManagerCompat.getEnabledListenerPackages(getContext()).contains(getContext().getPackageName());
    }

    /** { access: boolean, enabled: boolean } */
    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("access", hasAccess());
        ret.put("enabled", CaptureStore.enabled(getContext()));
        call.resolve(ret);
    }

    /** setEnabled({ on }) */
    @PluginMethod
    public void setEnabled(PluginCall call) {
        CaptureStore.setEnabled(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Opens Android's notification access screen, where KeyTwo can be allowed. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent;
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            intent.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(getContext(), CaptureListenerService.class).flattenToString());
        } else {
            intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve();
    }

    /** take() → { items: [{ key, app, title, text, at }] } and clears them. */
    @PluginMethod
    public void take(PluginCall call) {
        JSONArray items = CaptureStore.take(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("items", new JSArray(items.toString()));
        } catch (Exception e) {
            ret.put("items", new JSArray());
        }
        call.resolve(ret);
    }
}
