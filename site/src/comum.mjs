// O que as três propostas partilham e não se vê: o conteúdo, as fotografias em <picture>, os vídeos que só tocam
// quando aparecem, os ícones, a cabeça de cada página. O aspeto de cada site está em src/a.mjs, b.mjs e c.mjs.
import { readFileSync } from 'node:fs';

export const RAIZ = new URL('..', import.meta.url).pathname;
const ler = (f) => JSON.parse(readFileSync(RAIZ + f, 'utf8'));

export const SITE = ler('content/site.json');
// (As obras com ficha saíram a 30 nov 2026: o que se mostra está em media.json, na «galeria» e no «inicio».)
export const MEDIA = ler('content/media.json');
export const MANIFESTO = ler('web/media/manifesto.json');
export const ANO = new Date().getFullYear();

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const juntar = (lista, f) => lista.map(f).join('');

// Cada proposta vive na sua pasta (/a/, /b/, /c/); as fotografias, as letras e a marca são de todas
export function ligacoes(prop) {
  const u = (c = '/') => `/${prop}${c}`;
  return { inicio: u('/'), obras: u('/obras/'), obra: (o) => u(`/obras/${o.slug}/`), servicos: u('/servicos/'), carreiras: u('/careers/'), contactos: u('/contactos/'), pedir: u('/contactos/#pedir') };
}

// ── Fotografias ──
const TIPOS = { avif: 'image/avif', webp: 'image/webp' };
export function foto(nome, { sizes = '100vw', classe = '', prioridade = false, lazy = true, foco, alt } = {}) {
  const m = MANIFESTO.fotos[nome];
  if (!m) throw new Error(`fotografia desconhecida: ${nome}`);
  const d = MEDIA.fotos[nome];
  const srcset = (fmt) => m.larguras.map((w) => `/media/${nome}-${m.resumo}-${w}.${fmt} ${w}w`).join(', ');
  const pos = foco ?? d.foco;
  return `<picture${classe ? ` class="${classe}"` : ''}>${juntar(Object.keys(TIPOS), (f) => `<source type="${TIPOS[f]}" srcset="${srcset(f)}" sizes="${sizes}">`)}`
    + `<img src="/media/${nome}-${m.resumo}-${m.jpg}.jpg" width="${m.w}" height="${m.h}" alt="${esc(alt ?? d.alt)}"`
    + `${prioridade ? ' fetchpriority="high"' : lazy ? ' loading="lazy"' : ''} decoding="async"${pos ? ` style="object-position:${pos}"` : ''}></picture>`;
}
export const fotoAlt = (nome) => MEDIA.fotos[nome]?.alt ?? '';
export const fotoUrl = (nome, w = 960) => { const m = MANIFESTO.fotos[nome]; const l = m.larguras.find((x) => x >= w) ?? m.larguras.at(-1); return `/media/${nome}-${m.resumo}-${l}.webp`; };

// ── Vídeos: sem som, em ciclo, com o primeiro fotograma como imagem de espera. Só se ligam depois do «load» e
// quando aparecem no ecrã (assets/js/site.js); com «reduzir movimento» fica o fotograma parado.
export function video(nome, { classe = '', prioridade = false, alt } = {}) {
  const v = MANIFESTO.videos[nome];
  if (!v) throw new Error(`vídeo desconhecido: ${nome}`);
  return `<video class="${classe}" muted loop playsinline preload="none" width="${v.w}" height="${v.h}"`
    + ` poster="/media/${v.poster}.${prioridade ? 'jpg' : 'webp'}" data-src="/media/${v.mp4}" aria-label="${esc(alt ?? MEDIA.videos[nome].alt)}"></video>`;
}
export const posterUrl = (nome) => `/media/${MANIFESTO.videos[nome].poster}.webp`;

