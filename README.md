# WeldStaff — Website

Site da **WeldStaff Industrial Services** — outsourcing de soldadura e recrutamento industrial
(soldadores, tubistas, serralheiros), em Santa Maria da Feira.

- **Domínio:** [weldstaff.pt](https://weldstaff.pt/)
- **Site:** HTML estático gerado por um script Node sem dependências (pasta [`site/`](site/)), em
  português, inglês, francês e espanhol, servido por um Worker da Cloudflare só de ficheiros
  (`weldstaff-site`) desde 14 de dezembro de 2026 (antes, o GitHub Pages).
- **Backend:** Cloudflare Worker `weld-staff-api` (pasta [`worker/`](worker/)), que recebe os pedidos
  de equipa e as candidaturas. Vive fora deste alojamento e é publicado à parte.

Desde 30 de novembro de 2026 substitui o site em Angular, que fica no histórico do git (até ao commit
`43af153`).

## Desenvolvimento

Só é preciso o Node 22. O Python 3 (com o Pillow) e o ffmpeg só servem para refazer as fotografias e
os vídeos.

```bash
node site/src/producao.mjs --dev     # constrói em site/_producao, com os formulários para a API falsa
node site/scripts/api-falsa.mjs      # http://127.0.0.1:8996: aceita os formulários sem enviar nada
node site/scripts/servir.mjs 8995    # http://localhost:8995, como o site publicado (/rota → rota.html, 404)
```

**Sem `--dev`, os formulários vão para o Worker verdadeiro e chegam à `geral@weldstaff.pt`.** Em
local, construir sempre com `--dev` (que usa também a chave de teste do Turnstile).

Antes de publicar, as mesmas verificações que o CI corre:

```bash
node site/src/producao.mjs && node site/scripts/verificar.mjs
```

O `verificar.mjs` confere que cada morada do sitemap diz o mesmo que ele (língua, canónico, `og:url`,
`og:locale` e alternativas), que as legais e a 404 têm `noindex` e estão fora do sitemap, que cada
página tem um só `<h1>` e imagens com `alt`, que todas as ligações internas levam a uma página, e
que cada reencaminhamento leva a uma página do sitemap.

## Como é publicado

Um push para `main` que mexa em `site/` ou no workflow dispara
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): constrói, confere, publica no Worker
`weldstaff-site` da Cloudflare e, já com o site novo no ar, avisa o IndexNow (Bing, Yandex, Seznam) de todas as moradas do
sitemap.

O domínio (**`weldstaff.pt`**, o apex) é a rota `weldstaff.pt/*` do Worker; o
[`site/publico/CNAME`](site/publico/CNAME), do tempo do GitHub Pages, ainda vai junto no output. Não mudar para `www` sem alinhar ao
mesmo tempo os canónicos, o `og:url`, o sitemap e o `ALLOWED_ORIGIN` do Worker: o Worker compara
origens por string exata e um `www` não declarado bloqueia os formulários.

Cada página sai em `<rota>/index.html` e em `<rota>.html`, para que `/rota` (a forma dos canónicos)
responda 200 sem saltar para `/rota/`. Uma morada que não existe recebe a `404.html` com o código 404.

## Estrutura

```
site/content/site.json      contactos, números, serviços, perfis e vagas (em português)
site/content/media.json     cada fotografia e vídeo: descrição, foco, trecho; as duas capas; a «galeria»
                            (a página das obras) e o «inicio» (a faixa de seis trabalhos na página inicial)
site/content/i18n/          textos da interface; o en, o fr e o es trazem também a tradução dos dados
site/content/legal/         privacidade, cookies e termos, nas 4 línguas
site/src/producao.mjs       gera as páginas, o sitemap, o robots.txt e a 404
site/src/comum.mjs          peças comuns: fotografia, vídeo, ícones, logótipo
site/assets/                CSS, JavaScript (menu, vídeos, formulários), letras, logótipos
site/media/                 os originais: fotografias e vídeos das obras, e o vídeo da capa
site/web/media/             as versões para a web (AVIF, WebP, JPEG e MP4), feitas pelo media.py
site/publico/               vai para a raiz do site: favicons, CNAME, chave do IndexNow, og.jpg
site/scripts/               media.py, verificar.mjs, servir.mjs, api-falsa.mjs
worker/                     Cloudflare Worker (API dos formulários)
```

### Línguas

O português fica na raiz (`/careers`), as outras línguas têm prefixo (`/en/careers`, `/fr/careers`,
`/es/careers`). Cada página leva `<html lang>`, canónico, `og:locale` e as alternativas `hreflang`
(mais `x-default`, que aponta para o português). O sitemap lista as 20 moradas que vão para o Google
(5 por língua) com as mesmas alternativas.

Uma página nova entra no `producao.mjs` (em `INDEXAVEIS`, se for para o Google, e na lista de páginas
do ciclo das línguas) e os textos dela nos 4 ficheiros de `site/content/i18n/`.

Uma página que muda de endereço (uma obra com outro nome, por exemplo) deixa a morada antiga em
`REENCAMINHAR`, no `producao.mjs`: sai uma página mínima com `noindex` que leva à nova, nas 4 línguas.
É história: uma morada que já existiu nunca sai dali. O `producao.mjs` recusa pôr um reencaminhamento
por cima de uma página.

