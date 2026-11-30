#!/usr/bin/env python3
"""As fotografias e os vídeos das obras em versões para a web.

Lê media/fotos/*.jpg e media/videos/*.mp4. Cada ficheiro tem de estar em content/media.json, com a
descrição (texto alternativo); os vídeos dizem também o trecho que se usa (inicio e dur, em segundos).

Escreve em web/media/ (cada ficheiro leva no nome um resumo do original e das definições: só se refaz o
que mudou) e o manifesto web/media/manifesto.json, que o src/comum.mjs lê. Corre-se à mão e grava-se o resultado: o CI não tem ffmpeg
nem Pillow.

    python3 site/scripts/media.py
"""
import hashlib
import json
import os
import subprocess
import sys

from PIL import Image, ImageOps

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FOTOS = os.path.join(RAIZ, 'media', 'fotos')
VIDEOS = os.path.join(RAIZ, 'media', 'videos')
INDICE = os.path.join(RAIZ, 'content', 'media.json')
CACHE = os.path.join(RAIZ, 'web', 'media')

LARGURAS = [480, 960, 1440]
FORMATOS = ('avif', 'webp')
Q = {'avif': 56, 'webp': 78, 'jpg': 80}
LARGURA_JPG = 960
VIDEO_LARGURA = 480          # os vídeos vieram do WhatsApp com ~480 px: não se aumentam
VIDEO_CRF = 28
VERSAO = f'v2-{LARGURAS}-{Q}-{LARGURA_JPG}-{VIDEO_LARGURA}-{VIDEO_CRF}'


def resumo(caminho, extra=''):
    h = hashlib.sha256((VERSAO + extra).encode())
    with open(caminho, 'rb') as f:
        h.update(f.read())
    return h.hexdigest()[:10]


def guardar(im, destino, formato):
    if os.path.exists(destino):
        return
    tmp = destino + '.tmp'
    if formato == 'avif':
        im.save(tmp, 'AVIF', quality=Q['avif'], speed=6)
    elif formato == 'webp':
        im.save(tmp, 'WEBP', quality=Q['webp'], method=6)
    else:
        im.save(tmp, 'JPEG', quality=Q['jpg'], optimize=True, progressive=True)
    os.replace(tmp, destino)


def foto(nome, origem):
    h = resumo(origem)
    with Image.open(origem) as cab:
        largura, altura = ImageOps.exif_transpose(cab).size
    larguras = [w for w in LARGURAS if w < largura] + ([largura] if largura < LARGURAS[-1] else [LARGURAS[-1]])
    larguras = sorted(set(larguras))
    jpg = min(LARGURA_JPG, largura)
    precisa = [f'{nome}-{h}-{w}.{f}' for w in larguras for f in FORMATOS] + [f'{nome}-{h}-{jpg}.jpg']
    if not all(os.path.exists(os.path.join(CACHE, p)) for p in precisa):
        im = ImageOps.exif_transpose(Image.open(origem)).convert('RGB')
        for w in sorted(set(larguras + [jpg])):
            r = im if w == im.width else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
            if w in larguras:
                for f in FORMATOS:
                    guardar(r, os.path.join(CACHE, f'{nome}-{h}-{w}.{f}'), f)
            if w == jpg:
                guardar(r, os.path.join(CACHE, f'{nome}-{h}-{w}.jpg'), 'jpg')
    return {'w': largura, 'h': altura, 'resumo': h, 'larguras': larguras, 'jpg': jpg}


def correr(*args):
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-1500:], file=sys.stderr)
        sys.exit(1)


