package ph.keytwo.app;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Keeps the home-screen widget's text current, and tells the app when the widget's + was tapped. */
@CapacitorPlugin(name = "KeyTwoWidget")
public class WidgetPlugin extends Plugin {

    private boolean quickAddPending;
    private String pathPending;

    @Override
    public void load() {
        Intent intent = getActivity().getIntent();
        quickAddPending = isQuickAdd(intent);
        pathPending = pathOf(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (isQuickAdd(intent)) {
            quickAddPending = true;
            notifyListeners("quickAdd", new JSObject(), true);
        }
        String path = pathOf(intent);
        if (path != null) {
            pathPending = path;
            notifyListeners("quickAdd", new JSObject(), true);
        }
    }

    /** Only KeyTwo's own screens: a path like /plan, nothing with a scheme or host. */
    private static String pathOf(Intent intent) {
        String p = intent == null ? null : intent.getStringExtra(KeyTwoWidget.EXTRA_PATH);
        return p != null && p.matches("/[A-Za-z0-9/?=&_-]*") ? p : null;
    }

    private static boolean isQuickAdd(Intent intent) {
        return intent != null && KeyTwoWidget.ACTION_ADD.equals(intent.getAction());
    }

    /**
     * update({ label, amount, detail, bill: { label, title, amount, detail }, goal: { name, amount, detail, percent },
     *   forecast: { title, amount, detail, points: "0,40,…", low } })
     */
    @PluginMethod
    public void update(PluginCall call) {
        JSObject bill = call.getObject("bill", new JSObject());
        JSObject goal = call.getObject("goal", new JSObject());
        JSObject forecast = call.getObject("forecast", new JSObject());
        getContext().getSharedPreferences(KeyTwoWidget.PREFS, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString("label", call.getString("label", "Left to spend"))
            .putString("amount", call.getString("amount", ""))
            .putString("detail", call.getString("detail", ""))
            .putString("bill_label", bill.getString("label", "Next bill"))
            .putString("bill_title", bill.getString("title", ""))
            .putString("bill_amount", bill.getString("amount", ""))
            .putString("bill_detail", bill.getString("detail", ""))
            .putString("goal_name", goal.getString("name", "Savings goal"))
            .putString("goal_amount", goal.getString("amount", ""))
            .putString("goal_detail", goal.getString("detail", ""))
            .putInt("goal_percent", goal.getInteger("percent", 0))
            .putString("forecast_title", forecast.getString("title", "Until payday"))
            .putString("forecast_amount", forecast.getString("amount", ""))
            .putString("forecast_detail", forecast.getString("detail", ""))
            .putString("forecast_points", forecast.getString("points", ""))
            .putBoolean("forecast_low", Boolean.TRUE.equals(forecast.getBoolean("low", false)))
            .apply();
        KeyTwoWidget.refresh(getContext());
        call.resolve();
    }

    /** takeQuickAdd() → { add: boolean, path?: string } (once): what a widget tap asked for. */
    @PluginMethod
    public void takeQuickAdd(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("add", quickAddPending);
        if (pathPending != null) ret.put("path", pathPending);
        quickAddPending = false;
        pathPending = null;
        call.resolve(ret);
    }
}
