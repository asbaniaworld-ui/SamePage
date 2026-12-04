import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCompanionChat } from '../src/companion-api.mjs';

const desktop = ['SamePage_Desktop_Dev.html', 'text/html'];
const assets = new Map([
  ['/', desktop],
  ['/SamePage_Desktop_Dev.html', desktop],
  ['/dev/zhihu-reading', ['dev/zhihu-reading.html', 'text/html']],
  ['/src/demo-library.js', ['src/demo-library.js', 'text/javascript']],
  ['/src/zhihu-reading.js', ['src/zhihu-reading.js', 'text/javascript']],
  ['/src/companion-chat.js', ['src/companion-chat.js', 'text/javascript']],
  ['/data/demo/zhihu_content.json', ['data/demo/zhihu_content.json', 'application/json']],
]);
export function createDesktopServer({ chat = createCompanionChat() } = {}) {
  return createServer(async (request, response) => {
    const pathname = request.url.split('?')[0];
    if (pathname === '/api/companion/chat') {
      if (request.method === 'POST') await chat(request, response);
      else response.writeHead(405, { Allow: 'POST' }).end();
      return;
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    const route = assets.get(pathname);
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
