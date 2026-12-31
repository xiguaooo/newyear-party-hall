use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::models::{LlmSettings, Settings};
use crate::storage::read_json_file;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LlmChatResponse {
    pub content: String,
    pub model: String,
}

fn curl_escape(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', " ")
        .replace('\r', " ")
}

pub fn chat_completions_url(base_url: &str) -> Result<String, String> {
    let raw = base_url.trim().trim_end_matches('/');
    if raw.is_empty() {
        return Err("LLM 接口地址为空".into());
    }
    let lower = raw.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://")) {
        return Err("LLM 接口地址必须以 https:// 或 http:// 开头".into());
    }
    if lower.starts_with("http://")
        && !(lower.starts_with("http://127.0.0.1") || lower.starts_with("http://localhost"))
    {
        return Err("公网 LLM 接口请使用 https://，避免 API Key 在网络中被明文截获（本机 127.0.0.1 / localhost 除外）".into());
    }
    if lower.ends_with("/chat/completions") {
        Ok(raw.to_string())
    } else {
        Ok(format!("{raw}/chat/completions"))
    }
}

pub fn extract_chat_content(value: &Value) -> Result<String, String> {
    if let Some(msg) = value
        .get("choices")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first())
    {
        if let Some(text) = msg.pointer("/message/content").and_then(|v| v.as_str()) {
            return Ok(text.trim().to_string());
        }
        if let Some(text) = msg.get("text").and_then(|v| v.as_str()) {
            return Ok(text.trim().to_string());
        }
    }
    if let Some(err) = value.get("error") {
        let message = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("接口返回错误");
        let short: String = message.chars().take(300).collect();
        return Err(format!("LLM 接口错误：{short}"));
    }
    Err("LLM 响应中没有找到 choices[0].message.content".into())
}

pub fn strip_code_fences(text: &str) -> String {
    let mut s = text.trim();
    if let Some(rest) = s.strip_prefix("```json") {
        s = rest.trim();
    } else if let Some(rest) = s.strip_prefix("```") {
        s = rest.trim();
    }
    if let Some(rest) = s.strip_suffix("```") {
        s = rest.trim();
    }
    s.to_string()
}

