/** The page's own files, read once and kept compressed, so the first thing a visitor sees comes from memory. */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const TEXT = new Set(['.html', '.js', '.css', '.svg', '.json']);

interface Kept { type: string; tag: string; raw: Buffer; br?: Buffer; gz?: Buffer; lasting: boolean }

export class Files {
  #kept = new Map<string, Kept>();

  constructor(root: string, hide: (name: string) => boolean = () => false) {
    const visit = (dir: string) => {
      for (const e of readdirSync(dir)) {
        const path = join(dir, e), name = relative(root, path).split(sep).join('/'), type = TYPES[extname(e)];
        if (statSync(path).isDirectory()) { visit(path); continue; }
        if (!type || hide(name)) continue;
        // The page carries its own styles, so that one answer is enough to draw it, however slow the line.
        const raw = name === 'index.html' ? Buffer.from(readFileSync(path, 'utf8').replace('<link rel="stylesheet" href="/style.css">', () => `<style>${readFileSync(join(root, 'style.css'), 'utf8')}</style>`)) : readFileSync(path), text = TEXT.has(extname(e));
        this.#kept.set(name, { type, raw, tag: `"${createHash('sha256').update(raw).digest('base64url').slice(0, 16)}"`, lasting: !text && !name.startsWith('card.'), ...(text ? { br: brotliCompressSync(raw), gz: gzipSync(raw) } : {}) });
      }
    };
    visit(root);
  }

  /** Only names found at the start can be asked for, so there is no path to climb out of. */
  send(req: IncomingMessage, res: ServerResponse, name: string, headers: Record<string, string>): boolean {
    const f = this.#kept.get(name === '' ? 'index.html' : name);
    if (!f) return false;
    const head = { ...headers, 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': f.lasting ? 'public, max-age=604800' : 'no-cache' };
    if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, head).end(); return true; }
    const takes = String(req.headers['accept-encoding'] ?? ''), [body, how] = f.br && takes.includes('br') ? [f.br, 'br'] : f.gz && takes.includes('gzip') ? [f.gz, 'gzip'] : [f.raw, ''];
    res.writeHead(200, { ...head, 'content-length': body.length, ...(how ? { 'content-encoding': how } : {}) }).end(req.method === 'HEAD' ? undefined : body);
    return true;
  }
}
