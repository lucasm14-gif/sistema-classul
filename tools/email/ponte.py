#!/usr/bin/python3
# -*- coding: utf-8 -*-
"""Ponte de e-mail do Sistema Classul. Roda na HOSPEDAGEM (cPanel), não na Vercel.

O sistema entra por SSH com uma chave própria, presa a este programa pelo
~/.ssh/authorized_keys (command="...",restrict): ela não abre terminal nem outros arquivos.
Entra um pedido em JSON por stdin e sai uma resposta em JSON por stdout.

Lê as caixas direto da pasta (formato Maildir), envia pelo sendmail da hospedagem e
nunca apaga mensagem: "excluir" é mover para a Lixeira (.Trash).

Instalar ou atualizar: tools/email/instalar.sh
"""
import base64
import json
import os
import re
import subprocess
import sys
import time
from email import message_from_bytes, policy
from email.parser import BytesHeaderParser
from email.utils import getaddresses, parsedate_to_datetime
from urllib.parse import quote

DOMINIO = 'classul.com.br'
BASE = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/mail/' + DOMINIO)
SENDMAIL = sys.argv[2] if len(sys.argv) > 2 else '/usr/sbin/sendmail'
POR_PAGINA = 40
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
        p['nao_lidas'] = sum(1 for i in itens(dir_pasta(raiz, p['caminho'])) if 'S' not in i[3])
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
    try:
        tipo = msg.get_content_type()
    except Exception:
        tipo = ''
    return {
        'uid': it[1], 'ordem': it[0], 'assunto': texto_cab(msg, 'subject'),
        'de': (pessoas(msg, 'from') or [{'nome': '', 'email': ''}])[0], 'para': pessoas(msg, 'to'),
        'data': data_iso(msg, it[0]), 'lida': 'S' in it[3], 'respondida': 'R' in it[3], 'estrela': 'F' in it[3],
        'anexos': 1 if tipo == 'multipart/mixed' else 0,
    }


def cabecalho(caminho):
    with open(caminho, 'rb') as f:
        bruto = f.read(65536)
    corte = re.search(rb'\r?\n\r?\n', bruto)
    return BytesHeaderParser(policy=policy.default).parsebytes(bruto[:corte.end()] if corte else bruto)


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


def ler(caixa, pasta, uid, com_dados=False, marcar_lida=True):
    d = dir_pasta(dir_caixa(caixa), pasta)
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
    r = resumo(it, msg)
    r.update({
        'cc': pessoas(msg, 'cc'), 'responder_a': pessoas(msg, 'reply-to'), 'message_id': texto_cab(msg, 'message-id').strip(),
        'referencias': re.findall(r'<[^<>\s]+>', texto_cab(msg, 'references')), 'html': html, 'texto': texto, 'anexos': lista,
    })
    return r


def contem(it, termo):
    with open(it[2], 'rb') as f:
        bruto = f.read()
    if termo.encode('utf-8') in bruto.lower():
        return True
    try:
        msg = message_from_bytes(bruto, policy=policy.default)
        campos = [texto_cab(msg, 'subject')] + [p['nome'] + ' ' + p['email'] for c in ('from', 'to', 'cc') for p in pessoas(msg, c)]
        if termo in ' '.join(campos).lower():
            return True
        h, t, _, _ = separar(msg)
        return any(termo in decodificar(p).lower() for p in t + h)
    except Exception:
        return False


def listar(caixa, pasta, pular=0, busca=''):
    raiz = dir_caixa(caixa)
    todos = itens(dir_pasta(raiz, pasta))
    termo = str(busca or '').strip().lower()[:100]
    if termo:
        fim = time.time() + 25
        achados = []
        for it in todos:
            if time.time() > fim:
                break
            if contem(it, termo):
                achados.append(it)
        todos = achados
    saida = []
    for it in todos[int(pular):int(pular) + POR_PAGINA]:
        try:
            saida.append(resumo(it, cabecalho(it[2])))
        except FileNotFoundError:
            pass  # outro programa mexeu nela neste instante
    return {'total': len(todos), 'mensagens': saida, 'pastas': pastas(raiz)}


# ---------- Ações ----------

def agir(caixa, pasta, uids, acao):
    raiz = dir_caixa(caixa)
    d = dir_pasta(raiz, pasta)
    marcas = {'lida': ('S', ''), 'nao-lida': ('', 'S'), 'estrela': ('F', ''), 'sem-estrela': ('', 'F')}
    if acao not in marcas and acao not in ('entrada', 'lixeira', 'spam', 'arquivo'):
        raise Erro('Ação desconhecida.')
    alvos = [achar(d, u) for u in uids]
    if acao in marcas:
        for it in alvos:
            marcar(it, *marcas[acao])
        return {'ok': True}
    destino = pasta_de(raiz, acao)
    if destino == pasta:
        raise Erro('A mensagem já está nesta pasta.')
    dd = dir_pasta(raiz, destino)
    for it in alvos:
        final = os.path.join(dd, 'cur', it[1] + ':2,' + it[3])
        if os.path.exists(final):
            raise Erro('Já existe uma cópia desta mensagem na pasta de destino.', 409)
        os.rename(it[2], final)
    return {'ok': True}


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


FUNCOES = {'caixas': caixas, 'listar': listar, 'ler': ler, 'agir': agir, 'enviar': enviar, 'anexo': anexo}


def principal():
    saida = sys.stdout.buffer
    dados = b''
    try:
        pedido = json.loads(sys.stdin.buffer.readline(64 * 1024 * 1024).decode('utf-8'))
        funcao = pedido.pop('funcao', '')
        if funcao not in FUNCOES:
            raise Erro('Função desconhecida.')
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


if __name__ == '__main__':
    os.umask(0o077)
    principal()