// ── Ícones (traço 1,5, caixa 24) ──
const I = {
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  setaEsq: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  fora: '<path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4"/>',
  telefone: '<path d="M6.6 3.5h2.6l1.4 4-2 1.4a12 12 0 0 0 6.5 6.5l1.4-2 4 1.4v2.6a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"/>',
  email: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  local: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  fechar: '<path d="M6 6l12 12M18 6 6 18"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  livro: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3Z"/><path d="M17 7.5h2V20h-2M8 8.5h6M8 11.5h6"/>',
  globo: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z"/>',
  certo: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  escudo: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.8 7 9 4.1-1.2 7-4.7 7-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  documento: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20Z"/><path d="M14 3.5V8h4M9.5 12.5h5M9.5 15.5h5"/>',
  chama: '<path d="M12 21a6 6 0 0 0 6-6c0-3.4-2.6-5.4-3.5-8.5-.4 1.6-1.4 2.7-2.5 3.2C12.2 7 11 4.6 8.5 3c.3 3.4-2.5 5.7-2.5 10a6 6 0 0 0 6 8Z"/>',
  equipa: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2A4.5 4.5 0 0 1 21 18.5"/>',
  chave: '<path d="M14.5 6.5a4 4 0 0 0-5.6 4.9L4 16.3V20h3.7l.6-.6v-1.9h1.9l1-1v-1.9h1.9l.6-.6a4 4 0 0 0 4.8-5.6l-2.3 2.3-2.4-.6-.6-2.4Z"/>',
  facebook: '<path d="M14 8.5h2.5V5.2H14a3.6 3.6 0 0 0-3.6 3.6v2H8v3.3h2.4V21h3.3v-6.9h2.6l.5-3.3h-3.1V9.3a.8.8 0 0 1 .8-.8Z"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.9" cy="7.1" r=".6" fill="currentColor"/>',
  linkedin: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M8.2 10.5V16M8.2 7.9v.1M11.5 16v-3.3a2 2 0 0 1 4 0V16M11.5 10.5V16"/>',
  play: '<path d="M8 5.5v13l10.5-6.5Z"/>',
};
export const icone = (n, t = 22, classe = 'icone') => `<svg class="${classe}" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${I[n]}</svg>`;

// ── Logótipo: SEMPRE o inteiro, com «Industrial Services» (regra do Renato) ──
export const LOGO = { w: 685.9, h: 101.3 };
export const logo = ({ altura = 40, versao = 'cor', classe = 'logo' } = {}) =>
  `<img class="${classe}" src="/assets/marca/weldstaff-horizontal-${versao}.svg" width="${Math.round(LOGO.w * altura / LOGO.h)}" height="${altura}" alt="WeldStaff Industrial Services">`;

// ── Pedaços de texto ──
export const telefone = (classe = '') => `<a class="${classe}" href="tel:${SITE.contactos.telefoneLink}">${esc(SITE.contactos.telefone)}</a> <span class="chamada">${esc(SITE.contactos.notaChamada)}</span>`;
export const fora = (url, texto, classe = '') => `<a${classe ? ` class="${classe}"` : ''} href="${url}" target="_blank" rel="noopener noreferrer">${texto}</a>`;
export const redes = (classe = 'redes', t = 20) => `<ul class="${classe}">${juntar(SITE.redes, (r) => `<li><a href="${r.url}" target="_blank" rel="noopener noreferrer" aria-label="${r.nome}">${icone(r.nome.toLowerCase(), t)}</a></li>`)}</ul>`;
export const legais = (classe = 'legais') => `<span class="${classe}">${juntar(SITE.legais, (l) => `<a href="${l.url}">${l.nome}</a>`)}<a class="livro" href="${SITE.livro}" target="_blank" rel="noopener noreferrer">${icone('livro', 16)}Livro de Reclamações</a></span>`;
export const quantasVagas = () => SITE.vagas.length;

// ── Cabeça da página ──
export function cabeca({ titulo, descricao, css, preloads = [], prop }) {
  return `<!doctype html>
<html lang="pt-PT" data-proposta="${prop}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="${prop === 'a' || prop === 'd' ? '#1b1b19' : prop === 'b' ? '#ffffff' : '#f1efe9'}">
<link rel="icon" href="/assets/marca/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/assets/fontes/FiraSans-Regular.woff2" as="font" type="font/woff2" crossorigin>
${juntar(preloads, (p) => `<link rel="preload" ${p}>\n`)}<link rel="stylesheet" href="/assets/css/base.css">
<link rel="stylesheet" href="/assets/css/${css}">
<script type="module" src="/assets/js/site.js"></script>
</head>`;
}

// A barra para trocar de proposta (só na pré-visualização: sai de cena quando chega ao rodapé)
export function barraPropostas(prop, caminho) {
  const nomes = { d: 'Faísca', a: 'Arco', b: 'Cordão', c: 'Isométrico' };
  return `<nav class="barra-propostas" aria-label="Propostas">${juntar(Object.entries(nomes), ([k, n]) =>
    `<a href="/${k}${caminho}"${k === prop ? ' aria-current="page"' : ''}><b>${k.toUpperCase()}</b> ${n}</a>`)}</nav>`;
}