def video(nome, origem, d):
    inicio, dur = float(d.get('inicio', 0)), float(d['dur'])
    h = resumo(origem, f'{inicio}-{dur}')
    mp4 = f'{nome}-{h}.mp4'
    poster = f'{nome}-{h}-poster'
    if not os.path.exists(os.path.join(CACHE, mp4)):
        tmp = os.path.join(CACHE, mp4 + '.tmp.mp4')
        # sem som, 30 fps, H.264 (toca em todo o lado), moov à frente para começar logo
        correr('ffmpeg', '-v', 'error', '-y', '-ss', str(inicio), '-t', str(dur), '-i', origem, '-an',
               '-vf', f"scale='min({VIDEO_LARGURA},iw)':-2,fps=30,format=yuv420p",
               '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', str(VIDEO_CRF),
               '-movflags', '+faststart', tmp)
        os.replace(tmp, os.path.join(CACHE, mp4))
    if not all(os.path.exists(os.path.join(CACHE, f'{poster}.{f}')) for f in ('avif', 'webp', 'jpg')):
        png = os.path.join(CACHE, poster + '.png')
        correr('ffmpeg', '-v', 'error', '-y', '-i', os.path.join(CACHE, mp4), '-frames:v', '1', png)
        im = Image.open(png).convert('RGB')
        for f in ('avif', 'webp', 'jpg'):
            guardar(im, os.path.join(CACHE, f'{poster}.{f}'), f)
        os.remove(png)
    sonda = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                            '-of', 'csv=p=0', os.path.join(CACHE, mp4)], capture_output=True, text=True).stdout.strip()
    w, hh = (int(x) for x in sonda.split(','))
    return {'mp4': mp4, 'poster': poster, 'w': w, 'h': hh, 'bytes': os.path.getsize(os.path.join(CACHE, mp4))}


def capa(nome, d, origens):
    """Um vídeo de capa feito de vários trechos das obras, com transição suave entre eles (sem som, em ciclo).
    Paisagem: corta uma faixa 16:9 de cada vídeo ao alto (y = posição da faixa, 0 = topo, 1 = fundo); retrato: o vídeo inteiro."""
    w, h, dur, tr = d['w'], d['h'], float(d['dur']), float(d['transicao'])
    seg = d['segmentos']
    # As legendas não mudam a imagem: ficam fora do resumo, para se trocar o texto sem refazer o vídeo
    sem_legendas = {**d, 'segmentos': [{k: v for k, v in s.items() if k != 'legenda'} for s in seg]}
    h_ = hashlib.sha256((VERSAO + json.dumps(sem_legendas, sort_keys=True)).encode())
    for s in seg:
        with open(origens[s['video']], 'rb') as f:
            h_.update(f.read())
    r = h_.hexdigest()[:10]
    mp4, poster = f'{nome}-{r}.mp4', f'{nome}-{r}-poster'
    if not os.path.exists(os.path.join(CACHE, mp4)):
        args = ['ffmpeg', '-v', 'error', '-y']
        for s in seg:
            args += ['-ss', str(s['inicio']), '-t', str(dur), '-i', origens[s['video']]]
        fil = []
        for i, s in enumerate(seg):
            if w > h:
                corte = f"crop=iw:trunc(iw*{h}/{w}/2)*2:0:(ih-iw*{h}/{w})*{s.get('y', 0.5)},scale={w}:{h}:flags=lanczos"
                if d.get('nitidez'):
                    corte += ',unsharp=5:5:0.7:5:5:0'   # devolve algum contorno ao que foi ampliado 2×
            else:
                corte = f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}"
            fil.append(f"[{i}:v]fps={d.get('fps', 30)},{corte},setsar=1,format=yuv420p,settb=AVTB[v{i}]")
        atual = 'v0'
        for i in range(1, len(seg)):
            fil.append(f"[{atual}][v{i}]xfade=transition=fade:duration={tr}:offset={i * (dur - tr):.3f}[x{i}]")
            atual = f'x{i}'
        fil.append(f'[{atual}]format=yuv420p[saida]')
        tmp = os.path.join(CACHE, mp4 + '.tmp.mp4')
        correr(*args, '-filter_complex', ';'.join(fil), '-map', '[saida]', '-an', '-c:v', 'libx264', '-profile:v', 'high',
               '-preset', 'slow', '-crf', str(d.get('crf', 27)), '-movflags', '+faststart', tmp)
        os.replace(tmp, os.path.join(CACHE, mp4))
    if not all(os.path.exists(os.path.join(CACHE, f'{poster}.{f}')) for f in ('avif', 'webp', 'jpg')):
        png = os.path.join(CACHE, poster + '.png')
        correr('ffmpeg', '-v', 'error', '-y', '-ss', '0.5', '-i', os.path.join(CACHE, mp4), '-frames:v', '1', png)
        im = Image.open(png).convert('RGB')
        for f in ('avif', 'webp', 'jpg'):
            guardar(im, os.path.join(CACHE, f'{poster}.{f}'), f)
        os.remove(png)
    inicios = [round(i * (dur - tr), 3) for i in range(len(seg))]
    return {'mp4': mp4, 'poster': poster, 'w': w, 'h': h, 'bytes': os.path.getsize(os.path.join(CACHE, mp4)),
            'total': round(len(seg) * dur - (len(seg) - 1) * tr, 3), 'inicios': inicios, 'legendas': [s['legenda'] for s in seg]}


