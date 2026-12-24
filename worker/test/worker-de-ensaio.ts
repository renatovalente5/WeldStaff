// Só para a bateria: o Worker VERDADEIRO com uma ligação EMAIL falsa, que entrega cada email ao servidor da bateria.
// Os anexos passam a base64 para caberem em JSON; `emBytes` diz como o Worker os mandou (em texto, chegavam estragados).
import { Buffer } from 'node:buffer';
import worker from '../src/index';

export default {
    fetch(request: Request, env: any, ctx: ExecutionContext) {
        const EMAIL = env.SEM_EMAIL ? undefined : {
            async send(m: any) {
                const resp = await fetch(`${env.CORREIO_FALSO}/correio`, {
                    method: 'POST',
                    body: JSON.stringify({
                        ...m,
                        attachments: m.attachments?.map((a: any) => ({
                            ...a, emBytes: a.content instanceof Uint8Array, content: Buffer.from(a.content).toString('base64'),
                        })),
                    }),
                });
                if (!resp.ok) throw Object.assign(new Error(await resp.text()), { code: 'E_ENSAIO' });
                return { messageId: 'ensaio' };
            },
        };
        return worker.fetch(request, { ...env, EMAIL }, ctx);
    },
};
