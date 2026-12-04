package ph.keytwo.app;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Captured payment notifications, kept until the app takes them (at most 50, oldest dropped). */
final class CaptureStore {
    private static final String PREFS = "keytwo-capture";
    private static final String ITEMS = "items";
    private static final String ENABLED = "enabled";
    private static final int MAX = 50;

    private CaptureStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean(ENABLED, false);
    }

    static void setEnabled(Context c, boolean on) {
        prefs(c).edit().putBoolean(ENABLED, on).apply();
        if (!on) prefs(c).edit().remove(ITEMS).apply();
    }

    static synchronized void add(Context c, JSONObject item) {
        try {
            JSONArray old = new JSONArray(prefs(c).getString(ITEMS, "[]"));
            JSONArray next = new JSONArray();
            int start = Math.max(0, old.length() - (MAX - 1));
            for (int i = start; i < old.length(); i++) {
                JSONObject o = old.getJSONObject(i);
                // The same notification can be posted again when it's updated.
                if (o.optString("key").equals(item.optString("key")) && o.optString("text").equals(item.optString("text"))) return;
                next.put(o);
            }
            next.put(item);
            prefs(c).edit().putString(ITEMS, next.toString()).apply();
        } catch (Exception ignored) {
            // A capture is a convenience; never crash the listener.
        }
    }

    static synchronized JSONArray take(Context c) {
        try {
            JSONArray items = new JSONArray(prefs(c).getString(ITEMS, "[]"));
            prefs(c).edit().remove(ITEMS).apply();
            return items;
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
