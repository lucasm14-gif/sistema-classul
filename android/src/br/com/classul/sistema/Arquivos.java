package br.com.classul.sistema;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Entrega a outros apps (leitor de PDF, WhatsApp) só o arquivo que a pessoa mandou abrir ou compartilhar. */
public class Arquivos extends ContentProvider {
    static File pasta(Context c) {
        return new File(c.getCacheDir(), "arquivos");
    }

    static Uri endereco(Context c, File f) {
        return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".arquivos")
                .appendPath(f.getParentFile().getName()).appendPath(f.getName()).build();
    }

    static String tipoPeloNome(String nome) {
        int p = nome.lastIndexOf('.');
        String t = p < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(nome.substring(p + 1).toLowerCase());
        return t == null ? "application/octet-stream" : t;
    }

    private File arquivo(Uri uri) throws FileNotFoundException {
        try {
            File base = pasta(getContext()).getCanonicalFile();
            File f = new File(base, String.valueOf(uri.getPath())).getCanonicalFile();
            if (f.getPath().startsWith(base.getPath() + File.separator) && f.isFile()) return f;
        } catch (IOException ignorado) {
            // cai no erro abaixo
        }
        throw new FileNotFoundException();
    }

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) { return tipoPeloNome(String.valueOf(uri.getLastPathSegment())); }

    @Override public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        return ParcelFileDescriptor.open(arquivo(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Cursor query(Uri uri, String[] colunas, String s, String[] a, String o) {
        try {
            File f = arquivo(uri);
            if (colunas == null) colunas = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            Object[] linha = new Object[colunas.length];
            for (int i = 0; i < colunas.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(colunas[i])) linha[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(colunas[i])) linha[i] = f.length();
            }
            MatrixCursor c = new MatrixCursor(colunas, 1);
            c.addRow(linha);
            return c;
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
