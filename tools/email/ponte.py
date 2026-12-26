#!/usr/bin/python3
# -*- coding: utf-8 -*-
"""Ponte de e-mail do Sistema Classul. Roda na HOSPEDAGEM (cPanel), não na Vercel.

O sistema entra por SSH com uma chave própria, presa a este programa pelo
~/.ssh/authorized_keys (command="...",restrict): ela não abre terminal nem outros arquivos.
Entra um pedido em JSON por linha no stdin e sai uma resposta em JSON por linha no stdout.
O programa fica de pé esperando o próximo pedido: abrir a conexão é a parte demorada.

Lê as caixas direto da pasta (formato Maildir), envia pelo sendmail da hospedagem e
nunca apaga mensagem: "excluir" é mover para a Lixeira (.Trash).

O índice (indice.db, ao lado deste programa) guarda assunto, prévia e texto de cada
mensagem já vista, para a lista e a busca não abrirem arquivo por arquivo. Pode ser
apagado: ele se refaz sozinho.

Instalar ou atualizar: tools/email/instalar.sh
"""
import base64
import html as html_lib
import json
import os
import re
import signal
import sqlite3
import subprocess
import sys
import time
import unicodedata
from email import message_from_bytes, policy
from email.utils import getaddresses, parsedate_to_datetime
from urllib.parse import quote

DOMINIO = 'classul.com.br'
BASE = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != '--indexar' else os.path.expanduser('~/mail/' + DOMINIO)
SENDMAIL = sys.argv[2] if len(sys.argv) > 2 else '/usr/sbin/sendmail'
INDICE = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'indice.db')
ESPERA = 300  # segundos sem pedido até o programa encerrar
POR_PAGINA = 40
JANELA = 128 * 1024  # o texto vem no começo do arquivo; o resto costuma ser anexo
DIAS_TALVEZ = 60
LIMITE_IMAGENS = 2 * 1024 * 1024
LIMITE_TEXTO = 1024 * 1024
LIMITE_ENCAMINHAR = 20 * 1024 * 1024
PAPEIS = {
    'sent': 'enviados', 'sent messages': 'enviados', 'sent items': 'enviados', 'enviados': 'enviados',
    'drafts': 'rascunhos', 'rascunhos': 'rascunhos', 'spam': 'spam', 'junk': 'spam', 'junk e-mail': 'spam',
    'trash': 'lixeira', 'deleted messages': 'lixeira', 'deleted items': 'lixeira', 'lixeira': 'lixeira',
    'archive': 'arquivo', 'arquivo': 'arquivo',
}
PADRAO = {'enviados': 'Sent', 'spam': 'spam', 'lixeira': 'Trash', 'arquivo': 'Archive'}


class Erro(Exception):
    def __init__(self, texto, status=400):
        super().__init__(texto)
        self.status = status


def limpo(s):
    """Texto sempre válido em UTF-8, mesmo com cabeçalho fora do padrão."""
    return str(s or '').encode('utf-8', 'surrogateescape').decode('utf-8', 'replace').replace('\x00', '')


def nome_pasta(s):
    """Nomes com acento são gravados em UTF-7 modificado (RFC 3501)."""
    def troca(m):
        if not m.group(1):
            return '&'
        t = m.group(1).replace(',', '/')
        try:
            return base64.b64decode(t + '=' * (-len(t) % 4)).decode('utf-16-be')
        except Exception:
            return m.group(0)
    return re.sub(r'&([^-]*)-', troca, s)


# ---------- Pastas e arquivos ----------

def caixas():
    return sorted(d for d in os.listdir(BASE) if not d.startswith('.') and os.path.isdir(os.path.join(BASE, d, 'cur')))


def dir_caixa(caixa):
    if caixa not in caixas():
        raise Erro('Caixa de e-mail não encontrada.', 404)
    return os.path.join(BASE, caixa)


def nomes_pastas(raiz):
    return sorted(d[1:] for d in os.listdir(raiz) if d.startswith('.') and len(d) > 1 and os.path.isdir(os.path.join(raiz, d, 'cur')))


def dir_pasta(raiz, pasta):
    if pasta == 'INBOX':
        return raiz
    if pasta not in nomes_pastas(raiz):
        raise Erro('Pasta não encontrada.', 404)
    return os.path.join(raiz, '.' + pasta)


