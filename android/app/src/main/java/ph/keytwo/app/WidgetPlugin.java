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

    @Override
    public void load() {
        quickAddPending = isQuickAdd(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (isQuickAdd(intent)) {
            quickAddPending = true;
            notifyListeners("quickAdd", new JSObject(), true);
        }
    }

    private static boolean isQuickAdd(Intent intent) {
        return intent != null && KeyTwoWidget.ACTION_ADD.equals(intent.getAction());
    }

    /** update({ label, amount, detail }) */
    @PluginMethod
    public void update(PluginCall call) {
        getContext().getSharedPreferences(KeyTwoWidget.PREFS, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString("label", call.getString("label", "Left to spend"))
            .putString("amount", call.getString("amount", ""))
            .putString("detail", call.getString("detail", ""))
            .apply();
        KeyTwoWidget.refresh(getContext());
        call.resolve();
    }

    /** takeQuickAdd() → { add: boolean } (once) */
    @PluginMethod
    public void takeQuickAdd(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("add", quickAddPending);
        quickAddPending = false;
        call.resolve(ret);
    }
}
