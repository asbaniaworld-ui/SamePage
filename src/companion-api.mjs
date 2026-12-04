import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const endpoint = 'https://developer.zhihu.com/v1/chat/completions';
const credentialReader = fileURLToPath(new URL('../scripts/read-zhihu-credential.ps1', import.meta.url));
const promptFile = new URL('../prompts/companion-chat.md', import.meta.url);
const demoContentFile = new URL('../data/demo/zhihu_content.json', import.meta.url);
const startMessages = {
  opening: '我选了下面的随记。请接着其中一句具体感受，自然地跟我开个头。',
  emptyOpening: '我还没选随记。先和我自然打声招呼，聊聊今天有什么想说的吧。',
  reference: '我刚引用了下面标为本轮新增的历史随记。请接住其中和当前交流有关的一点。',
};

const errors = {
  invalid: [400, 'invalid_request', '对话内容格式有误。'],
  origin: [403, 'origin_denied', '请从 SamePage 页面发起对话。'],
  large: [413, 'request_too_large', '这次对话太长，请减少本次选用的随记。'],
  config: [503, 'credential_unavailable', '书友服务尚未读取到知乎凭证。'],
  timeout: [504, 'timeout', '书友回复超时，可以重试。'],
  rate: [429, 'rate_limit', '知乎直答暂时限流，请稍后重试。'],
  auth: [401, 'auth_failed', '知乎直答鉴权失败，请检查服务端凭证。'],
  network: [502, 'network_failed', '暂时连不上知乎直答，可以重试。'],
  response: [502, 'upstream_failed', '知乎直答暂时无法完成回复，可以重试。'],
  stream: [502, 'stream_failed', '书友回复中断，可以重试。'],
};

let keyringSecret;

async function readZhihuSecret() {
  const configured = process.env.ZHIHU_ACCESS_SECRET?.trim();
  if (configured) return configured;
  if (process.platform !== 'win32') return null;
  if (!keyringSecret) {
    keyringSecret = promisify(execFile)('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', credentialReader,
    ], { encoding: 'buffer', maxBuffer: 8192, timeout: 10000, windowsHide: true }).then(({ stdout }) => {
      try {
        return stdout.toString(stdout.includes(0) ? 'utf16le' : 'utf8').trim() || null;
      } finally {
        stdout.fill(0);
      }
    }).catch(() => null);
  }
  const secret = await keyringSecret;
  if (!secret) keyringSecret = undefined;
  return secret;
}

function publicError(res, failure, streamed) {
  if (res.destroyed || res.writableEnded) return;
  const [status, code, message] = failure;
  if (streamed) {
    res.end(`${JSON.stringify({ type: 'error', code, message })}\n`);
  } else {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ code, message }));
  }
}

async function readRequest(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw errors.invalid;
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 256 * 1024) {
      req.resume();
      throw errors.large;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw errors.invalid;
  }
}

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

async function buildMessages(payload) {
  if (!payload || !['opening', 'reference', 'message'].includes(payload.intent) ||
      !Array.isArray(payload.notes) || !Array.isArray(payload.history) ||
      !payload.notes.every((note) => note && hasText(note.text)) ||
      !payload.history.every((message) => message && ['user', 'assistant'].includes(message.role) && hasText(message.content)) ||
      (payload.intent === 'message' && !hasText(payload.message))) throw errors.invalid;

  const system = (await readFile(promptFile, 'utf8')).trim();
  const messages = [{ role: 'system', content: system }];
  let references = '';
  if (payload.notes.length) {
    const fixture = JSON.parse(await readFile(demoContentFile, 'utf8')).content;
    const notes = payload.notes.map((note) => {
      const canonical = note.source?.id === `zhihu-${fixture.ContentID}`;
      const title = canonical ? fixture.Title : note.source?.title;
      const summary = canonical ? fixture.ContentText : note.source?.summary;
      return {
        随记原话: note.text,
        ...(hasText(title) ? { 阅读标题: title } : {}),
        ...(hasText(summary) ? { 阅读摘要: [...summary].slice(0, 550).join('') } : {}),
        ...(note.newlyReferenced === true ? { 本轮新增引用: true } : {}),
      };
    });
    references = `【阅读参考，仅作背景】\n${JSON.stringify(notes)}`;
  }
  if (payload.intent === 'message' && references) messages.push({ role: 'user', content: references });
  messages.push(...payload.history.map(({ role, content }) => ({ role, content })));
  const current = payload.intent === 'message' ? payload.message
    : [payload.intent === 'opening' && !references ? startMessages.emptyOpening : startMessages[payload.intent], references].filter(Boolean).join('\n\n');
  messages.push({ role: 'user', content: current });
  return messages;
}