def itens(d):
    """Mensagens da pasta, mais nova primeiro: (ordem, id, caminho, marcas)."""
    saida = []
    for sub in ('new', 'cur'):
        try:
            nomes = os.listdir(os.path.join(d, sub))
        except FileNotFoundError:
            continue
        for n in nomes:
            if n.startswith('.'):
                continue
            ident, _, marcas = n.partition(':2,')
            if 'T' in marcas:
                continue
            m = re.match(r'(\d+)', n)
            saida.append((int(m.group(1)) if m else 0, ident, os.path.join(d, sub, n), marcas))
    saida.sort(key=lambda x: (x[0], x[1]), reverse=True)
    return saida


def achar(d, ident):
    for it in itens(d):
        if it[1] == ident:
            return it
    raise Erro('Esta mensagem não está mais nesta pasta.', 404)


def nao_lidas(d):
    n = 0
    for sub in ('new', 'cur'):
        try:
            nomes = os.listdir(os.path.join(d, sub))
        except FileNotFoundError:
            continue
        for x in nomes:
            marcas = x.partition(':2,')[2]
            n += not x.startswith('.') and 'S' not in marcas and 'T' not in marcas
    return n


def pastas(raiz):
    lista = [{'caminho': 'INBOX', 'papel': 'entrada', 'nome': 'INBOX'}]
    usados = set()
    for p in nomes_pastas(raiz):
        papel = PAPEIS.get(p.lower())
        if papel in usados:
            papel = None
        usados.add(papel)
        lista.append({'caminho': p, 'papel': papel, 'nome': limpo(nome_pasta(p)).replace('.', ' / ')})
    for p in lista:
        p['nao_lidas'] = nao_lidas(dir_pasta(raiz, p['caminho']))
    return lista


def pasta_de(raiz, papel):
    if papel == 'entrada':
        return 'INBOX'
    for p in nomes_pastas(raiz):
        if PAPEIS.get(p.lower()) == papel:
            return p
    novo = PADRAO[papel]
    d = os.path.join(raiz, '.' + novo)
    for sub in ('', 'cur', 'new', 'tmp'):
        os.makedirs(os.path.join(d, sub), mode=0o700, exist_ok=True)
    open(os.path.join(d, 'maildirfolder'), 'a').close()
    try:
        with open(os.path.join(raiz, 'subscriptions'), 'r+') as f:
            texto = f.read()
            if novo not in texto.split('\n'):
                f.write(novo + '\n')
    except OSError:
        pass
    return novo


def marcar(it, por='', tirar=''):
    """As marcas ficam no nome do arquivo: S lida, R respondida, F estrela."""
    novas = ''.join(sorted((set(it[3]) | set(por)) - set(tirar)))
    pasta = os.path.dirname(os.path.dirname(it[2]))
    destino = os.path.join(pasta, 'cur', it[1] + ':2,' + novas)
    if destino != it[2]:
        os.rename(it[2], destino)
    return (it[0], it[1], destino, novas)


# ---------- Leitura ----------

def pessoas(msg, campo):
    try:
        h = msg[campo]
        if h is None:
            return []
        lista = [(a.display_name, a.addr_spec) for a in h.addresses]
    except Exception:
        try:
            lista = getaddresses([str(v) for v in (msg.get_all(campo) or [])])
        except Exception:
            lista = []
    return [{'nome': limpo(n), 'email': limpo(e)} for n, e in lista if e and e != '<>']


def texto_cab(msg, campo):
    try:
        return limpo(msg[campo]).replace('\r', '').replace('\n', '')
    except Exception:
        return ''


def data_iso(msg, ordem):
    try:
        d = parsedate_to_datetime(str(msg['date']))
        t = d.timestamp()
        if 0 < t < time.time() + 86400:
            return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))
    except Exception:
        pass
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(ordem)) if ordem else None


def resumo(it, msg):
    return {
        'uid': it[1], 'ordem': it[0], 'assunto': texto_cab(msg, 'subject'),
        'de': (pessoas(msg, 'from') or [{'nome': '', 'email': ''}])[0], 'para': pessoas(msg, 'to'),
        'data': data_iso(msg, it[0]),
    }


def situacao(it, caixa, pasta):
    """Onde está e o que muda na mensagem: mora no nome do arquivo, fora do índice."""
    papel = 'entrada' if pasta == 'INBOX' else PAPEIS.get(pasta.lower())
    return {'caixa': caixa, 'pasta': pasta, 'papel': papel, 'lida': 'S' in it[3], 'respondida': 'R' in it[3], 'estrela': 'F' in it[3]}


