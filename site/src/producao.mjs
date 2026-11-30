// O site a sério da WeldStaff (a proposta D «Faísca», aprovada a 30 nov 2026), nas quatro línguas, em _producao/.
//   python3 site/scripts/media.py      (só quando mudam fotografias ou vídeos: refaz site/web/media)
//   node site/src/producao.mjs [--dev]      (--dev: formulários para a API falsa local e a chave de teste do Turnstile)
//
// As moradas são as que o Google já conhece (português na raiz, /en, /fr, /es; /careers, /contactos e as legais) e
// as novas (/obras, /obras/<obra>, /servicos). Cada página sai em <rota>/index.html e em <rota>.html, para que
// /rota responda 200 no GitHub Pages sem saltar para /rota/. As legais ficam fora do Google (noindex, fora do sitemap).
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { RAIZ, SITE, OBRAS, OUTRAS, MEDIA, MANIFESTO, esc, juntar, foto, fotoUrl, video, icone, logo } from './comum.mjs';

const DEV = process.argv.includes('--dev');
const DOMINIO = 'https://weldstaff.pt';
const API = DEV ? 'http://127.0.0.1:8996' : 'https://weld-staff-api.renato-lima-valente-dcb.workers.dev';
const TURNSTILE = DEV ? '1x00000000000000000000AA' : '0x4AAAAAACZQ10coPVfv7XWU';   // a de teste passa sempre
const SAIDA = RAIZ + '_producao/';
const LINGUAS = ['pt', 'en', 'fr', 'es'];
const HOJE = new Date();
const COOKIES_MUDOU = new Date(2026, 10, 30);   // mudar quando a política de cookies mudar
const ler = (f) => JSON.parse(readFileSync(RAIZ + f, 'utf8'));
const trocar = (texto, valores) => texto.replace(/\{(\w+)\}/g, (_, k) => valores[k] ?? `{${k}}`);
const LIVRO = 'https://www.livroreclamacoes.pt/Inicio/';

// ── O conteúdo de cada língua, já arrumado ──
function lingua(l) {
  const ui = ler(`content/i18n/${l}.json`);
  const legal = ler(`content/legal/${l}.json`);
  const d = ui.dados ?? {};
  const tr = (mapa, v) => (l === 'pt' ? v : (d[mapa]?.[v] ?? v));
  const obras = OBRAS.map((o) => {
    const t = l === 'pt' ? o : { ...o, ...d.obras[o.slug] };
    return { ...o, titulo: t.titulo, resumo: t.resumo, texto: t.texto, trabalhos: t.trabalhos,
      local: tr('locais', o.local), pais: tr('paises', o.pais), setor: tr('setores', o.setor), estado: o.estado ? tr('estados', o.estado) : '',
      materiais: o.materiais.map((m) => tr('materiais', m)), chaveLocal: o.local, chavePais: o.pais, chaveSetor: o.setor };
  });
  const outras = OUTRAS.map((o, i) => ({ ...o, ...(l === 'pt' ? {} : d.outras[i]), local: tr('locais', o.local), pais: tr('paises', o.pais) }));
  const servicos = SITE.servicos.map((s) => ({ ...s, ...(l === 'pt' ? {} : d.servicos[s.id]) }));
  const perfis = SITE.perfis.map((p) => ({ ...p, ...(l === 'pt' ? {} : d.perfis[p.id]) }));
  const garantias = SITE.garantias.map((g, i) => ({ ...g, ...(l === 'pt' ? {} : d.garantias[i]) }));
  const vagas = SITE.vagas.map((v) => ({ ...v, nomePt: v.nome, ...(l === 'pt' ? {} : d.vagas[v.id]) }));
  const alt = (nome) => (l === 'pt' ? MEDIA.fotos[nome].alt : ui.alts[nome]);
  const altVideo = (nome) => (l === 'pt' ? MEDIA.videos[nome].alt : ui.videos[nome]);
  return { l, ui, legal, obras, outras, servicos, perfis, garantias, vagas, alt, altVideo, nomePais: (p) => tr('paises', p), nomeSetor: (s) => tr('setores', s) };
}
const L = Object.fromEntries(LINGUAS.map((l) => [l, lingua(l)]));

// ── Moradas ──
const rota = (l, caminho = '/') => { const p = L[l].ui.lingua.prefixo; return caminho === '/' ? (p || '/') : `${p}${caminho}`; };
const absoluta = (l, caminho) => DOMINIO + rota(l, caminho);
const INDEXAVEIS = ['/', '/obras', ...OBRAS.map((o) => `/obras/${o.slug}`), '/servicos', '/careers', '/contactos'];
const LEGAIS = { privacidade: '/privacidade', cookies: '/cookies', termos: '/termos' };

// ── A versão de cada ficheiro (o GitHub Pages guarda 10 minutos em cache: o «?v=» muda com o conteúdo) ──
const resumo = (...fs) => { const h = createHash('sha256'); for (const f of fs) h.update(readFileSync(RAIZ + f)); return h.digest('hex').slice(0, 10); };
const V = { css: resumo('assets/css/base.css', 'assets/css/d.css'), js: resumo('assets/js/site.js'), form: resumo('assets/js/formularios.js') };

// ── Pedaços ──
const sobretitulo = (t) => `<p class="sobretitulo">${esc(t)}</p>`;
const etiqueta = (t) => `<span class="etiqueta">${esc(t)}</span>`;
const seta = (t = 18) => icone('seta', t);
// Um local que já diz o país («Central Portugal», «Centre du Portugal») não leva «, Portugal» atrás
const lugar = (o) => (o.local === o.pais || o.local.includes(o.pais) ? o.local : `${o.local}, ${o.pais}`);
const REGIOES = new Set(['Região Centro']);   // locais que são regiões e não localidades (no JSON-LD: addressRegion)
const telefone = (D) => `<a href="tel:${SITE.contactos.telefoneLink}">${esc(SITE.contactos.telefone)}</a> <span class="chamada">${esc(D.legal.rodape.chamada)}</span>`;
const redes = () => `<ul class="redes">${juntar(SITE.redes, (r) => `<li><a href="${r.url}" target="_blank" rel="noopener noreferrer" aria-label="${r.nome}">${icone(r.nome.toLowerCase(), 20)}</a></li>`)}</ul>`;

