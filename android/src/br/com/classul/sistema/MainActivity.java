package br.com.classul.sistema;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.AssetFileDescriptor;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** O sistema da Classul em tela cheia. As telas vêm do site: mudou lá, mudou aqui. */
public class MainActivity extends Activity {
    private static final int ESCOLHER = 1;
    private static final int MICROFONE = 2;

    private WebView web;
    private FrameLayout raiz;
    private View semInternet;
    private Ponte ponte;
    private Uri inicio;
    private String script;
    private boolean falhou;
    private ValueCallback<Uri[]> esperandoArquivo;
    private Uri foto;
    private PermissionRequest esperandoMicrofone;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        inicio = Uri.parse(getString(R.string.endereco));
        ponte = new Ponte(this);
        script = lerScript() + "('" + ponte.senha + "')";

        raiz = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        raiz.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        semInternet = telaSemInternet();
        raiz.addView(semInternet);
        setContentView(raiz);
        ajustarBordas();
        pintarBarras(getColor(R.color.fundo));

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " ClassulApp/" + versao());
        web.addJavascriptInterface(ponte, "ClassulNativo");
        web.setWebViewClient(new Paginas());
        web.setWebChromeClient(new Janela());
        web.setDownloadListener((url, agente, disposicao, tipo, tamanho) -> {
            if (url.startsWith("blob:")) web.evaluateJavascript("window.__classulAbrir&&__classulAbrir(" + org.json.JSONObject.quote(url) + ")", null);
            else abrirFora(Uri.parse(url));
        });

        if (estado == null || web.restoreState(estado) == null) web.loadUrl(inicio.toString());
    }

    private String versao() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "0";
        }
    }

    private String lerScript() {
        try (InputStream e = getResources().openRawResource(R.raw.ponte)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = e.read(b)) > 0; ) o.write(b, 0, n);
            return o.toString("UTF-8").trim();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private boolean doSistema(Uri u) {
        return u != null && inicio.getScheme().equals(u.getScheme()) && inicio.getAuthority().equals(u.getAuthority());
    }

    /** WhatsApp, Drive, login do Google, telefone: abre no app ou navegador do celular. */
    void abrirFora(Uri u) {
        String esquema = String.valueOf(u.getScheme());
        if (!esquema.matches("https?|mailto|tel|whatsapp")) return;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Nenhum app do celular abre este link.", Toast.LENGTH_LONG).show();
        }
    }

    // ----------------------------------------------------------------- páginas

    private class Paginas extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (!r.isForMainFrame() && !r.hasGesture()) return false;
            if (doSistema(r.getUrl())) return false;
            abrirFora(r.getUrl());
            return true;
        }

        private void ligarPonte(String url) {
            if (doSistema(Uri.parse(url))) web.evaluateJavascript(script, null);
        }

        @Override public void onPageStarted(WebView v, String url, Bitmap icone) {
            falhou = false;
            ligarPonte(url);
        }

        @Override public void onPageCommitVisible(WebView v, String url) { ligarPonte(url); }

        @Override public void onPageFinished(WebView v, String url) {
            ligarPonte(url);
            semInternet.setVisibility(falhou ? View.VISIBLE : View.GONE);
        }

        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            falhou = true;
            semInternet.setVisibility(View.VISIBLE);
        }

        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // o Android encerrou a página para liberar memória: abre de novo em vez de fechar o app
            raiz.removeView(web);
            web.destroy();
            web = null;
            recreate();
            return true;
        }
    }

    private class Janela extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> volta, FileChooserParams p) {
            if (esperandoArquivo != null) esperandoArquivo.onReceiveValue(null);
            esperandoArquivo = volta;
            return escolherArquivo(p);
        }

        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean soMicrofone = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
            if (!soMicrofone || !doSistema(r.getOrigin())) {
                r.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                r.grant(r.getResources());
            } else {
                esperandoMicrofone = r;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MICROFONE);
            }
        }
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] nomes, int[] respostas) {
        if (pedido != MICROFONE || esperandoMicrofone == null) return;
        if (respostas.length > 0 && respostas[0] == PackageManager.PERMISSION_GRANTED) esperandoMicrofone.grant(esperandoMicrofone.getResources());
        else esperandoMicrofone.deny();
        esperandoMicrofone = null;
    }

    // ---------------------------------------------------------- anexar arquivo

    private boolean escolherArquivo(WebChromeClient.FileChooserParams p) {
        StringBuilder tudo = new StringBuilder();
        for (String a : p.getAcceptTypes()) tudo.append(a).append(',');
        String[] aceita = tudo.toString().replace(" ", "").replaceAll("^,+|,+$", "").split(",+");
        boolean qualquer = aceita[0].isEmpty();
        boolean imagem = qualquer;
        boolean soTipos = !qualquer;
        for (String a : aceita) {
            if (a.startsWith("image/")) imagem = true;
            if (!a.contains("/")) soTipos = false; // ".cdr", ".eps": o Android não conhece, mostra tudo
        }

        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        if (soTipos) i.putExtra(Intent.EXTRA_MIME_TYPES, aceita);
        if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        Intent escolha = Intent.createChooser(i, "Anexar arquivo");
        if (imagem) {
            Intent camera = camera();
            if (camera != null) escolha.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{camera});
        }
        try {
            startActivityForResult(escolha, ESCOLHER);
            return true;
        } catch (ActivityNotFoundException e) {
            entregar(null);
            return true;
        }
    }

    private Intent camera() {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, "classul-" + System.currentTimeMillis() + ".jpg");
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Classul");
        try {
            foto = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        } catch (RuntimeException e) {
            foto = null;
        }
        if (foto == null) return null;
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, foto)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", foto));
        return i;
    }

    private boolean fotoTirada() {
        if (foto == null) return false;
        try (AssetFileDescriptor f = getContentResolver().openAssetFileDescriptor(foto, "r")) {
            return f != null && f.getLength() > 0;
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        if (pedido != ESCOLHER) return;
        Uri[] uris = null;
        if (resultado == RESULT_OK) {
            ClipData varios = dados == null ? null : dados.getClipData();
            if (dados != null && dados.getData() != null) uris = new Uri[]{dados.getData()};
            else if (varios != null && varios.getItemCount() > 0) {
                uris = new Uri[varios.getItemCount()];
                for (int i = 0; i < uris.length; i++) uris[i] = varios.getItemAt(i).getUri();
            }
            if (uris == null && fotoTirada()) uris = new Uri[]{foto};
        }
        entregar(uris);
    }

    private void entregar(Uri[] uris) {
        boolean usouFoto = uris != null && uris.length == 1 && uris[0].equals(foto);
        if (foto != null && !usouFoto) getContentResolver().delete(foto, null, null); // reserva vazia
        foto = null;
        if (esperandoArquivo != null) esperandoArquivo.onReceiveValue(uris);
        esperandoArquivo = null;
    }

    // ------------------------------------------------------------------- tela

    private void ajustarBordas() {
        if (Build.VERSION.SDK_INT < 30) return; // no Android 10 o sistema já reserva as barras
        getWindow().setDecorFitsSystemWindows(false);
        raiz.setOnApplyWindowInsetsListener((v, i) -> {
            Insets b = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsets.CONSUMED;
        });
    }

    @SuppressWarnings("deprecation")
    void pintarBarras(int cor) {
        raiz.setBackgroundColor(cor);
        Window w = getWindow();
        w.setStatusBarColor(cor);
        w.setNavigationBarColor(cor);
        int claros = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        int v = w.getDecorView().getSystemUiVisibility();
        w.getDecorView().setSystemUiVisibility(Color.luminance(cor) > 0.4 ? v | claros : v & ~claros);
    }

    private View telaSemInternet() {
        boolean escuro = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int dp = Math.round(getResources().getDisplayMetrics().density);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER);
        l.setPadding(32 * dp, 0, 32 * dp, 0);
        l.setBackgroundColor(getColor(R.color.fundo));
        l.setClickable(true);
        TextView t = new TextView(this);
        t.setText("Não deu para abrir o sistema.\nConfira a internet do celular.");
        t.setTextSize(18);
        t.setGravity(Gravity.CENTER);
        t.setTextColor(escuro ? 0xffeeeeee : 0xff1a1a1a);
        l.addView(t);
        Button b = new Button(this);
        b.setText("Tentar de novo");
        b.setOnClickListener(x -> {
            if (web.getUrl() == null || !doSistema(Uri.parse(web.getUrl()))) web.loadUrl(inicio.toString());
            else web.reload();
        });
        LinearLayout.LayoutParams m = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        m.topMargin = 20 * dp;
        l.addView(b, m);
        l.setVisibility(View.GONE);
        return l;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null) return;
        if (falhou) {
            moveTaskToBack(true);
            return;
        }
        web.evaluateJavascript("!!(window.__classulVoltar&&__classulVoltar())", fechou -> {
            if ("true".equals(fechou) || web == null) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle estado) {
        super.onSaveInstanceState(estado);
        if (web != null) web.saveState(estado);
    }

    @Override
    protected void onDestroy() {
        ponte.fechar();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
