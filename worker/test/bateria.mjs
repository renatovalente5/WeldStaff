// Bateria do Worker dos formulários: corre o Worker VERDADEIRO (wrangler unstable_dev)
// com uma ligação EMAIL falsa (worker-de-ensaio.ts), que grava cada email. Nenhum email sai.
//
//   cd worker && npm test
//
// Precisa de rede só para o Turnstile: usa a chave de teste da Cloudflare que passa
// sempre (1x0000000000000000000000000000000AA).

import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { unstable_dev } from 'wrangler';
import { readFileSync } from 'node:fs';

// ── O correio falso (e uma armadilha para qualquer pedido à Hostinger ou ao Resend) ──
const estado = { recusa: false };
let registo = [];

const falso = createServer((req, res) => {
    const partes = [];
    req.on('data', (p) => partes.push(p));
    req.on('end', () => {
        const bruto = Buffer.concat(partes).toString('utf8');
        let corpo = null;
        try { corpo = bruto ? JSON.parse(bruto) : null; } catch { corpo = bruto; }
        registo.push({ metodo: req.method, caminho: req.url, corpo });
        if (req.url === '/correio' && !estado.recusa) { res.writeHead(200); return res.end('{}'); }
        res.writeHead(500); res.end('falha simulada para geral@weldstaff.pt');
    });
});
await new Promise((r) => falso.listen({ port: 0, host: '127.0.0.1' }, r));
const BASE_FALSA = `http://127.0.0.1:${falso.address().port}`;

