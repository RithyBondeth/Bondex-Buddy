//! Two-way Pet <-> AI Agent bridge:
//! 1. Live agent message alerts + custom `--buddy-alert` CLI triggers + optional macOS banners.
//! 2. Opt-in interactive permission approvals (`Allow` / `Deny` / `In app`) directly from the pet.
//! 3. Quick Ask / Reply prompt dispatch to local agent CLIs (Claude Code, Codex, Gemini CLI,
//!    with graceful copy-and-focus handoff for GUI-only agents like Antigravity and Cursor).

use std::{
    collections::HashSet,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{
        Mutex,
        atomic::{AtomicU64, Ordering},
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

const ALERT_MARKER: &str = "--buddy-alert";
const MESSAGE_ALERTS_OPT_IN: &str = "message-alerts-opt-in";
const APPROVALS_OPT_IN: &str = "interactive-approvals-opt-in";
const NATIVE_NOTIF_OPT_IN: &str = "native-notifications-opt-in";
const HEARTBEAT_FILE: &str = ".app-heartbeat";

const ALERT_TTL_MS: u64 = 5 * 60_000;
const APPROVAL_TIMEOUT_MS: u64 = 45_000;
const HEARTBEAT_FRESH_MS: u64 = 12_000;
const PROMPT_TIMEOUT_SECS: u64 = 120;
const MAX_ALERTS: usize = 12;
const MAX_EXCHANGES: usize = 12;
const MAX_PROMPT_CHARS: usize = 4000;
const MAX_REPLY_BYTES: usize = 64 * 1024;
const SNIPPET_TAIL_BYTES: u64 = 96 * 1024;

static SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BridgePrefs {
    pub message_alerts: bool,
    pub interactive_approvals: bool,
    pub native_notifications: bool,
    pub alert_command: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentAlert {
    pub id: String,
    pub agent: Option<String>,
    pub session: Option<String>,
    pub project: Option<String>,
    pub title: String,
    pub message: String,
    pub level: String,
    pub created_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalRequest {
    pub id: String,
    pub agent: String,
    pub session: String,
    pub project: String,
    pub tool: String,
    pub summary: String,
    pub created_at: u64,
    pub expires_at: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ApprovalResponse {
    decision: String,
    decided_at: u64,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentCliCapability {
    pub agent: String,
    pub can_prompt: bool,
    pub mode: String,
    pub detail: String,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PromptExchange {
    pub id: String,
    pub agent: String,
    pub session: Option<String>,
    pub project: Option<String>,
    pub prompt: String,
    pub reply: Option<String>,
    pub status: String,
    pub created_at: u64,
    pub finished_at: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeSnapshot {
    pub prefs: BridgePrefs,
    pub capabilities: Vec<AgentCliCapability>,
    pub approvals: Vec<ApprovalRequest>,
    pub alerts: Vec<AgentAlert>,
    pub exchanges: Vec<PromptExchange>,
}

#[derive(Default)]
pub struct BridgeState {
    exchanges: Mutex<Vec<PromptExchange>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn next_id(prefix: &str) -> String {
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{}-{}-{seq}", now_ms(), std::process::id())
}

fn valid_id(raw: &str) -> bool {
    !raw.is_empty()
        && raw.len() <= 80
        && raw
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

fn alerts_dir(folder: &Path) -> PathBuf {
    folder.join("alerts")
}

fn approvals_dir(folder: &Path) -> PathBuf {
    folder.join("approvals")
}

pub fn message_alerts_enabled(folder: &Path) -> bool {
    folder.join(MESSAGE_ALERTS_OPT_IN).is_file()
}

pub fn interactive_approvals_enabled(folder: &Path) -> bool {
    folder.join(APPROVALS_OPT_IN).is_file()
}

pub fn native_notifications_enabled(folder: &Path) -> bool {
    folder.join(NATIVE_NOTIF_OPT_IN).is_file()
}

fn set_flag(folder: &Path, name: &str, enabled: bool) -> Result<(), String> {
    let path = folder.join(name);
    if enabled {
        crate::clipboard::private_write(&path, b"enabled")
    } else if let Err(error) = fs::remove_file(path)
        && error.kind() != std::io::ErrorKind::NotFound
    {
        Err(error.to_string())
    } else {
        Ok(())
    }
}

pub fn alert_cli_example() -> String {
    let exe = std::env::current_exe()
        .ok()
        .and_then(|p| p.to_str().map(str::to_string))
        .unwrap_or_else(|| "Bondex-Buddy".into());
    #[cfg(windows)]
    return format!(
        "& '{}' {ALERT_MARKER} \"Build finished!\" --level success",
        exe.replace('\'', "''")
    );
    #[cfg(not(windows))]
    format!(
        "'{}' {ALERT_MARKER} \"Build finished!\" --level success",
        exe.replace('\'', "'\\''")
    )
}

pub fn read_prefs(folder: &Path) -> BridgePrefs {
    BridgePrefs {
        message_alerts: message_alerts_enabled(folder),
        interactive_approvals: interactive_approvals_enabled(folder),
        native_notifications: native_notifications_enabled(folder),
        alert_command: alert_cli_example(),
    }
}

/// Sanitize arbitrary markdown/text into a crisp single-line preview suitable for a pet bubble.
pub fn clean_snippet(raw: &str, max_chars: usize) -> String {
    let mut out = String::new();
    let mut prev_space = true;
    for ch in raw.chars() {
        if ch.is_control() && !matches!(ch, '\n' | '\r' | '\t') {
            continue;
        }
        let mapped = match ch {
            '\n' | '\r' | '\t' => ' ',
            '`' | '*' | '#' => continue,
            other => other,
        };
        if mapped.is_whitespace() {
            if !prev_space {
                out.push(' ');
                prev_space = true;
            }
        } else {
            out.push(mapped);
            prev_space = false;
        }
        if out.chars().count() >= max_chars {
            break;
        }
    }
    let trimmed = out.trim();
    if trimmed.chars().count() >= max_chars {
        let shortened: String = trimmed.chars().take(max_chars.saturating_sub(1)).collect();
        format!("{}…", shortened.trim_end())
    } else {
        trimmed.to_string()
    }
}

fn clean_label(raw: &str, max: usize) -> String {
    raw.chars()
        .filter(|c| !c.is_control())
        .take(max)
        .collect::<String>()
        .trim()
        .to_string()
}

/// Extract a compact human-readable description of a permission or tool request from hook JSON.
pub fn summarize_tool_request(value: &Value) -> (String, String) {
    let tool = value["tool_name"]
        .as_str()
        .or_else(|| value["toolCall"]["name"].as_str())
        .map(|s| clean_label(s, 48))
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Permission".into());
    let input = if !value["tool_input"].is_null() {
        &value["tool_input"]
    } else if !value["toolCall"]["args"].is_null() {
        &value["toolCall"]["args"]
    } else {
        &Value::Null
    };
    let detail = input["command"]
        .as_str()
        .or_else(|| input["cmd"].as_str())
        .or_else(|| input["CommandLine"].as_str())
        .or_else(|| input["file_path"].as_str())
        .or_else(|| input["path"].as_str())
        .or_else(|| input["Path"].as_str())
        .or_else(|| input["url"].as_str())
        .or_else(|| input["question"].as_str())
        .or_else(|| input["questions"][0]["question"].as_str())
        .or_else(|| value["message"].as_str())
        .map(|s| clean_snippet(s, 140))
        .filter(|s| !s.is_empty());
    let summary = match detail {
        Some(text) => format!("{tool}: {text}"),
        None => format!("Allow {tool}?"),
    };
    (tool, summary)
}

fn extract_text_from_content(content: &Value) -> Option<String> {
    if let Some(s) = content.as_str() {
        let cleaned = clean_snippet(s, 220);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }
    if let Some(arr) = content.as_array() {
        for part in arr.iter().rev() {
            let kind = part["type"].as_str().unwrap_or("");
            if matches!(kind, "" | "text" | "output_text")
                && let Some(text) = part["text"].as_str()
            {
                let cleaned = clean_snippet(text, 220);
                if !cleaned.is_empty() {
                    return Some(cleaned);
                }
            }
        }
    }
    None
}

fn read_tail_bytes(path: &Path) -> Option<Vec<u8>> {
    let mut file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len == 0 {
        return None;
    }
    let start = len.saturating_sub(SNIPPET_TAIL_BYTES);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut buf = Vec::new();
    file.take(SNIPPET_TAIL_BYTES).read_to_end(&mut buf).ok()?;
    Some(buf)
}

fn parse_reply_from_transcript(agent: &str, path: &Path) -> Option<String> {
    let raw = read_tail_bytes(path)?;
    for line in raw.split(|b| *b == b'\n').rev() {
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        match agent {
            "claude" => {
                if value["type"] == "assistant"
                    && let Some(text) = extract_text_from_content(&value["message"]["content"])
                {
                    return Some(text);
                }
            }
            "codex" => {
                if value["type"] == "event_msg"
                    && matches!(
                        value["payload"]["type"].as_str(),
                        Some("agent_message" | "task_complete")
                    )
                    && let Some(text) = value["payload"]["last_agent_message"]
                        .as_str()
                        .or_else(|| value["payload"]["message"].as_str())
                {
                    let cleaned = clean_snippet(text, 220);
                    if !cleaned.is_empty() {
                        return Some(cleaned);
                    }
                }
                if value["type"] == "response_item"
                    && value["payload"]["type"] == "message"
                    && value["payload"]["role"] == "assistant"
                    && let Some(text) = extract_text_from_content(&value["payload"]["content"])
                {
                    return Some(text);
                }
            }
            "antigravity" => {
                if value["type"] == "PLANNER_RESPONSE"
                    && let Some(text) = extract_text_from_content(&value["content"])
                {
                    return Some(text);
                }
            }
            "cursor" => {
                if value["role"] == "assistant"
                    && let Some(text) = extract_text_from_content(&value["content"])
                {
                    return Some(text);
                }
            }
            "gemini" => {
                if matches!(
                    value["type"].as_str(),
                    Some("gemini" | "model" | "assistant")
                ) && let Some(text) = extract_text_from_content(&value["content"])
                {
                    return Some(text);
                }
            }
            _ => {}
        }
    }
    None
}

fn locate_transcript(agent: &str, session: &str) -> Option<PathBuf> {
    if !valid_id(session) {
        return None;
    }
    let home = dirs::home_dir()?;
    match agent {
        "antigravity" => {
            let p = home
                .join(".gemini/antigravity/brain")
                .join(session)
                .join(".system_generated/logs/transcript.jsonl");
            p.is_file().then_some(p)
        }
        "claude" => {
            let root = std::env::var_os("CLAUDE_CONFIG_DIR")
                .filter(|v| !v.is_empty())
                .map(PathBuf::from)
                .unwrap_or_else(|| home.join(".claude"))
                .join("projects");
            let target = format!("{session}.jsonl");
            for dir in fs::read_dir(root).ok()?.flatten() {
                let candidate = dir.path().join(&target);
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
            None
        }
        "cursor" => {
            let root = home.join(".cursor/projects");
            for dir in fs::read_dir(root).ok()?.flatten() {
                let nested = dir
                    .path()
                    .join("agent-transcripts")
                    .join(session)
                    .join(format!("{session}.jsonl"));
                if nested.is_file() {
                    return Some(nested);
                }
                let flat = dir
                    .path()
                    .join("agent-transcripts")
                    .join(format!("{session}.jsonl"));
                if flat.is_file() {
                    return Some(flat);
                }
            }
            None
        }
        _ => None,
    }
}

/// Extract a concise alert preview from a hook payload (and optionally its local transcript).
pub fn extract_hook_alert_message(
    agent: &str,
    event_name: &str,
    session: &str,
    value: &Value,
) -> Option<String> {
    if matches!(event_name, "Notification") {
        let title = value["title"].as_str().map(|s| clean_snippet(s, 60));
        let msg = value["message"].as_str().map(|s| clean_snippet(s, 180));
        return match (
            title.filter(|s| !s.is_empty()),
            msg.filter(|s| !s.is_empty()),
        ) {
            (Some(t), Some(m)) => Some(format!("{t} — {m}")),
            (None, Some(m)) => Some(m),
            (Some(t), None) => Some(t),
            _ => None,
        };
    }
    if matches!(event_name, "PermissionRequest") {
        return Some(summarize_tool_request(value).1);
    }
    if matches!(event_name, "PreToolUse" | "BeforeTool" | "preToolUse") {
        let (_, summary) = summarize_tool_request(value);
        return Some(summary);
    }
    if matches!(event_name, "StopFailure") {
        return value["error"]
            .as_str()
            .or_else(|| value["message"].as_str())
            .map(|s| clean_snippet(s, 180))
            .filter(|s| !s.is_empty())
            .or_else(|| Some("Turn stopped with an error.".into()));
    }
    if matches!(event_name, "Stop" | "stop" | "AfterAgent") {
        if let Some(inline) = value["last_assistant_message"]
            .as_str()
            .or_else(|| value["prompt_response"].as_str())
            .or_else(|| value["response"].as_str())
            .or_else(|| value["message"].as_str())
            .map(|s| clean_snippet(s, 220))
            .filter(|s| !s.is_empty())
        {
            return Some(inline);
        }
        if let Some(path) = value["transcript_path"].as_str()
            && let Some(text) = parse_reply_from_transcript(agent, Path::new(path))
        {
            return Some(text);
        }
        if let Some(located) = locate_transcript(agent, session)
            && let Some(text) = parse_reply_from_transcript(agent, &located)
        {
            return Some(text);
        }
    }
    None
}

pub fn write_alert(folder: &Path, alert: &AgentAlert) -> Result<(), String> {
    let dir = alerts_dir(folder);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec(alert).map_err(|e| e.to_string())?;
    crate::clipboard::private_write(&dir.join(format!("{}.json", alert.id)), &bytes)?;
    prune_alerts(&dir, now_ms());
    Ok(())
}

fn prune_alerts(dir: &Path, now: u64) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut kept: Vec<(u64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read(&path) else {
            let _ = fs::remove_file(&path);
            continue;
        };
        match serde_json::from_slice::<AgentAlert>(&raw) {
            Ok(alert) if now.saturating_sub(alert.created_at) < ALERT_TTL_MS => {
                kept.push((alert.created_at, path));
            }
            _ => {
                let _ = fs::remove_file(&path);
            }
        }
    }
    kept.sort_by_key(|(ts, _)| std::cmp::Reverse(*ts));
    for (_, extra) in kept.into_iter().skip(MAX_ALERTS) {
        let _ = fs::remove_file(extra);
    }
}

pub fn list_alerts(folder: &Path, now: u64) -> Vec<AgentAlert> {
    let dir = alerts_dir(folder);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(raw) = fs::read(&path) else {
            continue;
        };
        if let Ok(alert) = serde_json::from_slice::<AgentAlert>(&raw) {
            if now.saturating_sub(alert.created_at) < ALERT_TTL_MS {
                items.push(alert);
            } else {
                let _ = fs::remove_file(&path);
            }
        }
    }
    items.sort_by_key(|a| std::cmp::Reverse(a.created_at));
    items.truncate(MAX_ALERTS);
    items
}

pub fn list_approvals(folder: &Path, now: u64) -> Vec<ApprovalRequest> {
    let dir = approvals_dir(folder);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".req.json") {
            continue;
        }
        let Ok(raw) = fs::read(&path) else {
            continue;
        };
        if let Ok(req) = serde_json::from_slice::<ApprovalRequest>(&raw) {
            if now < req.expires_at {
                items.push(req);
            } else {
                let _ = fs::remove_file(&path);
            }
        }
    }
    items.sort_by_key(|a| a.created_at);
    items
}

fn touch_heartbeat(folder: &Path) {
    let _ = fs::create_dir_all(folder);
    let _ = crate::clipboard::private_write(
        &folder.join(HEARTBEAT_FILE),
        now_ms().to_string().as_bytes(),
    );
}

fn app_is_alive(folder: &Path, now: u64) -> bool {
    let Ok(raw) = fs::read_to_string(folder.join(HEARTBEAT_FILE)) else {
        return false;
    };
    raw.trim()
        .parse::<u64>()
        .is_ok_and(|ts| now.saturating_sub(ts) < HEARTBEAT_FRESH_MS)
}

/// Format stdout JSON for blocking PermissionRequest hooks on Claude Code and Codex.
pub fn permission_hook_stdout(decision: &str) -> Option<String> {
    match decision {
        "allow" => Some(
            r#"{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}"#
                .into(),
        ),
        "deny" => Some(
            r#"{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"deny","message":"Denied via Bondex Buddy"}}}"#
                .into(),
        ),
        _ => None,
    }
}

/// Called from the hook CLI process when a `PermissionRequest` arrives.
/// Blocks safely until the user answers on the pet, times out, or the pet exits.
pub fn wait_for_pet_approval(
    folder: &Path,
    agent: &str,
    session: &str,
    project: &str,
    value: &Value,
) -> Option<String> {
    if !matches!(agent, "claude" | "codex") {
        return None;
    }
    if !interactive_approvals_enabled(folder) {
        return None;
    }
    let started = now_ms();
    if !app_is_alive(folder, started) {
        return None;
    }
    let dir = approvals_dir(folder);
    if fs::create_dir_all(&dir).is_err() {
        return None;
    }
    let (tool, summary) = summarize_tool_request(value);
    let id = next_id("apr");
    let req = ApprovalRequest {
        id: id.clone(),
        agent: agent.into(),
        session: session.into(),
        project: project.into(),
        tool,
        summary,
        created_at: started,
        expires_at: started.saturating_add(APPROVAL_TIMEOUT_MS),
    };
    let req_path = dir.join(format!("{id}.req.json"));
    let res_path = dir.join(format!("{id}.res.json"));
    let Ok(bytes) = serde_json::to_vec(&req) else {
        return None;
    };
    if crate::clipboard::private_write(&req_path, &bytes).is_err() {
        return None;
    }

    let deadline = Instant::now() + Duration::from_millis(APPROVAL_TIMEOUT_MS);
    let mut result = None;
    while Instant::now() < deadline {
        if let Ok(raw) = fs::read(&res_path)
            && let Ok(res) = serde_json::from_slice::<ApprovalResponse>(&raw)
        {
            result = permission_hook_stdout(&res.decision);
            break;
        }
        if !app_is_alive(folder, now_ms()) {
            break;
        }
        thread::sleep(Duration::from_millis(150));
    }
    let _ = fs::remove_file(&req_path);
    let _ = fs::remove_file(&res_path);
    result
}

/// Handle `BondexBuddy --buddy-alert <message> [--title <t>] [--level info|success|warn|error] [--agent <a>] [--project <p>]`.
/// Runs before Tauri initializes so CLI alerts never steal focus or open a second instance.
pub fn handle_alert_cli() -> bool {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) != Some(ALERT_MARKER) {
        return false;
    }
    let mut message = String::new();
    let mut title: Option<String> = None;
    let mut level = String::from("info");
    let mut agent: Option<String> = None;
    let mut project: Option<String> = None;

    let mut i = 2;
    while i < args.len() {
        match args[i].as_str() {
            "--title" | "-t" => {
                if let Some(val) = args.get(i + 1) {
                    title = Some(clean_label(val, 60));
                    i += 2;
                    continue;
                }
            }
            "--level" | "-l" => {
                if let Some(val) = args.get(i + 1) {
                    if matches!(val.as_str(), "info" | "success" | "warn" | "error") {
                        level = val.clone();
                    }
                    i += 2;
                    continue;
                }
            }
            "--agent" | "-a" => {
                if let Some(val) = args.get(i + 1) {
                    if matches!(
                        val.as_str(),
                        "codex" | "claude" | "gemini" | "antigravity" | "cursor"
                    ) {
                        agent = Some(val.clone());
                    }
                    i += 2;
                    continue;
                }
            }
            "--project" | "-p" => {
                if let Some(val) = args.get(i + 1) {
                    project = Some(clean_label(val, 60));
                    i += 2;
                    continue;
                }
            }
            "-" if message.is_empty() => {
                let mut stdin_buf = String::new();
                let _ = std::io::stdin().take(4096).read_to_string(&mut stdin_buf);
                message = clean_snippet(&stdin_buf, 220);
            }
            arg if !arg.starts_with('-') => {
                if !message.is_empty() {
                    message.push(' ');
                }
                message.push_str(arg);
            }
            _ => {}
        }
        i += 1;
    }
    let cleaned = clean_snippet(&message, 220);
    if cleaned.is_empty() {
        eprintln!(
            "Usage: bondex-buddy --buddy-alert \"Your message\" [--title Title] [--level info|success|warn|error] [--agent claude|codex|gemini|antigravity|cursor]"
        );
        return true;
    }
    let alert = AgentAlert {
        id: next_id("cli"),
        agent: agent.clone(),
        session: None,
        project: project.clone(),
        title: title.filter(|t| !t.is_empty()).unwrap_or_else(|| {
            agent
                .as_deref()
                .map(display_agent_name)
                .unwrap_or("Agent alert")
                .into()
        }),
        message: cleaned,
        level,
        created_at: now_ms(),
    };
    if let Ok(folder) = crate::agents::data_dir_pub() {
        let _ = write_alert(&folder, &alert);
        println!(r#"{{"ok":true,"id":"{}"}}"#, alert.id);
    }
    true
}

fn display_agent_name(agent: &str) -> &'static str {
    match agent {
        "codex" => "Codex",
        "claude" => "Claude Code",
        "gemini" => "Gemini CLI",
        "antigravity" => "Antigravity",
        "cursor" => "Cursor",
        _ => "Agent",
    }
}

/// Safe native notification helper on macOS via argv-passed AppleScript (zero string injection).
#[cfg(target_os = "macos")]
pub fn send_native_notification(title: &str, subtitle: &str, body: &str) {
    let title = clean_snippet(title, 64);
    let subtitle = clean_snippet(subtitle, 64);
    let body = clean_snippet(body, 180);
    if body.is_empty() {
        return;
    }
    thread::spawn(move || {
        let _ = Command::new("/usr/bin/osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "display notification (item 1 of argv) with title (item 2 of argv) subtitle (item 3 of argv)",
                "-e",
                "end run",
                "--",
                &body,
                &title,
                &subtitle,
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    });
}

#[cfg(not(target_os = "macos"))]
pub fn send_native_notification(_title: &str, _subtitle: &str, _body: &str) {}

/// Start the lightweight bridge watcher that maintains the pet heartbeat and emits
/// real-time `"agent-bridge-update"` events whenever alerts or permission requests arrive.
pub fn start(app: &AppHandle) {
    let handle = app.clone();
    thread::spawn(move || {
        let Ok(folder) = crate::agents::data_dir_pub() else {
            return;
        };
        let mut last_signature = String::new();
        let mut notified: HashSet<String> = HashSet::new();
        let mut last_heartbeat = Instant::now() - Duration::from_secs(10);
        // Seed existing IDs so startup doesn't re-notify stale alerts.
        let boot_now = now_ms();
        for alert in list_alerts(&folder, boot_now) {
            notified.insert(alert.id);
        }
        for req in list_approvals(&folder, boot_now) {
            notified.insert(req.id);
        }
        loop {
            if last_heartbeat.elapsed() >= Duration::from_secs(3) {
                touch_heartbeat(&folder);
                last_heartbeat = Instant::now();
            }
            let now = now_ms();
            let approvals = list_approvals(&folder, now);
            let alerts = list_alerts(&folder, now);
            let sig = format!(
                "{}|{}",
                approvals
                    .iter()
                    .map(|a| a.id.as_str())
                    .collect::<Vec<_>>()
                    .join(","),
                alerts
                    .iter()
                    .map(|a| a.id.as_str())
                    .collect::<Vec<_>>()
                    .join(",")
            );
            if sig != last_signature {
                last_signature = sig;
                if native_notifications_enabled(&folder) {
                    for req in &approvals {
                        if notified.insert(req.id.clone()) {
                            send_native_notification(
                                &format!("{} needs permission", display_agent_name(&req.agent)),
                                &req.project,
                                &req.summary,
                            );
                        }
                    }
                    for alert in &alerts {
                        if notified.insert(alert.id.clone()) {
                            send_native_notification(
                                &alert.title,
                                alert.project.as_deref().unwrap_or("Bondex Buddy"),
                                &alert.message,
                            );
                        }
                    }
                }
                if notified.len() > 256 {
                    notified.clear();
                }
                if let Some(main) = handle.get_webview_window("main") {
                    let _ = main.emit("agent-bridge-update", ());
                }
            }
            thread::sleep(Duration::from_millis(400));
        }
    });
}

fn search_bin_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path));
    }
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".local/bin"));
        dirs.push(home.join(".npm-global/bin"));
        dirs.push(home.join(".bun/bin"));
        dirs.push(home.join(".cargo/bin"));
        // Check newest nvm node bin directory if present.
        let nvm = home.join(".nvm/versions/node");
        if let Ok(entries) = fs::read_dir(nvm) {
            let mut versions: Vec<_> = entries.flatten().map(|e| e.path()).collect();
            versions.sort();
            for v in versions.into_iter().rev().take(3) {
                dirs.push(v.join("bin"));
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        dirs.push(PathBuf::from("/opt/homebrew/bin"));
        dirs.push(PathBuf::from("/usr/local/bin"));
        dirs.push(PathBuf::from(
            "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin",
        ));
        dirs.push(PathBuf::from(
            "/Applications/Cursor.app/Contents/Resources/app/bin",
        ));
    }
    dirs
}

fn resolve_binary(names: &[&str]) -> Option<PathBuf> {
    let dirs = search_bin_dirs();
    for dir in dirs {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
            #[cfg(windows)]
            for ext in ["exe", "cmd", "bat"] {
                let win = dir.join(format!("{name}.{ext}"));
                if win.is_file() {
                    return Some(win);
                }
            }
        }
    }
    None
}

pub fn resolve_agent_cli(agent: &str) -> Option<PathBuf> {
    match agent {
        "claude" => resolve_binary(&["claude"]),
        "codex" => resolve_binary(&["codex"]),
        "gemini" => resolve_binary(&["gemini"]),
        "antigravity" => resolve_binary(&["agy"]),
        "cursor" => resolve_binary(&["cursor-agent"]),
        _ => None,
    }
}

pub fn capabilities() -> Vec<AgentCliCapability> {
    ["claude", "codex", "gemini", "antigravity", "cursor"]
        .into_iter()
        .map(|agent| {
            let cli = resolve_agent_cli(agent);
            match (agent, cli.is_some()) {
                (a, true) => AgentCliCapability {
                    agent: a.into(),
                    can_prompt: true,
                    mode: "cli".into(),
                    detail: "Direct prompt & reply via local CLI".into(),
                },
                ("antigravity", false) => AgentCliCapability {
                    agent: "antigravity".into(),
                    can_prompt: true,
                    mode: "focus".into(),
                    detail: "Copies prompt & focuses Antigravity".into(),
                },
                ("cursor", false) => AgentCliCapability {
                    agent: "cursor".into(),
                    can_prompt: true,
                    mode: "focus".into(),
                    detail: "Copies prompt & focuses Cursor".into(),
                },
                (a, false) => AgentCliCapability {
                    agent: a.into(),
                    can_prompt: false,
                    mode: "focus".into(),
                    detail: format!(
                        "Install {} CLI on PATH for direct replies",
                        display_agent_name(a)
                    ),
                },
            }
        })
        .collect()
}

fn focus_desktop_app(agent: &str, cwd: Option<&Path>) {
    #[cfg(target_os = "macos")]
    {
        let app = match agent {
            "antigravity" => "Antigravity",
            "cursor" => "Cursor",
            "claude" => "Claude",
            "codex" => "Codex",
            _ => return,
        };
        let mut cmd = Command::new("/usr/bin/open");
        cmd.args(["-a", app]);
        if let Some(dir) = cwd
            && dir.is_dir()
            && matches!(agent, "cursor")
        {
            cmd.arg(dir);
        }
        let _ = cmd
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (agent, cwd);
}

fn run_cli_prompt(
    agent: &str,
    binary: &Path,
    prompt: &str,
    session: Option<&str>,
    cwd: Option<&Path>,
) -> Result<String, String> {
    let mut cmd = Command::new(binary);
    // Augment PATH so child CLI tools can find node/git/python on macOS GUI launches.
    let mut path_entries = search_bin_dirs();
    path_entries.push(PathBuf::from("/usr/bin"));
    path_entries.push(PathBuf::from("/bin"));
    if let Ok(joined) = std::env::join_paths(path_entries) {
        cmd.env("PATH", joined);
    }
    if let Some(dir) = cwd
        && dir.is_dir()
    {
        cmd.current_dir(dir);
    } else if let Some(home) = dirs::home_dir() {
        cmd.current_dir(home);
    }

    match agent {
        "claude" => {
            if let Some(s) = session {
                cmd.args(["--resume", s]);
            }
            cmd.args(["-p", prompt, "--output-format", "text"]);
        }
        "codex" => {
            cmd.arg("exec");
            if let Some(s) = session {
                cmd.args(["resume", s]);
            }
            cmd.arg(prompt);
        }
        "gemini" => {
            if let Some(s) = session {
                cmd.args(["--resume", s]);
            }
            cmd.args(["-p", prompt]);
        }
        "cursor" => {
            cmd.args(["-p", prompt]);
        }
        "antigravity" => {
            if let Some(s) = session {
                cmd.args(["--conversation", s]);
            }
            cmd.args(["-p", prompt]);
        }
        _ => return Err("Unsupported agent".into()),
    }

    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Could not start {}: {e}", display_agent_name(agent)))?;

    let mut stdout_pipe = child.stdout.take();
    let mut stderr_pipe = child.stderr.take();
    let out_handle = thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(pipe) = stdout_pipe.take() {
            let _ = pipe.take(MAX_REPLY_BYTES as u64).read_to_end(&mut buf);
        }
        buf
    });
    let err_handle = thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(pipe) = stderr_pipe.take() {
            let _ = pipe.take(16 * 1024).read_to_end(&mut buf);
        }
        buf
    });

    let deadline = Instant::now() + Duration::from_secs(PROMPT_TIMEOUT_SECS);
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break st,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!(
                        "{} timed out after {PROMPT_TIMEOUT_SECS}s.",
                        display_agent_name(agent)
                    ));
                }
                thread::sleep(Duration::from_millis(120));
            }
            Err(e) => return Err(e.to_string()),
        }
    };

    let stdout = String::from_utf8_lossy(&out_handle.join().unwrap_or_default())
        .trim()
        .to_string();
    let stderr = String::from_utf8_lossy(&err_handle.join().unwrap_or_default())
        .trim()
        .to_string();

    if status.success() {
        if stdout.is_empty() {
            Ok("Completed with no text output.".into())
        } else {
            Ok(stdout)
        }
    } else if !stderr.is_empty() {
        Err(clean_snippet(&stderr, 260))
    } else if !stdout.is_empty() {
        Err(clean_snippet(&stdout, 260))
    } else {
        Err(format!(
            "{} exited with status {}.",
            display_agent_name(agent),
            status
        ))
    }
}

