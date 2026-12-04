import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createDesktopServer } from '../scripts/serve-desktop.mjs';
import { createJournalGenerator } from '../src/journal-api.mjs';

const request = {
  notes: [{ id: 'note-1', text: '我羡慕的是他做选择时的坚定。', source: { title: '一篇阅读', summary: '文章讨论坚定和责任。' } }],
  conversations: [{
    sessionId: 'session-1', title: '阅读对话', source: { title: '一篇阅读', summary: '必要背景' },
    messages: [
      { id: 'm1', role: 'assistant', content: '你是不是应该立刻辞职？' },
      { id: 'm2', role: 'user', content: '我并没有想辞职，只是想给变化留一点位置。' },
    ],
  }],
  transcript: [
    { id: 'j1', role: 'assistant', content: '哪一点是刚刚才想到的？' },
    { id: 'j2', role: 'user', content: '我刚意识到，我怕的不是变化，而是变化以后让别人失望。' },
  ],
};

async function withApi(options, run) {
  const journal = createJournalGenerator({ getSecret: async () => 'server-secret', ...options });
  const server = createDesktopServer({ journal });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/journal/generate`;
    await run((body = request, headers = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  } finally { await new Promise((resolve) => server.close(resolve)); }
}

test('journal route uses a separate handler', async () => {
  const server = createDesktopServer({ journal: (_request, response) => response.writeHead(204).end() });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/journal/generate`, { method: 'POST' });
    assert.equal(response.status, 204);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('journal prompt preserves roles and returns only validated title and body', async () => {
  await withApi({ fetchUpstream: async (url, options) => {
    assert.equal(url, 'https://api.deepseek.com/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer server-secret');
    const payload = JSON.parse(options.body);
    assert.deepEqual(Object.keys(payload).sort(), ['messages', 'model', 'response_format', 'stream', 'thinking']);
    assert.equal(payload.stream, false);
    assert.deepEqual(payload.response_format, { type: 'json_object' });
    assert.match(payload.messages[1].content, /我刚意识到/);
    assert.match(payload.messages[1].content, /你是不是应该立刻辞职/);
    assert.match(payload.messages[1].content, /"role":"assistant"/);
    assert.match(payload.messages[1].content, /"role":"user"/);
    return Response.json({ choices: [{ message: { content: JSON.stringify({ title: '给变化留一点位置', body: '我刚意识到，我怕的不是变化，而是变化以后让别人失望。' }) } }] });
  } }, async (post) => {
    const response = await post();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { title: '给变化留一点位置', body: '我刚意识到，我怕的不是变化，而是变化以后让别人失望。' });
  });
});

test('invalid or extra model fields are rejected without a local fallback', async () => {
  for (const content of ['not-json', JSON.stringify({ title: '标题', body: '正文', opinion: 'AI 的建议' }), JSON.stringify({ title: '', body: '正文' })]) {
    await withApi({ fetchUpstream: async () => Response.json({ choices: [{ message: { content } }] }) }, async (post) => {
      const response = await post();
      assert.equal(response.status, 502);
      assert.equal((await response.json()).code, 'invalid_model_output');
    });
  }
});

test('AI-only transcripts and cross-origin calls are rejected', async () => {
  await withApi({ fetchUpstream: async () => assert.fail('invalid requests must not reach upstream') }, async (post) => {
    const aiOnly = { notes: [], conversations: [], transcript: [{ id: 'a1', role: 'assistant', content: '你可以说一句。' }] };
    assert.equal((await post(aiOnly)).status, 400);
    assert.equal((await post(request, { Origin: 'https://outside.example' })).status, 403);
  });
});

test('timeout and upstream errors remain retryable service errors', async () => {
  await withApi({ timeoutMs: 20, fetchUpstream: async (_url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) }, async (post) => {
    const response = await post();
    assert.equal(response.status, 504);
    assert.equal((await response.json()).code, 'timeout');
  });
});