// ── Afirmações ───────────────────────────────────────────────────────────────
let falhas = 0, certas = 0;
function certo(condicao, descricao, detalhe) {
    if (condicao) { certas++; console.log(`  ✓ ${descricao}`); }
    else { falhas++; console.log(`  ✗ ${descricao}${detalhe !== undefined ? `\n      ${JSON.stringify(detalhe).slice(0, 400)}` : ''}`); }
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
const sends = () => registo.filter((r) => r.caminho === '/correio');

// ── Workers ──────────────────────────────────────────────────────────────────
const SEGREDOS = {
    TURNSTILE_SECRET: '1x0000000000000000000000000000000AA',
    CORREIO_FALSO: BASE_FALSA,
};
async function arrancar(extra = {}) {
    return unstable_dev('test/worker-de-ensaio.ts', {
        config: 'wrangler.jsonc',
        vars: { ...SEGREDOS, ...extra },
        local: true,
        logLevel: 'error',
        experimental: { disableExperimentalWarning: true },
    });
}
const ORIGEM = { Origin: 'https://weldstaff.pt' };

function contacto(worker, sobrepor = {}) {
    return worker.fetch('http://x/contact', {
        method: 'POST',
        headers: { ...ORIGEM, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            name: 'João Silva', email: 'joao.silva@exemplo.pt', phone: '912345678',
            subject: 'Orçamento para soldadura', message: 'Linha 1\nLinha 2 <b>não é HTML</b>',
            turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', website: '', ...sobrepor,
        }),
    });
}
function candidatura(worker, ficheiros, sobrepor = {}) {
    const fd = new FormData();
    const campos = { name: 'Maria Costa', email: 'maria@exemplo.pt', phone: '934000000',
        message: 'Tenho 10 anos de TIG.', website: '', jobTitle: 'Soldador TIG',
        turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX', ...sobrepor };
    for (const [k, v] of Object.entries(campos)) fd.append(k, v);
    for (const f of ficheiros) fd.append('file', new Blob([f.bytes], { type: f.tipo }), f.nome);
    return worker.fetch('http://x/apply', { method: 'POST', headers: ORIGEM, body: fd });
}

async function candidaturaPorBlocos(worker, bytesFicheiro, extra = {}) {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ name: 'Rui', email: 'rui@exemplo.pt', phone: '1', message: '', website: '',
        jobTitle: 'Tubista', turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX' })) fd.append(k, v);
    for (const b of Array.isArray(bytesFicheiro) ? bytesFicheiro : [bytesFicheiro]) {
        fd.append('file', new Blob([b], { type: 'application/pdf' }), 'cv.pdf');
    }
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    const serializado = new Response(fd);
    const corpo = new Uint8Array(await serializado.arrayBuffer());
    const stream = new ReadableStream({ start(c) { for (let i = 0; i < corpo.length; i += 65536) c.enqueue(corpo.slice(i, i + 65536)); c.close(); } });
    return worker.fetch('http://x/apply', { method: 'POST', duplex: 'half', body: stream,
        headers: { ...ORIGEM, 'Content-Type': serializado.headers.get('Content-Type') } });
}

const falhouTudo = [];
try {
    // ═══ 0. A interface e o Worker aceitam os mesmos tipos ═════════════════════
    console.log('\n0. A lista de tipos é a mesma nos três sítios');
    const raiz = new URL('../../', import.meta.url);
    const doWorker = Object.keys(Function(`return ${readFileSync(new URL('worker/src/index.ts', raiz), 'utf8')
        .match(/const TIPOS_ANEXO[^=]*=\s*(\{[\s\S]*?\n\});/)[1]}`)()).sort();
    const daInterface = Function(`return ${readFileSync(new URL('site/assets/js/formularios.js', raiz), 'utf8')
        .match(/const TIPOS = new Set\((\[[^\]]*\])\)/)[1]}`)().slice().sort();
    const doAccept = readFileSync(new URL('site/src/producao.mjs', raiz), 'utf8')
        .match(/accept="([^"]+)"/)[1].split(',').map((x) => x.trim().replace(/^\./, '')).sort();
    certo(doWorker.length >= 5 && JSON.stringify(doWorker) === JSON.stringify(daInterface),
        `Worker (TIPOS_ANEXO) = formulário do site (TIPOS): ${doWorker.length} extensões`, { doWorker, daInterface });
    certo(JSON.stringify(doWorker) === JSON.stringify(doAccept), 'Worker = `accept` do seletor de ficheiros', { doWorker, doAccept });

    // ═══ 1. O caminho normal ═══════════════════════════════════════════════
    console.log('\n1. Contacto');
    let w = await arrancar();
    let r = await contacto(w);
    let j = await r.json();
    certo(r.status === 200 && j.ok === true, 'responde 200 {ok:true}', { status: r.status, j });
    certo(sends().length === 1 && registo.length === 1, 'manda exatamente um email e não fala com mais ninguém', registo.map((x) => x.caminho));
    let s = sends()[0];
    certo(s?.corpo?.to === 'geral@weldstaff.pt', 'destinatário é geral@weldstaff.pt', s?.corpo?.to);
    certo(JSON.stringify(s?.corpo?.from) === '{"email":"geral@weldstaff.pt","name":"Formulário WeldStaff"}',
        'vem de geral@ e chama-se «Formulário WeldStaff» (não o nome do visitante)', s?.corpo?.from);
    certo(s?.corpo?.subject === '[WeldStaff] Orçamento para soldadura', 'assunto igual ao de antes (os filtros e a Secretária dependem dele)', s?.corpo?.subject);
    certo(!('replyTo' in (s?.corpo ?? {})) && !('attachments' in (s?.corpo ?? {})),
        'sem «Responder para» (de fora, com o domínio da própria caixa no remetente, ia para o Spam) nem anexos vazios', Object.keys(s?.corpo ?? {}));
    const assuntoContacto = '[WeldStaff] Orçamento para soldadura';
    const mailtoEsperado = `mailto:joao.silva@exemplo.pt?subject=${encodeURIComponent('Re: ' + assuntoContacto)}`;
    certo(s?.corpo?.html.includes(`href="${mailtoEsperado}"`), 'HTML tem o botão «Responder» com o mailto certo', mailtoEsperado);
    certo(s?.corpo?.html.includes('Responder a João Silva</a>'), 'o botão diz «Responder a João Silva»');
    certo(s?.corpo?.html.includes('responde para a própria caixa'), 'HTML avisa que o «Responder» do programa vai para a própria caixa');
    certo(s?.corpo?.text.includes('Responder a João Silva: joao.silva@exemplo.pt') && s?.corpo?.text.includes('responde para a própria caixa'),
        'o texto simples diz o mesmo: endereço e aviso', s?.corpo?.text);
    certo(s?.corpo?.html.includes('&lt;b&gt;não é HTML&lt;/b&gt;') && !s?.corpo?.html.includes('<b>não é HTML</b>'),
        'a mensagem do visitante é escapada no HTML');
    for (const valor of ['912345678', 'Orçamento para soldadura', 'Linha 1\nLinha 2 <b>não é HTML</b>']) {
        certo(s?.corpo?.text.includes(valor), `texto simples inclui «${valor.slice(0, 20)}…»`);
    }

    console.log('\n3. Candidatura com 3 anexos no limite');
    const ficheiros = [
        { nome: 'Currículo João – versão final.pdf', noAnexo: 'Curriculo Joao - versao final.pdf', tipo: 'application/pdf', bytes: randomBytes(5 * 1024 * 1024 - 1) },
        { nome: 'certificado.png', tipo: 'image/png', bytes: randomBytes(5 * 1024 * 1024 - 1) },
        { nome: 'carta.docx', tipo: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes: randomBytes(5 * 1024 * 1024 - 1) },
    ];
    registo = [];
    r = await candidatura(w, ficheiros);
    j = await r.json();
    certo(r.status === 200 && j.ok === true, 'responde 200 {ok:true}', { status: r.status, j });
    s = sends()[0];
    certo(s?.corpo?.subject === '[Candidatura] Soldador TIG - Maria Costa', 'assunto igual ao de antes', s?.corpo?.subject);
    certo(Array.isArray(s?.corpo?.attachments) && s.corpo.attachments.length === 3, 'leva os 3 anexos', s?.corpo?.attachments?.length);
    ficheiros.forEach((f, i) => {
        const a = s?.corpo?.attachments?.[i];
        certo(a?.filename === (f.noAnexo ?? f.nome) && a?.type === f.tipo && a?.disposition === 'attachment', `anexo ${i + 1}: nome e tipo «${f.noAnexo ?? f.nome}»`, a && { filename: a.filename, type: a.type, disposition: a.disposition });
        certo(a?.emBytes === true, `anexo ${i + 1}: vai em bytes (em texto base64, a Cloudflare entrega-o estragado)`, a?.emBytes);
        certo(a && sha(Buffer.from(a.content, 'base64')) === sha(f.bytes), `anexo ${i + 1}: chegam exatamente os mesmos bytes (${f.bytes.length} B)`);
    });
    certo(s?.corpo?.text.includes('Anexos: Currículo João – versão final.pdf (5.0 MB), certificado.png (5.0 MB), carta.docx (5.0 MB)'),
        'o corpo lista os anexos com o nome verdadeiro, acentos incluídos', s?.corpo?.text.split('\n').find((l) => l.startsWith('Anexos')));

    // O pior caso: 3 anexos no limite. Em base64, com uma mudança de linha a cada 76 caracteres.
    const naMensagem = ficheiros.reduce((n, f) => n + Math.ceil(f.bytes.length / 3) * 4 * (78 / 76), 0);
    certo(naMensagem > 20_000_000 && naMensagem < 24 * 1024 * 1024, `a mensagem fica com ${(naMensagem / 1024 / 1024).toFixed(1)} MiB, abaixo dos 25 MiB da Cloudflare`, naMensagem);

    console.log('\n3b. Tipos e nomes de anexo');
    registo = [];
    r = await candidatura(w, [{ nome: 'cv.pdf', tipo: 'text/html', bytes: Buffer.from('%PDF-1.4') }]);
    s = sends()[0];
    certo(r.status === 200 && s?.corpo?.attachments?.[0]?.type === 'application/pdf',
        'o tipo MIME sai da extensão, não do que o browser diz (text/html → application/pdf)', s?.corpo?.attachments?.[0]?.type);
    for (const nome of ['fatura.exe', 'cv.html', 'curriculo', 'fotos.zip', 'cv.pdf.js', 'virus.constructor', 'x.__proto__', 'x.tostring']) {
        registo = [];
        r = await candidatura(w, [{ nome, tipo: 'application/pdf', bytes: Buffer.from('x') }]);
        const j2 = await r.json();
        certo(r.status === 415 && j2.error === 'Tipo de ficheiro não aceite' && sends().length === 0, `«${nome}» → 415 e não é enviado`, { status: r.status, j2 });
    }
    for (const nome of ['CV.JPEG', 'foto.heic', 'carta.odt', 'cv.pages']) {
        registo = [];
        r = await candidatura(w, [{ nome, tipo: '', bytes: Buffer.from('x') }]);
        certo(r.status === 200, `«${nome}» é aceite (formatos que se arrastam de um telemóvel ou de um Mac)`, r.status);
    }
    registo = [];
    r = await candidatura(w, [{ nome: 'CV\u202Efdp.xxx.doc', tipo: 'application/msword', bytes: Buffer.from('x') }],
        { name: 'Ana\u202Eamarg' });
    s = sends()[0];
    certo(r.status === 200 && s?.corpo?.attachments?.[0]?.filename === 'CVfdp.xxx.doc',
        'o U+202E sai do nome do ficheiro: «CV‮fdp.xxx.doc» não se mostra como «…pdf»', s?.corpo?.attachments?.[0]?.filename);
    certo(!/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/.test(s?.corpo?.subject ?? '\u202E'), 'nem fica no assunto', s?.corpo?.subject);
    // Com acentos, a Cloudflare escreve o nome em RFC 2231 e a API do Hostinger devolve-o vazio: a Secretária ficava sem o nome do CV.
    for (const [nome, noAnexo] of [['Certidão nº 2 «final».pdf', 'Certidao no 2 final.pdf'], ['Резюме.pdf', 'anexo-1.pdf'], ['ＣＶ＂x／y.pdf', 'CV_x_y.pdf']]) {
        registo = [];
        r = await candidatura(w, [{ nome, tipo: 'application/pdf', bytes: Buffer.from('x') }]);
        s = sends()[0];
        certo(r.status === 200 && s?.corpo?.attachments?.[0]?.filename === noAnexo && s.corpo.text.includes(`Anexos: ${nome} (`),
            `«${nome}» segue como «${noAnexo}», e o corpo diz o nome verdadeiro`, { status: r.status, nome: s?.corpo?.attachments?.[0]?.filename, corpo: s?.corpo?.text?.split('\n').find((l) => l.startsWith('Anexos')) });
    }
    registo = [];
    const nomeLongo = 'Á'.repeat(200) + '📄.pdf';
    r = await candidatura(w, [{ nome: nomeLongo, tipo: 'application/pdf', bytes: Buffer.from('x') }]);
    const nomeEnviado = sends()[0]?.corpo?.attachments?.[0]?.filename ?? '';
    certo(r.status === 200 && nomeEnviado.endsWith('.pdf') && Array.from(nomeEnviado).length <= 124 && !/[\uD800-\uDFFF]/.test(nomeEnviado.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')),
        'um nome enorme é cortado sem perder a extensão nem partir um carácter', nomeEnviado.slice(-20));

    console.log('\n4. Limites dos anexos (os mesmos da interface)');
    registo = [];
    r = await candidatura(w, [1, 2, 3, 4].map((n) => ({ nome: `f${n}.pdf`, tipo: 'application/pdf', bytes: randomBytes(100) })));
    certo(r.status === 413, '4 ficheiros → 413', r.status);
    r = await candidatura(w, [{ nome: 'grande.pdf', tipo: 'application/pdf', bytes: randomBytes(5 * 1024 * 1024) }]);
    certo(r.status === 413, 'um ficheiro de exatamente 5 MiB → 413 (a interface exige menos de 5 MiB)', r.status);
    certo(sends().length === 0, 'nenhum destes foi enviado', sends().length);

    // Os dois que respondem antes de ler o corpo inteiro correm cada um num Worker só
    // seu. O proxy local do wrangler (não o Worker) responde 503 «Your worker restarted
    // mid-request» ao pedido SEGUINTE a uma resposta dada com o corpo por ler — em
    // produção cada pedido é independente, e só pedidos forjados passam dos 15 MiB.
    for (const [descricao, enviarGrande] of [
        ['um pedido de 16 MiB com Content-Length → 413 antes de ler', (wx) => candidatura(wx, [{ nome: 'enorme.pdf', tipo: 'application/pdf', bytes: randomBytes(16 * 1024 * 1024) }])],
        ['um envio por blocos (sem Content-Length) de 16 MiB → 413, lido só até ao limite', (wx) => candidaturaPorBlocos(wx, randomBytes(16 * 1024 * 1024))],
        // Três ficheiros válidos e um campo de enchimento: nenhum ficheiro passa os 5 MiB,
        // por isso só a leitura limitada o apanha — ler tudo e verificar depois deixava passar.
        ['por blocos, 3 ficheiros válidos + 1 MiB de enchimento → 413 (só a leitura limitada o vê)',
            (wx) => candidaturaPorBlocos(wx, [0, 1, 2].map(() => randomBytes(5 * 1024 * 1024 - 1)), { enchimento: 'e'.repeat(1024 * 1024) })],
    ]) {
        registo = [];
        const wx = await arrancar();
        const rx = await enviarGrande(wx);
        certo(rx.status === 413 && sends().length === 0, descricao, rx.status);
        await wx.stop();
    }
    registo = [];
    r = await candidaturaPorBlocos(w, Buffer.from('%PDF-1.4 pequeno'));
    certo(r.status === 200 && sends().length === 1, 'um envio por blocos pequeno passa (a leitura limitada não parte o caso normal)', r.status);

    registo = [];
    {
        const wx = await arrancar();
        const rx = await contacto(wx, { message: 'x'.repeat(200 * 1024) });
        certo(rx.status === 413 && sends().length === 0, 'contacto com 200 KiB → 413 (lido só até 128 KiB)', rx.status);
        await wx.stop();
    }

    console.log('\n4b. Campos de texto');
    registo = [];
    r = await contacto(w, { message: 'x'.repeat(20_001) });
    certo(r.status === 400 && (await r.json()).error === 'Campos demasiado longos', 'mensagem com 20 001 caracteres → 400');
    r = await contacto(w, { name: 'N'.repeat(301) });
    certo(r.status === 400, 'nome com 301 caracteres → 400', r.status);
    r = await contacto(w, { message: 'm'.repeat(1000) });
    certo(r.status === 200, 'os 1000 caracteres que a interface deixa escrever passam', r.status);

    console.log('\n5. Entradas maliciosas');
    registo = [];
    r = await contacto(w, { email: 'a?cc=x%40evil.pt@exemplo.pt', subject: 'Olá\r\nBcc: vitima@exemplo.pt' });
    certo(r.status === 200, 'aceita (o endereço passa a validação que já existia)', r.status);
    s = sends()[0];
    const href = s?.corpo?.html.match(/href="([^"]+)"/)?.[1] ?? '';
    certo(href.startsWith('mailto:a%3Fcc%3Dx%2540evil.pt@exemplo.pt?subject='), 'o «?cc=» do endereço fica codificado no mailto, não vira destinatário', href);
    certo(!/[\r\n]/.test(s?.corpo?.subject ?? '\n'), 'o assunto fica numa linha só', s?.corpo?.subject);

    console.log('\n6. Validações que já existiam continuam iguais');
    registo = [];
    r = await contacto(w, { website: 'http://spam' });
    certo(r.status === 400 && (await r.json()).error === 'Bot detected', 'honeypot → 400 «Bot detected»');
    r = await contacto(w, { message: '' });
    certo(r.status === 400 && (await r.json()).error === 'Campos obrigatórios em falta', 'sem mensagem → 400 «Campos obrigatórios em falta»');
    r = await contacto(w, { email: 'isto-nao-e-email' });
    certo(r.status === 400 && (await r.json()).error === 'Email inválido', 'email inválido → 400 «Email inválido»');
    certo(sends().length === 0, 'nenhum destes foi enviado', sends().length);

    console.log('\n7. A Cloudflare recusa o envio');
    registo = []; estado.recusa = true;
    r = await contacto(w);
    j = await r.json();
    certo(r.status === 502 && j.error === 'Falha ao enviar email', 'a pessoa vê o erro: 502 «Falha ao enviar email»', { status: r.status, j });
    certo(!JSON.stringify(j).includes('simulada') && !('details' in j), 'o motivo fica nos registos e NÃO chega ao browser', j);
    certo(registo.length === 1, 'não tenta por outro lado: um «aceite» que não chega é pior do que um erro', registo.map((x) => x.caminho));
    estado.recusa = false;
    r = await contacto(w);
    certo(r.status === 200, 'e à segunda tentativa, já sem a falha, passa', r.status);
    await w.stop();

    console.log('\n7b. Sem a ligação EMAIL');
    registo = [];
    w = await arrancar({ SEM_EMAIL: '1' });
    r = await contacto(w);
    certo(r.status === 502 && registo.length === 0, '502 e nenhum envio, nunca um falso «enviado»', { status: r.status, pedidos: registo.length });
    await w.stop();

    console.log('\n7c. Turnstile a sério: com a chave que falha sempre');
    registo = [];
    w = await arrancar({ TURNSTILE_SECRET: '2x0000000000000000000000000000000AA' });
    r = await contacto(w);
    j = await r.json();
    certo(r.status === 403 && j.error === 'Falha na validação anti-bot' && registo.length === 0, 'contacto → 403 e nada é enviado', { status: r.status, j });
    r = await candidatura(w, [{ nome: 'cv.pdf', tipo: 'application/pdf', bytes: Buffer.from('x') }]);
    certo(r.status === 403 && registo.length === 0, 'candidatura → 403 e nada é enviado', r.status);
    await w.stop();

    // ═══ 8. A Hostinger e o Resend saíram: nem com as variáveis antigas lá postas ═══
    // O segredo da Hostinger continua no Worker até alguém o apagar: o Worker tem de o ignorar.
    console.log('\n8. Variáveis antigas ainda definidas não mudam nada');
    registo = [];
    w = await arrancar({ HOSTINGER_API_TOKEN: 'token-antigo', HOSTINGER_API_BASE: BASE_FALSA, HOSTINGER_SENDER: 'geral@weldstaff.pt', CONTACT_TO_EMAIL: 'outra@exemplo.pt',
        RESEND_API_KEY: 're_antiga', RESEND_API_BASE: BASE_FALSA, CONTACT_FROM_EMAIL: 'no-reply@weldstaff.pt' });
    r = await contacto(w);
    certo(r.status === 200 && sends().length === 1 && registo.length === 1, 'envia só pela ligação EMAIL', registo.map((x) => x.caminho));
    certo(sends()[0]?.corpo?.to === 'geral@weldstaff.pt', 'e para o endereço da configuração, não para o do segredo antigo', sends()[0]?.corpo?.to);
    await w.stop();
} catch (erro) {
    falhas++; falhouTudo.push(erro);
    console.error('\nA bateria rebentou:', erro);
} finally {
    falso.close();
}

console.log(`\n${certas} certas, ${falhas} falhadas`);
process.exit(falhas ? 1 : 0);
