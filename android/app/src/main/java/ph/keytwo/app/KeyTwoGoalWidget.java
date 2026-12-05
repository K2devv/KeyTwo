package ph.keytwo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/** Home-screen widget: progress on a savings goal, with a bar. Tapping opens the goals. */
public class KeyTwoGoalWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(KeyTwoWidget.PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_goal_widget);
        v.setTextViewText(R.id.goal_name, p.getString("goal_name", "Savings goal"));
        v.setTextViewText(R.id.goal_amount, p.getString("goal_amount", "Open KeyTwo"));
        v.setTextViewText(R.id.goal_detail, p.getString("goal_detail", ""));
        v.setProgressBar(R.id.goal_bar, 100, Math.max(0, Math.min(100, p.getInt("goal_percent", 0))), false);
        v.setOnClickPendingIntent(R.id.goal_root, KeyTwoWidget.openApp(context, "/plan?tab=goals", 12));
        return v;
    }
}
