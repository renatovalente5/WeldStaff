// O site a sério da WeldStaff (a proposta I «Estaleiro», aprovada a 30 nov 2026; antes era a D «Faísca»), nas quatro
// línguas, em _producao/.
//   python3 site/scripts/media.py      (só quando mudam fotografias ou vídeos: refaz site/web/media)
//   node site/src/producao.mjs [--dev]      (--dev: formulários para a API falsa local e a chave de teste do Turnstile)
//
// As moradas são as que o Google já conhece (português na raiz, /en, /fr, /es; /careers, /contactos e as legais) e
// as novas (/obras, /obras/<obra>, /servicos). Cada página sai em <rota>/index.html e em <rota>.html, para que
// /rota responda 200 no GitHub Pages sem saltar para /rota/. As legais ficam fora do Google (noindex, fora do sitemap).
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { RAIZ, SITE, MEDIA, MANIFESTO, esc, juntar, foto, fotoUrl, video, icone, logo } from './comum.mjs';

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
// «1 vaga aberta» / «6 vagas abertas»: o texto pode vir como { um, varios }
const contar = (texto, n) => trocar(typeof texto === 'string' ? texto : texto[n === 1 ? 'um' : 'varios'], { n });
const LIVRO = 'https://www.livroreclamacoes.pt/Inicio/';

// ── O conteúdo de cada língua, já arrumado ──
function lingua(l) {
  const ui = ler(`content/i18n/${l}.json`);
  const legal = ler(`content/legal/${l}.json`);
  const d = ui.dados ?? {};
  const tr = (mapa, v) => (l === 'pt' ? v : (d[mapa]?.[v] ?? v));
  const servicos = SITE.servicos.map((s) => ({ ...s, ...(l === 'pt' ? {} : d.servicos[s.id]) }));
  const perfis = SITE.perfis.map((p) => ({ ...p, ...(l === 'pt' ? {} : d.perfis[p.id]) }));
  const garantias = SITE.garantias.map((g, i) => ({ ...g, ...(l === 'pt' ? {} : d.garantias[i]) }));
  const vagas = SITE.vagas.map((v) => ({ ...v, nomePt: v.nome, ...(l === 'pt' ? {} : d.vagas[v.id]) }));
  const alt = (nome) => (l === 'pt' ? MEDIA.fotos[nome].alt : ui.alts[nome]);
  const altVideo = (nome) => (l === 'pt' ? MEDIA.videos[nome].alt : ui.videos[nome]);
  return { l, ui, legal, servicos, perfis, garantias, vagas, alt, altVideo };
}
const L = Object.fromEntries(LINGUAS.map((l) => [l, lingua(l)]));

// ── Moradas ──
const rota = (l, caminho = '/') => { const p = L[l].ui.lingua.prefixo; return caminho === '/' ? (p || '/') : `${p}${caminho}`; };
const absoluta = (l, caminho) => DOMINIO + rota(l, caminho);
const INDEXAVEIS = ['/', '/obras', '/servicos', '/careers', '/contactos'];
const LEGAIS = { privacidade: '/privacidade', cookies: '/cookies', termos: '/termos' };

// ── A versão de cada ficheiro (o GitHub Pages guarda 10 minutos em cache: o «?v=» muda com o conteúdo) ──
const resumo = (...fs) => { const h = createHash('sha256'); for (const f of fs) h.update(readFileSync(RAIZ + f)); return h.digest('hex').slice(0, 10); };
const V = { css: resumo('assets/css/base.css', 'assets/css/i.css'), js: resumo('assets/js/site.js'), form: resumo('assets/js/formularios.js') };

