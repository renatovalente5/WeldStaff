// Um Worker falso para provar os formulários em local (node scripts/api-falsa.mjs [porta]): aceita POST /contact (JSON)
// e /apply (multipart) como o weld-staff-api, confere os campos obrigatórios e escreve no registo o que recebeu.
// Não envia nada a ninguém.
import { createServer } from 'node:http';
const porta = Number(process.argv[2] || 8996);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  const partes = []; for await (const p of req) partes.push(p);
  const corpo = Buffer.concat(partes);
  const responder = (codigo, json) => { res.writeHead(codigo, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
  try {
    if (req.method === 'POST' && req.url.endsWith('/contact')) {
      const b = JSON.parse(corpo.toString('utf8'));
      if (!b.name || !b.email || !b.message || !b.turnstileToken) return responder(400, { ok: false, error: 'Campos obrigatórios em falta' });
      console.log('CONTACT', JSON.stringify({ ...b, turnstileToken: b.turnstileToken.slice(0, 12) + '…' }));
      return responder(200, { ok: true });
    }
    if (req.method === 'POST' && req.url.endsWith('/apply')) {
      const form = await new Response(corpo, { headers: { 'Content-Type': req.headers['content-type'] || '' } }).formData();
      const campos = {}; const ficheiros = [];
      for (const [k, v] of form.entries()) { if (typeof v === 'string') campos[k] = k === 'turnstileToken' ? v.slice(0, 12) + '…' : v; else ficheiros.push(`${v.name} (${v.size} B)`); }
      if (!campos.name || !campos.email || !campos.turnstileToken) return responder(400, { ok: false, error: 'Campos obrigatórios em falta' });
      console.log('APPLY', JSON.stringify(campos), ficheiros.join(', ') || 'sem ficheiros');
      return responder(200, { ok: true });
    }
    responder(404, { ok: false });
  } catch (e) { console.log('ERRO', String(e)); responder(500, { ok: false }); }
}).listen(porta, '127.0.0.1', () => console.log(`API falsa em http://127.0.0.1:${porta}`));
