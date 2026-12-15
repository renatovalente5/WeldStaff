#!/usr/bin/env bash
# O QUE A CLOUDFLARE PRECISA NA site/_producao, além das páginas. Corre no CI, no passo «Preparar para a
# Cloudflare» do .github/workflows/deploy.yml. Uso: bash site/scripts/preparar-cloudflare.sh site/_producao
#
# O site é servido por um Worker da Cloudflare (weldstaff-site), com html_handling «none»: as moradas
# servem-se tal como estão. O que o GitHub Pages resolvia sozinho passa a estar no _redirects, gerado a
# partir das páginas que EXISTEM (uma página nova entra sem ninguém se lembrar):
#   · a raiz e cada pasta com index.html: reescrita (200) para o index.html dela;
#   · cada página x.html (fora o index.html e o 404.html): /x serve o x.html (200), como fazia o GitHub.
#     O producao.mjs escreve cada página em <rota>/index.html e em <rota>.html: /obras serve o
#     obras.html (a forma dos canónicos) e /obras/ o obras/index.html, sem saltos;
#   · uma pasta com index.html e sem x.html ao lado: /pasta dá 301 para /pasta/, como fazia o GitHub.
# As regras do _redirects aplicam-se ANTES dos ficheiros: por isso nunca há uma regra genérica, que
# apanharia o robots.txt e o sitemap.xml. A Cloudflare aceita no máximo 2000 regras: acima disso o
# script pára. O 404 é o 404.html da raiz (not_found_handling «404-page»). Os vídeos de /media/ são
# servidos por intervalos pelo Worker (o intervalos.js do deploy.yml).
#
# O _headers: só os cabeçalhos de segurança; a cache fica a da Cloudflare (revalida sempre), como
# no GitHub Pages.
set -euo pipefail
SITE="${1:?uso: bash site/scripts/preparar-cloudflare.sh <pasta>}"
cd "$SITE"
test -f index.html || { echo "::error title=Publicação::Falta o index.html em ${SITE}."; exit 1; }
test -f 404.html   || { echo "::error title=Publicação::Falta o 404.html em ${SITE}."; exit 1; }
rm -f .nojekyll

# Uma morada com espaços ou caracteres fora do ASCII simples partia a regra: pára em vez de a escrever mal.
estranhas="$(find . -name '*.html' | LC_ALL=C grep -v '^[A-Za-z0-9._/~-]*$' || true)"
test -z "$estranhas" || { echo "::error title=Publicação::Páginas com nomes que o _redirects não aceita: ${estranhas//$'\n'/ }"; exit 1; }

{
  echo "# Gerado por site/scripts/preparar-cloudflare.sh no CI — não editar à mão."
  echo "/ /index.html 200"
  find . -name '*.html' ! -name index.html ! -path ./404.html | sed 's|^\./||; s|\.html$||' | LC_ALL=C sort | while read -r pagina; do
    echo "/$pagina /$pagina.html 200"
  done
  find . -mindepth 2 -name index.html | sed 's|^\./||; s|/index\.html$||' | LC_ALL=C sort | while read -r pasta; do
    echo "/$pasta/ /$pasta/index.html 200"
    test -f "$pasta.html" || echo "/$pasta /$pasta/ 301"
  done
} > _redirects

regras="$(grep -c '^/' _redirects)"
if [ "$regras" -gt 2000 ]; then
  echo "::error title=Publicação::O _redirects tem ${regras} regras e a Cloudflare aceita no máximo 2000."
  exit 1
fi

cat > _headers <<'H'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
H

echo "_redirects: ${regras} regras; _headers: $(grep -c '^/' _headers) regras"