// ── Pedaços ──
const traco = '<span class="traco" aria-hidden="true"></span>';
const sobre = (t, classe = '') => `<p class="sobre${classe}">${esc(t)}</p>`;
const seta = (t = 20) => icone('seta', t, 'icone seta');
const ligacao = (href, texto) => `<a class="ligacao" href="${href}">${esc(texto)} ${seta()}</a>`;
const etiqueta = (t) => `<span class="etiqueta">${esc(t)}</span>`;
const telefone = (D) => `<a href="tel:${SITE.contactos.telefoneLink}">${esc(SITE.contactos.telefone)}</a> <span class="chamada">${esc(D.legal.rodape.chamada)}</span>`;
const redes = () => `<ul class="redes">${juntar(SITE.redes, (r) => `<li><a href="${r.url}" target="_blank" rel="noopener noreferrer" aria-label="${r.nome}">${icone(r.nome.toLowerCase(), 18)}</a></li>`)}</ul>`;
const MENU = [['obras', '/obras'], ['servicos', '/servicos'], ['carreiras', '/careers'], ['contactos', '/contactos']];
// No início, os separadores dos serviços levam fotografias que não se repetem na página (as da página dos serviços
// são a da capa da obra do hospital e a da faixa das vagas)
const FOTOS_SEPARADORES = { reforco: 'trabalho-12', execucao: 'trabalho-04', recrutamento: 'trabalho-08', equipamentos: 'trabalho-09' };

function trocaLingua(D, caminho, classe) {
  const atual = D.ui.lingua;
  return `<details class="${classe}"><summary aria-label="${esc(D.ui.comum.lingua)}${D.l === 'fr' ? '\u00a0:' : ':'} ${esc(atual.nome)}">${atual.curto}</summary><ul>${juntar(LINGUAS, (l) => {
    const u = L[l].ui.lingua;
    return `<li><a href="${rota(l, caminho)}" hreflang="${u.hreflang}" lang="${u.html}"${l === D.l ? ' aria-current="true"' : ''}>${u.nome}</a></li>`;
  })}</ul></details>`;
}

// O cabeçalho: o logótipo de letras brancas (sem bloco por trás), o menu em maiúsculas e a língua. Transparente por
// cima da capa; escuro ao descer e nas páginas sem capa.
function topo(D, atual, caminho) {
  const c = D.ui.comum;
  const nav = juntar(MENU, ([k, u]) => `<a href="${rota(D.l, u)}"${k === atual ? ' aria-current="page"' : ''}>${esc(c.nav[k])}</a>`);
  return `<a class="saltar" href="#conteudo">${esc(c.saltar)}</a>
<header class="topo"><div class="topo__dentro dentro">
  <a class="topo__marca" href="${rota(D.l)}" aria-label="${esc(c.inicioAria)}">${logo({ altura: 40, versao: 'negativo' })}</a>
  <nav class="topo__nav" aria-label="${esc(c.menu)}">${nav}</nav>
  ${trocaLingua(D, caminho, 'linguas')}
  <button class="topo__menu" type="button" data-menu-abrir aria-controls="menu" aria-expanded="false">${icone('menu', 28)}<span class="so-leitor">${esc(c.menu)}</span></button>
</div></header>
<dialog id="menu" class="menu" aria-label="${esc(c.menu)}">
  <div class="menu__topo dentro">${logo({ altura: 36, versao: 'negativo' })}<button type="button" data-menu-fechar aria-label="${esc(c.fecharMenu)}">${icone('fechar', 28)}</button></div>
  <nav class="menu__nav dentro" aria-label="${esc(c.menu)}">${nav}</nav>
  <p class="menu__linguas dentro">${juntar(LINGUAS, (l) => { const u = L[l].ui.lingua; return l === D.l ? `<b>${u.curto}</b>` : `<a href="${rota(l, caminho)}" hreflang="${u.hreflang}" lang="${u.html}" aria-label="${u.nome}">${u.curto}</a>`; })}</p>
</dialog>`;
}

