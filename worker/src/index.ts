export interface Env {
    TURNSTILE_SECRET: string;
    ALLOWED_ORIGIN: string;

    // Email Sending da Cloudflare: a ligação `send_email` do wrangler.jsonc, que só deixa escrever para o escritório.
    EMAIL: Correio;
    // O endereço que aparece como remetente. O domínio tem de estar ligado no Email Sending.
    EMAIL_SENDER: string;
    // A caixa do escritório. Tem de estar na lista da ligação EMAIL, senão a Cloudflare recusa.
    EMAIL_RECIPIENT: string;
}

// Só o que se usa da ligação: os tipos instalados ainda conhecem apenas a forma antiga.
interface Correio {
    send(mensagem: {
        from: { email: string; name: string };
        to: string;
        subject: string;
        html: string;
        text: string;
        attachments?: { filename: string; type: string; disposition: "attachment"; content: Uint8Array }[];
    }): Promise<{ messageId: string }>;
}

// Os mesmos limites da interface (job-application-modal.ts): até 3 ficheiros, cada um
// com menos de 5 MiB. A interface já os impõe; o Worker repete-os porque o pedido
// pode não vir dela. Em base64 os 15 MiB passam a ~20,5 MiB, dentro dos 25 MiB por
// mensagem da Cloudflare e dos 35 MB que a caixa do Hostinger recebe.
const MAX_FICHEIROS = 3;
const MAX_BYTES_FICHEIRO = 5 * 1024 * 1024;
const MAX_BYTES_PEDIDO = MAX_FICHEIROS * MAX_BYTES_FICHEIRO + 256 * 1024;

// Texto: muito acima do que os formulários deixam escrever (a mensagem do contacto
// tem 1000 caracteres), só para que um pedido forjado não rebente a memória depois do
// escapeHtml, que pode multiplicar o tamanho por seis.
const MAX_CARACTERES_MENSAGEM = 20_000;
const MAX_CARACTERES_CAMPO = 300;

// Tipos de anexo aceites, pela extensão. A MESMA lista está em site/assets/js/formularios.js
// (TIPOS) e no `accept` de site/src/producao.mjs — a bateria falha se divergirem. Quem envia
// o email não garante que recusa executáveis, e o email chega à caixa da empresa COM a
// própria geral@ como remetente — um .exe ou um .html daqui seria phishing perfeito.
// A lista é larga de propósito: o `accept` da interface só vale para o seletor, e
// quem arrasta um ficheiro pode trazer um .jpeg, um .heic do iPhone ou um .odt.
// O tipo MIME sai daqui e não do browser, que o deixa escolher a quem envia.
const TIPOS_ANEXO: Record<string, string> = {
    pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    odt: "application/vnd.oasis.opendocument.text",
    rtf: "application/rtf",
    txt: "text/plain",
    pages: "application/vnd.apple.pages",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    heic: "image/heic",
    heif: "image/heif",
    webp: "image/webp",
};

// O contacto é JSON pequeno: 20 000 caracteres de mensagem, mesmo todos de 4 bytes, cabem.
const MAX_BYTES_CONTACTO = 128 * 1024;

// O nome que aparece como remetente. NÃO pode ser o nome do visitante: o email vai sem
// Reply-To (ver enviar()), por isso o «Responder» do programa de email vai para a
// própria caixa — e com o nome do candidato à frente parecia ir para ele.
const NOME_REMETENTE = 'Formulário WeldStaff';

// `nome` é o verdadeiro e vai no corpo do email; `filename` é o do anexo (ver nomeSimples()).
type Anexo = { nome: string; filename: string; contentType: string; bytes: ArrayBuffer };

type Mensagem = {
    subject: string;
    html: string;
    text: string;
    anexos: Anexo[];
};

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json",
            ...headers,
        },
    });
}

function corsHeaders(origin: string) {
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
    };
}

