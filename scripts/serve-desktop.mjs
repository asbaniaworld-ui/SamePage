import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, extname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createCompanionChat } from '../src/companion-api.mjs';
import { createJournalGenerator } from '../src/journal-api.mjs';

const desktop = ['SamePage_Desktop_Dev.html', 'text/html'];
const bookmarkFolders = process.env.SAMEPAGE_BOOKMARK_DIR
  ? [resolve(process.env.SAMEPAGE_BOOKMARK_DIR)]
  : ['../书签图片/', '../../../书签图片/'].map(path => fileURLToPath(new URL(path, import.meta.url)));
const imageTypes = new Map([['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp']]);
async function bookmarkFiles() {
  for (const folder of bookmarkFolders) {
    try {
      const entries = await readdir(folder, { withFileTypes: true });
      return { folder, files: entries.filter(entry => entry.isFile() && imageTypes.has(extname(entry.name).toLowerCase())) };
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    }
  }
  return { files: [] };
}
const assets = new Map([
  ['/', desktop],
  ['/SamePage_Desktop_Dev.html', desktop],
  ['/dev/zhihu-reading', ['dev/zhihu-reading.html', 'text/html']],
  ['/src/demo-library.js', ['src/demo-library.js', 'text/javascript']],
  ['/src/zhihu-reading.js', ['src/zhihu-reading.js', 'text/javascript']],
  ['/src/companion-chat.js', ['src/companion-chat.js', 'text/javascript']],
  ['/src/reading-conversations.js', ['src/reading-conversations.js', 'text/javascript']],
  ['/src/journal-mode.js', ['src/journal-mode.js', 'text/javascript']],
  ['/src/bookmark.js', ['src/bookmark.js', 'text/javascript']],
  ['/data/bookmark-art.json', ['data/bookmark-art.json', 'application/json']],
  ['/data/demo/zhihu_content.json', ['data/demo/zhihu_content.json', 'application/json']],
  ['/data/demo/reading-conversations.json', ['data/demo/reading-conversations.json', 'application/json']],
]);
export function createDesktopServer({ chat = createCompanionChat(), journal = createJournalGenerator() } = {}) {
  const bookmark = createJournalGenerator({ bookmark: true });
  return createServer(async (request, response) => {
    const pathname = request.url.split('?')[0];
    if (pathname === '/api/companion/chat') {
      if (request.method === 'POST') await chat(request, response);
      else response.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    if (pathname === '/api/journal/generate' || pathname === '/api/bookmark/quote') {
      if (request.method === 'POST') await (pathname.endsWith('/quote') ? bookmark : journal)(request, response);
      else response.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    if (pathname === '/api/bookmark/images' || pathname.startsWith('/bookmark-images/')) {
      try {
        const { folder, files } = await bookmarkFiles();
        const list = pathname === '/api/bookmark/images';
        const entry = files.find(file => pathname === '/bookmark-images/' + encodeURIComponent(file.name));
        if (!list && !entry) { response.writeHead(404).end(); return; }
        const body = list
          ? Buffer.from(JSON.stringify(files.map(file => '/bookmark-images/' + encodeURIComponent(file.name))))
          : await readFile(join(folder, entry.name));
        const type = list ? 'application/json; charset=utf-8' : imageTypes.get(extname(entry.name).toLowerCase());
        response.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store' })
          .end(request.method === 'HEAD' ? undefined : body);
      } catch (error) {
        response.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
      }
      return;
    }

    const route = assets.get(pathname) || (/^\/assets\/bookmark-art\/met-\d+\.jpg$/.test(pathname)
      ? [pathname.slice(1), 'image/jpeg'] : null);
    if (!route) {
      response.writeHead(404).end();
      return;
    }

    try {
      const [filename, contentType] = route;
      const body = await readFile(new URL(`../${filename}`, import.meta.url));
      response.writeHead(200, {
        'Content-Type': `${contentType}; charset=utf-8`,
        'Content-Length': body.length,
        'Cache-Control': 'no-store',
      }).end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      console.error(error.message);
      response.writeHead(500).end('Unable to read the requested SamePage file.');
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const host = '127.0.0.1';
  const port = Number(process.argv[2] || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Specify a port from 1 to 65535.');
  }
  createDesktopServer().listen(port, host, () => console.log(`SamePage desktop: http://${host}:${port}/`));
}
