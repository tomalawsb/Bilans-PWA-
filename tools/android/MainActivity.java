package pl.tomaszwolak.bilans;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends BridgeActivity {

    private View rootContentView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Odsuwamy widok WebView od paska stanu u góry i paska nawigacji Androida na dole
        // (zarówno dla 3 przycisków, jak i gestów), aby dolna belka i nagłówek nigdy nie nachodziły
        // na elementy systemowe.
        rootContentView = findViewById(android.R.id.content);
        if (rootContentView != null) {
            rootContentView.setBackgroundColor(Color.parseColor("#F3F5F8"));
            applySystemBarAppearance(false);
            ViewCompat.setOnApplyWindowInsetsListener(rootContentView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
                int bottomInset = Math.max(bars.bottom, ime.bottom);
                view.setPadding(bars.left, bars.top, bars.right, bottomInset);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(rootContentView);
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new BilansNativeExportBridge(), "BilansNativeExport");
            webView.addJavascriptInterface(new BilansNativeUiBridge(), "BilansNativeUI");
        }
    }

    private void applySystemBarAppearance(boolean isDark) {
        if (getWindow() == null || getWindow().getDecorView() == null) return;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!isDark);
            controller.setAppearanceLightNavigationBars(!isDark);
        }
    }

    private class BilansNativeUiBridge {

        @JavascriptInterface
        public void setSystemBars(boolean isDark, String bgColorHex) {
            runOnUiThread(() -> {
                if (rootContentView != null && bgColorHex != null && !bgColorHex.trim().isEmpty()) {
                    try {
                        rootContentView.setBackgroundColor(Color.parseColor(bgColorHex.trim()));
                    } catch (IllegalArgumentException ignored) {
                        rootContentView.setBackgroundColor(isDark ? Color.parseColor("#0F172A") : Color.parseColor("#F3F5F8"));
                    }
                }
                applySystemBarAppearance(isDark);
            });
        }
    }

    private class BilansNativeExportBridge {

        @JavascriptInterface
        public String saveTextFile(String filename, String mimeType, String content) {
            try {
                byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
                return writeToDownloads(filename, mimeType, bytes);
            } catch (Exception e) {
                return errorJson("Nie udało się zapisać pliku tekstowego: " + e.getMessage());
            }
        }

        @JavascriptInterface
        public String saveBase64File(String filename, String mimeType, String base64) {
            try {
                byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                return writeToDownloads(filename, mimeType, bytes);
            } catch (Exception e) {
                return errorJson("Nie udało się zapisać pliku binarnego: " + e.getMessage());
            }
        }

        private String writeToDownloads(String rawName, String rawMime, byte[] bytes) throws Exception {
            String safeName = (rawName == null ? "bilans-kopia.json" : rawName)
                    .replaceAll("[\\/:*?\"<>|]", "_")
                    .replace("..", "_")
                    .trim();
            if (safeName.isEmpty()) safeName = "bilans-kopia.json";
            String mime = (rawMime == null || rawMime.trim().isEmpty())
                    ? (safeName.endsWith(".json") ? "application/json" : "application/octet-stream")
                    : rawMime.trim();

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    return errorJson("System Android nie utworzył pliku w folderze Pobrane.");
                }
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) {
                        resolver.delete(uri, null, null);
                        return errorJson("Brak dostępu do zapisu w folderze Pobrane.");
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception e) {
                    resolver.delete(uri, null, null);
                    throw e;
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                return okJson("Pobrane/" + safeName);
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists()) dir.mkdirs();
                File outFile = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                return okJson("Pobrane/" + safeName);
            }
        }

        private String okJson(String path) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("ok", true);
                obj.put("path", path);
                return obj.toString();
            } catch (Exception e) {
                return "{\"ok\":true}";
            }
        }

        private String errorJson(String msg) {
            try {
                JSONObject obj = new JSONObject();
                obj.put("ok", false);
                obj.put("error", msg == null ? "Nieznany błąd zapisu." : msg);
                return obj.toString();
            } catch (Exception e) {
                return "{\"ok\":false,\"error\":\"Błąd zapisu\"}";
            }
        }
    }
}
