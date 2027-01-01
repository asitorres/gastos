#!/usr/bin/env python3
"""Genera iconos/servicios.svg y js/servicios.js con el catálogo de suscripciones.
Logos de Simple Icons (licencia CC0), salvo los de OTROS. Las marcas son de sus dueños. Solo hace falta al cambiar el catálogo:
la app no descarga nada."""
import json, pathlib, re, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

RAIZ = pathlib.Path(__file__).resolve().parent.parent
BASE = 'https://cdn.jsdelivr.net/npm/simple-icons@'
# Algunos logos ya no están en la última versión: se toman de la más reciente que los tiene.
VERSIONES = ['16.42.0', '15.0.0', '14.0.0', '13.0.0', '12.0.0', '11.0.0', '10.0.0', '9.0.0', '8.0.0', '7.0.0', '6.0.0']
# Logos que no están en Simple Icons: Tabler (MIT) y selfh.st (CC BY 4.0), con su caja.
OTROS = {
    'disney-plus': ('npm/@tabler/icons@3.34.0/icons/outline/brand-disney.svg', '0 0 24 24'),
    'skyshowtime': ('gh/selfhst/icons@main/svg/skyshowtime.svg', '16 151 480 210'),
}
# id, nombre, logo en Simple Icons (o color si no está), categoría inicial
CATALOGO = {
    'Vídeo': [
        ('netflix', 'Netflix', 'netflix'), ('youtube-premium', 'YouTube Premium', 'youtube'), ('prime-video', 'Prime Video', 'primevideo'),
        ('disney-plus', 'Disney+', '#113CCF'), ('hbo-max', 'HBO Max', 'hbomax'), ('apple-tv', 'Apple TV', 'appletv'),
        ('movistar-plus', 'Movistar Plus+', 'movistar'), ('dazn', 'DAZN', 'dazn'), ('filmin', 'Filmin', '#0B7A75'),
        ('skyshowtime', 'SkyShowtime', '#5B2BE0'), ('crunchyroll', 'Crunchyroll', 'crunchyroll'), ('twitch', 'Twitch', 'twitch'),
        ('rakuten', 'Rakuten TV', 'rakuten'), ('mubi', 'MUBI', 'mubi'), ('plex', 'Plex', 'plex')],
    'Música y audio': [
        ('spotify', 'Spotify', 'spotify'), ('apple-music', 'Apple Music', 'applemusic'), ('youtube-music', 'YouTube Music', 'youtubemusic'),
        ('amazon-music', 'Amazon Music', 'amazonmusic'), ('tidal', 'TIDAL', 'tidal'), ('deezer', 'Deezer', 'deezer'),
        ('soundcloud', 'SoundCloud', 'soundcloud'), ('audible', 'Audible', 'audible')],
    'IA': [
        ('chatgpt', 'ChatGPT', 'openai'), ('claude', 'Claude', 'claude'), ('gemini', 'Gemini', 'googlegemini'),
        ('perplexity', 'Perplexity', 'perplexity'), ('copilot', 'GitHub Copilot', 'githubcopilot'), ('midjourney', 'Midjourney', '#3D4A7A'),
        ('grok', 'Grok', '#4A4A50'), ('mistral', 'Mistral', 'mistralai'), ('cursor', 'Cursor', 'cursor'),
        ('elevenlabs', 'ElevenLabs', 'elevenlabs'), ('suno', 'Suno', 'suno'), ('deepl', 'DeepL', 'deepl')],
    'Compras y envíos': [
        ('amazon-prime', 'Amazon Prime', 'amazon'), ('glovo', 'Glovo Prime', 'glovo'), ('uber-one', 'Uber One', 'uber')],
    'Nube y trabajo': [
        ('icloud', 'iCloud+', 'icloud'), ('google-one', 'Google One', 'google'), ('microsoft-365', 'Microsoft 365', 'microsoftoffice'),
        ('dropbox', 'Dropbox', 'dropbox'), ('apple-one', 'Apple One', 'apple'), ('notion', 'Notion', 'notion'),
        ('adobe', 'Adobe Creative Cloud', 'adobecreativecloud'), ('canva', 'Canva', 'canva'), ('figma', 'Figma', 'figma'),
        ('github', 'GitHub', 'github'), ('1password', '1Password', '1password'), ('nordvpn', 'NordVPN', 'nordvpn'),
        ('proton', 'Proton', 'proton'), ('surfshark', 'Surfshark', 'surfshark')],
    'Juegos': [
        ('playstation-plus', 'PlayStation Plus', 'playstation'), ('game-pass', 'Xbox Game Pass', 'xbox'),
        ('nintendo', 'Nintendo Switch Online', 'nintendoswitch'), ('apple-arcade', 'Apple Arcade', 'applearcade'), ('ea-play', 'EA Play', 'ea')],
    'Otros': [
        ('duolingo', 'Duolingo', 'duolingo'), ('strava', 'Strava', 'strava'), ('headspace', 'Headspace', 'headspace'),
        ('x-premium', 'X Premium', 'x'), ('linkedin', 'LinkedIn Premium', 'linkedin'), ('telegram', 'Telegram Premium', 'telegram'),
        ('discord', 'Discord Nitro', 'discord'), ('patreon', 'Patreon', 'patreon'), ('tinder', 'Tinder', 'tinder')],
}