// O rodapé: preto, com o menu numa linha e os contactos; a barra laranja com o «©» à esquerda e as legais à direita
function rodape(D) {
  const c = D.ui.comum;
  return `<footer class="rodape">
  <div class="rodape__preto"><div class="dentro rodape__grelha">
    <div class="rodape__marca">${logo({ altura: 40, versao: 'negativo' })}<p>${esc(c.frase)}</p>${redes()}</div>
    <nav class="rodape__nav" aria-label="${esc(c.rodape.empresa)}">${juntar(MENU, ([k, u]) => `<a href="${rota(D.l, u)}">${esc(c.nav[k])}</a>`)}</nav>
    <ul class="rodape__contactos"><li>${telefone(D)}</li><li><a href="mailto:${SITE.contactos.email}">${SITE.contactos.email}</a></li><li>${esc(SITE.contactos.localidade)}</li></ul>
  </div></div>
  <div class="rodape__barra"><div class="dentro rodape__base"><span class="rodape__copy">© ${HOJE.getFullYear()} WeldStaff</span><span class="legais">${juntar(Object.entries(LEGAIS), ([k, u]) => `<a href="${rota(D.l, u)}">${esc(c.legais[k])}</a>`)}<a href="${LIVRO}" target="_blank" rel="noopener noreferrer">${esc(c.legais.livro)}</a></span></div></div>
</footer>`;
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
<meta name="theme-color" content="#111110">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/assets/fontes/archivo.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fontes/saira.woff2" as="font" type="font/woff2" crossorigin>
${juntar(preloads, (p) => `<link rel="preload" ${p}>\n`)}<link rel="stylesheet" href="/assets/css/base.css?v=${V.css}">
<link rel="stylesheet" href="/assets/css/i.css?v=${V.css}">
<script type="module" src="/assets/js/site.js?v=${V.js}"></script>
${formularios ? `<script type="module" src="/assets/js/formularios.js?v=${V.form}"></script>\n` : ''}${textosForm}
${ld.length ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ld }).replace(/</g, '\\u003c')}</script>` : ''}
</head>`;
}

const pagina = (D, o) => `${cabeca(D, o)}
<body class="i${o.semCapa ? ' sem-capa' : ''}">
${topo(D, o.atual, o.caminho)}
<main id="conteudo">${o.corpo}</main>
${rodape(D)}
${o.lupa ? lupa(D) : ''}
</body>
</html>`;

// Capa das páginas interiores: uma fotografia a toda a largura, o sobretítulo sublinhado, o título e uma frase
const capaFoto = (D, nome, sobreT, titulo, frase, { foco, extra = '' } = {}) => `<section class="capa capa--foto">
  ${foto(nome, { sizes: '100vw', prioridade: true, lazy: false, classe: 'capa__fundo', foco, alt: D.alt(nome) })}
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto dentro">${extra}${sobre(sobreT)}<h1>${titulo}</h1>${frase ? `<p class="capa__frase">${esc(frase)}</p>` : ''}</div>
</section>`;

// Um trabalho na galeria: a fotografia abre em grande (a lupa); um vídeo toca em ciclo, sem som, quando aparece.
// Sem nomes de empresas, sítios nem anos (o Jorge, 30 nov 2026): só o trabalho.
function itemGaleria(D, nome, sizes) {
  if (nome.startsWith('video:')) { const v = nome.slice(6); return `<div class="galeria__item galeria__item--video">${video(v, { alt: D.altVideo(v) })}</div>`; }
  return `<a href="${fotoUrl(nome, 1440)}" data-lupa data-legenda="${esc(D.alt(nome))}" class="galeria__item">${foto(nome, { sizes, alt: D.alt(nome) })}</a>`;
}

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
  const T = D.ui.inicio, C = D.ui.comum, n = D.vagas.length;
  const P = MANIFESTO.capas['capa-computador'], R = MANIFESTO.capas['capa-retrato'];
  const capa = `<section class="capa capa--video">
  <video class="capa__fundo" muted loop playsinline preload="none" width="${P.w}" height="${P.h}" poster="/media/${P.poster}.webp"
    data-capa data-paisagem="/media/${P.mp4}" data-retrato="/media/${R.mp4}" aria-label="${esc(T.videoAria)}"></video>
  <script>(function(v){if(matchMedia('(max-aspect-ratio: 4/5)').matches)v.poster='/media/${R.poster}.webp'})(document.currentScript.previousElementSibling)</script>
  <div class="capa__veu" aria-hidden="true"></div>
  <div class="capa__texto dentro">${sobre(T.sobre)}<h1>${esc(T.h1)}</h1><p class="capa__frase">${esc(T.frase)}</p>
    <p class="capa__ligacoes">${ligacao(`${rota(D.l, '/contactos')}#pedir`, C.pedirUma)}${ligacao(rota(D.l, '/careers'), C.procuro)}</p></div>