function trocaLingua(D, caminho, classe) {
  const atual = D.ui.lingua;
  return `<details class="${classe}"><summary aria-label="${esc(D.ui.comum.lingua)}: ${esc(atual.nome)}">${atual.curto}</summary><ul>${juntar(LINGUAS, (l) => {
    const u = L[l].ui.lingua;
    return `<li><a href="${rota(l, caminho)}" hreflang="${u.hreflang}" lang="${u.html}"${l === D.l ? ' aria-current="true"' : ''}>${u.nome}</a></li>`;
  })}</ul></details>`;
}

function topo(D, atual, caminho) {
  const c = D.ui.comum;
  const menu = [['obras', '/obras'], ['servicos', '/servicos'], ['carreiras', '/careers'], ['contactos', '/contactos']];
  const nav = juntar(menu, ([k, u]) => `<a href="${rota(D.l, u)}"${k === atual ? ' aria-current="page"' : ''}>${esc(c.nav[k])}</a>`);
  return `<a class="saltar" href="#conteudo">${esc(c.saltar)}</a>
<header class="topo"><div class="topo__dentro">
  <a class="topo__marca" href="${rota(D.l)}" aria-label="${esc(c.inicioAria)}">${logo({ altura: 40, versao: 'negativo', classe: 'logo logo--negativo' })}${logo({ altura: 40, classe: 'logo logo--cor' })}</a>
  <nav class="topo__nav" aria-label="${esc(c.menu)}">${nav}</nav>
  <div class="topo__acoes">
    ${trocaLingua(D, caminho, 'linguas')}
    <a class="botao botao--laranja botao--pequeno" href="${rota(D.l, '/contactos')}#pedir">${esc(c.pedirEquipa)}</a>
    <button class="topo__menu" type="button" data-menu-abrir aria-controls="menu" aria-expanded="false">${icone('menu', 26)}<span class="so-leitor">${esc(c.menu)}</span></button>
  </div>
</div></header>
<dialog id="menu" class="menu" aria-label="${esc(c.menu)}">
  <div class="menu__topo">${logo({ altura: 34, versao: 'negativo' })}<button type="button" data-menu-fechar aria-label="${esc(c.fecharMenu)}">${icone('fechar', 26)}</button></div>
  <nav class="menu__nav" aria-label="${esc(c.menu)}">${nav}</nav>
  <div class="menu__base"><a class="botao botao--laranja" href="${rota(D.l, '/contactos')}#pedir">${esc(c.pedirEquipa)}</a>
  <p class="menu__linguas">${juntar(LINGUAS, (l) => { const u = L[l].ui.lingua; return l === D.l ? `<b>${u.curto}</b>` : `<a href="${rota(l, caminho)}" hreflang="${u.hreflang}" lang="${u.html}" aria-label="${u.nome}">${u.curto}</a>`; })}</p></div>
</dialog>`;
}

function rodape(D) {
  const c = D.ui.comum, r = c.rodape;
  const menu = [['obras', '/obras'], ['servicos', '/servicos'], ['carreiras', '/careers'], ['contactos', '/contactos']];
  return `<footer class="rodape"><div class="rodape__dentro">
  <div class="rodape__marca">${logo({ altura: 40, versao: 'negativo' })}<p>${esc(c.frase)}</p>${redes()}</div>
  <nav class="rodape__col" aria-label="${esc(r.empresa)}"><h2>${esc(r.empresa)}</h2><ul>${juntar(menu, ([k, u]) => `<li><a href="${rota(D.l, u)}">${esc(c.nav[k])}</a></li>`)}</ul></nav>
  <div class="rodape__col"><h2>${esc(r.fale)}</h2><ul>
    <li><a href="${rota(D.l, '/contactos')}#pedir">${esc(r.pedir)}</a></li>
    <li><a href="${rota(D.l, '/careers')}#candidatura">${esc(r.candidatura)}</a></li>
    <li><a href="mailto:${SITE.contactos.email}">${SITE.contactos.email}</a></li>
    <li>${esc(SITE.contactos.localidade)}</li></ul></div>
  <div class="rodape__base"><span class="rodape__copy">© ${HOJE.getFullYear()} WeldStaff</span><span class="legais">${juntar(Object.entries(LEGAIS), ([k, u]) => `<a href="${rota(D.l, u)}">${esc(c.legais[k])}</a>`)}<a class="livro" href="${LIVRO}" target="_blank" rel="noopener noreferrer">${icone('livro', 16)}${esc(c.legais.livro)}</a></span></div>
</div></footer>`;
}

const lupa = (D) => `<dialog id="lupa" class="lupa" aria-label="${esc(D.ui.comum.fotosGrande)}">
  <div class="lupa__topo"><span class="lupa__conta"></span><button type="button" data-lupa-fechar aria-label="${esc(D.ui.comum.fechar)}">${icone('fechar', 22)}</button></div>
  <div class="lupa__img"><img alt=""></div>
  <div class="lupa__base"><button type="button" data-lupa-anterior aria-label="${esc(D.ui.comum.anterior)}">${icone('setaEsq', 22)}</button><p class="lupa__legenda"></p><button type="button" data-lupa-seguinte aria-label="${esc(D.ui.comum.seguinte)}">${icone('seta', 22)}</button></div>
</dialog>`;

