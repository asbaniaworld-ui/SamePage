import { createDesktopServer } from '../scripts/serve-desktop.mjs';

async function body(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const chat = async (request, response) => {
  const payload = await body(request);
  const text = payload.intent === 'opening'
    ? '你一边羡慕那份坚定，一边又在意它会不会伤到别人。此刻哪一边更贴近你？'
    : '你刚说“怕让别人失望”，这是之前素材里没有的一层。你愿意把这个担心再说具体一点吗？';
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  response.end(`${JSON.stringify({ type: 'delta', text })}\n${JSON.stringify({ type: 'done' })}\n`);
};

let failNext = false;
const journal = async (request, response) => {
  const payload = await body(request);
  const userText = payload.transcript.filter((message) => message.role === 'user').map((message) => message.content).join('\n');
  if (userText.includes('测试生成失败') && !failNext) {
    failNext = true;
    response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ code: 'upstream_failed', message: '隔离测试：首次生成失败，可以重试。' }));
    return;
  }
  response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  const selected = [
    ...payload.notes.map((note) => note.text),
    ...payload.conversations.flatMap((conversation) => conversation.messages.filter((message) => message.role === 'user').map((message) => message.content)),
    userText,
  ].filter(Boolean).join('\n\n');
  response.end(JSON.stringify({
    title: '坚定之外，我还在意什么',
    body: `${selected}\n\n这些想法还没有答案，我想先把犹豫留在这里。`,
  }));
};

const port = Number(process.argv[2] || 4174);
createDesktopServer({ chat, journal }).listen(port, '127.0.0.1', () => console.log(`Phase 04B fixture: http://127.0.0.1:${port}/`));
