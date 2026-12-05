package ph.keytwo.app;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Auto-capture: reads payment notifications from GCash, Maya and bank apps (and bank texts in the
 * messaging app) so KeyTwo can offer them as drafts to confirm. Only runs when the person turns it on
 * in KeyTwo and allows notification access in Android's settings. Nothing leaves the phone; other
 * apps' notifications are ignored, and messages without a peso amount and a payment word are skipped.
 */
public class CaptureListenerService extends NotificationListenerService {

    /** E-wallets and banks whose notifications are about money. */
    private static final Set<String> MONEY_APPS = new HashSet<>(Arrays.asList(
        "com.globe.gcash.android",
        "com.paymaya",
        "com.mynt.gcash",
        "ph.com.gotyme",
        "ph.seabank.seabank",
        "com.maribank.ph",
        "com.bpi.ng.app",
        "com.bpi.mobile",
        "ph.com.bdo.retail",
        "ph.com.bdo.pay",
        "com.unionbankph.online",
        "com.unionbankph.unionbankonline",
        "com.metrobank.mbmobile",
        "com.metrobank.metrobankmobile",
        "com.securitybank.securitybankmobile",
        "com.rcbc.rcbcdigital",
        "com.landbank.mobilebanking",
        "com.pnb.digital",
        "com.chinabank.mobile",
        "ph.com.eastwestbank.ewmobile",
        "com.cimb.ph",
        "ph.tonikbank.app",
        "com.shopeepay.ph",
        "com.grabtaxi.passenger",
        "com.coins.ph",
        "com.diskartech.app"
    ));

    /** Messaging apps: only texts that look like a bank or e-wallet alert are taken. */
    private static final Set<String> SMS_APPS = new HashSet<>(Arrays.asList(
        "com.google.android.apps.messaging",
        "com.samsung.android.messaging",
        "com.android.mms",
        "com.miui.mms",
        "com.oneplus.mms",
        "com.android.messaging"
    ));

    private static final Pattern AMOUNT = Pattern.compile("(?i)(₱|php|p)\\s?\\d[\\d,]*(\\.\\d{1,2})?");
    private static final Pattern MONEY_WORDS = Pattern.compile("(?i)\\b(received|sent|paid|payment|debited|credited|transfer(red)?|purchase|withdraw(n|al)?|deposit(ed)?|cash ?in|cash ?out|charged|refund(ed)?|spent|bills? ?pay|QR)\\b");
    private static final Pattern CODE_WORDS = Pattern.compile("(?i)\\b(OTP|one[- ]time|verification code|do not share|PIN)\\b");

    /** Whether KeyTwo listens to this app at all: e-wallets, banks and the messaging apps. */
    static boolean watched(String pkg) {
        return pkg != null && (MONEY_APPS.contains(pkg) || SMS_APPS.contains(pkg));
    }

    /**
     * Whether a notification from a watched app is kept as a draft: it must mention a peso amount
     * and a payment word, and must never be a one-time code. Plain Java, so it has unit tests.
     */
    static boolean worthKeeping(String pkg, String body) {
        if (!watched(pkg) || body == null) return false;
        if (CODE_WORDS.matcher(body).find()) return false;
        return AMOUNT.matcher(body).find() && MONEY_WORDS.matcher(body).find();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (!CaptureStore.enabled(this)) return;
            String pkg = sbn.getPackageName();
            if (!watched(pkg)) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle extras = n.extras;
            CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
            CharSequence big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            CharSequence text = big != null ? big : extras.getCharSequence(Notification.EXTRA_TEXT);
            if (text == null) return;
            String body = text.toString();
            // Never keep one-time codes, and only messages that mention an amount and a payment.
            if (!worthKeeping(pkg, body)) return;

            JSONObject item = new JSONObject();
            item.put("key", sbn.getKey());
            item.put("app", pkg);
            item.put("title", title != null ? title.toString() : "");
            item.put("text", body);
            item.put("at", sbn.getPostTime());
            CaptureStore.add(this, item);
            AutoCapturePlugin.notifyCaptured();
        } catch (Exception ignored) {
            // Never crash on a strange notification.
        }
    }
}