async function* sseData(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let lines = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let newline;
      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('data:')) lines.push(line.slice(5).replace(/^ /, ''));
        if (line === '' && lines.length) {
          yield lines.join('\n');
          lines = [];
        }
      }
      if (done) break;
    }
    if (buffer.startsWith('data:')) lines.push(buffer.slice(5).trimStart());
    if (lines.length) yield lines.join('\n');
  } finally {
    try { await reader.cancel(); } catch { /* The upstream may already be closed. */ }
    reader.releaseLock();
  }
}

function upstreamError(status, code) {
  if (status === 429 || String(code) === '30001' || code === 'rate_limit_exceeded' || code === 'insufficient_quota') return errors.rate;
  if (status === 401 || status === 403 || String(code) === '20001' || code === 'invalid_api_key') {
    keyringSecret = undefined;
    return errors.auth;
  }
  return errors.response;
}

function readErrorCode(body) {
  return body?.error?.code ?? body?.Code ?? body?.code;
}

export function createCompanionChat({ fetchUpstream = fetch, getSecret = readZhihuSecret, timeoutMs = 45000 } = {}) {
  return async (req, res) => {
    const host = req.headers.host?.toLowerCase();
    const port = req.socket.localPort;
    const knownHost = ['127.0.0.1', 'localhost'].some((loopback) => host === `${loopback}:${port}` || (port === 80 && host === loopback));
    if (!knownHost || (req.headers.origin && req.headers.origin !== `http://${host}`)) {
      publicError(res, errors.origin, false);
      return;
    }

    const disconnected = new AbortController();
    const onClose = () => { if (!res.writableEnded) disconnected.abort(); };
    res.once('close', onClose);
    const deadline = AbortSignal.timeout(timeoutMs);
    const signal = AbortSignal.any([deadline, disconnected.signal]);
    let streamed = false;
    try {
      const messages = await buildMessages(await readRequest(req));
      const secret = await getSecret();
      signal.throwIfAborted();
      if (!secret) throw errors.config;

      const upstream = await fetchUpstream(endpoint, {
        method: 'POST', redirect: 'error', signal,
        headers: {
          Authorization: `Bearer ${secret}`,
          'X-Request-Timestamp': String(Math.floor(Date.now() / 1000)),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: 'zhida-fast-1p5', messages, stream: true }),
      });
      if (!upstream.ok || !upstream.body || !upstream.headers.get('content-type')?.includes('text/event-stream')) {
        const failure = await upstream.json().catch(() => null);
        throw upstreamError(upstream.status, readErrorCode(failure));
      }

      let leadingWhitespace = '';
      for await (const event of sseData(upstream.body)) {
        if (event.trim() === '[DONE]') {
          if (!streamed) throw errors.stream;
          res.end('{"type":"done"}\n');
          return;
        }
        let chunk;
        try { chunk = JSON.parse(event); } catch { throw errors.stream; }
        if (chunk.error || chunk.choices?.some((choice) => choice.finish_reason === 'error')) {
          throw upstreamError(upstream.status, readErrorCode(chunk));
        }
        const text = chunk.choices?.find((choice) => (choice.index ?? 0) === 0)?.delta?.content;
        if (typeof text !== 'string' || !text.length) continue;
        if (!streamed && !text.trim()) {
          leadingWhitespace += text;
          continue;
        }
        if (!streamed) {
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
          streamed = true;
        }
        res.write(`${JSON.stringify({ type: 'delta', text: leadingWhitespace + text })}\n`);
        leadingWhitespace = '';
      }
      throw errors.stream;
    } catch (failure) {
      if (!disconnected.signal.aborted) {
        publicError(res, deadline.aborted ? errors.timeout : Array.isArray(failure) ? failure : streamed ? errors.stream : errors.network, streamed);
      }
    } finally {
      res.off('close', onClose);
    }
  };
}
