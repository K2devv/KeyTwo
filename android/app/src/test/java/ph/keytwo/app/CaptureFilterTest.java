package ph.keytwo.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** The auto-capture filter: which notifications become drafts. Runs on the computer (./gradlew test). */
public class CaptureFilterTest {

    private static final String GCASH = "com.globe.gcash.android";
    private static final String SMS = "com.google.android.apps.messaging";

    @Test
    public void keepsPaymentsFromMoneyApps() {
        assertTrue(CaptureListenerService.worthKeeping(GCASH, "You have paid P250.00 to JOLLIBEE via QR. Ref No. 1234567890123."));
        assertTrue(CaptureListenerService.worthKeeping("com.paymaya", "You received ₱1,500.00 from MARIA SANTOS."));
        assertTrue(CaptureListenerService.worthKeeping(SMS, "BDO: PHP 5,000.00 was debited from your account ending 1234 on 12/03/26."));
    }

    @Test
    public void neverKeepsOneTimeCodes() {
        assertFalse(CaptureListenerService.worthKeeping(GCASH, "Your OTP is 123456 for your payment of P250.00. Do not share this code."));
        assertFalse(CaptureListenerService.worthKeeping(SMS, "123456 is your BPI verification code for a transfer of PHP 1,000.00."));
    }

    @Test
    public void skipsMessagesWithoutAnAmountOrAPaymentWord() {
        assertFalse(CaptureListenerService.worthKeeping(GCASH, "Kumusta! Check out the new GCash features today."));
        assertFalse(CaptureListenerService.worthKeeping(GCASH, "Get P50 off when you shop this weekend!"));
        assertFalse(CaptureListenerService.worthKeeping(SMS, "Payment reminder from your landlord, please settle soon."));
    }

    @Test
    public void ignoresOtherApps() {
        assertFalse(CaptureListenerService.worthKeeping("com.facebook.orca", "I paid P500 for the tickets, sent you the receipt"));
        assertFalse(CaptureListenerService.worthKeeping(null, "You have paid P250.00"));
    }
}