def decodificar(parte):
    dados = parte.get_payload(decode=True) or b''
    dados = dados[:LIMITE_TEXTO]
    try:
        declarado = parte.get_content_charset()
    except Exception:
        declarado = None
    for cs in (declarado, 'utf-8', 'cp1252'):
        if not cs or cs == 'us-ascii':
            continue
        try:
            return dados.decode(cs)
        except (LookupError, UnicodeDecodeError):
            pass
    return dados.decode('latin-1')


def dados_da(parte):
    if parte.get_content_type() == 'message/rfc822':
        return parte.get_payload(0).as_bytes()
    return parte.get_payload(decode=True) or b''


def tipo_imagem(dados):
    """Olha os primeiros bytes: muito programa manda imagem marcada como arquivo genérico."""
    if dados.startswith(b'\x89PNG'):
        return 'image/png'
    if dados.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if dados.startswith(b'GIF8'):
        return 'image/gif'
    if dados[:4] == b'RIFF' and dados[8:12] == b'WEBP':
        return 'image/webp'
    if dados.startswith(b'BM'):
        return 'image/bmp'
    return ''


def abrir(it):
    with open(it[2], 'rb') as f:
        return message_from_bytes(f.read(), policy=policy.default)


def separar(msg):
    """Corpo, imagens do corpo (cid:) e anexos, com o número de cada parte."""
    html, texto, embutidas, anexos = [], [], [], []
    n = [0]

    def anda(p):
        n[0] += 1
        meu = n[0]
        tipo = p.get_content_type()
        if p.is_multipart() and tipo != 'message/rfc822':
            for f in p.iter_parts() if tipo.startswith('multipart/') else p.get_payload():
                anda(f)
            return
        try:
            nome = limpo(p.get_filename())
        except Exception:
            nome = ''
        try:
            solto = p.get_content_disposition() == 'attachment' or bool(nome)
        except Exception:
            solto = bool(nome)
        cid = texto_cab(p, 'content-id').strip().strip('<>')
        if tipo == 'text/html' and not solto:
            html.append(p)
        elif tipo == 'text/plain' and not solto:
            texto.append(p)
        elif cid and (tipo.startswith('image/') or tipo == 'application/octet-stream'):
            embutidas.append((meu, p, nome or 'imagem', cid))
        else:
            anexos.append((meu, p, nome or ('mensagem.eml' if tipo == 'message/rfc822' else 'anexo')))

    anda(msg)
    return html, texto, embutidas, anexos


# ---------- Índice ----------

VERSAO = 1
_db = [None]
TEMAS = re.compile(r'\b(placas?|plaquetas?|homenage\w*|trofeus?|medalhas?|estojos?|brindes?|jazigos?|inauguracao|gravacao|gravar|orcamentos?|cotacao)\b')
FORTES = re.compile(r'\b(placas?|plaquetas?|homenage\w*|trofeus?|medalhas?|estojos?|jazigos?)\b')
AUTOMATICO = re.compile(r'(no.?reply|nao.?respond|mailer-daemon|postmaster|newsletter|bounce)', re.I)


def banco(onde=None):
    if _db[0] is None:
        db = sqlite3.connect(onde or INDICE, timeout=5, isolation_level=None)
        db.execute('PRAGMA journal_mode=WAL')
        db.execute('PRAGMA synchronous=NORMAL')
        if db.execute('PRAGMA user_version').fetchone()[0] != VERSAO:
            db.execute('DROP TABLE IF EXISTS m')
            db.execute('DROP TABLE IF EXISTS faxina')
        db.execute('CREATE TABLE IF NOT EXISTS m (caixa TEXT, uid TEXT, ordem INTEGER, mid TEXT, conversa TEXT, anexos INTEGER, talvez INTEGER, resumo TEXT, busca TEXT, PRIMARY KEY (caixa, uid))')
        db.execute('CREATE INDEX IF NOT EXISTS m_conversa ON m (caixa, conversa)')
        db.execute('CREATE INDEX IF NOT EXISTS m_mid ON m (caixa, mid)')
        db.execute('CREATE TABLE IF NOT EXISTS faxina (caixa TEXT PRIMARY KEY, em INTEGER)')
        db.execute('PRAGMA user_version=%d' % VERSAO)
        _db[0] = db
    return _db[0]


def sem_indice(erro):
    """Disco cheio ou arquivo estragado: segue com um índice só na memória deste programa."""
    if isinstance(erro, sqlite3.DatabaseError) and not isinstance(erro, sqlite3.OperationalError):
        for fim in ('', '-wal', '-shm'):
            try:
                os.unlink(INDICE + fim)
            except OSError:
                pass
    _db[0] = None
    banco(':memory:')


