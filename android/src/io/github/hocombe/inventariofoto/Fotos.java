package io.github.hocombe.inventariofoto;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Presta a la cámara un único archivo temporal, el de la foto que se está haciendo. */
public class Fotos extends ContentProvider {
    static final Uri URI = Uri.parse("content://io.github.hocombe.inventariofoto.fotos/foto.jpg");
    static File archivo(Context c) { return new File(c.getCacheDir(), "foto.jpg"); }

    private File comprobar(Uri u) throws FileNotFoundException {
        if (!URI.equals(u)) throw new FileNotFoundException("No existe");
        return archivo(getContext());
    }
    @Override public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
        return ParcelFileDescriptor.open(comprobar(u), ParcelFileDescriptor.parseMode(modo));
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        if (p == null) p = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(p);
        if (URI.equals(u)) {
            MatrixCursor.RowBuilder f = c.newRow();
            for (String x : p) f.add(OpenableColumns.DISPLAY_NAME.equals(x) ? "foto.jpg" : OpenableColumns.SIZE.equals(x) ? (Object) archivo(getContext()).length() : null);
        }
        return c;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "image/jpeg"; }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
