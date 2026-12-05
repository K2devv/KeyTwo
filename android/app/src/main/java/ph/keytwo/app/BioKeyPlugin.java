package ph.keytwo.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Fingerprint / face unlock that also works when KeyTwo's data is encrypted.
 *
 * KeyTwo's encryption key comes from the PIN, so a fingerprint alone can't open the data. When the
 * person turns fingerprint unlock on, this keeps the PIN encrypted with an AES key that lives in the
 * phone's Android Keystore (secure hardware where available) and can only be used right after a
 * strong biometric check. The key never leaves the Keystore; adding a new fingerprint to the phone
 * invalidates it, and then KeyTwo asks for the PIN and fingerprint unlock is set up again.
 */
@CapacitorPlugin(name = "BioKey")
public class BioKeyPlugin extends Plugin {

    private static final String KEY_ALIAS = "keytwo-bio-pin";
    private static final String PREFS = "keytwo-bio";
    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private boolean canUse() {
        return BiometricManager.from(getContext()).canAuthenticate(AUTH) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", canUse());
        res.put("enrolled", prefs().contains("data"));
        call.resolve(res);
    }

    private SecretKey newKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        ks.deleteEntry(KEY_ALIAS);
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(spec.build());
        return gen.generateKey();
    }

    private SecretKey existingKey() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return (SecretKey) ks.getKey(KEY_ALIAS, null);
    }

    private void forget() {
        prefs().edit().clear().apply();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            ks.deleteEntry(KEY_ALIAS);
        } catch (Exception ignored) {
            // Nothing to delete.
        }
    }

    private void prompt(PluginCall call, Cipher cipher, String title, String subtitle, Result onOk) {
        FragmentActivity activity = getActivity();
        activity.runOnUiThread(() -> {
            BiometricPrompt bp = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    try {
                        BiometricPrompt.CryptoObject co = result.getCryptoObject();
                        if (co == null || co.getCipher() == null) throw new Exception("No key");
                        onOk.run(co.getCipher());
                    } catch (Exception e) {
                        call.reject("Fingerprint unlock didn't work. Use your PIN.");
                    }
                }

                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence msg) {
                    boolean cancelled = code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON || code == BiometricPrompt.ERROR_CANCELED;
                    call.reject(cancelled ? "cancelled" : msg.toString());
                }
            });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setNegativeButtonText("Use PIN")
                .setAllowedAuthenticators(AUTH)
                .build();
            bp.authenticate(info, new BiometricPrompt.CryptoObject(cipher));
        });
    }

    private interface Result {
        void run(Cipher cipher) throws Exception;
    }

    /** enroll({ secret }): asks for the fingerprint once and keeps the secret encrypted with the Keystore key. */
    @PluginMethod
    public void enroll(PluginCall call) {
        String secret = call.getString("secret");
        if (secret == null || secret.isEmpty()) {
            call.reject("Nothing to keep");
            return;
        }
        if (!canUse()) {
            call.reject("This phone has no fingerprint or face unlock set up.");
            return;
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, newKey());
            prompt(call, cipher, "Turn on fingerprint unlock", "Confirm it's you to unlock KeyTwo this way", (c) -> {
                byte[] data = c.doFinal(secret.getBytes(StandardCharsets.UTF_8));
                prefs().edit()
                    .putString("iv", Base64.encodeToString(c.getIV(), Base64.NO_WRAP))
                    .putString("data", Base64.encodeToString(data, Base64.NO_WRAP))
                    .apply();
                call.resolve();
            });
        } catch (Exception e) {
            forget();
            call.reject("Couldn't set up fingerprint unlock on this phone.");
        }
    }

    /** unlock(): asks for the fingerprint and returns { secret }. */
    @PluginMethod
    public void unlock(PluginCall call) {
        String iv = prefs().getString("iv", null);
        String data = prefs().getString("data", null);
        if (iv == null || data == null) {
            call.reject("Fingerprint unlock isn't set up.");
            return;
        }
        try {
            SecretKey key = existingKey();
            if (key == null) throw new KeyPermanentlyInvalidatedException();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            prompt(call, cipher, "Unlock KeyTwo", "Use your fingerprint or face", (c) -> {
                byte[] plain = c.doFinal(Base64.decode(data, Base64.NO_WRAP));
                JSObject res = new JSObject();
                res.put("secret", new String(plain, StandardCharsets.UTF_8));
                call.resolve(res);
            });
        } catch (KeyPermanentlyInvalidatedException e) {
            forget();
            call.reject("invalidated");
        } catch (Exception e) {
            call.reject("Fingerprint unlock didn't work. Use your PIN.");
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        forget();
        call.resolve();
    }
}