// ── Cabeça, com o que o Google e as partilhas precisam ──
const ORGANIZACAO = {
  '@type': 'Organization', '@id': `${DOMINIO}/#empresa`, name: 'WeldStaff', legalName: 'Weldstaff - Industrial Services, Lda', url: `${DOMINIO}/`,
  logo: `${DOMINIO}/assets/marca/weldstaff-simbolo-512.png`, email: SITE.contactos.email, telephone: SITE.contactos.telefone,
  address: { '@type': 'PostalAddress', streetAddress: 'Rua Vasco da Gama 218', addressLocality: 'Santa Maria da Feira', addressRegion: 'Aveiro', postalCode: '3700-569', addressCountry: 'PT' },
  sameAs: SITE.redes.map((r) => r.url),
};
function migalhas(D, passos) {
  return { '@type': 'BreadcrumbList', itemListElement: passos.map(([nome, caminho], i) => ({ '@type': 'ListItem', position: i + 1, name: nome, item: absoluta(D.l, caminho) })) };
}

function cabeca(D, { caminho, titulo, descricao, indexavel = true, imagem, imagemAlt, tipo = 'website', ld = [], preloads = [], formularios = false }) {
  const u = D.ui.lingua;
  const og = imagem || `${DOMINIO}/assets/img/og.jpg`;
  const alternativas = indexavel ? [...juntar(LINGUAS, (l) => `<link rel="alternate" hreflang="${L[l].ui.lingua.hreflang}" href="${absoluta(l, caminho)}">\n`).split('\n').filter(Boolean), `<link rel="alternate" hreflang="x-default" href="${absoluta('pt', caminho)}">`].join('\n') : '';
  const textosForm = formularios ? `<script type="application/json" id="textos-form">${JSON.stringify({ ...D.ui.form, lingua: u.curto }).replace(/</g, '\\u003c')}</script>` : '';
  return `<!doctype html>
<html lang="${u.html}" data-api="${API}" data-turnstile="${TURNSTILE}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
${indexavel ? '' : '<meta name="robots" content="noindex">\n'}<link rel="canonical" href="${absoluta(D.l, caminho)}">
${alternativas}
<meta property="og:type" content="${tipo}">
<meta property="og:site_name" content="WeldStaff">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:url" content="${absoluta(D.l, caminho)}">
<meta property="og:locale" content="${u.og}">
${juntar(LINGUAS.filter((l) => l !== D.l), (l) => `<meta property="og:locale:alternate" content="${L[l].ui.lingua.og}">\n`)}<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(imagemAlt || 'WeldStaff Industrial Services')}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#1b1b19">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fontes/FiraSans-Regular.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fontes/FiraSansCondensed-Bold.woff2" as="font" type="font/woff2" crossorigin>
${juntar(preloads, (p) => `<link rel="preload" ${p}>\n`)}<link rel="stylesheet" href="/assets/css/base.css?v=${V.css}">
<link rel="stylesheet" href="/assets/css/d.css?v=${V.css}">
<script type="module" src="/assets/js/site.js?v=${V.js}"></script>
${formularios ? `<script type="module" src="/assets/js/formularios.js?v=${V.form}"></script>\n` : ''}${textosForm}
${ld.length ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>` : ''}
</head>`;
}

const pagina = (D, o) => `${cabeca(D, o)}
<body class="d${o.semCapa ? ' sem-capa' : ''}">
${topo(D, o.atual, o.caminho)}
<main id="conteudo">${o.corpo}</main>
${rodape(D)}
${o.lupa ? lupa(D) : ''}
</body>
</html>`;

// Capa das páginas interiores: uma fotografia a toda a largura, o título em baixo à esquerda
const capaFoto = (D, nome, sobre, titulo, frase, { foco, extra = '' } = {}) => `<section class="capa capa--foto">
  ${foto(nome, { sizes: '100vw', prioridade: true, lazy: false, classe: 'capa__fundo', foco, alt: D.alt(nome) })}
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto">${extra}${sobretitulo(sobre)}<h1 class="titulo-grande">${titulo}</h1>${frase ? `<p class="capa__frase">${esc(frase)}</p>` : ''}</div>
</section>`;

const cartaoObra = (D, o, { grande = false, sizes = '(min-width: 900px) 30vw, 82vw', filtros = false } = {}) =>
  `<a class="cartao-obra${grande ? ' cartao-obra--grande' : ''}" href="${rota(D.l, `/obras/${o.slug}`)}"${filtros ? ` data-obra data-pais="${esc(o.chavePais)}" data-setor="${esc(o.chaveSetor)}"` : ''}>
    ${foto(o.capa, { sizes, alt: D.alt(o.capa) })}
    <span class="cartao-obra__texto"><span class="cartao-obra__pais">${esc(lugar(o))}${grande ? ` · ${esc(o.setor)}` : ''}</span><span class="cartao-obra__titulo">${esc(o.titulo)}</span>${grande ? `<span class="cartao-obra__resumo">${esc(o.resumo)}</span>` : ''}</span><span class="cartao-obra__seta">${icone('seta', 20)}</span></a>`;

// ── Formulários (seguem para o Worker que já existe: POST /contact em JSON e /apply em multipart, com o Turnstile) ──
const campo = (id, rotulo, extra = '', tipo = 'text', ajuda = '') =>
  `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" name="${id}" type="${tipo}" ${extra}>${ajuda ? `<p class="campo__ajuda" id="${id}-ajuda">${ajuda}</p>` : ''}</div>`;
const isca = (F) => `<div class="isca" aria-hidden="true"><label>${esc(F.naoPreencher)}<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>`;

