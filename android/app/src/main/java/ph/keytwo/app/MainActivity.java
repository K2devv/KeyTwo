package ph.keytwo.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // App-only plugins must be registered before the bridge starts.
        registerPlugin(ShareIntentPlugin.class);
        registerPlugin(CloudFilePlugin.class);
        registerPlugin(AutoCapturePlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(SpeechPlugin.class);
        registerPlugin(ShareOutPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(BioKeyPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
