use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::models::is_safe_media_path;
use crate::storage::absolutize;

const MAX_HEADER_BYTES: usize = 32 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportedMedia {
    pub media_path: String,
    pub file_name: String,
    pub size_bytes: u64,
}

/// The deployment root is the parent directory of `config/`, matching the
/// portable layout: `config/`, `media/`, `logs/`, and the executable.
pub fn party_root_for_config_dir(config_dir: &Path) -> PathBuf {
    let abs = absolutize(config_dir);
    abs.parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| abs.clone())
}

pub fn media_root_for_config_dir(config_dir: &Path) -> PathBuf {
    party_root_for_config_dir(config_dir).join("media")
}

/// Resolves a validated `media/...` path inside the deployment root, guarding
/// against traversal and symlink escapes.
pub fn resolve_media_path(config_dir: &Path, relative: &str) -> Result<PathBuf, String> {
    let normalized = relative.trim().replace('\\', "/");
    let rel = normalized.as_str();
    if !is_safe_media_path(rel) {
        return Err("媒体路径必须位于 media/ 目录内且使用相对路径".into());
    }
    let root = party_root_for_config_dir(config_dir);
    let media_root = root.join("media");
    fs::create_dir_all(&media_root)
        .map_err(|e| format!("创建媒体目录失败 ({}): {e}", media_root.display()))?;
    let canon_root = fs::canonicalize(&media_root)
        .map_err(|e| format!("解析媒体目录失败 ({}): {e}", media_root.display()))?;
    let candidate = root.join(rel);
    if candidate.exists() {
        let canon = fs::canonicalize(&candidate)
            .map_err(|e| format!("解析媒体文件失败 ({}): {e}", candidate.display()))?;
        if !canon.starts_with(&canon_root) {
            return Err("媒体路径越界，已拒绝访问".into());
        }
        return Ok(canon);
    }
    let mut ancestor = candidate.parent();
    while let Some(dir) = ancestor {
        if dir.exists() {
            let canon_dir = fs::canonicalize(dir)
                .map_err(|e| format!("解析媒体目录失败 ({}): {e}", dir.display()))?;
            if !canon_dir.starts_with(&canon_root) {
                return Err("媒体路径越界，已拒绝访问".into());
            }
            break;
        }
        ancestor = dir.parent();
    }
    Ok(candidate)
}

fn sanitize_stem(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '-' || *c == '_')
        .take(48)
        .collect();
    if cleaned.is_empty() {
        "media".into()
    } else {
        cleaned
    }
}

fn media_kind_spec(kind: &str) -> Result<(&'static str, &'static [&'static str]), String> {
    match kind {
        "video" => Ok((
            "media/videos",
            &["mp4", "webm", "mov", "mkv", "m4v", "avi"],
        )),
        "audio" => Ok((
            "media/audio",
            &["mp3", "wav", "m4a", "aac", "ogg", "oga", "flac"],
        )),
        "cover" | "image" => Ok(("media/covers", &["jpg", "jpeg", "png", "webp", "gif", "svg", "bmp"])),
        _ => Err(format!("未知媒体类型：{kind}")),
    }
}

/// Copies a local media file into `media/{videos,audio,covers}` and returns
/// the relative path stored in `programs.json`.
pub fn import_media_file(
    config_dir: &Path,
    source_path: &str,
    kind: &str,
    stem_hint: Option<&str>,
) -> Result<ImportedMedia, String> {
    let source = Path::new(source_path.trim());
    if source_path.trim().is_empty() {
        return Err("请提供媒体文件路径".into());
    }
    if !source.is_file() {
        return Err(format!("找不到媒体文件：{}", source.display()));
    }
    let (subdir, allowed) = media_kind_spec(kind.trim())?;
    let ext = source
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if ext.is_empty() || !allowed.contains(&ext.as_str()) {
        return Err(format!(
            "不支持的{}格式：{}（支持：{}）",
            match kind.trim() {
                "video" => "视频",
                "audio" => "音频",
                _ => "封面图片",
            },
            if ext.is_empty() { "无扩展名" } else { &ext },
            allowed.join(" / ")
        ));
    }
    let raw_stem = stem_hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| source.file_stem().and_then(|s| s.to_str()).map(|s| s.to_string()))
        .unwrap_or_else(|| "media".into());
    let stem = sanitize_stem(&raw_stem);
    let dir_rel = subdir;
    let dest_dir = party_root_for_config_dir(config_dir).join(dir_rel);
    fs::create_dir_all(&dest_dir)
        .map_err(|e| format!("创建媒体目录失败 ({}): {e}", dest_dir.display()))?;

    let mut seq = 1u32;
    loop {
        let file_name = if seq == 1 {
            format!("{stem}.{ext}")
        } else {
            format!("{stem}_{seq}.{ext}")
        };
        let rel = format!("{dir_rel}/{file_name}");
        let dest = resolve_media_path(config_dir, &rel)?;
        if !dest.exists() {
            if let Ok(meta) = fs::metadata(source) {
                if meta.len() == 0 {
                    return Err("媒体文件为空（0 字节），请检查文件是否完整".into());
                }
            }
            fs::copy(source, &dest)
                .map_err(|e| format!("复制媒体文件失败 ({}): {e}", dest.display()))?;
            let size_bytes = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
            return Ok(ImportedMedia {
                media_path: rel,
                file_name,
                size_bytes,
            });
        }
        seq += 1;
        if seq > 999 {
            return Err("同名媒体文件过多，请指定不同的文件名前缀".into());
        }
    }
}

