package br.com.classul.sistema;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * O que a página pode pedir ao app (ver res/raw/ponte.js). Toda chamada traz a senha sorteada
 * que só a página principal do sistema recebe: um iframe de fora (e-mail, por exemplo) não a tem.
 */
class Ponte {
    private static final long UM_DIA = 24 * 3600 * 1000L;
    private static final Pattern RGB = Pattern.compile("rgb\\((\\d+), ?(\\d+), ?(\\d+)\\)");

    final String senha = UUID.randomUUID().toString();
    private final MainActivity tela;
    private final Map<String, File> abertos = new ConcurrentHashMap<>();
    private TextToSpeech voz;
    private boolean vozPronta;
    private WebView folha; // precisa existir até a impressão terminar

    Ponte(MainActivity tela) {
        this.tela = tela;
        new Thread(this::limparAntigos).start();
    }

    private boolean vale(String s) { return senha.equals(s); }

    // ---------------------------------------------------------------- arquivos

    @JavascriptInterface
    public String comecar(String s, String nome, String tipo) {
        if (!vale(s)) return "";
        try {
            String id = UUID.randomUUID().toString();
            File dir = new File(Arquivos.pasta(tela), id);
            if (!dir.mkdirs()) return "";
            File f = new File(dir, nomeSeguro(nome, tipo));
            if (!f.createNewFile()) return "";
            abertos.put(id, f);
            return id;
        } catch (IOException e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean parte(String s, String id, String dados) {
        File f = vale(s) ? abertos.get(id) : null;
        if (f == null) return false;
        try (FileOutputStream o = new FileOutputStream(f, true)) {
            o.write(Base64.decode(dados, Base64.DEFAULT));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            abertos.remove(id);
            f.delete();
            return false;
        }
    }

    @JavascriptInterface
    public void terminar(String s, String id, String acao) {
        File f = vale(s) ? abertos.remove(id) : null;
        if (f == null) return;
        if ("salvar".equals(acao)) salvar(f);
        else tela.runOnUiThread(() -> {
            if ("abrir".equals(acao)) abrir(f);
            else compartilhar(f);
        });
    }

    static String nomeSeguro(String nome, String tipo) {
        String n = nome == null ? "" : nome.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-").trim();
        while (n.startsWith(".")) n = n.substring(1);
        if (n.length() > 120) n = n.substring(n.length() - 120);
        if (n.isEmpty()) {
            String puro = tipo == null ? "" : tipo.split(";")[0].trim();
            String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(puro);
            n = "arquivo" + (ext == null ? "" : "." + ext);
        }
        return n;
    }

    private void salvar(File f) {
        ContentResolver r = tela.getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, f.getName());
        v.put(MediaStore.Downloads.MIME_TYPE, Arquivos.tipoPeloNome(f.getName()));
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri destino = null;
        try {
            destino = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (destino == null) throw new IOException();
            try (OutputStream o = r.openOutputStream(destino)) {
                Files.copy(f.toPath(), o);
            }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            r.update(destino, v, null, null);
        } catch (IOException | RuntimeException e) {
            if (destino != null) r.delete(destino, null, null);
            dizer("Não deu para salvar o arquivo. Confira o espaço do celular.");
            return;
        }
        tela.runOnUiThread(() -> {
            if (tela.isFinishing() || tela.isDestroyed()) return;
            new AlertDialog.Builder(tela)
                    .setTitle("Salvo em Downloads")
                    .setMessage(f.getName())
                    .setPositiveButton("Abrir", (d, w) -> abrir(f))
                    .setNeutralButton("Compartilhar", (d, w) -> compartilhar(f))
                    .setNegativeButton("Fechar", null)
                    .show();
        });
    }

    private void abrir(File f) {
        Uri uri = Arquivos.endereco(tela, f);
        Intent i = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, Arquivos.tipoPeloNome(f.getName()))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            tela.startActivity(i);
        } catch (ActivityNotFoundException e) {
            compartilhar(f); // sem app para este tipo: deixa mandar para outro lugar
        }
    }

    private void compartilhar(File f) {
        Uri uri = Arquivos.endereco(tela, f);
        Intent i = new Intent(Intent.ACTION_SEND)
                .setType(Arquivos.tipoPeloNome(f.getName()))
                .putExtra(Intent.EXTRA_STREAM, uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri(f.getName(), uri));
        tela.startActivity(Intent.createChooser(i, null));
    }

    private void limparAntigos() {
        File[] pastas = Arquivos.pasta(tela).listFiles();
        if (pastas == null) return;
        for (File p : pastas) {
            if (System.currentTimeMillis() - p.lastModified() < UM_DIA) continue;
            File[] dentro = p.listFiles();
            if (dentro != null) for (File f : dentro) f.delete();
            p.delete();
        }
    }

    // ------------------------------------------------------------------ outros

    @JavascriptInterface
    public void link(String s, String url) {
        if (vale(s)) tela.runOnUiThread(() -> tela.abrirFora(Uri.parse(url)));
    }

    @JavascriptInterface
    public void compartilharTexto(String s, String texto) {
        if (!vale(s)) return;
        Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, texto);
        tela.runOnUiThread(() -> tela.startActivity(Intent.createChooser(i, null)));
    }

    @JavascriptInterface
    public void aviso(String s, String texto) {
        if (vale(s)) dizer(texto);
    }

    @JavascriptInterface
    public void cor(String s, String css) {
        Matcher m = RGB.matcher(css == null ? "" : css);
        if (!vale(s) || !m.matches()) return;
        int c = Color.rgb(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)));
        tela.runOnUiThread(() -> tela.pintarBarras(c));
    }

    @JavascriptInterface
    public void imprimir(String s, String html, String titulo) {
        if (!vale(s)) return;
        tela.runOnUiThread(() -> {
            folha = new WebView(tela); // sem JavaScript: só desenha a folha
            folha.setWebViewClient(new WebViewClient() {
                private boolean foi;

                @Override public void onPageFinished(WebView w, String url) {
                    if (foi) return;
                    foi = true;
                    String nome = titulo == null || titulo.isEmpty() ? "Classul" : titulo;
                    PrintManager p = (PrintManager) tela.getSystemService(Context.PRINT_SERVICE);
                    p.print(nome, w.createPrintDocumentAdapter(nome),
                            new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                }
            });
            folha.loadDataWithBaseURL(tela.getString(R.string.endereco), html, "text/html", "utf-8", null);
        });
    }

    @JavascriptInterface
    public void falar(String s, String texto, String idioma, float ritmo) {
        if (!vale(s)) return;
        tela.runOnUiThread(() -> {
            if (texto.isEmpty()) {
                if (voz != null) voz.stop();
            } else if (voz == null) {
                voz = new TextToSpeech(tela, ok -> {
                    vozPronta = ok == TextToSpeech.SUCCESS;
                    dizerEmVoz(texto, idioma, ritmo);
                });
            } else dizerEmVoz(texto, idioma, ritmo);
        });
    }

    private void dizerEmVoz(String texto, String idioma, float ritmo) {
        if (!vozPronta || voz.setLanguage(Locale.forLanguageTag(idioma)) < TextToSpeech.LANG_AVAILABLE) {
            dizer("Este celular não tem a voz deste idioma. Dá para instalar em Configurações, Conversão de texto em voz.");
            return;
        }
        voz.setSpeechRate(ritmo);
        voz.speak(texto, TextToSpeech.QUEUE_FLUSH, null, "fala");
    }

    private void dizer(String texto) {
        tela.runOnUiThread(() -> Toast.makeText(tela, texto, Toast.LENGTH_LONG).show());
    }

    void fechar() {
        if (voz != null) voz.shutdown();
    }
}