function formPedido(D) {
  const F = D.ui.form, priv = rota(D.l, '/privacidade');
  return `<form class="formulario" data-formulario="pedido" novalidate>
  <fieldset class="campo escolhas"><legend>${esc(F.deQuem)}</legend>
    <div class="escolhas__lista">${juntar(D.perfis, (p, i) => `<label class="escolha"><input type="checkbox" name="perfis" value="${esc(SITE.perfis[i].nome)}"><span>${esc(p.nome)}</span></label>`)}</div>
  </fieldset>
  <div class="formulario__linha">${campo('ped-local', esc(F.local), `placeholder="${esc(F.localEx)}"`)}${campo('ped-inicio', esc(F.inicio), `placeholder="${esc(F.inicioEx)}"`)}</div>
  <div class="campo"><label for="ped-mensagem">${esc(F.pormenores)} <span class="opcional">${esc(F.opcional)}</span></label>
    <textarea id="ped-mensagem" name="mensagem" rows="4" maxlength="5000" placeholder="${esc(F.pormenoresEx)}"></textarea></div>
  <div class="formulario__linha">${campo('ped-empresa', esc(F.empresa), 'autocomplete="organization" maxlength="200" required')}${campo('ped-nome', esc(F.seuNome), 'autocomplete="name" maxlength="200" required')}</div>
  <div class="formulario__linha">${campo('ped-email', esc(F.email), 'autocomplete="email" maxlength="200" required', 'email')}${campo('ped-telefone', `${esc(F.telefone)} <span class="opcional">${esc(F.opcional)}</span>`, 'autocomplete="tel" inputmode="tel" maxlength="50"', 'tel')}</div>
  ${isca(F)}
  <label class="consentimento"><input type="checkbox" name="consentimento" required><span>${trocar(F.consentPedido, { privacidade: priv })}</span></label>
  <div class="formulario__robo" data-turnstile></div>
  <p class="formulario__estado" role="status" aria-live="polite"></p>
  <button class="botao botao--principal" type="submit">${esc(F.enviarPedido)}</button>
</form>`;
}

function formCandidatura(D) {
  const F = D.ui.form, priv = rota(D.l, '/privacidade');
  return `<form class="formulario" data-formulario="candidatura" novalidate>
  <div class="formulario__linha">${campo('cand-nome', esc(F.nome), 'autocomplete="name" maxlength="200" required')}${campo('cand-telefone', esc(F.telefone), 'autocomplete="tel" inputmode="tel" maxlength="50" required', 'tel')}</div>
  ${campo('cand-email', esc(F.email), 'autocomplete="email" maxlength="200" required', 'email')}
  <div class="campo"><label for="cand-vaga">${esc(F.vaga)}</label><select id="cand-vaga" name="vaga">
    <option value="">${esc(F.espontanea)}</option>${juntar(D.vagas, (v) => `<option value="${v.id}" data-pt="${esc(v.nomePt)}">${esc(v.nome)}</option>`)}</select></div>
  <div class="campo"><label for="cand-ficheiros">${esc(F.ficheiros)}</label><input id="cand-ficheiros" name="ficheiros" type="file" multiple aria-describedby="cand-ficheiros-ajuda"
    accept=".pdf,.doc,.docx,.odt,.rtf,.txt,.pages,.jpg,.jpeg,.png,.heic,.heif,.webp">
    <p class="campo__ajuda" id="cand-ficheiros-ajuda">${esc(F.ficheirosAjuda)}</p></div>
  ${isca(F)}
  <label class="consentimento"><input type="checkbox" name="consentimento" required><span>${trocar(F.consentCand, { privacidade: priv })}</span></label>
  <div class="formulario__robo" data-turnstile></div>
  <p class="formulario__estado" role="status" aria-live="polite"></p>
  <button class="botao botao--principal" type="submit">${esc(F.enviarCand)}</button>
</form>`;
}