#[tauri::command]
pub fn agent_bridge_snapshot(
    window: WebviewWindow,
    state: tauri::State<'_, BridgeState>,
) -> Result<BridgeSnapshot, String> {
    crate::settings::require_trusted(&window)?;
    let folder = crate::agents::data_dir_pub()?;
    let now = now_ms();
    let exchanges = state.exchanges.lock().map_err(|e| e.to_string())?.clone();
    Ok(BridgeSnapshot {
        prefs: read_prefs(&folder),
        capabilities: capabilities(),
        approvals: list_approvals(&folder, now),
        alerts: list_alerts(&folder, now),
        exchanges,
    })
}

#[tauri::command]
pub fn set_agent_bridge_prefs(
    window: WebviewWindow,
    setup: tauri::State<'_, crate::agents::AgentSetup>,
    message_alerts: Option<bool>,
    interactive_approvals: Option<bool>,
    native_notifications: Option<bool>,
) -> Result<BridgePrefs, String> {
    crate::settings::require_trusted(&window)?;
    let folder = crate::agents::data_dir_pub()?;
    if let Some(enabled) = message_alerts {
        set_flag(&folder, MESSAGE_ALERTS_OPT_IN, enabled)?;
    }
    if let Some(enabled) = interactive_approvals {
        set_flag(&folder, APPROVALS_OPT_IN, enabled)?;
        // Re-sync installed Claude/Codex hooks so PermissionRequest timeout updates automatically.
        let _ = crate::agents::resync_permission_hooks(&setup);
    }
    if let Some(enabled) = native_notifications {
        set_flag(&folder, NATIVE_NOTIF_OPT_IN, enabled)?;
    }
    let prefs = read_prefs(&folder);
    let _ = window.app_handle().emit("integrations-changed", ());
    let _ = window.app_handle().emit("agent-bridge-update", ());
    Ok(prefs)
}

