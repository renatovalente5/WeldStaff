// Confere o site a sério em _producao/ antes de publicar (sai com 1 ao primeiro problema):
//  · cada morada do sitemap existe e diz o mesmo que o sitemap: língua, canónico, og:url, og:locale e alternativas;
//  · as legais e a 404 têm noindex e não estão no sitemap;
//  · cada página tem um só <h1>, imagens com alt e <rota>.html igual a <rota>/index.html;
//  · todas as ligações internas levam a uma página que existe;
//  · cada reencaminhamento (marca <meta name="generator" content="redirect-stub">) tem noindex e o refresh, a ligação #go
//    e o canónico apontam para a mesma página, que existe, está no sitemap e não é outro reencaminhamento.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAIDA = join(fileURLToPath(new URL('..', import.meta.url)), '_producao');
const SITE = 'https://weldstaff.pt';
const LOCALES = { 'pt-PT': 'pt_PT', en: 'en_GB', fr: 'fr_FR', es: 'es_ES' };
const erros = [];
const etiquetas = (html, nome) => [...html.matchAll(new RegExp(`<${nome}\\b([^>]*)>`, 'gi'))].map(([, a]) =>
  Object.fromEntries([...a.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k.toLowerCase(), v])));
const ficheiroDe = (caminho) => {
  const c = caminho.replace(/[#?].*$/, '').replace(/\/$/, '') || '/';
  if (c === '/') return join(SAIDA, 'index.html');
  for (const f of [join(SAIDA, c.slice(1), 'index.html'), join(SAIDA, c.slice(1) + '.html'), join(SAIDA, c.slice(1))]) if (existsSync(f) && statSync(f).isFile()) return f;
  return null;
};

// ── O sitemap e as páginas ──
const sitemap = readFileSync(join(SAIDA, 'sitemap.xml'), 'utf8');
const urls = sitemap.split('<url>').slice(1).map((b) => ({ loc: b.match(/<loc>([^<]+)<\/loc>/)[1], alt: etiquetas(b, 'xhtml:link').map(({ hreflang, href }) => `${hreflang} ${href}`).sort() }));
for (const { loc, alt } of urls) {
  const f = ficheiroDe(loc.slice(SITE.length) || '/');
  if (!f) { erros.push(`${loc}: não existe`); continue; }
  const html = readFileSync(f, 'utf8');
  const propria = alt.filter((a) => a.endsWith(` ${loc}`) && !a.startsWith('x-default'));
  const lingua = propria[0]?.split(' ')[0];
  if (propria.length !== 1) erros.push(`${loc}: o sitemap não lhe dá uma língua`);
  if (html.match(/<html\b[^>]*\blang="([^"]+)"/)?.[1] !== lingua) erros.push(`${loc}: <html lang> não é ${lingua}`);
  const links = etiquetas(html, 'link'), metas = etiquetas(html, 'meta');
  const can = links.filter((l) => l.rel === 'canonical').map((l) => l.href);
  if (can.length !== 1 || can[0] !== loc) erros.push(`${loc}: canónico ${can}`);
  if (metas.find((m) => m.property === 'og:url')?.content !== loc) erros.push(`${loc}: og:url`);
  if (metas.find((m) => m.property === 'og:locale')?.content !== LOCALES[lingua]) erros.push(`${loc}: og:locale`);
  if (metas.some((m) => m.name === 'robots')) erros.push(`${loc}: tem robots e está no sitemap`);
  const naPagina = links.filter((l) => l.rel === 'alternate' && l.hreflang).map((l) => `${l.hreflang} ${l.href}`).sort();
  if (naPagina.join('|') !== alt.join('|')) erros.push(`${loc}: as alternativas da página não são as do sitemap`);
  for (const a of alt) if (!urls.some((u) => a.endsWith(` ${u.loc}`))) erros.push(`${loc}: alternativa fora do sitemap (${a})`);
}

// ── Todas as páginas ──
const htmls = [];
(function andar(d) { for (const n of readdirSync(d)) { const f = join(d, n); if (statSync(f).isDirectory()) andar(f); else if (n.endsWith('.html')) htmls.push(f); } })(SAIDA);
const noSitemap = new Set(urls.map((u) => ficheiroDe(u.loc.slice(SITE.length) || '/')));
const STUB = /<meta name="generator" content="redirect-stub">/;
const verificarStub = (r, html) => {
  const metas = etiquetas(html, 'meta'), can = etiquetas(html, 'link').filter((l) => l.rel === 'canonical').map((l) => l.href);
  const refresh = metas.find((m) => m['http-equiv'] === 'refresh')?.content?.match(/^0; url=(.+)$/)?.[1];
  const go = etiquetas(html, 'a').find((a) => a.id === 'go')?.href;
  if (!go || refresh !== go || can.length !== 1 || can[0] !== SITE + go) erros.push(`${r}: o reencaminhamento não aponta para um sítio só (refresh ${refresh}, #go ${go}, canónico ${can})`);
  if (!metas.some((m) => m.name === 'robots' && m.content === 'noindex')) erros.push(`${r}: reencaminhamento sem noindex`);
  if (!html.includes("location.replace(document.getElementById('go').href)")) erros.push(`${r}: reencaminhamento sem o location.replace`);
  const destino = go && ficheiroDe(go);
  if (!destino) erros.push(`${r}: reencaminha para ${go}, que não existe`);
  else if (STUB.test(readFileSync(destino, 'utf8'))) erros.push(`${r}: reencaminha para outro reencaminhamento (${go})`);
  else if (!noSitemap.has(destino)) erros.push(`${r}: reencaminha para ${go}, que não está no sitemap`);
};
let ligacoes = 0, stubs = 0;
for (const f of htmls) {
  const r = relative(SAIDA, f);
  const html = readFileSync(f, 'utf8');
  if (r.endsWith('/index.html') || r === 'index.html') {
    const copia = r === 'index.html' ? null : join(SAIDA, r.replace(/\/index\.html$/, '.html'));
    if (copia && (!existsSync(copia) || readFileSync(copia, 'utf8') !== html)) erros.push(`${r}: falta a cópia ${relative(SAIDA, copia)} ou é diferente`);
  }
  if (STUB.test(html)) { verificarStub(r, html); if (r.endsWith('index.html')) stubs++; }
  else {
    if ((html.match(/<h1\b/g) || []).length !== 1) erros.push(`${r}: ${(html.match(/<h1\b/g) || []).length} <h1>`);
    if (etiquetas(html, 'img').some((i) => !('alt' in i))) erros.push(`${r}: imagem sem alt`);
  }
  const indexavel = !/<meta name="robots" content="noindex">/.test(html);
  if (!indexavel && noSitemap.has(f)) erros.push(`${r}: noindex mas está no sitemap`);
  if (indexavel && (r === 'index.html' || r.endsWith('/index.html')) && !noSitemap.has(f)) erros.push(`${r}: indexável mas fora do sitemap`);
  for (const { href } of etiquetas(html, 'a')) {
    if (!href || !href.startsWith('/') || href.startsWith('//')) continue;
    ligacoes++;
    if (!ficheiroDe(href)) erros.push(`${r}: ligação partida ${href}`);
  }
}
for (const leg of ['privacidade', 'cookies', 'termos', 'en/privacidade', 'fr/termos', 'es/cookies']) {
  const html = readFileSync(join(SAIDA, leg, 'index.html'), 'utf8');
  if (!html.includes('<meta name="robots" content="noindex">')) erros.push(`${leg}: sem noindex`);
}
if (!readFileSync(join(SAIDA, '404.html'), 'utf8').includes('noindex')) erros.push('404.html: sem noindex');
if (!/^Sitemap: https:\/\/weldstaff\.pt\/sitemap\.xml$/m.test(readFileSync(join(SAIDA, 'robots.txt'), 'utf8'))) erros.push('robots.txt sem o sitemap');

if (erros.length) { for (const e of erros) console.log('✗', e); process.exit(1); }
console.log(`verificar: ${urls.length} moradas no sitemap batem certo; ${htmls.length} ficheiros HTML; ${ligacoes} ligações internas, todas a uma página que existe; ${stubs} reencaminhamentos certos`);
