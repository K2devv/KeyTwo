package ph.keytwo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

/** Home-screen widget: the next planned bill, its amount and when it's due. Tapping opens KeyTwo. */
public class KeyTwoBillWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(KeyTwoWidget.PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_bill_widget);
        v.setTextViewText(R.id.bill_label, p.getString("bill_label", "Next bill"));
        v.setTextViewText(R.id.bill_title, p.getString("bill_title", "Open KeyTwo"));
        v.setTextViewText(R.id.bill_amount, p.getString("bill_amount", ""));
        v.setTextViewText(R.id.bill_detail, p.getString("bill_detail", ""));
        v.setOnClickPendingIntent(R.id.bill_root, KeyTwoWidget.openApp(context, "/transactions?view=upcoming", 11));
        return v;
    }
}