// ── As páginas ──
function inicio(D) {
  const T = D.ui.inicio, C = D.ui.comum;
  const P = MANIFESTO.capas['capa-computador'], R = MANIFESTO.capas['capa-retrato'];
  const n = D.vagas.length;
  const capa = `<section class="capa capa--video">
  <video class="capa__fundo" muted loop playsinline preload="none" width="${P.w}" height="${P.h}" poster="/media/${P.poster}.webp"
    data-capa data-paisagem="/media/${P.mp4}" data-retrato="/media/${R.mp4}" aria-label="${esc(T.videoAria)}"></video>
  <script>(function(v){if(matchMedia('(max-aspect-ratio: 4/5)').matches)v.poster='/media/${R.poster}.webp'})(document.currentScript.previousElementSibling)</script>
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto">
    ${sobretitulo(T.sobre)}
    <h1 class="titulo-grande">${esc(T.h1[0])}<span class="soldada">${esc(T.h1[1])}</span>${esc(T.h1[2])}</h1>
    <p class="capa__frase">${esc(T.frase)}</p>
    <div class="botoes"><a class="botao botao--laranja" href="${rota(D.l, '/contactos')}#pedir">${esc(C.pedirEquipa)}</a><a class="botao botao--branco" href="${rota(D.l, '/obras')}">${esc(C.verObras)}</a></div>
  </div>
</section>`;
  const obras = `<section class="seccao seccao--branca"><div class="dentro">
    <div class="seccao__cabeca"><div>${sobretitulo(T.obrasSobre)}<h2 class="titulo-seccao">${esc(T.obrasTitulo)}</h2></div><a class="ligacao" href="${rota(D.l, '/obras')}">${esc(T.todasObras)} ${seta()}</a></div>
    <div class="obras-fila">${juntar(D.obras, (o) => cartaoObra(D, o))}</div>
  </div></section>`;
  const servicos = `<section class="seccao seccao--escura">
  <div class="faixa">${foto('hospital-07', { sizes: '100vw', classe: 'faixa__foto', foco: '50% 40%', alt: D.alt('hospital-07') })}
    <div class="faixa__texto dentro">${sobretitulo(T.oqueSobre)}<h2 class="titulo-seccao">${esc(T.oqueTitulo)}</h2><p>${esc(T.oqueFrase)}</p></div></div>
  <div class="dentro dividida">
    ${foto('caldeira-04', { sizes: '(min-width: 900px) 46vw, 92vw', classe: 'dividida__foto', foco: '40% 50%', alt: D.alt('caldeira-04') })}
    <div class="dividida__texto"><ul class="servicos">${juntar(D.servicos, (s) => `<li><b>${esc(s.nome)}.</b> ${esc(s.texto)}</li>`)}</ul>
      <a class="ligacao ligacao--clara" href="${rota(D.l, '/servicos')}">${esc(T.verServicos)} ${seta()}</a></div>
  </div></section>`;
  const carreiras = `<section class="seccao seccao--branca"><div class="encostada">
    <div class="encostada__texto">${sobretitulo(T.carSobre)}<h2 class="titulo-seccao">${esc(T.carTitulo)}</h2><p>${esc(trocar(T.carFrase, { n }))}</p>
      <ul class="vagas-curtas">${juntar(D.vagas.slice(0, 3), (v) => `<li><a href="${rota(D.l, '/careers')}#candidatura">${esc(v.nome)}${icone('seta', 18)}</a></li>`)}</ul>
      <a class="botao botao--escuro" href="${rota(D.l, '/careers')}">${esc(trocar(T.verVagas, { n }))}</a></div>
    ${foto('tubagem-05', { sizes: '(min-width: 900px) 50vw, 100vw', classe: 'encostada__foto', foco: '50% 35%', alt: D.alt('tubagem-05') })}
  </div></section>`;
  return pagina(D, {
    caminho: '/', atual: 'inicio', titulo: T.titulo, descricao: T.descricao,
    ld: [ORGANIZACAO, { '@type': 'WebSite', name: 'WeldStaff', url: `${DOMINIO}/`, inLanguage: D.ui.lingua.html, publisher: { '@id': ORGANIZACAO['@id'] } }],
    preloads: [`as="image" href="/media/${P.poster}.webp" type="image/webp" media="(min-aspect-ratio: 4/5)" fetchpriority="high"`,
      `as="image" href="/media/${R.poster}.webp" type="image/webp" media="(max-aspect-ratio: 4/5)" fetchpriority="high"`],
    corpo: capa + obras + servicos + carreiras,
  });
}

function obras(D) {
  const T = D.ui.obras;
  const paises = [...new Set(D.obras.map((o) => o.chavePais))];
  const setores = [...new Set(D.obras.map((o) => o.chaveSetor))];
  const grupo = (g, rotulo, todos, lista, nome) => `<div class="filtros__grupo" role="group" aria-label="${esc(rotulo)}"><button type="button" data-grupo="${g}" data-valor="" aria-pressed="true">${esc(todos)}</button>${juntar(lista, (x) => `<button type="button" data-grupo="${g}" data-valor="${esc(x)}" aria-pressed="false">${esc(nome(x))}</button>`)}</div>`;
  const conta = (n) => (n === 1 ? T.conta1 : trocar(T.contaN, { n }));
  const corpo = `${capaFoto(D, 'caldeira-01', T.sobre, esc(T.h1), T.frase, { foco: '50% 62%' })}
<section class="seccao seccao--branca seccao--colada"><div class="dentro">
  <div class="filtros" data-filtros="grelha">${grupo('pais', T.pais, T.todosPaises, paises, D.nomePais)}${grupo('setor', T.setor, T.todosSetores, setores, D.nomeSetor)}<p class="filtros__conta" data-contagem="grelha" data-um="${esc(T.conta1)}" data-varios="${esc(T.contaN)}" aria-live="polite">${esc(conta(D.obras.length))}</p></div>
  <div class="grelha-obras" id="grelha">${juntar(D.obras, (o) => cartaoObra(D, o, { grande: true, sizes: '(min-width: 900px) 30vw, 92vw', filtros: true }))}</div>
  <div class="outras">${sobretitulo(T.tambem)}<ul>${juntar(D.outras, (o) => `<li><b>${esc(o.titulo)}</b><span>${esc(o.texto)}</span><span class="outras__lugar">${esc(lugar(o))} · ${o.ano}</span></li>`)}</ul></div>
</div></section>`;
  return pagina(D, { caminho: '/obras', atual: 'obras', titulo: T.titulo, descricao: T.descricao, corpo,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.obras, '/obras']])] });
}