def simples(s):
    """Minúsculas e sem acento: é como a busca compara."""
    return ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if not unicodedata.combining(c))


def texto_do_html(h):
    h = re.sub(r'(?is)<!--.*?-->|<(style|script|head|title)\b.*?</\1\s*>', ' ', h)
    h = re.sub(r'(?i)<br\s*/?>|</(p|div|tr|li|h\d)>', '\n', h)
    return html_lib.unescape(re.sub(r'<[^>]+>', ' ', h)).replace('\u200c', '').replace('\u200b', '').replace('\xa0', ' ')


def ficha(caixa, it):
    """Abre a mensagem uma vez e tira o que a lista, a busca e a conversa precisam."""
    with open(it[2], 'rb') as f:
        comeco = f.read(JANELA)
        resto = f.read()
    msg = message_from_bytes(comeco, policy=policy.default)
    r = resumo(it, msg)
    try:
        h, t, _, anexos = separar(msg)
    except Exception:
        h, t, anexos = [], [], []
    nomes = [a[2] for a in anexos]
    cortado = len(re.findall(rb'(?im)^content-disposition:\s*attachment', resto))
    for n in re.findall(rb'(?i)filename="([^"\r\n=]{1,150})"', resto):
        nomes.append(limpo(n.decode('utf-8', 'replace')))
    texto = limpo('\n'.join(decodificar(p) for p in t))
    if not texto.strip():
        texto = texto_do_html(limpo('\n'.join(decodificar(p) for p in h)))
    corrido = re.sub(r'\s+', ' ', texto).strip()
    # a prévia para onde começa a mensagem citada
    corte = re.search(r'(?s).{2,}?(?= Em .{8,160}? escreveu:| On .{8,160}? wrote:| ?-{4,} ?(Mensagem|Original|Forwarded))', corrido[:700])
    r['previa'] = (corte.group(0) if corte else corrido)[:180]
    r['anexos'] = max(len(anexos) + cortado, 0)
    r['arquivos'] = nomes[:4]
    mid = texto_cab(msg, 'message-id').strip()
    pais = re.findall(r'<[^<>\s]+>', texto_cab(msg, 'references') + ' ' + texto_cab(msg, 'in-reply-to'))
    conversa = pais[0] if pais else mid
    if pais:  # quem respondeu sem dizer de onde a conversa veio herda a do anterior
        achada = banco().execute('SELECT conversa FROM m WHERE caixa = ? AND mid IN (%s) LIMIT 1' % ','.join('?' * len(pais[-20:])), [caixa] + pais[-20:]).fetchone()
        conversa = achada[0] if achada else conversa
    quem = ' '.join('%s %s' % (p['nome'], p['email']) for p in [r['de']] + r['para'] + pessoas(msg, 'cc'))
    busca = simples(' '.join([r['assunto'], quem, ' '.join(nomes), corrido[:8000]]))
    # E-mail do Spam que tem cara de cliente: fala do que a Classul faz e não é disparo em massa
    massa = any(msg.get(c) for c in ('list-unsubscribe', 'list-id', 'feedback-id', 'x-campaign', 'x-mailgun-sid')) or 'bulk' in str(msg.get('precedence') or '').lower()
    olhar = simples(r['assunto'] + ' ' + corrido[:3000])
    talvez = not massa and not AUTOMATICO.search(r['de']['email']) and bool(FORTES.search(olhar)) and len(set(TEMAS.findall(olhar))) >= 1
    return (caixa, it[1], it[0], mid, conversa, r['anexos'], int(talvez), json.dumps(r, ensure_ascii=False), busca)


def indexar(caixa, lista, prazo=0):
    """Põe no índice o que falta. Devolve False se o prazo acabou antes."""
    tem = {u for u, in banco().execute('SELECT uid FROM m WHERE caixa = ?', (caixa,))}
    lote, inteiro = [], True
    for it in lista:
        if it[1] in tem:
            continue
        if prazo and time.time() > prazo:
            inteiro = False
            break
        try:
            lote.append(ficha(caixa, it))
        except FileNotFoundError:
            continue  # outro programa mexeu nela neste instante
        except Exception:
            lote.append((caixa, it[1], it[0], '', '', 0, 0, json.dumps({'uid': it[1], 'ordem': it[0], 'assunto': '', 'de': {'nome': '', 'email': ''}, 'para': [], 'data': None, 'previa': '', 'anexos': 0, 'arquivos': []}), ''))
        if len(lote) >= 50:
            gravar(lote)
            lote = []
    gravar(lote)
    return inteiro


