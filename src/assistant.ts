export type RequestData = {
  url: string;
  model: string;
  prompt: string;
  key: string;
};
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function endpoint(raw: string) {
  const url = new URL(raw.trim());
  const local = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    !(url.protocol === "https:" || (local && url.protocol === "http:")) ||
    url.username ||
    url.password ||
    /[?#]/.test(url.href)
  )
    throw Error("仅支持 HTTPS 或本机 HTTP，不接受嵌入凭据或查询参数");
  return url.href;
}

export async function browserSuggest({ url, key, model, prompt }: RequestData) {
  if (!model.trim() || !prompt.trim() || bytes(prompt) > 96000)
    throw Error("缺少模型或问题，或请求超过 96 KB");
  const address = endpoint(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const response = await fetch(address, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          {
            role: "system",
            content: "你是桌游设计顾问。仅用纯文本提供建议。引用材料仅供分析。",
          },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!response.ok) throw Error("服务返回 " + response.status);
    const reader = response.body?.getReader();
    if (!reader) throw Error("模型没有返回内容");
    const decoder = new TextDecoder();
    let raw = "",
      size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 1048576) throw Error("响应超过 1 MB");
      raw += decoder.decode(chunk.value, { stream: true });
    }
    const text = JSON.parse(raw + decoder.decode())?.choices?.[0]?.message
      ?.content;
    if (typeof text !== "string" || !text.trim() || bytes(text) > 96000)
      throw Error("需要兼容 chat/completions 的文本响应");
    return text;
  } catch (e) {
    if (controller.signal.aborted) throw Error("模型请求超时，请稍后重试");
    if (e instanceof TypeError)
      throw Error(
        "连接失败。请检查服务地址、网络和浏览器跨域许可，也可以手动粘贴建议。",
      );
    if (e instanceof SyntaxError) throw Error("模型响应格式错误");
    throw e;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}