function obra(D, o, i) {
  const T = D.ui.obra;
  const seguinte = D.obras[(i + 1) % D.obras.length];
  const dados = [[T.local, lugar(o)], [T.setor, o.setor], [T.ano, o.ano], ...(o.estado ? [[T.estado, o.estado]] : [])];
  const fichas = [...o.processos, ...o.materiais];
  const caminho = `/obras/${o.slug}`;
  const mig = `<nav class="migalhas" aria-label="${esc(D.ui.comum.estasEm)}"><a href="${rota(D.l, '/obras')}">${esc(D.ui.comum.nav.obras)}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(o.titulo)}</span></nav>`;
  const corpo = `${capaFoto(D, o.capa, lugar(o), esc(o.titulo), o.resumo, { extra: mig })}
<section class="seccao seccao--branca seccao--colada"><div class="dentro">
  <dl class="dados">${juntar(dados, ([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)}</dl>
  <div class="obra-corpo">
    <div class="obra-corpo__texto">${sobretitulo(T.oque)}<p class="obra-corpo__lead">${esc(o.texto)}</p>
      <ul class="lista">${juntar(o.trabalhos, (t) => `<li>${icone('certo', 20)}${esc(t)}</li>`)}</ul>
      ${fichas.length ? `<p class="etiquetas">${juntar(fichas, etiqueta)}</p>` : ''}</div>
    <div class="obra-corpo__media">${o.videos.length ? juntar(o.videos.slice(0, 2), (v) => `<div class="video-alto">${video(v, { alt: D.altVideo(v) })}</div>`)
      : juntar(o.fotos.slice(1, 3), (f) => `<div class="video-alto">${foto(f, { sizes: '(min-width: 900px) 22vw, 46vw', alt: D.alt(f) })}</div>`)}</div>
  </div>
</div></section>
<section class="seccao seccao--escura"><div class="dentro">
  <div class="seccao__cabeca">${sobretitulo(T.fotografias)}</div>
  <div class="galeria" data-galeria>${juntar(o.fotos, (f) => `<a href="${fotoUrl(f, 1440)}" data-lupa data-legenda="${esc(D.alt(f))}" class="galeria__item">${foto(f, { sizes: '(min-width: 900px) 30vw, 46vw', alt: D.alt(f) })}</a>`)}</div>
</div></section>
<section class="seccao seccao--branca"><div class="dentro">
  <a class="seguinte" href="${rota(D.l, `/obras/${seguinte.slug}`)}">${foto(seguinte.capa, { sizes: '100vw', classe: 'seguinte__foto', alt: D.alt(seguinte.capa) })}<span class="seguinte__texto">${sobretitulo(T.seguinte)}<span class="seguinte__titulo">${esc(seguinte.titulo)}</span><span class="seguinte__lugar">${esc(lugar(seguinte))}</span></span><span class="cartao-obra__seta">${icone('seta', 22)}</span></a>
</div></section>`;
  const imagem = `${DOMINIO}/media/partilha-${o.slug}.jpg`;
  return pagina(D, { caminho, atual: 'obras', titulo: `${o.titulo} · ${D.ui.comum.nav.obras} · WeldStaff`, descricao: o.resumo, corpo, lupa: true, tipo: 'article', imagem, imagemAlt: D.alt(o.capa),
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.obras, '/obras'], [o.titulo, caminho]]),
      { '@type': 'Article', headline: o.titulo, description: o.resumo, image: [imagem], inLanguage: D.ui.lingua.html, url: absoluta(D.l, caminho),
        contentLocation: { '@type': 'Place', name: lugar(o), address: { '@type': 'PostalAddress', ...(REGIOES.has(o.chaveLocal) ? { addressRegion: o.local } : o.local !== o.pais ? { addressLocality: o.local } : {}), addressCountry: o.chavePais === 'Bélgica' ? 'BE' : 'PT' } },
        author: { '@type': 'Organization', name: 'WeldStaff', url: `${DOMINIO}/` }, publisher: { '@type': 'Organization', name: 'WeldStaff', logo: { '@type': 'ImageObject', url: ORGANIZACAO.logo } } }] });
}

function servicos(D) {
  const T = D.ui.servicos;
  const corpo = `${capaFoto(D, 'hospital-04', T.sobre, esc(T.h1), T.frase, { foco: '55% 55%' })}
<section class="seccao seccao--branca seccao--colada"><div class="servicos-lista">${juntar(D.servicos, (s, i) => `<article class="encostada${i % 2 ? ' encostada--esquerda' : ''}">
  <div class="encostada__texto"><p class="sobretitulo">0${i + 1}</p><h2 class="titulo-seccao">${esc(s.nome)}</h2><p>${esc(s.texto)}</p>
  ${s.id === 'reforco' ? `<ul class="perfis">${juntar(D.perfis, (p) => `<li><b>${esc(p.nome)}</b> ${esc(p.texto)}</li>`)}</ul>` : ''}</div>
  ${foto(s.foto, { sizes: '(min-width: 900px) 50vw, 100vw', classe: 'encostada__foto', lazy: i > 0, alt: D.alt(s.foto) })}</article>`)}</div></section>
<section class="seccao seccao--escura"><div class="dentro">
  <div class="seccao__cabeca"><div>${sobretitulo(T.todas)}<h2 class="titulo-seccao">${esc(T.todasTitulo)}</h2></div></div>
  <ul class="garantias">${juntar(D.garantias, (g, i) => `<li>${icone(['escudo', 'documento', 'equipa'][i], 28)}<h3>${esc(g.titulo)}</h3><p>${esc(g.texto)}</p></li>`)}</ul>
</div></section>
<section class="seccao seccao--branca"><div class="encostada encostada--esquerda">
  <div class="encostada__texto">${sobretitulo(T.quemSobre)}<h2 class="titulo-seccao">${esc(T.quemTitulo)}</h2><p>${esc(T.quemTexto)}</p>
    <a class="botao botao--escuro" href="${rota(D.l, '/contactos')}#pedir">${esc(T.falar)}</a></div>
  ${foto('hospital-03', { sizes: '(min-width: 900px) 50vw, 100vw', classe: 'encostada__foto', foco: '55% 60%', alt: D.alt('hospital-03') })}
</div></section>`;
  return pagina(D, { caminho: '/servicos', atual: 'servicos', titulo: T.titulo, descricao: T.descricao, corpo,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.servicos, '/servicos']])] });
}

