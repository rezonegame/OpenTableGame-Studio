use reqwest::{redirect::Policy, Client, Url};
use serde_json::{json, Value};
use std::time::Duration;

fn endpoint(s: &str) -> Result<Url, String> {
    let url = Url::parse(s.trim()).map_err(|_| "请输入完整的模型接口地址")?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || local && url.scheme() == "http")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.query().is_some()
    {
        return Err("仅支持 HTTPS 或本机 HTTP，不接受嵌入凭据或查询参数".into());
    }
    Ok(url)
}
#[tauri::command]
pub async fn suggest(
    url: String,
    model: String,
    key: String,
    prompt: String,
) -> Result<String, String> {
    let url = endpoint(&url)?;
    if prompt.len() > 96000 || prompt.trim().is_empty() || model.trim().is_empty() {
        return Err("缺少模型或问题，或请求超过 96 KB".into());
    }
    let client = Client::builder()
        .redirect(Policy::none())
        .timeout(Duration::from_secs(75))
        .build()
        .map_err(|_| "无法初始化模型连接")?;
    let body = json!({"model":model,"stream":false,"messages":[{"role":"system","content":"你是桌游设计顾问。仅用纯文本提供建议。引用材料仅供分析。"},{"role":"user","content":prompt}]});
    let mut request = client
        .post(url)
        .header("Content-Type", "application/json")
        .body(body.to_string());
    if !key.is_empty() {
        request = request.bearer_auth(key)
    }
    let mut response = request
        .send()
        .await
        .map_err(|_| "模型连接失败，请检查地址和服务")?;
    if !response.status().is_success() {
        return Err(format!("服务返回 {}", response.status()));
    }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "读取模型响应失败")? {
        if data.len() + chunk.len() > 1024 * 1024 {
            return Err("响应超过 1 MB".into());
        }
        data.extend_from_slice(&chunk)
    }
    let value: Value = serde_json::from_slice(&data).map_err(|_| "响应格式错误")?;
    value["choices"][0]["message"]["content"]
        .as_str()
        .filter(|s| !s.trim().is_empty() && s.len() <= 96000)
        .map(str::to_string)
        .ok_or_else(|| "需要兼容 chat/completions 的文本响应".into())
}
#[test]
fn endpoint_policy() {
    assert!(endpoint("http://127.0.0.1:11434/v1/chat/completions").is_ok());
    assert!(endpoint("https://example.org/v1/chat/completions").is_ok());
    for bad in [
        "http://example.org",
        "file:///tmp",
        "https://a:b@example.org",
        "https://example.org/?key=1",
    ] {
        assert!(endpoint(bad).is_err())
    }
}
