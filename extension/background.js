const ORIGIN = "http://127.0.0.1:4181";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "samepage-api" || sender.id !== chrome.runtime.id || !sender.tab) return;
  callLocal(message.path, message.method, message.body)
    .then(sendResponse)
    .catch((error) => sendResponse({ ok: false, status: 0, error: error.message || "无法连接本机 SamePage" }));
  return true;
});

async function callLocal(path, method, body) {
  if (typeof path !== "string" || !path.startsWith("/api/")) {
    return { ok: false, status: 400, error: "只访问本机阅读接口" };
  }
  const verb = method || "GET";
  const headers = { Accept: "application/json" };
  const session = await loadSession();
  if (session) headers.Cookie = `samepage_session=${session}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(ORIGIN + path, {
      method: verb,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
    });
  } catch {
    return { ok: false, status: 0, error: "本机 SamePage 没有打开。请先在项目里启动服务，再刷新这个知乎页面。" };
  }
  await rememberSession(response);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { ok: false, status: response.status, error: data.message || data.error || "本机服务没有完成这次记录", data };
  }
  return { ok: true, status: response.status, data };
}

async function loadSession() {
  const stored = await chrome.storage.local.get("session");
  try {
    const cookie = await chrome.cookies.get({ url: `${ORIGIN}/`, name: "samepage_session" });
    if (cookie?.value) return cookie.value;
  } catch { /* The stored session still keeps this browser profile on one reader. */ }
  return stored.session || "";
}

async function rememberSession(response) {
  const lines = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  for (const line of lines) {
    const match = /^samepage_session=([^;]+)/.exec(line);
    if (!match) continue;
    const value = match[1];
    await chrome.storage.local.set({ session: value });
    try {
      await chrome.cookies.set({
        url: `${ORIGIN}/`,
        name: "samepage_session",
        value,
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        expirationDate: Math.floor(Date.now() / 1000) + 2592000,
      });
    } catch { /* Extension storage still reuses the session on the next request. */ }
  }
}
