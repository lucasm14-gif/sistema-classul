// Entra em cada página do sistema aberta no app. O WebView do Android não baixa blob,
// não abre PDF, não imprime e não compartilha: aqui esses pedidos vão para o app.
(function (T) {
  var N = window.ClassulNativo;
  if (!N || window.__classulApp) return;
  window.__classulApp = 1;
  var PARTE = 768 * 1024; // múltiplo de 3: as partes em base64 se juntam sem sobra

  function base64(pedaco) {
    return new Promise(function (ok, erro) {
      var r = new FileReader();
      r.onload = function () { ok(r.result.slice(r.result.indexOf(',') + 1)); };
      r.onerror = function () { erro(r.error); };
      r.readAsDataURL(pedaco);
    });
  }
  async function enviar(blob, nome, acao) {
    var id = N.comecar(T, nome || blob.name || '', blob.type || '');
    if (!id) throw new Error('sem espaço');
    for (var i = 0; i < blob.size; i += PARTE) {
      if (!N.parte(T, id, await base64(blob.slice(i, i + PARTE)))) throw new Error('sem espaço');
    }
    N.terminar(T, id, acao);
  }
  function porEndereco(url, nome, acao) {
    // o fetch começa já: o sistema apaga o endereço do blob logo depois do clique
    return fetch(url)
      .then(function (r) { return r.blob(); })
      .then(function (b) { return enviar(b, nome, acao); })
      .catch(function () { N.aviso(T, 'Não deu para abrir o arquivo.'); });
  }
  var local = function (u) { return /^(blob|data):/.test(u); };
  window.__classulAbrir = function (url) { porEndereco(url, '', 'abrir'); };

  // Baixar: <a download>, clicado pela pessoa ou pelo código
  var clicar = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && local(this.href)) porEndereco(this.href, this.download, 'salvar');
    else clicar.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || !local(a.href) || !(a.hasAttribute('download') || a.target === '_blank')) return;
    e.preventDefault();
    porEndereco(a.href, a.download, a.hasAttribute('download') ? 'salvar' : 'abrir');
  }, true);

  // Janela nova: arquivo abre no leitor do celular; site abre no app dele (WhatsApp, Drive…)
  function abrir(url) {
    if (!url || url === 'about:blank') return;
    url = new URL(url, location.href).href;
    if (local(url)) porEndereco(url, '', 'abrir');
    else N.link(T, url);
  }
  window.open = function (url) {
    if (url) { abrir(String(url)); return null; }
    // aberta vazia no clique, para receber o endereço depois
    var lugar = { assign: abrir, replace: abrir };
    Object.defineProperty(lugar, 'href', { set: abrir, get: function () { return 'about:blank'; } });
    var janela = { closed: false, close: function () { this.closed = true; }, focus: function () {} };
    Object.defineProperty(janela, 'location', { get: function () { return lugar; }, set: abrir });
    return janela;
  };

  // Compartilhar (a tela de notas do celular já usa quando existe)
  if (!navigator.share) {
    navigator.canShare = function (d) { return !!(d && ((d.files && d.files.length === 1) || (!d.files && (d.text || d.url)))); };
    navigator.share = function (d) {
      if (d.files && d.files.length) return enviar(d.files[0], d.files[0].name, 'compartilhar');
      N.compartilharTexto(T, [d.title, d.text, d.url].filter(Boolean).join('\n'));
      return Promise.resolve();
    };
  }

  // Imprimir: o sistema monta a folha num iframe e chama print() nele
  function imprimir(w) {
    N.imprimir(T, '<!doctype html>' + w.document.documentElement.outerHTML, w.document.title || document.title);
    setTimeout(function () { if (w.onafterprint) w.onafterprint(); }, 500);
  }
  window.print = function () { imprimir(window); };
  document.addEventListener('load', function (e) {
    if (e.target.tagName !== 'IFRAME') return;
    try {
      var w = e.target.contentWindow;
      if (w.document) w.print = function () { imprimir(w); };
    } catch (err) { /* iframe de outro site */ }
  }, true);

  // PDF dentro da tela (anexo de e-mail): o quadro ficaria em branco, então abre no leitor
  var quadros = document.getElementsByTagName('iframe');
  new MutationObserver(function () {
    [].forEach.call(quadros, function (q) {
      var url = q.src;
      if (q.__visto || url.slice(0, 5) !== 'blob:') return;
      q.__visto = 1;
      fetch(url).then(function (r) { return r.blob(); }).then(function (b) {
        if (b.type !== 'application/pdf') return;
        q.srcdoc = '<body style="font:18px sans-serif;display:grid;place-content:center;gap:16px;height:90vh;margin:0;text-align:center">O PDF abre no leitor do celular.' +
          '<button style="font:inherit;padding:14px 22px;border:0;border-radius:99px;background:#111;color:#fff" onclick="parent.__classulAbrir(\'' + url + '\')">Abrir o PDF</button></body>';
        enviar(b, q.title, 'abrir');
      }).catch(function () {});
    });
  }).observe(document, { childList: true, subtree: true });

  // Voz do chinês, na área de estudos
  if (!('speechSynthesis' in window)) {
    window.SpeechSynthesisUtterance = function (texto) { this.text = texto; this.lang = 'zh-CN'; this.rate = 1; };
    window.speechSynthesis = {
      getVoices: function () { return []; },
      speak: function (u) { N.falar(T, String(u.text), u.lang || 'zh-CN', u.rate || 1); },
      cancel: function () { N.falar(T, '', '', 1); }
    };
  }

  // Botão voltar: fecha a janela aberta, como o Esc no computador
  window.__classulVoltar = function () {
    var perguntas = document.querySelectorAll('dialog[open]');
    if (perguntas.length) { perguntas[perguntas.length - 1].close(); return true; }
    var abertas = [].filter.call(document.querySelectorAll('[role="dialog"], [role="menu"]'), function (d) { return d.getClientRects().length; });
    if (!abertas.length) return false;
    var d = abertas[abertas.length - 1];
    var alvo = d.contains(document.activeElement) ? document.activeElement : d;
    alvo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    return true;
  };

  // A barra de cima do celular acompanha o tema claro/escuro da tela
  function cor() { if (document.body) N.cor(T, getComputedStyle(document.body).backgroundColor); }
  new MutationObserver(function () { setTimeout(cor, 60); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  if (document.readyState === 'complete') cor();
  window.addEventListener('load', cor);
})
