package ph.keytwo.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;

/**
 * Voice entry (src/lib/voice.ts): opens Android's speech recognizer and returns what was said.
 * Using the system screen means KeyTwo never records audio itself and needs no microphone permission.
 */
@CapacitorPlugin(name = "Speech")
public class SpeechPlugin extends Plugin {

    /** available() → { available } */
    @PluginMethod
    public void available(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        boolean ok = SpeechRecognizer.isRecognitionAvailable(getContext())
            || intent.resolveActivity(getContext().getPackageManager()) != null;
        JSObject ret = new JSObject();
        ret.put("available", ok);
        call.resolve(ret);
    }

    /** listen({ language, prompt }) → { text } */
    @PluginMethod
    public void listen(PluginCall call) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("language", "fil-PH"));
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, call.getString("prompt", ""));
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        // Use the phone's offline speech model when it has one.
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        try {
            startActivityForResult(call, intent, "heard");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no speech recognizer. Install or turn on Google voice typing.");
        }
    }

    @ActivityCallback
    private void heard(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        ArrayList<String> words = data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        if (result.getResultCode() != Activity.RESULT_OK || words == null || words.isEmpty()) {
            call.reject("Didn't hear anything. Try again.");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("text", words.get(0));
        call.resolve(ret);
    }
}