function isValidEmail(email: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(input: string) {
    return input
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

/**
 * Para o que vai parar a um cabeçalho (assunto, nome de ficheiro): uma linha só, e sem
 * caracteres de controlo nem de formatação. Os de formatação incluem o U+202E, que inverte
 * o texto à vista: «CV\u202Efdp.xxx.doc» aparecia no email como «CVcod.xxx.pdf» — um Word
 * a fazer-se passar por PDF, enviado pela própria geral@.
 */
function umaLinha(input: string) {
    return input.replace(/[\r\n]+/g, " ").replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
}

/**
 * Nome de ficheiro seguro para um cabeçalho, cortado sem perder a extensão e sem
 * partir um carácter a meio (o slice() de JS corta pares substitutos).
 */
function nomeDeAnexo(original: string, extensao: string) {
    const limpo = umaLinha(original).replace(/["\\/]/g, "_");
    const base = Array.from(limpo.slice(0, limpo.length - extensao.length - 1));
    return (base.slice(0, 120).join("") || "anexo") + "." + extensao;
}

/**
 * O nome que o anexo leva no email, só com letras simples. Os nomes com acentos, a Cloudflare
 * escreve-os numa forma (RFC 2231, `filename*0*=`) que a API do Hostinger devolve vazia, e a
 * Secretária ficava sem o nome do CV. O verdadeiro vai no corpo, em «Anexos».
 */
function nomeSimples(nome: string, extensao: string, numero: number) {
    const base = nome.slice(0, nome.length - extensao.length - 1).normalize("NFKD")
        .replace(/[\u2010-\u2015]/g, "-").replace(/[^\x20-\x7e]/g, "")
        .replace(/["\\/]/g, "_").replace(/ +/g, " ").trim().slice(0, 120);
    return (/[a-z0-9]/i.test(base) ? base : `anexo-${numero}`) + "." + extensao;
}

function extensaoDe(nome: string) {
    const ponto = nome.lastIndexOf(".");
    return ponto > 0 ? nome.slice(ponto + 1).toLowerCase() : "";
}

/**
 * Lê o corpo até `max` bytes e desiste logo que passe. O Content-Length não chega:
 * um envio por blocos (chunked) não o traz, e sem isto o formData() lia tudo para
 * memória antes de qualquer verificação.
 */
async function lerCorpoLimitado(request: Request, max: number): Promise<ArrayBuffer | null> {
    if (!request.body) return new ArrayBuffer(0);
    const leitor = request.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        total += value.byteLength;
        if (total > max) {
            // Parar de ler e responder. Não cancelar o stream: cancelá-lo aborta o pedido
            // inteiro e o browser recebia um 503 em vez do 413.
            leitor.releaseLock();
            return null;
        }
        partes.push(value);
    }
    const tudo = new Uint8Array(total);
    let pos = 0;
    for (const p of partes) { tudo.set(p, pos); pos += p.byteLength; }
    return tudo.buffer;
}

/**
 * mailto: com o endereço do visitante e o assunto já preenchido. As duas metades do
 * endereço são codificadas à parte: um «?» ou um «&» na parte local (o isValidEmail
 * deixa passar) acrescentaria destinatários ao email que o escritório vai escrever.
 */
function ligacaoResponder(email: string, assunto: string) {
    const arroba = email.lastIndexOf("@");
    const endereco =
        encodeURIComponent(email.slice(0, arroba)) + "@" + encodeURIComponent(email.slice(arroba + 1));
    return `mailto:${endereco}?subject=${encodeURIComponent("Re: " + assunto)}`;
}

/**
 * O HTML e o texto simples saem dos mesmos dados, para dizerem sempre o mesmo. O email vai
 * sem Reply-To: o aviso diz que o «Responder» do programa vai para a própria caixa, e o
 * botão à cabeça leva ao visitante.
 */
function montarCorpo(opcoes: {
    titulo: string;
    campos: [string, string][];
    mensagem: string;
    ip: string;
    visitante: { nome: string; email: string };
    assunto: string;
}) {
    const { titulo, campos, mensagem, ip, visitante, assunto } = opcoes;
    const mailto = ligacaoResponder(visitante.email, assunto);
    const aviso = `Este email foi enviado pelo formulário do site. O «Responder» do programa de email responde para a própria caixa, não para ${visitante.nome}: use o botão acima ou escreva para ${visitante.email}.`;

    const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a">
    <p style="margin:0 0 12px"><a href="${escapeHtml(mailto)}" style="display:inline-block;background:#0b5cad;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:bold">Responder a ${escapeHtml(visitante.nome)}</a></p>
    <p style="margin:0 0 16px;font-size:12px;color:#8a1c1c">${escapeHtml(aviso)}</p>
    <h2>${escapeHtml(titulo)}</h2>
    ${campos.map(([rotulo, valor]) => `<p><b>${escapeHtml(rotulo)}:</b> ${escapeHtml(valor)}</p>`).join("\n    ")}
    <hr />
    <p style="white-space:pre-wrap">${escapeHtml(mensagem || "-")}</p>
    <hr />
    <p style="font-size:12px;color:#666">IP: ${escapeHtml(ip)}</p>
    </div>
  `;

    const text = [
        titulo,
        "",
        `Responder a ${visitante.nome}: ${visitante.email}`,
        aviso,
        "",
        ...campos.map(([rotulo, valor]) => `${rotulo}: ${valor}`),
        "",
        mensagem || "-",
        "",
        `IP: ${ip}`,
    ].join("\n");

    return { html, text };
}

async function verifyTurnstile(token: string, secret: string, ip?: string): Promise<boolean> {
    const verifyResp = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            secret: secret,
            response: token,
            ...(ip ? { remoteip: ip } : {}),
        }),
    });

    const verifyData = await verifyResp.json<any>().catch(() => null);
    return !!verifyData?.success;
}

async function handleContact(request: Request, env: Env, allowedOrigin: string): Promise<Response> {
    const corpoBruto = await lerCorpoLimitado(request, MAX_BYTES_CONTACTO);
    if (corpoBruto === null) {
        return json({ ok: false, error: "Pedido demasiado grande" }, 413, corsHeaders(allowedOrigin));
    }

    let body: any;
    try {
        body = JSON.parse(new TextDecoder().decode(corpoBruto));
    } catch {
        return json({ ok: false, error: "JSON inválido" }, 400, corsHeaders(allowedOrigin));
    }

    const name = String(body?.name ?? "").trim();
    const email = String(body?.email ?? "").trim();
    const phone = String(body?.phone ?? "").trim();
    const subject = String(body?.subject ?? "Pedido de contacto").trim();
    const message = String(body?.message ?? "").trim();
    const turnstileToken = String(body?.turnstileToken ?? "").trim();
    const website = String(body?.website ?? "").trim(); // Honeypot

    if (website) return json({ ok: false, error: "Bot detected" }, 400, corsHeaders(allowedOrigin));

    if (!name || !email || !message || !turnstileToken) {
        return json({ ok: false, error: "Campos obrigatórios em falta" }, 400, corsHeaders(allowedOrigin));
    }

    if (!isValidEmail(email)) return json({ ok: false, error: "Email inválido" }, 400, corsHeaders(allowedOrigin));

    if (message.length > MAX_CARACTERES_MENSAGEM
        || [name, email, phone, subject].some((c) => c.length > MAX_CARACTERES_CAMPO)) {
        return json({ ok: false, error: "Campos demasiado longos" }, 400, corsHeaders(allowedOrigin));
    }

    const ip = request.headers.get("CF-Connecting-IP") || undefined;
    if (!(await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET, ip))) {
        return json({ ok: false, error: "Falha na validação anti-bot" }, 403, corsHeaders(allowedOrigin));
    }

    // O assunto fica exatamente como era: os filtros da caixa do Hostinger apanham-no.
    const assunto = umaLinha(`[WeldStaff] ${subject}`);

    return enviar(env, allowedOrigin, {
        subject: assunto,
        anexos: [],
        ...montarCorpo({
            titulo: "Novo pedido de contacto (WeldStaff)",
            campos: [
                ["Nome", name],
                ["Email", email],
                ["Telefone", phone || "-"],
                ["Assunto", subject],
            ],
            mensagem: message,
            ip: ip ?? "-",
            visitante: { nome: name, email },
            assunto,
        }),
    });
}

async function handleApply(request: Request, env: Env, allowedOrigin: string): Promise<Response> {
    // Recusar antes de ler o corpo: um pedido enorme lido para memória rebentava o isolate.
    const tamanhoDeclarado = Number(request.headers.get("Content-Length") || 0);
    if (tamanhoDeclarado > MAX_BYTES_PEDIDO) {
        return json({ ok: false, error: "Anexos demasiado grandes" }, 413, corsHeaders(allowedOrigin));
    }

    const corpoBruto = await lerCorpoLimitado(request, MAX_BYTES_PEDIDO);
    if (corpoBruto === null) {
        return json({ ok: false, error: "Anexos demasiado grandes" }, 413, corsHeaders(allowedOrigin));
    }

    let formData: FormData;
    try {
        formData = await new Response(corpoBruto, {
            headers: { "Content-Type": request.headers.get("Content-Type") || "" },
        }).formData();
    } catch {
        return json({ ok: false, error: "Pedido inválido" }, 400, corsHeaders(allowedOrigin));
    }

    const name = String(formData.get("name") ?? "").trim();
    const email = String(formData.get("email") ?? "").trim();
    const phone = String(formData.get("phone") ?? "").trim();
    const jobTitle = String(formData.get("jobTitle") ?? "Candidatura Espontânea").trim();
    const message = String(formData.get("message") ?? "").trim();
    const turnstileToken = String(formData.get("turnstileToken") ?? "").trim();
    const website = String(formData.get("website") ?? "").trim(); // Honeypot

    if (website) return json({ ok: false, error: "Bot detected" }, 400, corsHeaders(allowedOrigin));

    if (!name || !email || !turnstileToken) {
        return json({ ok: false, error: "Campos obrigatórios em falta" }, 400, corsHeaders(allowedOrigin));
    }

    if (!isValidEmail(email)) return json({ ok: false, error: "Email inválido" }, 400, corsHeaders(allowedOrigin));

    if (message.length > MAX_CARACTERES_MENSAGEM
        || [name, email, phone, jobTitle].some((c) => c.length > MAX_CARACTERES_CAMPO)) {
        return json({ ok: false, error: "Campos demasiado longos" }, 400, corsHeaders(allowedOrigin));
    }

    const ficheiros: File[] = [];
    for (const [, value] of formData.entries()) {
        if (value instanceof File && value.size > 0) ficheiros.push(value);
    }
    if (ficheiros.length > MAX_FICHEIROS) {
        return json({ ok: false, error: "Demasiados anexos" }, 413, corsHeaders(allowedOrigin));
    }
    if (ficheiros.some((f) => f.size >= MAX_BYTES_FICHEIRO)) {
        return json({ ok: false, error: "Anexos demasiado grandes" }, 413, corsHeaders(allowedOrigin));
    }
    // Object.hasOwn e não `in`: com `in`, um ficheiro «x.constructor» passava pela herança do Object.
    if (ficheiros.some((f) => !Object.hasOwn(TIPOS_ANEXO, extensaoDe(f.name)))) {
        return json({ ok: false, error: "Tipo de ficheiro não aceite" }, 415, corsHeaders(allowedOrigin));
    }

    const ip = request.headers.get("CF-Connecting-IP") || undefined;
    if (!(await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET, ip))) {
        return json({ ok: false, error: "Falha na validação anti-bot" }, 403, corsHeaders(allowedOrigin));
    }

    const anexos: Anexo[] = [];
    for (const f of ficheiros) {
        const extensao = extensaoDe(f.name);
        const nome = nomeDeAnexo(f.name, extensao);
        anexos.push({
            nome,
            filename: nomeSimples(nome, extensao, anexos.length + 1),
            contentType: TIPOS_ANEXO[extensao],
            bytes: await f.arrayBuffer(),
        });
    }

    const assunto = umaLinha(`[Candidatura] ${jobTitle} - ${name}`);
    const listaAnexos = anexos.length
        ? anexos.map((a) => `${a.nome} (${(a.bytes.byteLength / 1024 / 1024).toFixed(1)} MB)`).join(", ")
        : "nenhum";

    return enviar(env, allowedOrigin, {
        subject: assunto,
        anexos,
        ...montarCorpo({
            titulo: "Nova Candidatura (WeldStaff)",
            campos: [
                ["Vaga", jobTitle],
                ["Nome", name],
                ["Email", email],
                ["Telefone", phone || "-"],
                ["Anexos", listaAnexos],
            ],
            mensagem: message,
            ip: ip ?? "-",
            visitante: { nome: name, email },
            assunto,
        }),
    });
}

/**
 * Envia e responde ao browser, pelo Email Sending da Cloudflare desde 24 dez 2026. Até aí
 * saía pela API de email do Hostinger, onde a caixa continua. Os Workers de toda a gente
 * chegam lá pelo mesmo endereço de rede, e o Hostinger pode bloqueá-lo: ora recusa, ora
 * aceita e não entrega. Por isso também não há segunda via por lá.
 *
 * Sem Reply-To de propósito: com o domínio da própria caixa no remetente e um Reply-To de
 * fora, o filtro do Hostinger manda o email para o Spam. Os anexos vão em bytes: numa
 * string base64 chegam estragados.
 *
 * O motivo de uma falha vai para os logs do Worker e não para a resposta.
 */
async function enviar(env: Env, allowedOrigin: string, m: Mensagem): Promise<Response> {
    try {
        await env.EMAIL.send({
            from: { email: env.EMAIL_SENDER, name: NOME_REMETENTE },
            to: env.EMAIL_RECIPIENT,
            subject: m.subject,
            html: m.html,
            text: m.text,
            ...(m.anexos.length
                ? {
                    attachments: m.anexos.map((a) => ({
                        filename: a.filename,
                        type: a.contentType,
                        disposition: "attachment" as const,
                        content: new Uint8Array(a.bytes),
                    })),
                }
                : {}),
        });
    } catch (erro) {
        const codigo = (erro as { code?: string } | null)?.code ?? "";
        console.error("Envio falhou:", codigo, erro instanceof Error ? erro.message : erro);
        return json({ ok: false, error: "Falha ao enviar email" }, 502, corsHeaders(allowedOrigin));
    }
    return json({ ok: true }, 200, corsHeaders(allowedOrigin));
}


export default {
    async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
        const origin = request.headers.get("Origin") || "";
        const allowedOrigins = (env.ALLOWED_ORIGIN || "https://weldstaff.pt").split(",").map(s => s.trim());

        // Check if the request origin is in the allowed list
        let isAllowed = allowedOrigins.includes(origin);

        // Allow localhost for development
        if (!isAllowed && (origin.includes("localhost") || origin.includes("127.0.0.1"))) {
            isAllowed = true;
        }

        // Determine which origin to return in CORS headers
        // If allowed, echo the origin. If not, fallback to the first allowed origin (or empty)
        const effectiveOrigin = isAllowed ? origin : allowedOrigins[0];

        // Handle CORS preflight
        if (request.method === "OPTIONS") {
            return new Response(null, {
                headers: corsHeaders(effectiveOrigin),
            });
        }

        // Verify allowed origin for POST
        if (request.method === "POST" && !isAllowed) {
            return json({ ok: false, error: "Origin not allowed" }, 403, corsHeaders(effectiveOrigin));
        }

        const url = new URL(request.url);

        // Domain Redirection: *.com -> .pt
        if (url.hostname.includes("weldstaff.com") || url.hostname.includes("weeldstaff.com")) {
            return Response.redirect("https://weldstaff.pt" + url.pathname + url.search, 301);
        }

        if (request.method === "POST" && url.pathname.endsWith("/contact")) {
            return handleContact(request, env, effectiveOrigin);
        }

        if (request.method === "POST" && url.pathname.endsWith("/apply")) {
            return handleApply(request, env, effectiveOrigin);
        }

        return new Response("Not Found", { status: 404 });
    },
};