fn mime_for(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mkv" => "video/x-matroska",
        "avi" => "video/x-msvideo",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "ogg" | "oga" => "audio/ogg",
        "flac" => "audio/flac",
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> Result<String, ()> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return Err(());
            }
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).map_err(|_| ())?;
            let value = u8::from_str_radix(hex, 16).map_err(|_| ())?;
            out.push(value);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| ())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RangeSpec {
    None,
    Partial { start: u64, end: u64 },
    Unsatisfiable,
}

fn parse_range(header: &str, len: u64) -> RangeSpec {
    let val = header.trim();
    let Some(rest) = val.strip_prefix("bytes=") else {
        return RangeSpec::None;
    };
    let spec = rest.split(',').next().unwrap_or("").trim();
    let Some((start_raw, end_raw)) = spec.split_once('-') else {
        return RangeSpec::Unsatisfiable;
    };
    if len == 0 {
        return RangeSpec::Unsatisfiable;
    }
    if start_raw.trim().is_empty() {
        let suffix: u64 = match end_raw.trim().parse() {
            Ok(n) if n > 0 => n,
            _ => return RangeSpec::Unsatisfiable,
        };
        let start = len.saturating_sub(suffix);
        return RangeSpec::Partial {
            start,
            end: len - 1,
        };
    }
    let start: u64 = match start_raw.trim().parse() {
        Ok(n) => n,
        Err(_) => return RangeSpec::Unsatisfiable,
    };
    if start >= len {
        return RangeSpec::Unsatisfiable;
    }
    let end = if end_raw.trim().is_empty() {
        len - 1
    } else {
        match end_raw.trim().parse::<u64>() {
            Ok(n) => n.min(len - 1),
            Err(_) => return RangeSpec::Unsatisfiable,
        }
    };
    if end < start {
        return RangeSpec::Unsatisfiable;
    }
    RangeSpec::Partial { start, end }
}

fn respond_simple(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
}

