package ph.keytwo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

/** 1×1 home-screen widget: one + that opens KeyTwo's Add form. Shows no money at all. */
public class KeyTwoQuickAddWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    static RemoteViews views(Context context) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_quickadd_widget);
        v.setOnClickPendingIntent(R.id.quickadd_root, KeyTwoWidget.quickAdd(context, 13));
        return v;
    }
}