#[tauri::command]
pub fn agent_respond_approval(
    window: WebviewWindow,
    id: String,
    decision: String,
) -> Result<(), String> {
    crate::panel::require_panel(&window)?;
    if !valid_id(&id) || !matches!(decision.as_str(), "allow" | "deny" | "defer") {
        return Err("Invalid approval decision".into());
    }
    let folder = crate::agents::data_dir_pub()?;
    let dir = approvals_dir(&folder);
    let req_path = dir.join(format!("{id}.req.json"));
    if id.starts_with("test-") {
        let _ = fs::remove_file(&req_path);
        let _ = window.app_handle().emit("agent-bridge-update", ());
        return Ok(());
    }
    let payload = serde_json::to_vec(&ApprovalResponse {
        decision,
        decided_at: now_ms(),
    })
    .map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    crate::clipboard::private_write(&dir.join(format!("{id}.res.json")), &payload)?;
    let _ = fs::remove_file(&req_path);
    let _ = window.app_handle().emit("agent-bridge-update", ());
    Ok(())
}

#[tauri::command]
pub fn agent_dismiss_alert(window: WebviewWindow, id: String) -> Result<(), String> {
    crate::panel::require_panel(&window)?;
    let folder = crate::agents::data_dir_pub()?;
    let dir = alerts_dir(&folder);
    if id == "*" {
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let _ = fs::remove_file(entry.path());
            }
        }
    } else if valid_id(&id) {
        let _ = fs::remove_file(dir.join(format!("{id}.json")));
    } else {
        return Err("Invalid alert id".into());
    }
    let _ = window.app_handle().emit("agent-bridge-update", ());
    Ok(())
}