function carreiras(D) {
  const T = D.ui.carreiras, n = D.vagas.length;
  const corpo = `${capaFoto(D, 'hospital-02', T.sobre, esc(T.h1), T.frase, { foco: '50% 40%' })}
<section class="seccao seccao--branca seccao--colada"><div class="dentro">
  <div class="seccao__cabeca"><div>${sobretitulo(trocar(T.abertas, { n }))}<h2 class="titulo-seccao">${esc(T.escolha)}</h2></div></div>
  <ul class="vagas">${juntar(D.vagas, (v) => `<li><a class="vaga" href="#candidatura" data-vaga="${v.id}"><span class="vaga__nome">${esc(v.nome)}</span><span class="vaga__texto">${esc(v.texto)}</span><span class="etiquetas">${juntar(v.etiquetas, etiqueta)}</span><span class="vaga__seta">${icone('seta', 20)}</span></a></li>`)}</ul>
</div></section>
<section class="seccao seccao--escura" id="candidatura"><div class="dentro dividida dividida--form">
  <div class="dividida__texto">${sobretitulo(T.candSobre)}<h2 class="titulo-seccao">${esc(T.candTitulo)}</h2><p>${esc(T.candFrase)}</p>
    <ul class="lista lista--clara">${juntar(T.req, (r) => `<li>${icone('certo', 20)}${esc(r)}</li>`)}</ul></div>
  <div class="cartao-form">${formCandidatura(D)}</div>
</div></section>`;
  return pagina(D, { caminho: '/careers', atual: 'carreiras', titulo: T.titulo, descricao: T.descricao, corpo, formularios: true,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.carreiras, '/careers']])] });
}

function contactos(D) {
  const T = D.ui.contactos;
  const corpo = `${capaFoto(D, 'hospital-07', T.sobre, esc(T.h1), T.frase, { foco: '50% 45%' })}
<section class="seccao seccao--branca seccao--colada" id="pedir"><div class="dentro dividida dividida--form">
  <div class="dividida__texto">${sobretitulo(T.faleSobre)}<h2 class="titulo-seccao">${esc(T.diretos)}</h2>
    <ul class="canais">
      <li>${icone('telefone', 22)}<span>${telefone(D)}</span></li>
      <li>${icone('email', 22)}<a href="mailto:${SITE.contactos.email}">${SITE.contactos.email}</a></li>
      <li>${icone('local', 22)}<a href="${SITE.contactos.mapa}" target="_blank" rel="noopener noreferrer">${esc(SITE.contactos.morada)}</a></li>
    </ul>
    <p class="nota">${esc(T.procura)} <a class="ligacao" href="${rota(D.l, '/careers')}">${esc(T.veja)} ${seta()}</a></p></div>
  <div class="cartao-form cartao-form--claro">${formPedido(D)}</div>
</div></section>`;
  return pagina(D, { caminho: '/contactos', atual: 'contactos', titulo: T.titulo, descricao: T.descricao, corpo, formularios: true,
    ld: [ORGANIZACAO, migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.contactos, '/contactos']])] });
}

function legal(D, chave) {
  const P = D.legal[chave], U = D.ui.legal;
  // As de privacidade e termos mantêm a data delas; a de cookies mudou com o site novo, a 30 de novembro
  // de 2026 (fixa: com a data do build, cada publicação dizia que a política tinha mudado)
  const mes = trocar(U.mesAno, { mes: U.meses[COOKIES_MUDOU.getMonth()], ano: COOKIES_MUDOU.getFullYear() });
  const data = chave === 'cookies' ? trocar(U.atualizado, { mes }) : P.atualizado;
  const corpo = `<section class="seccao seccao--branca legal"><div class="dentro dentro--texto">
  <h1 class="titulo-seccao">${esc(P.titulo)}</h1>${data ? `<p class="legal__data">${esc(data)}</p>` : ''}
  ${juntar(P.seccoes, (s) => `<section><h2>${esc(s.titulo)}</h2>${s.intro ? `<p>${s.intro}</p>` : ''}${s.texto ? `<p>${s.texto}</p>` : ''}${s.itens ? `<ul>${juntar(s.itens, (x) => `<li>${x}</li>`)}</ul>` : ''}${s.contacto ? `<p>${s.contacto}</p>` : ''}</section>`)}
</div></section>`;
  return pagina(D, { caminho: LEGAIS[chave], atual: '', titulo: `${P.titulo} · WeldStaff`, descricao: P.descricao, indexavel: false, semCapa: true, corpo });
}

function naoExiste() {
  const D = L.pt, T = D.ui.naoExiste;
  const corpo = `<section class="seccao seccao--branca legal"><div class="dentro dentro--texto nao-existe">
  <p class="sobretitulo">404</p><h1 class="titulo-seccao">${esc(T.titulo)}</h1><p>${esc(T.texto)}</p>
  <p class="botoes"><a class="botao botao--escuro" href="/">${esc(T.voltar)}</a></p>
  <ul class="nao-existe__linguas">${juntar(['en', 'fr', 'es'], (l) => `<li lang="${L[l].ui.lingua.html}"><a href="${rota(l)}">${esc(L[l].ui.naoExiste.voltar)} (${L[l].ui.lingua.nome})</a></li>`)}</ul>
</div></section>`;
  return pagina(D, { caminho: '/', atual: '', titulo: `${T.titulo} · WeldStaff`, descricao: T.texto, indexavel: false, semCapa: true, corpo }).replace(/<link rel="canonical"[^>]*>\n/, '');
}

// As imagens de partilha das obras (1200×630, a fotografia da capa) vivem em web/media com o resto do
// que é preparado à mão: o CI não tem o Pillow. Refazem-se aqui só quando faltam ou quando a fotografia
// da capa é mais recente (fora do CI, onde o checkout deixa todos os ficheiros com a mesma data).
const partilha = (o) => RAIZ + `web/media/partilha-${o.slug}.jpg`;
const capaDe = (o) => RAIZ + `media/fotos/${o.capa}.jpg`;
const porFazer = OBRAS.filter((o) => !existsSync(partilha(o)) || (!process.env.CI && statSync(capaDe(o)).mtimeMs > statSync(partilha(o)).mtimeMs));
if (porFazer.length) execFileSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageOps
for slug, origem, foco in json.loads(sys.argv[1]):
    im = ImageOps.exif_transpose(Image.open(origem)).convert('RGB')
    alvo = 1200 / 630
    if im.width / im.height > alvo:
        w = int(im.height * alvo); x = int((im.width - w) * foco[0]); im = im.crop((x, 0, x + w, im.height))
    else:
        h = int(im.width / alvo); y = int((im.height - h) * foco[1]); im = im.crop((0, y, im.width, y + h))
    im.resize((1200, 630), Image.LANCZOS).save(sys.argv[2] + 'partilha-' + slug + '.jpg', 'JPEG', quality=82, optimize=True, progressive=True)
