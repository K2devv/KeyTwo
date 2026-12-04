package ph.keytwo.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/**
 * Home-screen widget: what's left to spend until payday, and a + button that opens the Add form.
 * The figures come from the app (WidgetPlugin.update), so the widget never reads the money data itself.
 */
public class KeyTwoWidget extends AppWidgetProvider {

    static final String PREFS = "keytwo-widget";
    static final String ACTION_ADD = "ph.keytwo.app.QUICK_ADD";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, KeyTwoWidget.class));
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    private static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_widget);
        v.setTextViewText(R.id.widget_label, p.getString("label", "Left to spend"));
        v.setTextViewText(R.id.widget_amount, p.getString("amount", "Open KeyTwo"));
        v.setTextViewText(R.id.widget_detail, p.getString("detail", ""));

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 1, open, flags));

        Intent add = new Intent(context, MainActivity.class);
        add.setAction(ACTION_ADD);
        add.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_add, PendingIntent.getActivity(context, 2, add, flags));
        return v;
    }
}