#[tauri::command]
pub fn agent_send_test_alert(window: WebviewWindow, kind: String) -> Result<(), String> {
    crate::panel::require_panel(&window)?;
    let folder = crate::agents::data_dir_pub()?;
    let now = now_ms();
    match kind.as_str() {
        "approval" => {
            let dir = approvals_dir(&folder);
            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let id = next_id("test");
            let req = ApprovalRequest {
                id: id.clone(),
                agent: "claude".into(),
                session: "preview".into(),
                project: "Bondex-Buddy".into(),
                tool: "Bash".into(),
                summary: "Bash: npm test (preview prompt — safe to test Allow/Deny)".into(),
                created_at: now,
                expires_at: now + APPROVAL_TIMEOUT_MS,
            };
            let bytes = serde_json::to_vec(&req).map_err(|e| e.to_string())?;
            crate::clipboard::private_write(&dir.join(format!("{id}.req.json")), &bytes)?;
        }
        _ => {
            let alert = AgentAlert {
                id: next_id("test"),
                agent: Some("antigravity".into()),
                session: None,
                project: Some("Bondex-Buddy".into()),
                title: "Agent ready".into(),
                message:
                    "All 48 Rust tests and 74 frontend tests passed — ready for your next prompt!"
                        .into(),
                level: "success".into(),
                created_at: now,
            };
            write_alert(&folder, &alert)?;
        }
    }
    let _ = window.app_handle().emit("agent-bridge-update", ());
    Ok(())
}