### Letras

À maneira da Kiewit (o modelo do site): as letras deles são da Adobe (pagas), por isso usamos as livres mais
parecidas, alojadas em `site/assets/fontes/` com a licença (SIL OFL 1.1, em `OFL.txt`):

- **Saira** (no lugar da Industry): títulos, menu e sobretítulos.
- **Archivo** (no lugar da Acumin Pro): o texto.
- **Barlow Condensed** (no lugar da Acumin Pro Condensed): o que se carrega, isto é, as ligações com seta, os
  separadores, os botões e as escolhas dos formulários.

Os tamanhos são os da Kiewit, medidos no site deles a 30 nov 2026: estão no início do `i.css` (`--t-capa`, `--t-h2`,
`--t-texto`…), crescem com a largura do ecrã e param no máximo a partir de ~1200 px (o título da capa vai de 48 a
64 px, os títulos das secções de 36 a 50 px, o texto de 16 a 20 px). Um tamanho novo entra aí, não solto numa regra.
As Fira Sans que ainda estão na pasta são da marca (o manual e as redes) e não se carregam no site.

### Fotografias e vídeos

- **Só trabalho bem feito, sem nomes, sítios nem anos** (o Jorge, 30 nov 2026). As obras não têm página
  nem ficha: a página das obras é uma galeria. Nada de nomes de empresas, localidades, países ou anos de
  obra no site; a experiência diz-se como «mais de 20 anos». Quem decide se uma soldadura está bonita é
  o Jorge: as fotografias de cordões vêm dele. Uma fotografia com a marca de outra empresa (marca de água,
  colete, letreiro) não entra.
- **Sem caras.** O repositório é público: nenhuma fotografia nem vídeo em que se reconheça alguém. Uma
  fotografia boa com uma cara ou um nome recorta-se (o `hospital-01` e o `trabalho-03` são recortes).
- **Para acrescentar uma:** pôr o original em `site/media/fotos/` (ou `videos/`), descrevê-lo em
  `site/content/media.json` e a descrição nas outras línguas em `site/content/i18n/`, correr
  `python3 site/scripts/media.py` e gravar o que aparecer em `site/web/media/`. O CI não tem ffmpeg
  nem Pillow: publica o que estiver gravado.
- **A capa** tem dois vídeos (em `capas`, no `media.json`): no computador o vídeo HD do site antigo
  (1920×1080); no telemóvel, ao alto, uma montagem de instalações feitas (480×854).

### Formulários

- **Pedido de equipa** (Contactos) → `POST /contact` (JSON). **Candidatura** (Carreiras) →
  `POST /apply` (multipart, até 3 anexos com menos de 5 MiB cada).
- O Turnstile está em modo `execution: 'execute'` e pede um token novo a cada envio (são de uso
  único), em [`formularios.js`](site/assets/js/formularios.js). Sem essa chamada o pedido segue sem
  token e o Worker responde 400 sem que nada apareça nos logs: foi isso que deixou o formulário de
  contacto sem enviar nada entre fevereiro e agosto de 2026.
- O email interno leva sempre a vaga e os rótulos em português, seja qual for a língua da página,
  para a mesma vaga não aparecer com quatro nomes.
- O campo escondido `website` é uma armadilha para robôs: o Worker recusa o pedido de quem o preenche.

## Worker (API dos formulários)

```bash
cd worker
npm ci
npm test               # o Worker verdadeiro com um correio falso — não envia email
npm run dev            # http://localhost:8787
npm run deploy         # confirma os segredos e só depois faz `wrangler deploy`
```

Os dois pedidos validam o Turnstile e enviam email pelo **Email Sending da Cloudflare** (a ligação
`EMAIL` do `wrangler.jsonc`), de `EMAIL_SENDER` para `EMAIL_RECIPIENT`, os dois a `geral@weldstaff.pt`.
A ligação só deixa escrever para a `geral@`. Se o envio falhar, o formulário responde 502, a pessoa vê
o erro com o email do escritório, e o motivo fica nos logs do Worker (Observability no painel da
Cloudflare). A caixa continua no Hostinger; até 24 dez 2026 o envio também saía pela API dele, que
pode bloquear o endereço de rede dos Workers.

**Não há Reply-To**, de propósito: com o domínio da própria caixa no remetente e um Reply-To de fora,
o filtro do Hostinger manda o email para o Spam. Por isso o «Responder» do programa de email vai para
a própria caixa: cada email traz um botão «Responder a &lt;nome&gt;» com o endereço do visitante, e o
remetente chama-se «Formulário WeldStaff». Os anexos seguem com o nome em letras simples, sem acentos
(com eles, a API do Hostinger devolvia o nome vazio); o nome verdadeiro vai no corpo.

Os envios até 24 dez 2026 deixaram uma cópia na pasta **Enviados** da `geral@`, com os anexos; os
seguintes só ficam na Entrada. A política de privacidade promete apagar candidaturas ao fim de 12
meses: as duas pastas contam.

Os segredos estão listados em [`worker/.dev.vars.example`](worker/.dev.vars.example) e definem-se
com `pbpaste | npx wrangler secret put <NOME>`. **Não estão neste repositório.** As variáveis do
`wrangler.jsonc` substituem as do painel da Cloudflare a cada deploy: mudar uma só no painel não dura.