def gravar(lote):
    if lote:
        db = banco()
        db.execute('BEGIN IMMEDIATE')
        db.executemany('INSERT OR REPLACE INTO m VALUES (?,?,?,?,?,?,?,?,?)', lote)
        db.execute('COMMIT')


def faxina(caixa, raiz):
    """Uma vez por dia, tira do índice o que não existe mais na caixa."""
    db = banco()
    ultima = db.execute('SELECT em FROM faxina WHERE caixa = ?', (caixa,)).fetchone()
    if ultima and ultima[0] > time.time() - 86400:
        return
    vivos = {it[1] for p in ['INBOX'] + nomes_pastas(raiz) for it in itens(dir_pasta(raiz, p))}
    mortos = [(caixa, u) for u, in db.execute('SELECT uid FROM m WHERE caixa = ?', (caixa,)).fetchall() if u not in vivos]
    db.executemany('DELETE FROM m WHERE caixa = ? AND uid = ?', mortos)
    db.execute('INSERT OR REPLACE INTO faxina VALUES (?, ?)', (caixa, int(time.time())))


def fichas(caixa, uids):
    saida = {}
    for i in range(0, len(uids), 400):
        lote = uids[i:i + 400]
        for u, r in banco().execute('SELECT uid, resumo FROM m WHERE caixa = ? AND uid IN (%s)' % ','.join('?' * len(lote)), [caixa] + lote):
            saida[u] = json.loads(r)
    return saida


def pasta_do_papel(raiz, papel):
    return next((p for p in nomes_pastas(raiz) if PAPEIS.get(p.lower()) == papel), None)


def pastas_da_busca(raiz):
    """Todas, menos Spam, Lixeira e Rascunhos."""
    return ['INBOX'] + [p for p in nomes_pastas(raiz) if PAPEIS.get(p.lower()) not in ('spam', 'lixeira', 'rascunhos')]


def talvez_clientes(caixa, raiz):
    """Não lidas do Spam, dos últimos dias, com cara de cliente."""
    p = pasta_do_papel(raiz, 'spam')
    if not p:
        return []
    desde = time.time() - DIAS_TALVEZ * 86400
    novas = [it for it in itens(dir_pasta(raiz, p)) if it[0] > desde]
    indexar(caixa, novas, time.time() + 2)
    sim = {u for u, in banco().execute('SELECT uid FROM m WHERE caixa = ? AND talvez = 1 AND ordem > ?', (caixa, int(desde)))}
    return [it for it in novas if it[1] in sim]


# ---------- Abrir ----------

def conversa_de(caixa, raiz, uid, mid, pais):
    """As outras mensagens da mesma conversa, inclusive as que nós enviamos."""
    db = banco()
    chaves = {c for c, in db.execute('SELECT conversa FROM m WHERE caixa = ? AND (uid = ? OR mid IN (%s))' % ','.join('?' * len(pais[-20:])), [caixa, uid] + pais[-20:]) if c}
    if mid:
        chaves |= {mid}
    if not chaves:
        return []
    chaves = list(chaves)[:20]
    uids = {u for u, in db.execute('SELECT uid FROM m WHERE caixa = ? AND conversa IN (%s) LIMIT 60' % ','.join('?' * len(chaves)), [caixa] + chaves)} - {uid}
    if not uids:
        return []
    saida, f = [], fichas(caixa, list(uids))
    for p in pastas_da_busca(raiz):
        for it in itens(dir_pasta(raiz, p)):
            if it[1] in f:
                saida.append(dict(f.pop(it[1]), **situacao(it, caixa, p)))
    return sorted(saida, key=lambda m: m['ordem'])


def ler_varias(alvos):
    """Várias de uma vez, sem marcar como lidas: a tela deixa pronto o que deve ser aberto."""
    saida, soma = [], 0
    for caixa, pasta, uid in alvos[:12]:
        try:
            it = achar(dir_pasta(dir_caixa(caixa), pasta), uid)
            if os.path.getsize(it[2]) > 1536 * 1024:
                continue
            m = ler(caixa, pasta, uid, marcar_lida=False)
        except Exception:
            continue
        soma += len(m['html']) + len(m['texto'])
        if soma > 2 * 1024 * 1024:
            break
        saida.append(m)
    return saida