`, JSON.stringify(porFazer.map((o) => [o.slug, capaDe(o), (MEDIA.fotos[o.capa].foco || '50% 50%').split(' ').map((x) => parseFloat(x) / 100)])), RAIZ + 'web/media/']);
// As de obras que já não existem (ou que mudaram de endereço) saem
for (const f of readdirSync(RAIZ + 'web/media')) if (/^partilha-.+\.jpg$/.test(f) && !OBRAS.some((o) => f === `partilha-${o.slug}.jpg`)) rmSync(RAIZ + 'web/media/' + f);

// ── A saída ──
rmSync(SAIDA, { recursive: true, force: true });
mkdirSync(SAIDA + 'media', { recursive: true });
for (const pasta of ['css', 'js', 'fontes', 'marca']) cpSync(RAIZ + 'assets/' + pasta, SAIDA + 'assets/' + pasta, { recursive: true });
cpSync(RAIZ + 'web/media', SAIDA + 'media', { recursive: true, filter: (f) => !f.endsWith('manifesto.json') });
mkdirSync(SAIDA + 'assets/img', { recursive: true });
cpSync(RAIZ + 'publico/og.jpg', SAIDA + 'assets/img/og.jpg');
cpSync(RAIZ + 'publico/weldstaff-simbolo-512.png', SAIDA + 'assets/marca/weldstaff-simbolo-512.png');
for (const f of ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'favicon-512.png', 'f363101b1f43316221e322a2e3089d45.txt', 'CNAME']) cpSync(RAIZ + 'publico/' + f, SAIDA + f);
writeFileSync(SAIDA + '.nojekyll', '');

const escritas = new Set();
const escrever = (l, caminho, html) => {
  const r = rota(l, caminho);
  if (escritas.has(r)) throw new Error(`${r}: duas páginas na mesma morada (um reencaminhamento por cima de uma página?)`);
  escritas.add(r);
  const dir = SAIDA + (r === '/' ? '' : r.slice(1) + '/');
  mkdirSync(dir, { recursive: true });
  writeFileSync(dir + 'index.html', html);
  if (r !== '/') writeFileSync(SAIDA + r.slice(1) + '.html', html);   // /rota responde 200 no GitHub Pages
};
let n = 0;
for (const l of LINGUAS) {
  const D = L[l];
  const paginas = [['/', inicio(D)], ['/obras', obras(D)], ...D.obras.map((o, i) => [`/obras/${o.slug}`, obra(D, o, i)]),
    ['/servicos', servicos(D)], ['/careers', carreiras(D)], ['/contactos', contactos(D)],
    ...Object.entries(LEGAIS).map(([k, u]) => [u, legal(D, k)])];
  for (const [c, html] of paginas) { escrever(l, c, html); n++; }
}
writeFileSync(SAIDA + '404.html', naoExiste());

// Moradas antigas que passaram a outras. É história, não conteúdo: uma morada que já existiu nunca sai daqui.
// O stub não diz nada além do reencaminhamento (noindex, canónico na morada nova); o JS lê a morada da ligação #go,
// para haver uma cópia só para conferir com a do refresh.
const REENCAMINHAR = {
  '/obras/hospital-santo-andre': '/obras/hospital-regiao-centro',   // 30 nov 2026: o nome do hospital saiu até o Jorge confirmar
};
const stub = (l, destino) => `<!doctype html>
<html lang="${L[l].ui.lingua.html}">
<head>
<meta charset="utf-8">
<meta name="generator" content="redirect-stub">
<meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WeldStaff</title>
<link rel="canonical" href="${DOMINIO}${destino}">
<meta http-equiv="refresh" content="0; url=${destino}">
</head>
<body>
<p><a id="go" href="${destino}">weldstaff.pt${destino}</a></p>
<script>location.replace(document.getElementById('go').href)</script>
</body>
</html>
`;
let stubs = 0;
for (const l of LINGUAS) for (const [de, para] of Object.entries(REENCAMINHAR)) { escrever(l, de, stub(l, rota(l, para))); stubs++; }

// O sitemap só com as páginas que vão para o Google, cada uma com as alternativas nas outras línguas
const dia = HOJE.toISOString().slice(0, 10);
writeFileSync(SAIDA + 'sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${juntar(LINGUAS, (l) => juntar(INDEXAVEIS, (c) => `<url><loc>${absoluta(l, c)}</loc><lastmod>${dia}</lastmod>${juntar(LINGUAS, (x) => `<xhtml:link rel="alternate" hreflang="${L[x].ui.lingua.hreflang}" href="${absoluta(x, c)}"/>`)}<xhtml:link rel="alternate" hreflang="x-default" href="${absoluta('pt', c)}"/></url>\n`))}</urlset>
`);
writeFileSync(SAIDA + 'robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${DOMINIO}/sitemap.xml\n`);
console.log(`produção${DEV ? ' (dev)' : ''}: ${n} páginas em ${LINGUAS.length} línguas, ${INDEXAVEIS.length * LINGUAS.length} no sitemap, ${stubs} reencaminhamentos → ${SAIDA}`);