</section>`;
  // A ordem (30 nov, «vê como é que grandes empresas desta área o fazem»): o que fazemos na capa, quem somos com os
  // factos (como os números da Kiewit e da Bilfinger), os serviços, o trabalho feito e as vagas. Faixas: capa → branco →
  // escuro → branco → branco (sem o espaço a dobrar) → rodapé preto. Só factos confirmados pelo Jorge.
  const quem = `<section class="seccao" id="quem"><div class="dentro quem"><div>${traco}<h2>${esc(T.quemTitulo)}</h2></div>
  <ul class="factos">${juntar(T.factos, (f) => `<li><b class="factos__valor">${esc(f.valor)}</b> <span class="factos__texto">${esc(f.texto)}</span></li>`)}</ul>
</div></section>`;
  const servicos =`<section class="seccao seccao--escura" id="servicos"><div class="dentro">${traco}<h2>${esc(T.oqueSobre)}</h2>
  <div class="separadores" role="tablist" aria-label="${esc(T.oqueSobre)}">${juntar(D.servicos, (s, i) => `<button type="button" role="tab" id="sep-${s.id}" aria-controls="pai-${s.id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''}>${esc(s.nome)}</button>`)}</div>
  ${juntar(D.servicos, (s, i) => { const f = FOTOS_SEPARADORES[s.id] || s.foto; return `<div class="painel" role="tabpanel" id="pai-${s.id}" aria-labelledby="sep-${s.id}"${i ? ' hidden' : ''}>${foto(f, { sizes: '(min-width: 760px) 46vw, 100vw', classe: 'painel__foto', alt: D.alt(f) })}
    <div class="painel__texto"><h3>${esc(s.nome)}</h3><p>${esc(s.texto)}</p>${ligacao(`${rota(D.l, '/servicos')}#${s.id}`, T.verServicos)}</div></div>`; })}
</div></section>`;
  const obras = `<section class="seccao" id="obras"><div class="dentro">
  <div class="cabeca-seccao"><div>${traco}<h2>${esc(T.obrasSobre)}</h2></div>${ligacao(rota(D.l, '/obras'), T.todasObras)}</div>
  <div class="galeria galeria--inicio" data-galeria>${juntar(MEDIA.inicio, (n) => itemGaleria(D, n, '(min-width: 760px) 32vw, 50vw'))}</div>
</div></section>`;
  const vagas = `<section class="seccao" id="vagas"><div class="dentro duas"><div>${traco}<h2>${esc(D.ui.carreiras.h1)}</h2><p>${esc(contar(T.carCurta, n))}</p></div>
  <ul class="vagas-linhas">${juntar(D.vagas, (v) => `<li><a href="${rota(D.l, '/careers')}?vaga=${v.id}#candidatura">${esc(v.nome)}${seta()}</a></li>`)}<li><a href="${rota(D.l, '/careers')}#candidatura">${esc(D.ui.form.espontanea)}${seta()}</a></li></ul></div>
</section>`;
  return pagina(D, {
    caminho: '/', atual: 'inicio', titulo: T.titulo, descricao: T.descricao,
    ld: [ORGANIZACAO, { '@type': 'WebSite', name: 'WeldStaff', url: `${DOMINIO}/`, inLanguage: D.ui.lingua.html, publisher: { '@id': ORGANIZACAO['@id'] } }],
    // A Barlow Condensed só aparece logo à vista aqui (as ligações da capa): carrega-se à frente só nesta página
    preloads: ['href="/assets/fontes/barlow-condensed-600.woff2" as="font" type="font/woff2" crossorigin',
      `as="image" href="/media/${P.poster}.webp" type="image/webp" media="(min-aspect-ratio: 4/5)" fetchpriority="high"`,
      `as="image" href="/media/${R.poster}.webp" type="image/webp" media="(max-aspect-ratio: 4/5)" fetchpriority="high"`],
    corpo: capa + quem + servicos + obras + vagas, lupa: true,
  });
}

function obras(D) {
  const T = D.ui.obras;
  const corpo = `${capaFoto(D, 'trabalho-04', T.sobre, esc(T.h1), T.frase, { foco: '50% 45%' })}
<section class="seccao"><div class="dentro">
  <div class="galeria" data-galeria>${juntar(MEDIA.galeria, (n) => itemGaleria(D, n, '(min-width: 760px) 32vw, 50vw'))}</div>
</div></section>`;
  return pagina(D, { caminho: '/obras', atual: 'obras', titulo: T.titulo, descricao: T.descricao, corpo, lupa: true,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.obras, '/obras']])] });
}

function servicos(D) {
  const T = D.ui.servicos, C = D.ui.comum;
  const pedir = `${rota(D.l, '/contactos')}#pedir`;
  // «Pedir uma equipa» só onde se pede gente; no recrutamento e nos equipamentos, «Falar connosco» (o Renato, 1 dez).
  // Vão os dois para a mesma secção dos Contactos: os contactos diretos ao lado do formulário
  const botao = (s) => (['reforco', 'execucao'].includes(s.id) ? C.pedirUma : T.falar);
  // Na lista do reforço só os perfis com texto: os encarregados ficam só no formulário dos Contactos (o Renato, 1 dez)
  const perfis = D.perfis.filter((p) => p.texto);
  const corpo = `${capaFoto(D, 'trabalho-06', T.sobre, esc(T.h1), T.frase, { foco: '72% 60%' })}
<section class="seccao"><div class="dentro">${juntar(D.servicos, (s, i) => `<article class="zz${i % 2 ? ' zz--esquerda' : ''}" id="${s.id}">
  ${foto(s.foto, { sizes: '(min-width: 760px) 48vw, 100vw', classe: 'zz__foto', lazy: i > 0, alt: D.alt(s.foto) })}
  <div class="zz__texto">${traco}<h2>${esc(s.nome)}</h2><p>${esc(s.texto)}</p>${s.id === 'reforco' ? `<ul class="perfis">${juntar(perfis, (p) => `<li><b>${esc(p.nome)}</b>${esc(p.texto)}</li>`)}</ul>` : ''}${ligacao(pedir, botao(s))}</div>
</article>`)}</div></section>
<section class="seccao seccao--escura"><div class="dentro">${traco}<h2>${esc(T.todasTitulo)}</h2>
  <ul class="garantias">${juntar(D.garantias, (g) => `<li><h3>${esc(g.titulo)}</h3><p>${esc(g.texto)}</p></li>`)}</ul>
</div></section>
<section class="seccao"><div class="dentro"><article class="zz zz--esquerda">
  ${foto('trabalho-12', { sizes: '(min-width: 760px) 48vw, 100vw', classe: 'zz__foto', alt: D.alt('trabalho-12') })}
  <div class="zz__texto">${traco}<h2>${esc(T.quemTitulo)}</h2><p>${esc(T.quemTexto)}</p>${ligacao(pedir, T.falar)}</div>
</article></div></section>`;
  return pagina(D, { caminho: '/servicos', atual: 'servicos', titulo: T.titulo, descricao: T.descricao, corpo,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.servicos, '/servicos']])] });
}