def ler(caixa, pasta, uid, com_dados=False, marcar_lida=True):
    raiz = dir_caixa(caixa)
    d = dir_pasta(raiz, pasta)
    it = achar(d, uid)
    msg = abrir(it)
    h, t, embutidas, anexos = separar(msg)
    html = limpo('\n'.join(decodificar(p) for p in h))
    texto = limpo('\n'.join(decodificar(p) for p in t))
    gasto = 0
    for num, p, nome, cid in embutidas:
        dados = dados_da(p)
        tipo = tipo_imagem(dados)
        # o corpo pode citar o código da imagem escrito de outro jeito (%40 no lugar de @)
        alvo = re.compile('cid:(?:%s)' % '|'.join(re.escape(x) for x in {cid, quote(cid), quote(cid, safe='')}), re.I)
        if tipo and gasto + len(dados) <= LIMITE_IMAGENS and alvo.search(html):
            gasto += len(dados)
            uri = 'data:%s;base64,%s' % (tipo, base64.b64encode(dados).decode())
            html = alvo.sub(lambda _: uri, html)
        else:
            anexos.append((num, p, nome))
    lista, soma = [], 0
    for num, p, nome in anexos:
        dados = dados_da(p)
        a = {'parte': str(num), 'nome': nome, 'tipo': p.get_content_type(), 'tamanho': len(dados)}
        if com_dados:
            soma += len(dados)
            if soma > LIMITE_ENCAMINHAR:
                raise Erro('Os anexos da mensagem original passam de 20 MB e não dá para encaminhar por aqui.', 413)
            a['base64'] = base64.b64encode(dados).decode()
        lista.append(a)
    if marcar_lida and 'S' not in it[3]:
        it = marcar(it, 'S')
    r = dict(resumo(it, msg), **situacao(it, caixa, pasta))
    mid, pais = texto_cab(msg, 'message-id').strip(), re.findall(r'<[^<>\s]+>', texto_cab(msg, 'references'))
    r.update({
        'cc': pessoas(msg, 'cc'), 'responder_a': pessoas(msg, 'reply-to'), 'message_id': mid,
        'referencias': pais, 'html': html, 'texto': texto, 'anexos': lista, 'conversa': [],
    })
    if not com_dados:
        try:
            indexar(caixa, [it])
            # respostas mandadas por outro programa também entram na conversa
            enviados = pasta_do_papel(raiz, 'enviados')
            recentes = itens(raiz) + (itens(dir_pasta(raiz, enviados)) if enviados else [])
            indexar(caixa, recentes, time.time() + 1)
            r['conversa'] = conversa_de(caixa, raiz, uid, mid, pais + re.findall(r'<[^<>\s]+>', texto_cab(msg, 'in-reply-to')))
        except sqlite3.Error:
            pass  # sem o índice a mensagem abre do mesmo jeito
    return r


def listar(caixa, pasta='INBOX', pular=0, busca='', filtro='', contar=None):
    """`caixa` pode ser uma lista (todas juntas; a pasta vem pelo papel). Pasta '*': a caixa inteira.
    O filtro 'talvez' olha sempre o Spam."""
    ids = caixa if isinstance(caixa, list) else [caixa]
    termos = simples(str(busca or ''))[:100].split()
    prazo = time.time() + 20
    todos, parcial = [], False
    for c in ids:
        raiz = dir_caixa(c)
        if pasta == '*':
            onde = pastas_da_busca(raiz)
        elif filtro == 'talvez' or (len(ids) > 1 and pasta != 'INBOX'):
            onde = [x for x in [pasta_do_papel(raiz, 'spam' if filtro == 'talvez' else pasta)] if x]
        else:
            onde = [pasta]
        for p in onde:
            lista = itens(dir_pasta(raiz, p))
            if filtro == 'nao-lidas':
                lista = [it for it in lista if 'S' not in it[3]]
            elif filtro == 'estrela':
                lista = [it for it in lista if 'F' in it[3]]
            if termos or filtro in ('anexos', 'talvez'):
                parcial = not indexar(c, lista, prazo) or parcial
                regra, valores = 'caixa = ?', [c]
                if filtro == 'anexos':
                    regra += ' AND anexos > 0'
                if filtro == 'talvez':
                    regra += ' AND talvez = 1 AND ordem > ?'
                    valores.append(int(time.time() - DIAS_TALVEZ * 86400))
                for t in termos:
                    regra += ' AND instr(busca, ?) > 0'
                    valores.append(t)
                sim = {u for u, in banco().execute('SELECT uid FROM m WHERE ' + regra, valores)}
                lista = [it for it in lista if it[1] in sim]
            todos += [(it, c, p) for it in lista]
    if len(ids) > 1 or pasta == '*':
        todos.sort(key=lambda x: (x[0][0], x[0][1]), reverse=True)
    pagina = todos[int(pular):int(pular) + POR_PAGINA]
    por_caixa = {}
    for c in {x[1] for x in pagina}:
        dela = [x[0] for x in pagina if x[1] == c]
        indexar(c, dela)
        por_caixa[c] = fichas(c, [it[1] for it in dela])
    r = {
        'total': len(todos), 'parcial': parcial,
        'mensagens': [dict(por_caixa[c][it[1]], **situacao(it, c, p)) for it, c, p in pagina if it[1] in por_caixa[c]],
    }
    if len(ids) == 1:
        r['pastas'] = pastas(dir_caixa(ids[0]))
    if contar:
        r['caixas'] = resumir(contar)
    return r


