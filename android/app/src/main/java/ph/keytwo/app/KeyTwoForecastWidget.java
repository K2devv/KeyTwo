package ph.keytwo.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Shader;
import android.widget.RemoteViews;

/**
 * Home-screen widget: the payday forecast. The app sends the spendable total for each day until
 * payday (scaled 0–100); this draws it as a line with a soft fill, red when it dips below zero.
 */
public class KeyTwoForecastWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    static RemoteViews views(Context context) {
        SharedPreferences p = context.getSharedPreferences(KeyTwoWidget.PREFS, Context.MODE_PRIVATE);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.keytwo_forecast_widget);
        v.setTextViewText(R.id.forecast_title, p.getString("forecast_title", "Until payday"));
        v.setTextViewText(R.id.forecast_amount, p.getString("forecast_amount", "Open KeyTwo"));
        v.setTextViewText(R.id.forecast_detail, p.getString("forecast_detail", ""));
        Bitmap chart = chart(p.getString("forecast_points", ""), p.getBoolean("forecast_low", false), context.getResources().getDisplayMetrics().density);
        if (chart != null) v.setImageViewBitmap(R.id.forecast_chart, chart);
        v.setOnClickPendingIntent(R.id.forecast_root, KeyTwoWidget.openApp(context, "/", 13));
        return v;
    }

    /** A small line chart, or null when there are fewer than two days. */
    static Bitmap chart(String csv, boolean low, float density) {
        String[] parts = csv == null || csv.isEmpty() ? new String[0] : csv.split(",");
        if (parts.length < 2) return null;
        int w = Math.round(280 * density);
        int h = Math.round(56 * density);
        float pad = 3 * density;
        Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Path line = new Path();
        Path fill = new Path();
        float step = (w - 2 * pad) / (parts.length - 1);
        for (int i = 0; i < parts.length; i++) {
            int value;
            try {
                value = Math.max(0, Math.min(100, Integer.parseInt(parts[i].trim())));
            } catch (NumberFormatException e) {
                value = 0;
            }
            float x = pad + i * step;
            float y = pad + (h - 2 * pad) * (1 - value / 100f);
            if (i == 0) {
                line.moveTo(x, y);
                fill.moveTo(x, h);
                fill.lineTo(x, y);
            } else {
                line.lineTo(x, y);
                fill.lineTo(x, y);
            }
        }
        fill.lineTo(pad + (parts.length - 1) * step, h);
        fill.close();
        int color = low ? 0xFFF87171 : 0xFF7BD389;
        Paint area = new Paint(Paint.ANTI_ALIAS_FLAG);
        area.setShader(new LinearGradient(0, 0, 0, h, (color & 0x00FFFFFF) | 0x55000000, color & 0x00FFFFFF, Shader.TileMode.CLAMP));
        c.drawPath(fill, area);
        Paint stroke = new Paint(Paint.ANTI_ALIAS_FLAG);
        stroke.setStyle(Paint.Style.STROKE);
        stroke.setStrokeWidth(2.2f * density);
        stroke.setStrokeJoin(Paint.Join.ROUND);
        stroke.setStrokeCap(Paint.Cap.ROUND);
        stroke.setColor(color);
        c.drawPath(line, stroke);
        return bmp;
    }
}