function carreiras(D) {
  const T = D.ui.carreiras, n = D.vagas.length;
  const corpo = `${capaFoto(D, 'trabalho-08', T.sobre, esc(T.h1), T.frase, { foco: '50% 45%' })}
<section class="seccao"><div class="dentro">${traco}<h2>${esc(T.escolha)}</h2><p class="vagas__conta">${esc(contar(T.abertas, n))}</p>
  <ul class="vagas">${juntar(D.vagas, (v) => `<li><a class="vaga" href="#candidatura" data-vaga="${v.id}"><span class="vaga__nome">${esc(v.nome)}</span><span class="vaga__texto">${esc(v.texto)}</span><span class="etiquetas">${juntar(v.etiquetas, etiqueta)}</span>${seta(22)}</a></li>`)}</ul>
</div></section>
<section class="seccao seccao--escura" id="candidatura"><div class="dentro duas">
  <div>${traco}<h2>${esc(T.candTitulo)}</h2><p>${esc(T.candFrase)}</p><ul class="tracos">${juntar(T.req, (r) => `<li>${esc(r)}</li>`)}</ul></div>
  <div>${formCandidatura(D)}</div>
</div></section>`;
  return pagina(D, { caminho: '/careers', atual: 'carreiras', titulo: T.titulo, descricao: T.descricao, corpo, formularios: true,
    ld: [migalhas(D, [['WeldStaff', '/'], [D.ui.comum.nav.carreiras, '/careers']])] });
}

