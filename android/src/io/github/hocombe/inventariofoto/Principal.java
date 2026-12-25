package io.github.hocombe.inventariofoto;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

/** Muestra la aplicación web que va dentro del .apk. No usa internet. */
public class Principal extends Activity {
    static final String SERVIDOR = "appassets.androidplatform.net", INICIO = "https://" + SERVIDOR + "/index.html";
    static final int ELEGIR = 1, HACER = 2, GUARDAR = 3, P_FOTO = 11, P_VIDEO = 12;
    private WebView web;
    private ValueCallback<Uri[]> pendiente;
    private PermissionRequest video;
    private OutputStream salida;
    private File temporal;
    private Motor motor;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        FrameLayout marco = new FrameLayout(this);
        web = new WebView(this);
        marco.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(marco);
        marco.setOnApplyWindowInsetsListener((v, i) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets m = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(m.left, m.top, m.right, m.bottom);
                return WindowInsets.CONSUMED;
            }
            v.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        temporal = new File(getCacheDir(), "guardar.tmp");
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false); s.setTextZoom(100);
        web.addJavascriptInterface(new Puente(), "Android");
        motor = new Motor(this, web);
        if (Motor.sirve(this)) web.addJavascriptInterface(motor, "Motor");
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) { return servir(r.getUrl()); }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return servir(r.getUrl()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (SERVIDOR.equals(u.getHost())) return false;
                if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { avisar("No hay navegador instalado"); }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { avisar("Faltó memoria. Se abre de nuevo."); recreate(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> c, FileChooserParams p) {
                if (pendiente != null) pendiente.onReceiveValue(null);
                pendiente = c;
                if (p.isCaptureEnabled()) { if (hayCamara()) hacerFoto(); else requestPermissions(new String[]{Manifest.permission.CAMERA}, P_FOTO); return true; }
                boolean foto = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("image");
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(foto ? "image/*" : "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                lanzar(i, ELEGIR);
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest r) {
                if (!SERVIDOR.equals(r.getOrigin().getHost()) || !Arrays.equals(r.getResources(), new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE})) { r.deny(); return; }
                if (hayCamara()) { r.grant(r.getResources()); return; }
                video = r; requestPermissions(new String[]{Manifest.permission.CAMERA}, P_VIDEO);
            }
        });
        if (b == null || web.restoreState(b) == null) web.loadUrl(INICIO);
    }

    private WebResourceResponse servir(Uri u) {
        if (!SERVIDOR.equals(u.getHost())) return null;
        String r = u.getPath() == null || u.getPath().equals("/") ? "index.html" : u.getPath().substring(1);
        Map<String, String> h = new HashMap<>();
        h.put("Cross-Origin-Opener-Policy", "same-origin"); h.put("Cross-Origin-Embedder-Policy", "require-corp");
        h.put("Cross-Origin-Resource-Policy", "same-origin"); h.put("Cache-Control", "no-cache");
        try { return new WebResourceResponse(tipo(r), texto(r) ? "utf-8" : null, 200, "OK", h, getAssets().open("app/" + r)); }
        catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "No encontrado", h, new ByteArrayInputStream(new byte[0])); }
    }
    private static boolean texto(String r) { return r.matches(".*\\.(html|js|mjs|css|json|webmanifest|txt)$"); }
    private static String tipo(String r) {
        switch (r.substring(r.lastIndexOf('.') + 1)) {
            case "html": return "text/html"; case "js": case "mjs": return "text/javascript"; case "css": return "text/css";
            case "json": return "application/json"; case "webmanifest": return "application/manifest+json"; case "txt": return "text/plain";
            case "wasm": return "application/wasm"; case "jpg": return "image/jpeg"; case "png": return "image/png";
            default: return "application/octet-stream";
        }
    }

    private boolean hayCamara() { return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED; }
    private void avisar(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }
    private void responder(Uri[] u) { if (pendiente != null) pendiente.onReceiveValue(u); pendiente = null; }
    private void lanzar(Intent i, int n) {
        try { startActivityForResult(i, n); }
        catch (ActivityNotFoundException | SecurityException e) { responder(null); avisar("No hay ninguna aplicación para hacerlo"); }
    }
    private void hacerFoto() {
        try (FileOutputStream f = new FileOutputStream(Fotos.archivo(this))) { f.flush(); } catch (IOException e) { responder(null); avisar("No hay espacio para la foto"); return; }
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, Fotos.URI);
        i.setClipData(ClipData.newRawUri("", Fotos.URI));
        lanzar(i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION), HACER);
    }
    @Override public void onRequestPermissionsResult(int n, String[] p, int[] r) {
        boolean si = r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED;
        if (n == P_FOTO) { if (si) hacerFoto(); else { responder(null); avisar("Sin permiso de cámara. Puedes darlo en los ajustes de Android."); } }
        if (n == P_VIDEO && video != null) { if (si) video.grant(video.getResources()); else video.deny(); video = null; }
    }
    @Override protected void onActivityResult(int n, int r, Intent d) {
        if (n == HACER) responder(r == RESULT_OK && Fotos.archivo(this).length() > 0 ? new Uri[]{Fotos.URI} : null);
        if (n == ELEGIR) {
            List<Uri> l = new ArrayList<>();
            if (r == RESULT_OK && d != null) {
                if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri());
                else if (d.getData() != null) l.add(d.getData());
            }
            responder(l.isEmpty() ? null : l.toArray(new Uri[0]));
        }
        if (n == GUARDAR) {
            if (r != RESULT_OK || d == null || d.getData() == null) { temporal.delete(); return; }
            Uri destino = d.getData();
            new Thread(() -> {
                String t = "Guardado";
                try (InputStream e = new FileInputStream(temporal); OutputStream s = getContentResolver().openOutputStream(destino, "wt")) {
                    byte[] b = new byte[65536]; int k; while ((k = e.read(b)) > 0) s.write(b, 0, k);
                } catch (Exception e) { t = "No se pudo guardar"; }
                temporal.delete(); String f = t; runOnUiThread(() -> avisar(f));
            }).start();
        }
    }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onDestroy() { motor.fin(); web.destroy(); super.onDestroy(); }

    /** Recibe a trozos el Excel o la copia y pregunta dónde guardarlo. */
    class Puente {
        @JavascriptInterface public synchronized boolean empezar() {
            try { if (salida != null) salida.close(); salida = new FileOutputStream(temporal); return true; } catch (IOException e) { return false; }
        }
        @JavascriptInterface public synchronized boolean trozo(String b64) {
            try { salida.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public synchronized boolean acabar(String nombre, String tipo) {
            try { salida.close(); salida = null; } catch (Exception e) { return false; }
            runOnUiThread(() -> lanzar(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(tipo).putExtra(Intent.EXTRA_TITLE, nombre), GUARDAR));
            return true;
        }
    }
}
