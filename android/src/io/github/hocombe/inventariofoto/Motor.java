package io.github.hocombe.inventariofoto;

import ai.onnxruntime.*;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.util.Base64;
import android.webkit.*;
import java.io.*;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** Hace los cálculos del reconocedor con todos los núcleos rápidos del móvil. Dentro de una vista web, Android solo deja usar uno. */
class Motor {
    private final Context c;
    private final WebView web;
    private final ExecutorService cola = Executors.newSingleThreadExecutor();
    private final Map<String, OrtSession> abiertas = new LinkedHashMap<>();
    private volatile boolean cerrado;
    private boolean probado;
    Motor(Context c, WebView web) { this.c = c; this.web = web; }

    // Red de seguridad: si al estrenar el motor la aplicación se cerró de golpe, no se vuelve a usar en esta versión.
    private static final String PROBANDO = "probando", MAL = "mal", BIEN = "bien";
    private static android.content.SharedPreferences notas(Context c) { return c.getSharedPreferences("motor", 0); }
    private static String clave(Context c) {
        try { return "v" + c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { return "v"; }
    }
    static boolean sirve(Context c) {
        String k = clave(c), v = notas(c).getString(k, "");
        if (v.equals(PROBANDO)) {
            boolean cayo = true;
            if (android.os.Build.VERSION.SDK_INT >= 30) { // el sistema dice si fue el motor o si solo la cerraron
                List<android.app.ApplicationExitInfo> x = c.getSystemService(android.app.ActivityManager.class).getHistoricalProcessExitReasons(c.getPackageName(), 0, 5); cayo = false;
                for (android.app.ApplicationExitInfo i : x) if (i.getProcessName().equals(c.getPackageName())) { cayo = i.getReason() == android.app.ApplicationExitInfo.REASON_CRASH_NATIVE; break; }
            }
            v = cayo ? MAL : ""; notas(c).edit().putString(k, v).commit();
        }
        return !v.equals(MAL);
    }

    /** Núcleos rápidos: los lentos frenan a los demás. */
    static int nucleos() {
        int n = Runtime.getRuntime().availableProcessors(), rapidos = 0; long max = 0; long[] f = new long[n];
        for (int i = 0; i < n; i++) try (BufferedReader r = new BufferedReader(new FileReader("/sys/devices/system/cpu/cpu" + i + "/cpufreq/cpuinfo_max_freq"))) { f[i] = Long.parseLong(r.readLine().trim()); max = Math.max(max, f[i]); } catch (Exception e) { f[i] = 0; }
        for (long x : f) if (max > 0 && x >= max * .7) rapidos++;
        return Math.max(2, Math.min(Math.min(4, n - 1), rapidos == 0 ? n / 2 : Math.max(rapidos, n >= 8 ? 4 : 2))); // uno queda libre para la cámara y la pantalla
    }
    private void responder(String id, JSONObject r) {
        String t = "window.__motor&&__motor(" + JSONObject.quote(id) + "," + r + ")";
        web.post(() -> { if (!cerrado) web.evaluateJavascript(t, null); });
    }
    private void tarea(String id, Callable<JSONObject> f) {
        if (cerrado) return;
        cola.execute(() -> {
            JSONObject r;
            try { r = f.call(); } catch (Throwable e) { r = new JSONObject(); try { r.put("error", String.valueOf(e.getMessage())); } catch (JSONException x) { return; } }
            responder(id, r);
        });
    }
    @JavascriptInterface public void abrir(String id, String modelo) {
        tarea(id, () -> {
            if (!modelo.matches("[a-z-]{1,40}")) throw new IOException("Modelo no válido");
            if (!probado && !notas(c).getString(clave(c), "").equals(BIEN)) notas(c).edit().putString(clave(c), PROBANDO).commit();
            OrtSession s = abiertas.get(modelo);
            if (s == null) {
                // Como mucho dos a la vez, también si la página se recarga sin cerrar los suyos.
                while (abiertas.size() > 1) { Iterator<OrtSession> i = abiertas.values().iterator(); OrtSession v = i.next(); i.remove(); v.close(); }
                try (AssetFileDescriptor a = c.getAssets().openFd("app/modelo/" + modelo + ".onnx"); FileInputStream e = a.createInputStream(); OrtSession.SessionOptions o = new OrtSession.SessionOptions()) {
                    MappedByteBuffer m = e.getChannel().map(FileChannel.MapMode.READ_ONLY, a.getStartOffset(), a.getLength());
                    o.setIntraOpNumThreads(nucleos()); o.setInterOpNumThreads(1); o.addConfigEntry("session.intra_op.allow_spinning", "0"); // sin esto, con la cámara encendida tarda diez veces más
                    s = OrtEnvironment.getEnvironment().createSession(m, o);
                }
                abiertas.put(modelo, s);
            }
            return new JSONObject().put("entradas", new JSONArray(s.getInputNames())).put("salidas", new JSONArray(s.getOutputNames())).put("nucleos", nucleos());
        });
    }
    @JavascriptInterface public void cerrar(String modelo) { if (!cerrado) cola.execute(() -> { OrtSession s = abiertas.remove(modelo); if (s != null) try { s.close(); } catch (OrtException e) { } }); }

    /** `forma`: [{n: nombre, d: [medidas], t: 'u8' o 'f32'}]; `datos`: todas las entradas seguidas. Los 'u8' son colores de 0 a 255. */
    @JavascriptInterface public void correr(String id, String modelo, String forma, String datos) {
        tarea(id, () -> {
            OrtSession s = abiertas.get(modelo); if (s == null) throw new IOException("Reconocedor cerrado");
            ByteBuffer b = ByteBuffer.wrap(Base64.decode(datos, Base64.NO_WRAP)).order(ByteOrder.LITTLE_ENDIAN); JSONArray f = new JSONArray(forma); Map<String, OnnxTensor> en = new HashMap<>();
            try {
                for (int i = 0; i < f.length(); i++) {
                    JSONObject x = f.getJSONObject(i); JSONArray d = x.getJSONArray("d"); long[] m = new long[d.length()]; int n = 1; for (int j = 0; j < m.length; j++) { m[j] = d.getLong(j); n *= (int) m[j]; }
                    FloatBuffer q = ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer(); float[] v = new float[n];
                    if ("u8".equals(x.getString("t"))) { byte[] y = new byte[n]; b.get(y); for (int j = 0; j < n; j++) v[j] = (y[j] & 255) / 255f; } else { b.asFloatBuffer().get(v); b.position(b.position() + n * 4); }
                    q.put(v).rewind(); en.put(x.getString("n"), OnnxTensor.createTensor(OrtEnvironment.getEnvironment(), q, m));
                }
                long t = System.nanoTime();
                try (OrtSession.Result r = s.run(en)) {
                    if (!probado) { probado = true; notas(c).edit().putString(clave(c), BIEN).commit(); }
                    OnnxTensor o = (OnnxTensor) r.get(0); FloatBuffer q = o.getFloatBuffer(); ByteBuffer y = ByteBuffer.allocate(q.remaining() * 4).order(ByteOrder.LITTLE_ENDIAN); y.asFloatBuffer().put(q);
                    return new JSONObject().put("d", new JSONArray(o.getInfo().getShape())).put("b", Base64.encodeToString(y.array(), Base64.NO_WRAP)).put("ms", (System.nanoTime() - t) / 1000000);
                }
            } finally { for (OnnxTensor t : en.values()) t.close(); }
        });
    }
    void fin() { cerrado = true; cola.execute(() -> { for (OrtSession s : abiertas.values()) try { s.close(); } catch (OrtException e) { } abiertas.clear(); }); cola.shutdown(); }
}