def leer(ruta, version=VERSIONES[0]):
    return urllib.request.urlopen(f'{BASE}{version}/{ruta}', timeout=30).read().decode()


def leer_logo(slug):
    for v in VERSIONES:
        try:
            return leer(f'icons/{slug}.svg', v), v
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
    raise SystemExit(f'No hay logo de {slug}')


def leer_otro(ident):
    ruta, caja = OTROS[ident]
    dibujo = urllib.request.urlopen(f'https://cdn.jsdelivr.net/{ruta}', timeout=30).read().decode()
    trazos = [d for d in re.findall(r'<path d="([^"]+)"', dibujo) if d != 'M0 0h24v24H0z']
    lineas = ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"' if 'stroke="currentColor"' in dibujo else ''
    return f'<symbol id="{ident}" viewBox="{caja}">' + ''.join(f'<path{lineas} d="{d}"/>' for d in trazos) + '</symbol>'


def leer_colores(version):
    for ruta in ('data/simple-icons.json', '_data/simple-icons.json'):
        try:
            d = json.loads(leer(ruta, version))
        except urllib.error.HTTPError:
            continue
        d = d if isinstance(d, list) else d['icons']
        limpio = lambda t: re.sub(r'[^a-z0-9]', '', t.lower().replace('+', 'plus').replace('.', 'dot'))
        return {(x.get('slug') or limpio(x['title'])): '#' + x['hex'] for x in d}
    raise SystemExit(f'No hay colores en {version}')


def luz(c):
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [x / 12.92 if x <= .03928 else ((x + .055) / 1.055) ** 2.4 for x in v]
    return .2126 * r + .7152 * g + .0722 * b


def principal():
    logos = sorted({s[2] for g in CATALOGO.values() for s in g if s[2][0] != '#'})
    with ThreadPoolExecutor(8) as p:
        leidos = dict(zip(logos, p.map(leer_logo, logos)))
    colores = {v: leer_colores(v) for v in {v for _, v in leidos.values()}}
    print('De versiones anteriores:', {s: v for s, (_, v) in leidos.items() if v != VERSIONES[0]})
    simbolos, filas = [], []
    for grupo, servicios in CATALOGO.items():
        for ident, nombre, logo in servicios:
            propio = logo[0] != '#'
            fondo = colores[leidos[logo][1]][logo] if propio else logo
            # Las marcas casi negras no se verían sobre el fondo de la app: van en claro.
            if luz(fondo) < .02:
                fondo = '#F2F2F5'
            tinta = '#000' if luz(fondo) > .3 else '#fff'
            if propio:
                trazo = re.search(r'<path d="([^"]+)"', leidos[logo][0]).group(1)
                simbolos.append(f'<symbol id="{ident}" viewBox="0 0 24 24"><path d="{trazo}"/></symbol>')
            elif ident in OTROS:
                simbolos.append(leer_otro(ident))
                propio = True
            filas.append(f"  {{ id: '{ident}', nombre: '{nombre}', grupo: '{grupo}', fondo: '{fondo}'{'' if tinta == '#fff' else f", tinta: '{tinta}'"}{'' if propio else ', sinLogo: true'} }},")
    (RAIZ / 'iconos/servicios.svg').write_text('<svg xmlns="http://www.w3.org/2000/svg">\n' + '\n'.join(simbolos) + '\n</svg>\n')
    (RAIZ / 'js/servicios.js').write_text('''// Catálogo general de servicios. Lo genera herramientas/logos.py: no editar a mano.
// Logos de Simple Icons (CC0), Tabler (MIT, Disney+) y selfh.st (CC BY 4.0, SkyShowtime). Las marcas son de sus dueños.
export const SERVICIOS = [
''' + '\n'.join(filas) + '\n];\n\nexport const servicio = (id) => SERVICIOS.find((s) => s.id === id);\n')
    print(len(filas), 'servicios,', len(simbolos), 'logos')


principal()
