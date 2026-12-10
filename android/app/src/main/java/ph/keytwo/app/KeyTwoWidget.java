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
    static final String EXTRA_PATH = "ph.keytwo.app.PATH";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    /** Redraws every KeyTwo widget on the home screen with the latest figures. */
    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : manager.getAppWidgetIds(new ComponentName(context, KeyTwoWidget.class))) manager.updateAppWidget(id, views(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, KeyTwoBillWidget.class))) manager.updateAppWidget(id, KeyTwoBillWidget.views(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, KeyTwoGoalWidget.class))) manager.updateAppWidget(id, KeyTwoGoalWidget.views(context));
        for (int id : manager.getAppWidgetIds(new ComponentName(context, KeyTwoForecastWidget.class))) manager.updateAppWidget(id, KeyTwoForecastWidget.views(context));
    }

    /** Opens KeyTwo, on a given screen when path is set. */
    static PendingIntent openApp(Context context, String path, int requestCode) {
        Intent open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (path != null) open.putExtra(EXTRA_PATH, path);
        return PendingIntent.getActivity(context, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Opens KeyTwo's Add form. */
    static PendingIntent quickAdd(Context context, int requestCode) {
        Intent add = new Intent(context, MainActivity.class);
        add.setAction(ACTION_ADD);
        add.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_widget);
        v.setTextViewText(R.id.widget_label, p.getString("label", "Left to spend"));
        v.setTextViewText(R.id.widget_amount, p.getString("amount", "Open KeyTwo"));
        v.setTextViewText(R.id.widget_detail, p.getString("detail", ""));

        v.setOnClickPendingIntent(R.id.widget_root, openApp(context, null, 1));
        v.setOnClickPendingIntent(R.id.widget_add, quickAdd(context, 2));
        return v;
    }
}