fn handle_client(mut stream: TcpStream, root: &Arc<RwLock<PathBuf>>) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut first_line = String::new();
    if reader.read_line(&mut first_line)? == 0 {
        return Ok(());
    }
    let mut header_bytes = first_line.len();
    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line)?;
        if n == 0 {
            break;
        }
        header_bytes += n;
        if header_bytes > MAX_HEADER_BYTES {
            respond_simple(&mut stream, "431 Request Header Fields Too Large", "请求头过大");
            return Ok(());
        }
        let trimmed = line.trim_end_matches(['\r', '\n']);
        if trimmed.is_empty() {
            break;
        }
        if let Some((name, value)) = trimmed.split_once(':') {
            if name.trim().eq_ignore_ascii_case("range") {
                range_header = Some(value.trim().to_string());
            }
        }
    }

    let parts: Vec<&str> = first_line.split_whitespace().collect();
    if parts.len() < 2 {
        respond_simple(&mut stream, "400 Bad Request", "请求格式错误");
        return Ok(());
    }
    let method = parts[0];
    let target = parts[1];

    if method == "OPTIONS" {
        let resp = "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        stream.write_all(resp.as_bytes())?;
        return Ok(());
    }
    if method != "GET" && method != "HEAD" {
        respond_simple(&mut stream, "405 Method Not Allowed", "仅支持只读访问");
        return Ok(());
    }

    let raw_path = target.split('?').next().unwrap_or("");
    let decoded = match percent_decode(raw_path) {
        Ok(p) => p,
        Err(_) => {
            respond_simple(&mut stream, "400 Bad Request", "路径编码错误");
            return Ok(());
        }
    };
    let normalized_rel = decoded.replace('\\', "/");
    let rel = normalized_rel.trim_start_matches('/');
    if !is_safe_media_path(rel) {
        respond_simple(&mut stream, "403 Forbidden", "仅允许访问 media/ 目录下的相对路径");
        return Ok(());
    }
    let root_dir = root
        .read()
        .map(|g| g.clone())
        .unwrap_or_else(|_| PathBuf::new());
    let media_root = root_dir.join("media");
    let Ok(canon_media) = fs::canonicalize(&media_root) else {
        respond_simple(&mut stream, "404 Not Found", "媒体目录不存在");
        return Ok(());
    };
    let candidate = root_dir.join(rel);
    let Ok(canon_file) = fs::canonicalize(&candidate) else {
        respond_simple(&mut stream, "404 Not Found", "媒体文件不存在");
        return Ok(());
    };
    if !canon_file.starts_with(&canon_media) {
        respond_simple(&mut stream, "403 Forbidden", "媒体路径越界");
        return Ok(());
    }
    let meta = match fs::metadata(&canon_file) {
        Ok(m) if m.is_file() => m,
        _ => {
            respond_simple(&mut stream, "404 Not Found", "媒体文件不存在");
            return Ok(());
        }
    };
    let len = meta.len();
    let mime = mime_for(&canon_file);
    let range = range_header
        .as_deref()
        .map(|h| parse_range(h, len))
        .unwrap_or(RangeSpec::None);

    match range {
        RangeSpec::Unsatisfiable => {
            let resp = format!(
                "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{len}\r\nAccept-Ranges: bytes\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
            );
            stream.write_all(resp.as_bytes())?;
            return Ok(());
        }
        RangeSpec::None => {
            let (status, body_len) = (
                "200 OK",
                len,
            );
            let headers = format!(
                "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Length: {body_len}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
            );
            stream.write_all(headers.as_bytes())?;
            if method == "GET" && body_len > 0 {
                let file = File::open(&canon_file)?;
                std::io::copy(&mut file.take(body_len), &mut stream)?;
            }
        }
        RangeSpec::Partial { start, end } => {
            let body_len = end - start + 1;
            let headers = format!(
                "HTTP/1.1 206 Partial Content\r\nContent-Type: {mime}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {start}-{end}/{len}\r\nContent-Length: {body_len}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Range, Content-Length, Accept-Ranges\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n"
            );
            stream.write_all(headers.as_bytes())?;
            if method == "GET" && body_len > 0 {
                let mut file = File::open(&canon_file)?;
                file.seek(SeekFrom::Start(start))?;
                std::io::copy(&mut file.take(body_len), &mut stream)?;
            }
        }
    }
    let _ = stream.flush();
    Ok(())
}

/// Loopback-only static media server rooted at the deployment directory. Only
/// files under `media/` are ever served, with Range/206 support for seeking.
pub struct MediaServer {
    base_url: String,
    root: Arc<RwLock<PathBuf>>,
}

impl MediaServer {
    pub fn start(root: PathBuf) -> Result<Self, String> {
        let listener = TcpListener::bind(("127.0.0.1", 0))
            .map_err(|e| format!("启动本地媒体服务失败: {e}"))?;
        let addr = listener
            .local_addr()
            .map_err(|e| format!("读取媒体服务端口失败: {e}"))?;
        let root_shared = Arc::new(RwLock::new(root));
        let thread_root = Arc::clone(&root_shared);
        thread::Builder::new()
            .name("party-media-server".into())
            .spawn(move || {
                for incoming in listener.incoming() {
                    match incoming {
                        Ok(stream) => {
                            let root_ref = Arc::clone(&thread_root);
                            let _ = thread::Builder::new()
                                .name("party-media-conn".into())
                                .spawn(move || {
                                    let _ = handle_client(stream, &root_ref);
                                });
                        }
                        Err(_) => continue,
                    }
                }
            })
            .map_err(|e| format!("启动媒体服务线程失败: {e}"))?;
        Ok(Self {
            base_url: format!("http://127.0.0.1:{}/", addr.port()),
            root: root_shared,
        })
    }

    pub fn base_url(&self) -> String {
        self.base_url.clone()
    }

    pub fn set_root(&self, root: PathBuf) {
        if let Ok(mut guard) = self.root.write() {
            *guard = root;
        }
    }
}