#[tauri::command]
pub fn agent_send_prompt(
    window: WebviewWindow,
    agent: String,
    prompt: String,
    session: Option<String>,
    project: Option<String>,
) -> Result<PromptExchange, String> {
    crate::panel::require_panel(&window)?;
    let bridge = window.state::<BridgeState>();
    let setup = window.state::<crate::agents::AgentSetup>();
    let clipboard = window.state::<crate::clipboard::ClipboardState>();
    if !matches!(
        agent.as_str(),
        "claude" | "codex" | "gemini" | "antigravity" | "cursor"
    ) {
        return Err("Unsupported AI agent".into());
    }
    let trimmed = prompt.trim();
    if trimmed.is_empty() {
        return Err("Type a message first.".into());
    }
    let bounded: String = trimmed.chars().take(MAX_PROMPT_CHARS).collect();
    let clean_session = session
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && valid_id(s));
    let clean_project = project
        .map(|p| clean_label(&p, 80))
        .filter(|p| !p.is_empty());

    let cwd = setup.resolve_project_cwd(&agent, clean_session.as_deref(), clean_project.as_deref());
    let now = now_ms();
    let id = next_id("ask");

    let cli = resolve_agent_cli(&agent);
    if cli.is_none() {
        if matches!(agent.as_str(), "antigravity" | "cursor") {
            crate::clipboard::copy_handoff(&window, &clipboard, bounded.clone())?;
            focus_desktop_app(&agent, cwd.as_deref());
            let exchange = PromptExchange {
                id,
                agent: agent.clone(),
                session: clean_session,
                project: clean_project,
                prompt: bounded,
                reply: Some(format!(
                    "Copied your prompt and opened {} — press ⌘V to send.",
                    display_agent_name(&agent)
                )),
                status: "copied".into(),
                created_at: now,
                finished_at: Some(now),
            };
            if let Ok(mut list) = bridge.exchanges.lock() {
                list.insert(0, exchange.clone());
                list.truncate(MAX_EXCHANGES);
            }
            let _ = window.app_handle().emit("agent-bridge-update", ());
            return Ok(exchange);
        }
        return Err(format!(
            "{} CLI was not found on PATH. Install it or use Copy resume command.",
            display_agent_name(&agent)
        ));
    }

    let binary = cli.unwrap();
    let exchange = PromptExchange {
        id: id.clone(),
        agent: agent.clone(),
        session: clean_session.clone(),
        project: clean_project.clone(),
        prompt: bounded.clone(),
        reply: None,
        status: "running".into(),
        created_at: now,
        finished_at: None,
    };
    if let Ok(mut list) = bridge.exchanges.lock() {
        list.insert(0, exchange.clone());
        list.truncate(MAX_EXCHANGES);
    }
    let handle = window.app_handle().clone();
    let _ = handle.emit("agent-bridge-update", ());

    thread::spawn(move || {
        let outcome = run_cli_prompt(
            &agent,
            &binary,
            &bounded,
            clean_session.as_deref(),
            cwd.as_deref(),
        );
        let finished = now_ms();
        let (status, reply_text, level) = match outcome {
            Ok(text) => ("done", text, "success"),
            Err(err) => ("error", err, "error"),
        };
        if let Ok(mut list) = handle.state::<BridgeState>().exchanges.lock()
            && let Some(item) = list.iter_mut().find(|e| e.id == id)
        {
            item.status = status.into();
            item.reply = Some(reply_text.clone());
            item.finished_at = Some(finished);
        }
        if let Ok(folder) = crate::agents::data_dir_pub() {
            let alert = AgentAlert {
                id: next_id("reply"),
                agent: Some(agent.clone()),
                session: clean_session.clone(),
                project: clean_project.clone(),
                title: format!(
                    "{} {}",
                    display_agent_name(&agent),
                    if status == "done" { "replied" } else { "error" }
                ),
                message: clean_snippet(&reply_text, 220),
                level: level.into(),
                created_at: finished,
            };
            let _ = write_alert(&folder, &alert);
        }
        let _ = handle.emit("agent-bridge-update", ());
    });

    Ok(exchange)
}