def principal():
    indice = json.load(open(INDICE, encoding='utf-8'))
    erros = []
    fotos = sorted(os.path.splitext(f)[0] for f in os.listdir(FOTOS) if f.endswith('.jpg'))
    videos = sorted(os.path.splitext(f)[0] for f in os.listdir(VIDEOS) if f.endswith('.mp4'))
    for n in fotos:
        if not (indice['fotos'].get(n) or {}).get('alt'):
            erros.append(f'a fotografia «{n}» não tem descrição em content/media.json')
    for n in videos:
        d = indice['videos'].get(n) or {}
        if not d.get('alt') or not d.get('dur'):
            erros.append(f'o vídeo «{n}» não tem descrição ou duração em content/media.json')
    if erros:
        print('\n'.join(erros), file=sys.stderr)
        sys.exit(1)
    os.makedirs(CACHE, exist_ok=True)
    man = {'fotos': {}, 'videos': {}}
    for n in fotos:
        man['fotos'][n] = foto(n, os.path.join(FOTOS, n + '.jpg'))
    for n in videos:
        man['videos'][n] = video(n, os.path.join(VIDEOS, n + '.mp4'), indice['videos'][n])
    origens = {n: os.path.join(VIDEOS, n + '.mp4') for n in videos}
    # vídeos que só servem de capa (o da capa do site de hoje), sem versão própria na página
    pasta_capa = os.path.join(RAIZ, 'media', 'capa')
    if os.path.isdir(pasta_capa):
        origens.update({os.path.splitext(f)[0]: os.path.join(pasta_capa, f) for f in os.listdir(pasta_capa) if f.endswith('.mp4')})
    man['capas'] = {n: capa(n, d, origens) for n, d in indice.get('capas', {}).items()}
    vivos = {'manifesto.json'}
    for n, d in man['fotos'].items():
        vivos |= {f'{n}-{d["resumo"]}-{w}.{f}' for w in d['larguras'] for f in FORMATOS} | {f'{n}-{d["resumo"]}-{d["jpg"]}.jpg'}
    for d in [*man['videos'].values(), *man['capas'].values()]:
        vivos |= {d['mp4']} | {f'{d["poster"]}.{f}' for f in ('avif', 'webp', 'jpg')}
    for f in os.listdir(CACHE):
        # As imagens de partilha das obras são do producao.mjs (que apaga as de obras que já não existem)
        if f not in vivos and not f.startswith('partilha-'):
            os.remove(os.path.join(CACHE, f))
    json.dump(man, open(os.path.join(CACHE, 'manifesto.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    total = sum(d['bytes'] for d in man['videos'].values())
    print(f'media: {len(man["fotos"])} fotografias, {len(man["videos"])} vídeos ({total / 1e6:.1f} MB de vídeo)')
    for n, d in man['capas'].items():
        print(f'  capa {n}: {d["w"]}×{d["h"]}, {d["total"]} s, {d["bytes"] / 1e6:.2f} MB')


if __name__ == '__main__':
    principal()
