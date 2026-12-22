#!/bin/bash
# Instala ou atualiza a ponte de e-mail na hospedagem e libera a chave do sistema, só para ela.
# Usa a chave SSH do Lucas (~/.ssh/classul_cpanel). Pode rodar de novo sem problema.
set -euo pipefail
cd "$(dirname "$0")"
SISTEMA="${SISTEMA:-https://sistema-classul.vercel.app}"
remoto() { ssh -i ~/.ssh/classul_cpanel -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 classulc@classul.com.br "$@"; }

remoto 'umask 077; mkdir -p ~/.classul-emails && cat > ~/.classul-emails/ponte.nova && python3 -m py_compile ~/.classul-emails/ponte.nova && mv ~/.classul-emails/ponte.nova ~/.classul-emails/ponte.py && rm -rf ~/.classul-emails/__pycache__' < ponte.py
echo "Ponte instalada."

CHAVE=$(curl -fsS "$SISTEMA/api/emails/chave-publica")
[[ "$CHAVE" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]{68}$ ]] || { echo "ERRO: chave pública inesperada."; exit 1; }
printf 'command="/usr/bin/python3 -I /home/classulc/.classul-emails/ponte.py",restrict %s sistema-classul-emails\n' "$CHAVE" |
  remoto 'umask 077; L=$(cat); A=~/.ssh/authorized_keys; cp -p $A $A.antes-emails; { grep -v " sistema-classul-emails$" $A.antes-emails; echo "$L"; } > $A.novo; [ "$(grep -c claude-classul $A.novo)" = "$(grep -c claude-classul $A.antes-emails)" ] && mv $A.novo $A && wc -l < $A'
echo "Chave do sistema liberada só para a ponte."