/// Remove the heartbeat file when the app exits so waiting hooks immediately defer.
pub fn clear_heartbeat() {
    if let Ok(folder) = crate::agents::data_dir_pub() {
        let _ = fs::remove_file(folder.join(HEARTBEAT_FILE));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn cleans_markdown_and_truncates_snippets() {
        let raw = "### Summary\n\n- **All 48 tests** passed in `src-tauri`\nNext line";
        assert_eq!(
            clean_snippet(raw, 80),
            "Summary - All 48 tests passed in src-tauri Next line"
        );
        assert!(clean_snippet(&"a".repeat(300), 40).ends_with('…'));
    }

    #[test]
    fn summarizes_permission_and_notification_payloads() {
        let req = json!({
            "tool_name": "Bash",
            "tool_input": {"command": "git status --short"}
        });
        let (tool, summary) = summarize_tool_request(&req);
        assert_eq!(tool, "Bash");
        assert_eq!(summary, "Bash: git status --short");

        let notif = json!({
            "title": "Claude Code",
            "message": "Ready for your review"
        });
        assert_eq!(
            extract_hook_alert_message("claude", "Notification", "s1", &notif).as_deref(),
            Some("Claude Code — Ready for your review")
        );
    }

    #[test]
    fn formats_permission_hook_decisions() {
        assert!(
            permission_hook_stdout("allow")
                .unwrap()
                .contains("\"allow\"")
        );
        assert!(permission_hook_stdout("deny").unwrap().contains("\"deny\""));
        assert!(permission_hook_stdout("defer").is_none());
    }

    #[test]
    fn alerts_write_list_and_prune_by_ttl() {
        let dir = std::env::temp_dir().join(format!("buddy-bridge-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let now = now_ms();
        let fresh = AgentAlert {
            id: "a-fresh".into(),
            agent: Some("claude".into()),
            session: Some("s1".into()),
            project: Some("Bondex-Buddy".into()),
            title: "Done".into(),
            message: "Tests passed".into(),
            level: "success".into(),
            created_at: now,
        };
        let stale = AgentAlert {
            id: "a-stale".into(),
            created_at: now.saturating_sub(ALERT_TTL_MS + 10_000),
            ..fresh.clone()
        };
        write_alert(&dir, &fresh).unwrap();
        write_alert(&dir, &stale).unwrap();
        let listed = list_alerts(&dir, now);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, "a-fresh");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn parses_assistant_reply_snippets_from_transcripts() {
        let dir = std::env::temp_dir().join(format!("buddy-snippet-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();

        let claude = dir.join("claude.jsonl");
        fs::write(
            &claude,
            "{\"type\":\"assistant\",\"message\":{\"content\":[{\"type\":\"text\",\"text\":\"**Done!** Fixed the dock bug.\"}]}}\n",
        )
        .unwrap();
        assert_eq!(
            parse_reply_from_transcript("claude", &claude).as_deref(),
            Some("Done! Fixed the dock bug.")
        );

        let agy = dir.join("agy.jsonl");
        fs::write(
            &agy,
            "{\"type\":\"PLANNER_RESPONSE\",\"content\":\"Committed and pushed to develop.\"}\n",
        )
        .unwrap();
        assert_eq!(
            parse_reply_from_transcript("antigravity", &agy).as_deref(),
            Some("Committed and pushed to develop.")
        );

        let _ = fs::remove_dir_all(&dir);
    }
}