fn run_curl_chat(llm: &LlmSettings, system_prompt: &str, prompt: &str, json_mode: bool) -> Result<String, String> {
    if prompt.trim().is_empty() {
        return Err("提示词不能为空".into());
    }
    if prompt.len() > 32_000 {
        return Err("单次提示词过长，请控制在 3 万字节以内".into());
    }
    let url = chat_completions_url(&llm.base_url)?;
    let key = llm.api_key.trim();
    if key.is_empty() {
        return Err("未配置 LLM API Key，请在配置端「全局设置 → AI 大模型与语音」中填写并保存".into());
    }

    let mut payload = json!({
        "model": llm.model.trim(),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt}
        ],
        "temperature": llm.temperature.clamp(0.0, 2.0),
        "max_tokens": if json_mode { 6000 } else { 2200 },
        "stream": false
    });
    if json_mode {
        payload["response_format"] = json!({"type": "json_object"});
    }
    let body = serde_json::to_vec(&payload).map_err(|e| format!("构造 LLM 请求失败：{e}"))?;

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let cfg_path = std::env::temp_dir().join(format!("party_llm_{}_{nanos}.cfg", std::process::id()));
    let cfg = format!(
        "url = \"{}\"\nrequest = \"POST\"\nheader = \"Content-Type: application/json\"\nheader = \"Authorization: Bearer {}\"\nconnect-timeout = 10\nmax-time = {}\n",
        curl_escape(&url),
        curl_escape(key),
        if json_mode { llm.timeout_sec.clamp(60, 120) } else { llm.timeout_sec.clamp(15, 120) }
    );
    if fs::write(&cfg_path, cfg.as_bytes()).is_err() {
        return Err("创建临时 LLM 请求配置失败".into());
    }

    // Avoid --fail-with-body: curl shipped with older Windows 10 builds predates it.
    // Write HTTP status on the last line instead and surface API error bodies ourselves.
    let child = Command::new("curl")
        .arg("-sS")
        .arg("-w")
        .arg("\n%{http_code}")
        .arg("-K")
        .arg(&cfg_path)
        .arg("--data-binary")
        .arg("@-")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();

    let mut child = match child {
        Ok(c) => c,
        Err(err) => {
            let _ = fs::remove_file(&cfg_path);
            return Err(format!("无法启动系统 curl（macOS / Windows 10+ 通常自带 curl）：{err}"));
        }
    };
    if let Some(mut stdin) = child.stdin.take() {
        if let Err(err) = stdin.write_all(&body) {
            let _ = fs::remove_file(&cfg_path);
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("写入 LLM 请求数据失败：{err}"));
        }
    }
    let output = child.wait_with_output();
    let _ = fs::remove_file(&cfg_path);
    let output = output.map_err(|e| format!("等待 LLM 响应失败：{e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).into_owned();

    if !output.status.success() {
        let detail = if stdout.trim().is_empty() { stderr.trim() } else { stdout.trim() };
        let short: String = detail.chars().take(420).collect();
        return Err(format!("LLM 请求失败（curl 退出码 {:?}）：{}", output.status.code(), short));
    }

    let (body_text, http_status) = split_http_status(&stdout);
    let parsed: Result<Value, _> = serde_json::from_str(&body_text);
    if http_status.unwrap_or(200) >= 400 {
        if let Ok(v) = &parsed {
            if let Some(err_msg) = v.pointer("/error/message").and_then(|m| m.as_str()) {
                let short: String = err_msg.chars().take(300).collect();
                return Err(format!("LLM 接口错误（HTTP {}）：{short}", http_status.unwrap_or(0)));
            }
        }
        let short: String = body_text.trim().chars().take(260).collect();
        return Err(format!("LLM 接口返回 HTTP {}：{short}", http_status.unwrap_or(0)));
    }

    let value: Value = parsed.map_err(|e| {
        let short: String = body_text.chars().take(260).collect();
        format!("LLM 返回非 JSON 内容（{e}）：{short}")
    })?;
    extract_chat_content(&value)
}

fn split_http_status(raw: &str) -> (String, Option<u32>) {
    let trimmed = raw.trim_end();
    if let Some(pos) = trimmed.rfind('\n') {
        let tail = trimmed[pos + 1..].trim();
        if tail.len() == 3 && tail.bytes().all(|b| b.is_ascii_digit()) {
            return (trimmed[..pos].to_string(), tail.parse::<u32>().ok());
        }
    }
    (raw.to_string(), None)
}

pub fn llm_complete(
    config_dir: &Path,
    system_prompt: Option<&str>,
    prompt: &str,
    json_mode: bool,
) -> Result<LlmChatResponse, String> {
    let settings: Settings = read_json_file(&config_dir.join("settings.json"))?;
    let llm = settings.llm;
    if !llm.enabled {
        return Err("LLM 功能未启用：请在配置端「全局设置 → AI / LLM 接口」勾选启用并保存".into());
    }
    let system = system_prompt.unwrap_or(
        "你是 2027 校园元旦联欢会的资深导演、戏曲导赏人与幽默主持人。回答积极健康、适合青少年班级活动，避免低俗、攻击性和政治敏感内容。",
    );
    let content = run_curl_chat(&llm, system, prompt, json_mode)?;
    Ok(LlmChatResponse {
        content,
        model: llm.model,
    })
}


#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsrTranscribeResponse {
    pub text: String,
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut s = input.trim();
    if let Some(idx) = s.find(",") {
        if s[..idx].contains("base64") {
            s = &s[idx + 1..];
        }
    }
    let table = |b: u8| -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' | b'-' => Some(62),
            b'/' | b'_' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let mut acc: u32 = 0;
    let mut bits: u32 = 0;
    for b in s.bytes() {
        if b.is_ascii_whitespace() || b == b'=' {
            continue;
        }
        let v = table(b).ok_or_else(|| "音频 Base64 编码格式不正确".to_string())?;
        acc = (acc << 6) | (v as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((acc >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}

pub fn asr_transcribe(
    config_dir: &Path,
    audio_base64: &str,
    mime_type: Option<&str>,
) -> Result<AsrTranscribeResponse, String> {
    let settings: Settings = read_json_file(&config_dir.join("settings.json"))?;
    let llm = settings.llm;
    if !llm.enabled {
        return Err("语音云端能力未启用：请在配置端「全局设置 → AI 大模型与语音」勾选启用并保存".into());
    }
    let url = llm.asr_url.trim().trim_end_matches('/');
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://127.0.0.1") || lower.starts_with("http://localhost")) {
        return Err("ASR 接口请使用 https://（本机 127.0.0.1 / localhost 除外）".into());
    }
    let key = if !llm.asr_key.trim().is_empty() { llm.asr_key.trim() } else { llm.api_key.trim() };
    if key.is_empty() {
        return Err("未配置 ASR 密钥，请在「AI 大模型与语音」中填写 ASR 密钥或复用 API Key".into());
    }
    let bytes = decode_base64(audio_base64)?;
    if bytes.len() < 64 {
        return Err("录音时间太短，没听清内容——请靠近麦克风，按住说话至少 1 秒".into());
    }
    if bytes.len() > 24 * 1024 * 1024 {
        return Err("单次录音过大，请控制在 30 秒以内".into());
    }
    let mime = mime_type.unwrap_or("audio/webm").trim();
    let ext = if mime.contains("mp4") || mime.contains("m4a") || mime.contains("aac") {
        "m4a"
    } else if mime.contains("wav") {
        "wav"
    } else if mime.contains("ogg") {
        "ogg"
    } else {
        "webm"
    };
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let stem = format!("party_asr_{}_{nanos}", std::process::id());
    let audio_path = std::env::temp_dir().join(format!("{stem}.{ext}"));
    let cfg_path = std::env::temp_dir().join(format!("{stem}.cfg"));

    fs::write(&audio_path, &bytes).map_err(|e| format!("写入临时录音文件失败：{e}"))?;
    let is_deepseek_asr = lower.contains("api.deepseek.com") || lower.ends_with("/tools/asr");
    let max_time = if is_deepseek_asr { llm.timeout_sec.clamp(60, 180) } else { llm.timeout_sec.clamp(10, 120) };
    let cfg = format!(
        "url = \"{}\"\nheader = \"Authorization: Bearer {}\"\nconnect-timeout = 10\nmax-time = {}\n",
        curl_escape(url),
        curl_escape(key),
        max_time
    );
    if fs::write(&cfg_path, cfg.as_bytes()).is_err() {
        let _ = fs::remove_file(&audio_path);
        return Err("创建临时 ASR 请求配置失败".into());
    }

    let file_field = format!("file=@{};type={mime}", audio_path.display());
    let mut cmd = Command::new("curl");
    cmd.arg("-sS")
        .arg("-w")
        .arg("\n%{http_code}")
        .arg("-K")
        .arg(&cfg_path)
        .arg("-F")
        .arg(&file_field);
    // DeepSeek 官方 /v1/tools/asr 仅接收必填的 file 字段（多传 model/language 可能触发参数错误）
    if !is_deepseek_asr {
        if !llm.asr_model.trim().is_empty() {
            cmd.arg("-F").arg(format!("model={}", llm.asr_model.trim()));
        }
        cmd.arg("-F").arg("language=zh");
    }
    let output = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output();

    let _ = fs::remove_file(&audio_path);
    let _ = fs::remove_file(&cfg_path);

    let output = output.map_err(|e| format!("无法启动系统 curl 上传语音：{e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr).into_owned();
    if !output.status.success() {
        let detail = if stdout.trim().is_empty() { stderr.trim() } else { stdout.trim() };
        let short: String = detail.chars().take(420).collect();
        return Err(format!("ASR 语音识别请求失败（退出码 {:?}）：{}{}", output.status.code(), short, if is_deepseek_asr { "（DeepSeek ASR 要求 16 位 PCM WAV 或 Ogg Opus 音频）" } else { "" }));
    }
    let (body_text, http_status) = split_http_status(&stdout);
    let value: Value = serde_json::from_str(&body_text).map_err(|e| {
        let short: String = body_text.chars().take(240).collect();
        format!("ASR 返回非 JSON 内容（{e}）：{short}")
    })?;
    if http_status.unwrap_or(200) < 400 {
        if let Some(text) = value.get("text").and_then(|v| v.as_str()) {
            return Ok(AsrTranscribeResponse { text: text.trim().to_string() });
        }
    }
    if let Some(err) = value.pointer("/error/message").and_then(|v| v.as_str()) {
        let short: String = err.chars().take(260).collect();
        return Err(format!("ASR 接口错误：{short}"));
    }
    let short: String = body_text.chars().take(200).collect();
    Err(format!("ASR 响应中没有 text 字段：{short}"))
}
