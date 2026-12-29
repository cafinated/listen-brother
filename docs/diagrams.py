"""Draws the two "how it's built" pictures, each in light and dark: python3 docs/diagrams.py"""
from html import escape
from pathlib import Path

LIGHT = dict(ink='#16181d', soft='#59616e', card='#ffffff', edge='#d3d9e2', line='#8a94a3', mac='#e3f6ea', macs='#1b7f45', ai='#e4eeff', ais='#0b5bd3')
DARK = dict(ink='#f1f4f9', soft='#a9b3c2', card='#1a1e25', edge='#38404c', line='#7d8899', mac='#12301f', macs='#6fd89a', ai='#14294a', ais='#8dbbff')

def box(c, x, y, w, h, title, lines, kind=None):
    fill, edge = (c[kind], c[kind + 's']) if kind else (c['card'], c['edge'])
    s = f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="16" fill="{fill}" stroke="{edge}" stroke-width="2"/><text x="{x+22}" y="{y+40}" font-size="25" font-weight="700" fill="{c["ink"]}">{escape(title)}</text>'
    return s + ''.join(f'<text x="{x+22}" y="{y+75+i*31}" font-size="20.5" fill="{c["soft"]}">{escape(t)}</text>' for i, t in enumerate(lines))
def arrow(c, d): return f'<path d="{d}" fill="none" stroke="{c["line"]}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#a)"/>'
def words(c, x, y, t, kind=None, anchor='middle', weight=600): return f'<text x="{x}" y="{y}" font-size="20.5" font-weight="{weight}" text-anchor="{anchor}" fill="{c[kind + "s"] if kind else c["soft"]}">{escape(t)}</text>'

def path(c):
    return ''.join([
        box(c, 10, 90, 232, 262, 'You give it', ['A link or a video', 'A PDF or a book', 'A photo or a scan', 'Part of your screen', 'Any text']),
        box(c, 300, 90, 252, 262, 'It finds the text', ['Defuddle cleans pages', 'Apple reads pictures', 'Or pick another', 'model for either'], 'mac'),
        box(c, 610, 10, 262, 200, 'Your AI teaches', ['Claude or ChatGPT', 'Ollama on your Mac', 'Any app that speaks', 'the OpenAI format'], 'ai'),
        box(c, 930, 90, 260, 262, 'Your voice speaks', ['Kokoro', 'Pocket', 'Paradee, with Hindi', 'Apple’s voices', 'Or add your own'], 'mac'),
        arrow(c, 'M246 221H290'), arrow(c, 'M556 150H600'), arrow(c, 'M876 150H920'), arrow(c, 'M556 296H920'),
        words(c, 741, 284, 'Read aloud skips the AI'), words(c, 741, 324, 'No credits used', 'mac'),
        f'<rect x="10" y="393" width="22" height="22" rx="6" fill="{c["mac"]}" stroke="{c["macs"]}" stroke-width="2"/>', words(c, 44, 411, 'Runs on your Mac, no AI credits', None, 'start'),
        f'<rect x="420" y="393" width="22" height="22" rx="6" fill="{c["ai"]}" stroke="{c["ais"]}" stroke-width="2"/>', words(c, 454, 411, 'You choose: your own plan, or a free model on your Mac', None, 'start')]), 1200, 430

def parts(c):
    return ''.join([
        box(c, 10, 10, 350, 232, 'The screens', ['app/web', 'Plain HTML and JavaScript.', 'Player, pictures, quiz,', 'notes and settings.', 'No framework, no build step.']),
        box(c, 430, 10, 350, 232, 'The Mac side', ['app/Sources/TeachMe', 'Swift. Reads files and pages,', 'talks to the AI, speaks,', 'and saves your lessons', 'on your Mac.']),
        box(c, 850, 10, 340, 232, 'The prompts', ['prompts', 'Three plain text files:', 'teach, summarize, ask.', 'Change the words and you', 'change the teacher.']),
        arrow(c, 'M366 112H420'), arrow(c, 'M424 142H370'), arrow(c, 'M844 126H790'),
        box(c, 10, 322, 350, 140, 'Text readers', ['Apple, GLM-OCR, Defuddle,', 'or your own address'], 'mac'), box(c, 430, 322, 350, 140, 'AI', ['Claude, ChatGPT, Ollama,', 'or your own address'], 'ai'), box(c, 850, 322, 340, 140, 'Voices', ['Kokoro, Pocket, Paradee,', 'Apple, or your own address'], 'mac'),
        arrow(c, 'M605 246V312'), arrow(c, 'M605 280H185V312'), arrow(c, 'M605 280H1020V312')]), 1200, 472

for name, draw, about in [('how-it-works', path, 'What happens between giving it something and hearing it'), ('parts', parts, 'The parts of the app and what each one uses')]:
    for theme, c in [('light', LIGHT), ('dark', DARK)]:
        body, w, h = draw(c)
        Path(__file__).with_name(f'{name}-{theme}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,Helvetica,Arial,sans-serif" role="img" aria-label="{about}"><defs><marker id="a" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1L8 5L1 9" fill="none" stroke="{c["line"]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>{body}</svg>\n')