function contactos(D) {
  const T = D.ui.contactos, K = SITE.contactos;
  const corpo = `${capaFoto(D, 'hospital-07', T.sobre, esc(T.h1), T.frase, { foco: '50% 45%' })}
<section class="seccao" id="pedir"><div class="dentro duas">
  <div>${traco}<h2>${esc(T.diretos)}</h2>
    <dl class="canais">
      <div><dt>${esc(T.rotulos.telefone)}</dt><dd>${telefone(D)}</dd></div>
      <div><dt>${esc(T.rotulos.email)}</dt><dd><a href="mailto:${K.email}">${K.email}</a></dd></div>
      <div><dt>${esc(T.rotulos.morada)}</dt><dd><a href="${K.mapa}" target="_blank" rel="noopener noreferrer">${esc(K.morada)}</a></dd></div>
    </dl></div>
  <div>${formPedido(D)}</div>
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
  const corpo = `<section class="seccao legal"><div class="dentro dentro--texto">
  <h1>${esc(P.titulo)}</h1>${data ? `<p class="legal__data">${esc(data)}</p>` : ''}
  ${juntar(P.seccoes, (s) => `<section><h2>${esc(s.titulo)}</h2>${s.intro ? `<p>${s.intro}</p>` : ''}${s.texto ? `<p>${s.texto}</p>` : ''}${s.itens ? `<ul>${juntar(s.itens, (x) => `<li>${x}</li>`)}</ul>` : ''}${s.contacto ? `<p>${s.contacto}</p>` : ''}</section>`)}
</div></section>`;
  return pagina(D, { caminho: LEGAIS[chave], atual: '', titulo: `${P.titulo} · WeldStaff`, descricao: P.descricao, indexavel: false, semCapa: true, corpo });
}

function naoExiste() {
  const D = L.pt, T = D.ui.naoExiste;
  const corpo = `<section class="seccao legal"><div class="dentro dentro--texto nao-existe">
  ${sobre('404', ' sobre--cinza')}<h1>${esc(T.titulo)}</h1><p>${esc(T.texto)}</p>
  ${ligacao('/', T.voltar)}
  <ul class="nao-existe__linguas">${juntar(['en', 'fr', 'es'], (l) => `<li lang="${L[l].ui.lingua.html}"><a href="${rota(l)}">${esc(L[l].ui.naoExiste.voltar)} (${L[l].ui.lingua.nome})</a></li>`)}</ul>
</div></section>`;
  return pagina(D, { caminho: '/', atual: '', titulo: `${T.titulo} · WeldStaff`, descricao: T.texto, indexavel: false, semCapa: true, corpo }).replace(/<link rel="canonical"[^>]*>\n/, '');
}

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
  const paginas = [['/', inicio(D)], ['/obras', obras(D)],
    ['/servicos', servicos(D)], ['/careers', carreiras(D)], ['/contactos', contactos(D)],
    ...Object.entries(LEGAIS).map(([k, u]) => [u, legal(D, k)])];
  for (const [c, html] of paginas) { escrever(l, c, html); n++; }
}
writeFileSync(SAIDA + '404.html', naoExiste());

// Moradas antigas que passaram a outras. É história, não conteúdo: uma morada que já existiu nunca sai daqui.
// O stub não diz nada além do reencaminhamento (noindex, canónico na morada nova); o JS lê a morada da ligação #go,
// para haver uma cópia só para conferir com a do refresh.
const REENCAMINHAR = {
  // 30 nov 2026: o nome do hospital saiu; ao fim do dia saíram as páginas de cada obra (o Jorge: sem nomes, sítios nem
  // anos, só fotografias de trabalho bem feito) e as quatro passam a levar à galeria
  '/obras/hospital-santo-andre': '/obras',
  '/obras/hospital-regiao-centro': '/obras',
  '/obras/tubagem-inox-belgica': '/obras',
  '/obras/caldeira-industrial-belgica': '/obras',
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
