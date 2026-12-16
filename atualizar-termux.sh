#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

# Execute este arquivo a partir da cópia nova extraída do ZIP.
fonte=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
for programa in git tar; do
  command -v "$programa" >/dev/null 2>&1 || { printf 'Instale as ferramentas: pkg install git tar unzip\n'; exit 1; }
done
repositorio=${1:-}
destino=${2:-"$HOME/librasnice"}
tem_gh=0
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then tem_gh=1; fi

if [ "$fonte" = "$destino" ]; then
  printf 'Extraia o ZIP em outra pasta, por exemplo ~/librasnice-corrigido. A pasta de atualização deve ficar separada do repositório.\n'; exit 1
fi
if [ ! -d "$destino/.git" ]; then
  if [ -e "$destino" ]; then
    printf 'A pasta %s já existe e não é um repositório. Informe outra pasta no segundo argumento.\n' "$destino"; exit 1
  fi
  if [ -z "$repositorio" ]; then
    if [ "$tem_gh" -eq 1 ]; then
      usuario=$(gh api user --jq .login)
      repositorio="$usuario/librasnice"
    else
      printf 'Informe o repositório: bash %s/atualizar-termux.sh USUARIO/librasnice\nO script usará seu login existente do Git.\n' "$fonte"; exit 1
    fi
  fi
  if ! [[ "$repositorio" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then printf 'Use o formato USUARIO/REPOSITORIO.\n'; exit 1; fi
  if [ "$tem_gh" -eq 1 ]; then gh auth setup-git --hostname github.com; fi
  git clone "https://github.com/$repositorio.git" "$destino"
fi
url=$(git -C "$destino" remote get-url origin)
case "$url" in
  https://github.com/*) conectado=${url#https://github.com/} ;;
  git@github.com:*) conectado=${url#git@github.com:} ;;
  ssh://git@github.com/*) conectado=${url#ssh://git@github.com/} ;;
  *) printf 'A pasta de destino não aponta para um repositório GitHub reconhecido. Nada foi alterado.\n'; exit 1 ;;
esac
conectado=${conectado%.git}
if [ -n "$repositorio" ] && [ "${repositorio,,}" != "${conectado,,}" ]; then
  printf 'A pasta de destino aponta para outro repositório (%s). Nada foi alterado.\n' "$conectado"; exit 1
fi
repositorio=$conectado
destino=$(CDPATH= cd -- "$destino" && pwd)
if [ "$fonte" = "$destino" ]; then printf 'Extraia o ZIP numa pasta separada do repositório.\n'; exit 1; fi
if [ -n "$(git -C "$destino" status --porcelain)" ]; then
  printf 'Há alterações locais em %s. Salve ou faça commit delas antes de executar a atualização.\n' "$destino"; exit 1
fi
ramo=$(git -C "$destino" branch --show-current)
if [ -z "$ramo" ]; then printf 'A pasta de destino está em detached HEAD. Selecione o ramo usado pela Cloudflare.\n'; exit 1; fi
git -C "$destino" fetch origin "$ramo"
if [ "$(git -C "$destino" rev-list --count "origin/$ramo..HEAD")" -gt 0 ]; then
  printf 'Há commits locais ainda não enviados. Envie-os primeiro ou use outra pasta de destino.\n'; exit 1
fi
git -C "$destino" pull --ff-only origin "$ramo"

# Copia apenas os arquivos deste projeto; preserva .git e arquivos não relacionados.
(cd "$fonte" && tar --exclude=.git --exclude=node_modules --exclude=.wrangler -cf - .) | (cd "$destino" && tar -xf -)
git -C "$destino" add -- index.html style.css src vendor functions final _headers _routes.json catalogo-vlibras.json README.md LEIA-ME_TERMUX.txt CREDITOS.txt atualizar-termux.sh exemplos tests package.json .gitignore
if git -C "$destino" diff --cached --quiet; then printf 'O repositório já está atualizado.\n'; exit 0; fi
if ! git -C "$destino" config user.name >/dev/null; then git -C "$destino" config user.name 'LibrasNice'; fi
if ! git -C "$destino" config user.email >/dev/null; then git -C "$destino" config user.email 'librasnice@localhost'; fi
git -C "$destino" commit -m 'Corrige sinais, sincronização SRT e exportação MP4 do LibrasNice'
git -C "$destino" push origin "$ramo"
printf '\nAtualização enviada para %s. Aguarde o deploy automático da Cloudflare Pages.\n' "$repositorio"
