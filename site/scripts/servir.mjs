// Servidor local: node scripts/servir.mjs [porta] [pasta]   (pasta: _producao por omissão)
// Responde a pedidos com «Range» (o Safari não toca vídeos sem isso) e faz como o GitHub Pages: /rota serve rota.html
// e uma morada que não existe recebe o 404.html com o código 404.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const porta = Number(process.argv[2] || 8994);
const raiz = join(fileURLToPath(new URL('..', import.meta.url)), process.argv[3] || '_producao');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

createServer(async (req, res) => {
  try {
    const caminho = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let f = join(raiz, caminho);
    let s = await stat(f).catch(() => null);
    if (s?.isDirectory()) { f = join(f, 'index.html'); s = await stat(f).catch(() => null); }
    if (!s && !extname(f)) { f = f.replace(/\/$/, '') + '.html'; s = await stat(f).catch(() => null); }
    if (!s) { res.writeHead(404, { 'Content-Type': TIPOS['.html'] }); res.end(await readFile(join(raiz, '404.html')).catch(() => '<!doctype html><title>404</title><p>Não existe.</p>')); return; }
    const tipo = TIPOS[extname(f)] || 'application/octet-stream';
    const intervalo = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (intervalo) {
      const ini = intervalo[1] ? Number(intervalo[1]) : 0;
      const fim = intervalo[2] ? Math.min(Number(intervalo[2]), s.size - 1) : s.size - 1;
      res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': `bytes ${ini}-${fim}/${s.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': fim - ini + 1, 'Cache-Control': 'no-cache' });
      createReadStream(f, { start: ini, end: fim }).pipe(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': s.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
    res.end(await readFile(f));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(porta, '127.0.0.1', () => console.log(`http://127.0.0.1:${porta}/`));