def resumir(caixas_):
    """Quantas não lidas na Entrada de cada caixa e quantas do Spam parecem de cliente."""
    saida = {}
    for c in caixas_:
        raiz = dir_caixa(c)
        saida[c] = {'nao_lidas': nao_lidas(raiz), 'talvez': sum(1 for it in talvez_clientes(c, raiz) if 'S' not in it[3])}
        faxina(c, raiz)
    return saida


def novos(caixas_, desde):
    """Para o número no menu: não lidas que chegaram depois da última visita."""
    n = 0
    for c in caixas_:
        n += sum(1 for it in itens(dir_caixa(c)) if it[0] > desde and 'S' not in it[3])
    return {'novos': n}


def contatos(caixas_):
    """Quem já escreveu para nós ou recebeu e-mail nosso, do mais frequente ao menos."""
    gente = {}
    for c in caixas_:
        raiz = dir_caixa(c)
        for p in pastas_da_busca(raiz):
            nossa = PAPEIS.get(p.lower()) == 'enviados'
            for r in fichas(c, [it[1] for it in itens(dir_pasta(raiz, p))[:1500]]).values():
                for x in r['para'] if nossa else [r['de']]:
                    e = x['email'].lower()
                    if e and not AUTOMATICO.search(e) and not e.endswith('@' + DOMINIO):
                        g = gente.setdefault(e, {'email': e, 'nome': '', 'vezes': 0})
                        g['nome'] = g['nome'] or x['nome']
                        g['vezes'] += 3 if nossa else 1
    return sorted(gente.values(), key=lambda g: -g['vezes'])[:600]


# ---------- Ações ----------

def agir(caixa, pasta, uids, acao, destino=None):
    """`uids` '*' vale para a pasta inteira, só para marcar como lida."""
    raiz = dir_caixa(caixa)
    d = dir_pasta(raiz, pasta)
    marcas = {'lida': ('S', ''), 'nao-lida': ('', 'S'), 'estrela': ('F', ''), 'sem-estrela': ('', 'F')}
    if acao not in marcas and acao not in ('entrada', 'lixeira', 'spam', 'arquivo', 'mover'):
        raise Erro('Ação desconhecida.')
    if uids == '*' and acao != 'lida':
        raise Erro('Escolha as mensagens.')
    todas = {it[1]: it for it in itens(d)}
    alvos = list(todas.values()) if uids == '*' else [todas[u] for u in uids if u in todas]
    if uids != '*' and len(alvos) < len(uids):
        raise Erro('Esta mensagem não está mais nesta pasta.', 404)
    if acao in marcas:
        for it in alvos:
            marcar(it, *marcas[acao])
        return {'ok': True}
    if acao != 'mover':
        destino = pasta_de(raiz, acao)
    if destino == pasta:
        raise Erro('A mensagem já está nesta pasta.')
    dd = dir_pasta(raiz, destino)
    for it in alvos:
        final = os.path.join(dd, 'cur', it[1] + ':2,' + it[3])
        if os.path.exists(final):
            raise Erro('Já existe uma cópia desta mensagem na pasta de destino.', 409)
        os.rename(it[2], final)
    return {'ok': True, 'destino': destino}


def guardar(raiz, pasta, bruto):
    d = dir_pasta(raiz, pasta)
    base = '%d.M%dP%d.sistema-classul,S=%d' % (time.time(), int(time.time() * 1e6) % 1000000, os.getpid(), len(bruto))
    tmp = os.path.join(d, 'tmp', base)
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as f:
        f.write(bruto)
        f.flush()
        os.fsync(f.fileno())
    os.rename(tmp, os.path.join(d, 'cur', base + ':2,S'))
    try:  # contagem da cota da caixa
        with open(os.path.join(raiz, 'maildirsize'), 'r+b') as f:
            f.seek(0, 2)
            f.write(b'%d 1\n' % len(bruto))
    except OSError:
        pass


def enviar(caixa, para, raw, copia, responde=None):
    raiz = dir_caixa(caixa)
    ender = re.compile(r'^[^\s@<>"(),:;\\|/-][^\s@<>"(),:;\\|]*@[^\s@<>"(),:;\\|/]+\.[^\s@<>"(),:;\\|/]+$')
    if not para or len(para) > 50 or not all(isinstance(p, str) and ender.match(p) for p in para):
        raise Erro('Destinatário inválido.')
    bruto = base64.b64decode(raw)
    r = subprocess.run([SENDMAIL, '-oi', '-f', '%s@%s' % (caixa, DOMINIO), '--'] + para,
                       input=bruto.replace(b'\r\n', b'\n'), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=45)
    if r.returncode != 0:
        raise Erro('A hospedagem não aceitou o e-mail: ' + limpo(r.stdout.decode('utf-8', 'replace')).strip()[-300:], 422)
    # O e-mail já saiu: daqui em diante problema vira aviso, para ninguém enviar duas vezes.
    aviso = ''
    try:
        guardar(raiz, pasta_de(raiz, 'enviados'), base64.b64decode(copia))
        if responde:
            marcar(achar(dir_pasta(raiz, responde['pasta']), responde['uid']), 'R')
    except Exception:
        aviso = 'E-mail enviado, mas a cópia não entrou na pasta Enviados.'
    return {'ok': True, 'aviso': aviso}


def anexo(caixa, pasta, uid, parte):
    msg = abrir(achar(dir_pasta(dir_caixa(caixa), pasta), uid))
    _, _, embutidas, anexos = separar(msg)
    for item in embutidas + anexos:
        if str(item[0]) == str(parte):
            return dados_da(item[1])
    raise Erro('Anexo não encontrado.', 404)


FUNCOES = {
    'oi': lambda: True, 'caixas': caixas, 'listar': listar, 'ler': ler, 'ler_varias': ler_varias, 'agir': agir,
    'enviar': enviar, 'anexo': anexo, 'novos': novos, 'contatos': contatos,
}


def atender(linha):
    saida = sys.stdout.buffer
    dados = b''
    try:
        pedido = json.loads(linha.decode('utf-8'))
        funcao = pedido.pop('funcao', '')
        if funcao not in FUNCOES:
            raise Erro('Função desconhecida.')
        try:
            r = FUNCOES[funcao](**pedido)
        except sqlite3.Error as e:
            if funcao in ('enviar', 'agir'):
                raise
            sem_indice(e)
            r = FUNCOES[funcao](**pedido)
        if isinstance(r, bytes):
            dados, r = r, {'bytes': len(r)}
        resposta = {'r': r}
    except Erro as e:
        resposta = {'erro': str(e), 'status': e.status}
    except Exception as e:
        resposta = {'erro': 'A hospedagem não conseguiu ler esta caixa agora.', 'status': 502, 'detalhe': type(e).__name__}
    saida.write(json.dumps(resposta).encode('ascii') + b'\n')
    saida.write(dados)
    saida.flush()


def principal():
    entrada = sys.stdin.buffer
    while True:
        signal.alarm(ESPERA)  # ninguém pediu nada: encerra
        linha = entrada.readline(64 * 1024 * 1024)
        signal.alarm(0)
        if not linha.strip():
            return
        atender(linha)


def indexar_tudo():
    """Roda na instalação, para a primeira busca já sair rápida."""
    os.nice(10)
    for c in caixas():
        raiz = dir_caixa(c)
        n = 0
        for p in ['INBOX'] + nomes_pastas(raiz):
            lista = itens(dir_pasta(raiz, p))
            indexar(c, lista)
            n += len(lista)
        print('%s: %d mensagens no índice' % (c, n), flush=True)


if __name__ == '__main__':
    os.umask(0o077)
    try:
        indexar_tudo() if sys.argv[1:] == ['--indexar'] else principal()
    except (BrokenPipeError, KeyboardInterrupt):
        os._exit(0)
