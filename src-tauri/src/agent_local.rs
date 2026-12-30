//! Bounded, read-only local session metadata scanner for allowed AI coding agents.
//! Extracts only project folder basenames, model names, numeric token/tool counters,
//! timestamps, and plan rate limits — never retains prompts or conversation text.

use std::{
    collections::HashMap,
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use serde::Serialize;
use serde_json::Value;

use crate::agent_usage::{Tokens, Usage};

const SCAN_WINDOW_MS: u64 = 7 * 24 * 60 * 60 * 1000;
const MAX_FILES_PER_PROVIDER: usize = 12;
const HEAD_BYTES: u64 = 48 * 1024;
const TAIL_BYTES: u64 = 512 * 1024;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimitWindow {
    pub used_percent: f64,
    pub window_minutes: Option<u64>,
    pub resets_at_ms: Option<u64>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RateLimits {
    pub agent: String,
    pub plan: Option<String>,
    pub primary: Option<RateLimitWindow>,
    pub secondary: Option<RateLimitWindow>,
    pub updated_at: u64,
}

#[derive(Clone, Debug)]
pub struct LocalSession {
    pub agent: String,
    pub session: String,
    pub project: String,
    pub cwd: Option<PathBuf>,
    pub model: Option<String>,
    pub updated_at: u64,
    pub requests: u32,
    pub usage: Usage,
}

#[derive(Clone, Debug, Default)]
pub struct LocalDiscovery {
    pub sessions: Vec<LocalSession>,
    pub rate_limits: Vec<RateLimits>,
}

fn clean_label(raw: &str, max: usize) -> String {
    raw.chars()
        .filter(|c| !c.is_control())
        .take(max)
        .collect::<String>()
        .trim()
        .to_string()
}

fn basename_from_path(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_end_matches(['/', '\\']);
    let last = trimmed.rsplit(['/', '\\']).next()?;
    let clean = clean_label(last, 80);
    (!clean.is_empty()).then_some(clean)
}

/// Clean an encoded slug like `-Users-bondeth-Projects-My-App` or `Users-bondeth-My-App`.
fn project_from_slug(slug: &str) -> String {
    let trimmed = slug.trim_matches('-');
    // Drop Claude worktree suffixes (`--claude-worktrees-...`).
    let base = trimmed
        .split("--claude-worktrees-")
        .next()
        .unwrap_or(trimmed);
    for marker in [
        "-Projects-",
        "-projects-",
        "-Developer-",
        "-Code-",
        "-Documents-",
        "-Desktop-",
        "-Repos-",
        "-work-",
        "-workspace-",
    ] {
        if let Some((_, rest)) = base.rsplit_once(marker)
            && !rest.is_empty()
        {
            return clean_label(rest, 80);
        }
    }
    // Fall back to stripping `-Users-<username>-` if present.
    if let Some(after_users) = base.strip_prefix("Users-")
        && let Some((_, rest)) = after_users.split_once('-')
        && !rest.is_empty()
    {
        return clean_label(rest, 80);
    }
    let clean = clean_label(base, 80);
    if clean.is_empty() {
        "Local project".into()
    } else {
        clean
    }
}

fn extract_project_from_text(text: &str) -> Option<String> {
    for marker in [
        "/Projects/",
        "/projects/",
        "/Developer/",
        "/Code/",
        "/Repos/",
        "/work/",
        "/workspace/",
        "\\Projects\\",
        "\\Code\\",
    ] {
        if let Some((_, rest)) = text.split_once(marker) {
            let segment = rest
                .split(['/', '\\', '"', '\'', ' ', '\n', '\r', ',', '}', ')', '#'])
                .next()
                .unwrap_or("");
            let clean = clean_label(segment, 80);
            if !clean.is_empty() && !clean.starts_with('.') {
                return Some(clean);
            }
        }
    }
    None
}

fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as u64)
}

fn read_head_and_tail(path: &Path) -> Option<(Vec<u8>, Vec<u8>, bool)> {
    let mut file = File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    if len == 0 {
        return None;
    }
    if len <= TAIL_BYTES {
        let mut all = Vec::with_capacity(len as usize);
        file.read_to_end(&mut all).ok()?;
        return Some((all.clone(), all, false));
    }
    let mut head = Vec::new();
    file.by_ref().take(HEAD_BYTES).read_to_end(&mut head).ok()?;
    let tail_start = len.saturating_sub(TAIL_BYTES);
    file.seek(SeekFrom::Start(tail_start)).ok()?;
    let mut tail = Vec::new();
    file.take(TAIL_BYTES).read_to_end(&mut tail).ok()?;
    Some((head, tail, true))
}

fn valid_session_id(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .take(100)
        .collect();
    if cleaned.is_empty() {
        "session".into()
    } else {
        cleaned
    }
}

fn parse_rate_window(value: &Value) -> Option<RateLimitWindow> {
    let used = value["used_percent"].as_f64()?;
    let resets_at_ms = value["resets_at"]
        .as_u64()
        .map(|v| if v < 10_000_000_000 { v * 1000 } else { v });
    Some(RateLimitWindow {
        used_percent: used.clamp(0.0, 100.0),
        window_minutes: value["window_minutes"].as_u64(),
        resets_at_ms,
    })
}

fn parse_codex_file(
    path: &Path,
    modified: u64,
    include_tokens: bool,
) -> Option<(LocalSession, Option<RateLimits>)> {
    let (head, tail, _partial) = read_head_and_tail(path)?;
    let mut session_id = path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(valid_session_id)
        .unwrap_or_else(|| "codex-session".into());
    let mut project = None;
    let mut cwd_path: Option<PathBuf> = None;
    let mut model = None;

    for line in head.split(|b| *b == b'\n').take(120) {
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        match value["type"].as_str() {
            Some("session_meta") => {
                let pl = &value["payload"];
                if let Some(id) = pl["id"].as_str().or_else(|| pl["session_id"].as_str()) {
                    session_id = valid_session_id(id);
                }
                if let Some(raw_cwd) = pl["cwd"].as_str() {
                    if cwd_path.is_none() {
                        cwd_path = Some(PathBuf::from(raw_cwd));
                    }
                    if project.is_none() {
                        project = basename_from_path(raw_cwd);
                    }
                }
            }
            Some("turn_context") => {
                let pl = &value["payload"];
                if model.is_none() {
                    model = pl["model"]
                        .as_str()
                        .map(|m| clean_label(m, 80))
                        .filter(|m| !m.is_empty());
                }
                if let Some(raw_cwd) = pl["cwd"].as_str() {
                    if cwd_path.is_none() {
                        cwd_path = Some(PathBuf::from(raw_cwd));
                    }
                    if project.is_none() {
                        project = basename_from_path(raw_cwd);
                    }
                }
            }
            _ => {}
        }
    }

    let mut tokens: Option<Tokens> = None;
    let mut rate_limits: Option<RateLimits> = None;
    let mut requests: u32 = 0;
    let mut tool_calls: u32 = 0;

    let mut tail_lines = tail.split(|b| *b == b'\n');
    if head.len() != tail.len() {
        tail_lines.next();
    }
    let lines: Vec<&[u8]> = tail_lines.collect();
    for line in lines.iter().rev() {
        if line.is_empty() {
            continue;
        }
        if line
            .windows(b"\"user_message\"".len())
            .any(|w| w == b"\"user_message\"")
        {
            requests = requests.saturating_add(1);
        }
        if line
            .windows(b"\"function_call\"".len())
            .any(|w| w == b"\"function_call\"")
            || line
                .windows(b"\"custom_tool_call\"".len())
                .any(|w| w == b"\"custom_tool_call\"")
        {
            tool_calls = tool_calls.saturating_add(1);
        }
        if model.is_none()
            && line
                .windows(b"\"turn_context\"".len())
                .any(|w| w == b"\"turn_context\"")
            && let Ok(value) = serde_json::from_slice::<Value>(line)
        {
            model = value["payload"]["model"]
                .as_str()
                .map(|m| clean_label(m, 80))
                .filter(|m| !m.is_empty());
        }
        if (tokens.is_none() || rate_limits.is_none())
            && line
                .windows(b"\"token_count\"".len())
                .any(|w| w == b"\"token_count\"")
            && let Ok(value) = serde_json::from_slice::<Value>(line)
            && value["type"] == "event_msg"
            && value["payload"]["type"] == "token_count"
        {
            let payload = &value["payload"];
            if include_tokens && tokens.is_none() {
                let counts = &payload["info"]["total_token_usage"];
                if let Some(total) = counts["total_tokens"].as_u64() {
                    tokens = Some(Tokens {
                        input: counts["input_tokens"].as_u64(),
                        output: counts["output_tokens"].as_u64(),
                        cached: counts["cached_input_tokens"].as_u64(),
                        total,
                    });
                }
            }
            if rate_limits.is_none() {
                let rl = &payload["rate_limits"];
                let primary = parse_rate_window(&rl["primary"]);
                let secondary = parse_rate_window(&rl["secondary"]);
                if primary.is_some() || secondary.is_some() {
                    rate_limits = Some(RateLimits {
                        agent: "codex".into(),
                        plan: rl["plan_type"]
                            .as_str()
                            .map(|p| clean_label(p, 24))
                            .filter(|p| !p.is_empty()),
                        primary,
                        secondary,
                        updated_at: modified,
                    });
                }
            }
        }
    }

    let session = LocalSession {
        agent: "codex".into(),
        session: session_id,
        project: project.unwrap_or_else(|| "Codex session".into()),
        cwd: cwd_path,
        model,
        updated_at: modified,
        requests: requests.max(1),
        usage: Usage {
            tool_calls,
            tokens,
            token_signal_at: tokens.map(|_| modified),
            ..Usage::default()
        },
    };
    Some((session, rate_limits))
}

fn scan_codex(root: &Path, now: u64, include_tokens: bool) -> LocalDiscovery {
    let mut discovery = LocalDiscovery::default();
    let sessions_dir = root.join("sessions");
    if !sessions_dir.is_dir() {
        return discovery;
    }
    let cutoff = now.saturating_sub(SCAN_WINDOW_MS);
    let mut files: Vec<(u64, PathBuf)> = Vec::new();
    // Walk YYYY / MM / DD newest first so scanning stays fast even with long history.
    let mut years: Vec<_> = fs::read_dir(&sessions_dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|k| k.is_dir()))
        .collect();
    years.sort_by_key(|e| std::cmp::Reverse(e.file_name()));
    'outer: for year in years.into_iter().take(2) {
        let mut months: Vec<_> = fs::read_dir(year.path())
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|k| k.is_dir()))
            .collect();
        months.sort_by_key(|e| std::cmp::Reverse(e.file_name()));
        for month in months.into_iter().take(2) {
            let mut days: Vec<_> = fs::read_dir(month.path())
                .ok()
                .into_iter()
                .flatten()
                .flatten()
                .filter(|e| e.file_type().is_ok_and(|k| k.is_dir()))
                .collect();
            days.sort_by_key(|e| std::cmp::Reverse(e.file_name()));
            for day in days.into_iter().take(10) {
                for entry in fs::read_dir(day.path())
                    .ok()
                    .into_iter()
                    .flatten()
                    .flatten()
                {
                    let path = entry.path();
                    if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                        continue;
                    }
                    if let Ok(meta) = entry.metadata() {
                        let m = mtime_ms(&meta);
                        if m >= cutoff {
                            files.push((m, path));
                        }
                    }
                }
                if files.len() >= MAX_FILES_PER_PROVIDER * 3 {
                    break 'outer;
                }
            }
        }
    }
    files.sort_by_key(|(m, _)| std::cmp::Reverse(*m));
    let mut best_limits: Option<RateLimits> = None;
    for (modified, path) in files.into_iter().take(MAX_FILES_PER_PROVIDER) {
        if let Some((session, limits)) = parse_codex_file(&path, modified, include_tokens) {
            if let Some(rl) = limits
                && best_limits
                    .as_ref()
                    .is_none_or(|prev| rl.updated_at > prev.updated_at)
            {
                best_limits = Some(rl);
            }
            discovery.sessions.push(session);
        }
    }
    if let Some(rl) = best_limits {
        discovery.rate_limits.push(rl);
    }
    discovery
}

fn parse_claude_file(
    path: &Path,
    slug: &str,
    modified: u64,
    include_tokens: bool,
) -> Option<LocalSession> {
    let (head, tail, partial) = read_head_and_tail(path)?;
    let session = path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(valid_session_id)
        .unwrap_or_else(|| "claude-session".into());
    let mut project = None;
    let mut cwd_path: Option<PathBuf> = None;
    let mut model = None;
    let mut requests: u32 = 0;
    let mut tool_calls: u32 = 0;
    let mut messages: HashMap<String, Tokens> = HashMap::new();

    for line in head.split(|b| *b == b'\n').take(40) {
        if (project.is_none() || cwd_path.is_none())
            && line.windows(b"\"cwd\"".len()).any(|w| w == b"\"cwd\"")
            && let Ok(value) = serde_json::from_slice::<Value>(line)
            && let Some(raw_cwd) = value["cwd"].as_str()
        {
            if cwd_path.is_none() {
                cwd_path = Some(PathBuf::from(raw_cwd));
            }
            if project.is_none() {
                project = basename_from_path(raw_cwd);
            }
        }
    }

    let mut lines = tail.split(|b| *b == b'\n');
    if partial {
        lines.next();
    }
    for line in lines {
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        if let Some(raw_cwd) = value["cwd"].as_str() {
            if cwd_path.is_none() {
                cwd_path = Some(PathBuf::from(raw_cwd));
            }
            if project.is_none() {
                project = basename_from_path(raw_cwd);
            }
        }
        match value["type"].as_str() {
            Some("user") => {
                if !value["isMeta"].as_bool().unwrap_or(false) {
                    requests = requests.saturating_add(1);
                }
            }
            Some("assistant") => {
                let msg = &value["message"];
                if let Some(m) = msg["model"].as_str()
                    && m != "<synthetic>"
                    && !m.trim().is_empty()
                {
                    model = Some(clean_label(m, 80));
                }
                if let Some(content) = msg["content"].as_array() {
                    for part in content {
                        if part["type"] == "tool_use" {
                            tool_calls = tool_calls.saturating_add(1);
                        }
                    }
                }
                if include_tokens && msg["model"] != "<synthetic>" {
                    let usage = &msg["usage"];
                    if let (Some(id), Some(input), Some(output)) = (
                        msg["id"].as_str(),
                        usage["input_tokens"].as_u64(),
                        usage["output_tokens"].as_u64(),
                    ) {
                        let cache_read = usage["cache_read_input_tokens"].as_u64().unwrap_or(0);
                        let cache_write =
                            usage["cache_creation_input_tokens"].as_u64().unwrap_or(0);
                        let total_input =
                            input.saturating_add(cache_write).saturating_add(cache_read);
                        let tok = Tokens {
                            input: Some(total_input),
                            output: Some(output),
                            cached: (cache_read > 0).then_some(cache_read),
                            total: total_input.saturating_add(output),
                        };
                        let entry = messages.entry(id.to_owned()).or_insert(tok);
                        if entry.total <= tok.total {
                            *entry = tok;
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let tokens = messages.into_values().reduce(Tokens::add);
    Some(LocalSession {
        agent: "claude".into(),
        session,
        project: project.unwrap_or_else(|| project_from_slug(slug)),
        cwd: cwd_path,
        model,
        updated_at: modified,
        requests: requests.max(1),
        usage: Usage {
            tool_calls,
            tokens,
            recent_tokens_only: partial && tokens.is_some(),
            token_signal_at: tokens.map(|_| modified),
            ..Usage::default()
        },
    })
}

fn scan_claude(root: &Path, now: u64, include_tokens: bool) -> Vec<LocalSession> {
    let projects_dir = root.join("projects");
    if !projects_dir.is_dir() {
        return Vec::new();
    }
    let cutoff = now.saturating_sub(SCAN_WINDOW_MS);
    let mut candidates: Vec<(u64, String, PathBuf)> = Vec::new();
    for dir in fs::read_dir(&projects_dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten()
    {
        if !dir.file_type().is_ok_and(|k| k.is_dir()) {
            continue;
        }
        let slug = dir.file_name().to_string_lossy().into_owned();
        for file in fs::read_dir(dir.path())
            .ok()
            .into_iter()
            .flatten()
            .flatten()
        {
            let path = file.path();
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            if let Ok(meta) = file.metadata() {
                let m = mtime_ms(&meta);
                if m >= cutoff {
                    candidates.push((m, slug.clone(), path));
                }
            }
        }
    }
    candidates.sort_by_key(|(m, _, _)| std::cmp::Reverse(*m));
    candidates
        .into_iter()
        .take(MAX_FILES_PER_PROVIDER)
        .filter_map(|(m, slug, path)| parse_claude_file(&path, &slug, m, include_tokens))
        .collect()
}

fn parse_antigravity_file(path: &Path, session_dir: &str, modified: u64) -> Option<LocalSession> {
    let (head, tail, partial) = read_head_and_tail(path)?;
    let mut project = None;
    let mut model = None;
    let mut requests: u32 = 0;
    let mut model_calls: u32 = 0;
    let mut tool_calls: u32 = 0;
    let mut total_in: u64 = 0;
    let mut total_cache: u64 = 0;
    let mut total_out: u64 = 0;

    if let Ok(head_text) = std::str::from_utf8(&head) {
        project = extract_project_from_text(head_text);
    }

    let mut lines = tail.split(|b| *b == b'\n');
    if partial {
        lines.next();
    }
    for line in lines {
        if line.is_empty() {
            continue;
        }
        let Ok(value) = serde_json::from_slice::<Value>(line) else {
            continue;
        };
        match value["type"].as_str() {
            Some("USER_INPUT") => requests = requests.saturating_add(1),
            Some("PLANNER_RESPONSE") => {
                model_calls = model_calls.saturating_add(1);
                if let Some(m) = value["model"].as_str()
                    && !m.trim().is_empty()
                {
                    model = Some(clean_label(m, 80));
                }
                let input = value["input_tokens"].as_u64().unwrap_or(0);
                let cache = value["cache_read_tokens"].as_u64().unwrap_or(0);
                let output = value["output_tokens"].as_u64().unwrap_or(0);
                total_in = total_in.saturating_add(input).saturating_add(cache);
                total_cache = total_cache.saturating_add(cache);
                total_out = total_out.saturating_add(output);
                if let Some(calls) = value["tool_calls"].as_array() {
                    tool_calls = tool_calls.saturating_add(calls.len() as u32);
                    if project.is_none() {
                        for call in calls {
                            if let Ok(serialized) = serde_json::to_string(call)
                                && let Some(found) = extract_project_from_text(&serialized)
                            {
                                project = Some(found);
                                break;
                            }
                        }
                    }
                }
            }
            _ => {}
        }
    }

    let total = total_in.saturating_add(total_out);
    let tokens = (total > 0).then_some(Tokens {
        input: Some(total_in),
        output: Some(total_out),
        cached: (total_cache > 0).then_some(total_cache),
        total,
    });

    Some(LocalSession {
        agent: "antigravity".into(),
        session: valid_session_id(session_dir),
        project: project.unwrap_or_else(|| "Antigravity".into()),
        cwd: None,
        model,
        updated_at: modified,
        requests: requests.max(1),
        usage: Usage {
            tool_calls,
            model_calls,
            tokens,
            recent_tokens_only: partial && tokens.is_some(),
            token_signal_at: tokens.map(|_| modified),
            ..Usage::default()
        },
    })
}

fn scan_antigravity(home: &Path, now: u64) -> Vec<LocalSession> {
    let brain = home.join(".gemini/antigravity/brain");
    if !brain.is_dir() {
        return Vec::new();
    }
    let cutoff = now.saturating_sub(SCAN_WINDOW_MS);
    let mut candidates: Vec<(u64, String, PathBuf)> = Vec::new();
    for entry in fs::read_dir(&brain).ok().into_iter().flatten().flatten() {
        if !entry.file_type().is_ok_and(|k| k.is_dir()) {
            continue;
        }
        let transcript = entry.path().join(".system_generated/logs/transcript.jsonl");
        if let Ok(meta) = fs::metadata(&transcript) {
            let m = mtime_ms(&meta);
            if m >= cutoff {
                let id = entry.file_name().to_string_lossy().into_owned();
                candidates.push((m, id, transcript));
            }
        }
    }
    candidates.sort_by_key(|(m, _, _)| std::cmp::Reverse(*m));
    candidates
        .into_iter()
        .take(MAX_FILES_PER_PROVIDER)
        .filter_map(|(m, id, path)| parse_antigravity_file(&path, &id, m))
        .collect()
}

fn scan_cursor(home: &Path, now: u64) -> Vec<LocalSession> {
    let projects = home.join(".cursor/projects");
    if !projects.is_dir() {
        return Vec::new();
    }
    let cutoff = now.saturating_sub(SCAN_WINDOW_MS);
    let mut candidates: Vec<(u64, String, String, PathBuf)> = Vec::new();
    for dir in fs::read_dir(&projects).ok().into_iter().flatten().flatten() {
        if !dir.file_type().is_ok_and(|k| k.is_dir()) {
            continue;
        }
        let slug = dir.file_name().to_string_lossy().into_owned();
        let transcripts = dir.path().join("agent-transcripts");
        if !transcripts.is_dir() {
            continue;
        }
        for item in fs::read_dir(&transcripts)
            .ok()
            .into_iter()
            .flatten()
            .flatten()
        {
            let path = item.path();
            let id = item.file_name().to_string_lossy().into_owned();
            if item.file_type().is_ok_and(|k| k.is_dir()) {
                let nested = path.join(format!("{id}.jsonl"));
                if let Ok(meta) = fs::metadata(&nested) {
                    let m = mtime_ms(&meta);
                    if m >= cutoff {
                        candidates.push((m, slug.clone(), id, nested));
                    }
                }
            } else if path.extension().and_then(|e| e.to_str()) == Some("jsonl")
                && let Ok(meta) = item.metadata()
            {
                let m = mtime_ms(&meta);
                if m >= cutoff {
                    let stem = path
                        .file_stem()
                        .map(|s| s.to_string_lossy().into_owned())
                        .unwrap_or(id);
                    candidates.push((m, slug.clone(), stem, path));
                }
            }
        }
    }
    candidates.sort_by_key(|(m, _, _, _)| std::cmp::Reverse(*m));
    candidates
        .into_iter()
        .take(MAX_FILES_PER_PROVIDER)
        .filter_map(|(modified, slug, id, path)| {
            let (_, tail, partial) = read_head_and_tail(&path)?;
            let mut lines = tail.split(|b| *b == b'\n');
            if partial {
                lines.next();
            }
            let mut requests: u32 = 0;
            let mut model_calls: u32 = 0;
            for line in lines {
                if line
                    .windows(b"\"role\":\"user\"".len())
                    .any(|w| w == b"\"role\":\"user\"")
                    || line
                        .windows(b"\"role\": \"user\"".len())
                        .any(|w| w == b"\"role\": \"user\"")
                {
                    requests = requests.saturating_add(1);
                } else if line
                    .windows(b"\"role\":\"assistant\"".len())
                    .any(|w| w == b"\"role\":\"assistant\"")
                    || line
                        .windows(b"\"role\": \"assistant\"".len())
                        .any(|w| w == b"\"role\": \"assistant\"")
                {
                    model_calls = model_calls.saturating_add(1);
                }
            }
            Some(LocalSession {
                agent: "cursor".into(),
                session: valid_session_id(&id),
                project: project_from_slug(&slug),
                cwd: None,
                model: None,
                updated_at: modified,
                requests: requests.max(1),
                usage: Usage {
                    model_calls,
                    ..Usage::default()
                },
            })
        })
        .collect()
}

fn scan_gemini(root: &Path, now: u64) -> Vec<LocalSession> {
    let tmp = root.join("tmp");
    if !tmp.is_dir() {
        return Vec::new();
    }
    let cutoff = now.saturating_sub(SCAN_WINDOW_MS);
    let mut candidates: Vec<(u64, String, Option<PathBuf>, PathBuf)> = Vec::new();
    for dir in fs::read_dir(&tmp).ok().into_iter().flatten().flatten() {
        if !dir.file_type().is_ok_and(|k| k.is_dir()) {
            continue;
        }
        let raw_root = fs::read_to_string(dir.path().join(".project_root"))
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let project = raw_root
            .as_deref()
            .and_then(basename_from_path)
            .unwrap_or_else(|| clean_label(&dir.file_name().to_string_lossy(), 80));
        let cwd_path = raw_root.map(PathBuf::from);
        let chats = dir.path().join("chats");
        if !chats.is_dir() {
            continue;
        }
        for file in fs::read_dir(&chats).ok().into_iter().flatten().flatten() {
            let path = file.path();
            let ext = path.extension().and_then(|e| e.to_str());
            if !matches!(ext, Some("jsonl" | "json")) {
                continue;
            }
            if let Ok(meta) = file.metadata() {
                let m = mtime_ms(&meta);
                if m >= cutoff {
                    candidates.push((m, project.clone(), cwd_path.clone(), path));
                }
            }
        }
    }
    candidates.sort_by_key(|(m, _, _, _)| std::cmp::Reverse(*m));
    candidates
        .into_iter()
        .take(MAX_FILES_PER_PROVIDER)
        .filter_map(|(modified, project, cwd_path, path)| {
            let (_, tail, partial) = read_head_and_tail(&path)?;
            let mut lines = tail.split(|b| *b == b'\n');
            if partial {
                lines.next();
            }
            let mut session = path
                .file_stem()
                .and_then(|s| s.to_str())
                .map(valid_session_id)
                .unwrap_or_else(|| "gemini-session".into());
            let mut model = None;
            let mut requests: u32 = 0;
            let mut tokens: Option<Tokens> = None;
            for line in lines {
                let Ok(value) = serde_json::from_slice::<Value>(line) else {
                    continue;
                };
                if let Some(id) = value["sessionId"].as_str() {
                    session = valid_session_id(id);
                }
                if value["type"] == "user" {
                    requests = requests.saturating_add(1);
                }
                if let Some(m) = value["model"].as_str()
                    && !m.trim().is_empty()
                {
                    model = Some(clean_label(m, 80));
                }
                if let Some(total) = value["tokens"]["total"].as_u64() {
                    let sample = Tokens {
                        input: value["tokens"]["input"].as_u64(),
                        output: value["tokens"]["output"].as_u64(),
                        cached: value["tokens"]["cached"].as_u64(),
                        total,
                    };
                    tokens = Some(tokens.map_or(sample, |t| t.add(sample)));
                }
            }
            Some(LocalSession {
                agent: "gemini".into(),
                session,
                project,
                cwd: cwd_path,
                model,
                updated_at: modified,
                requests: requests.max(1),
                usage: Usage {
                    tokens,
                    token_signal_at: tokens.map(|_| modified),
                    ..Usage::default()
                },
            })
        })
        .collect()
}

pub fn discover(connected: &[&str], now: u64, include_tokens: bool) -> LocalDiscovery {
    let mut discovery = LocalDiscovery::default();
    let Some(home) = dirs::home_dir() else {
        return discovery;
    };
    if connected.contains(&"codex") {
        let root = std::env::var_os("CODEX_HOME")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".codex"));
        let found = scan_codex(&root, now, include_tokens);
        discovery.sessions.extend(found.sessions);
        discovery.rate_limits.extend(found.rate_limits);
    }
    if connected.contains(&"claude") {
        let root = std::env::var_os("CLAUDE_CONFIG_DIR")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".claude"));
        discovery
            .sessions
            .extend(scan_claude(&root, now, include_tokens));
    }
    if connected.contains(&"antigravity") {
        discovery.sessions.extend(scan_antigravity(&home, now));
    }
    if connected.contains(&"cursor") {
        discovery.sessions.extend(scan_cursor(&home, now));
    }
    if connected.contains(&"gemini") {
        let root = std::env::var_os("GEMINI_CLI_HOME")
            .filter(|v| !v.is_empty())
            .map(|h| PathBuf::from(h).join(".gemini"))
            .unwrap_or_else(|| home.join(".gemini"));
        discovery.sessions.extend(scan_gemini(&root, now));
    }
    discovery
        .sessions
        .sort_by_key(|s| std::cmp::Reverse(s.updated_at));
    discovery
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_project_names_from_slugs_and_paths() {
        assert_eq!(
            project_from_slug("-Users-bondeth-Projects-Apsara-Elearning"),
            "Apsara-Elearning"
        );
        assert_eq!(
            project_from_slug("-Users-bondeth-Projects-Studio--claude-worktrees-abc"),
            "Studio"
        );
        assert_eq!(
            project_from_slug("Users-bondeth-Capstone-backend"),
            "Capstone-backend"
        );
        assert_eq!(
            extract_project_from_text(
                "{\"Path\":\"/Users/bondeth/Projects/Bondex-Buddy/src/main.ts\"}"
            ),
            Some("Bondex-Buddy".into())
        );
    }

    #[test]
    fn parses_codex_project_model_tokens_and_rate_limits() {
        let dir = std::env::temp_dir().join(format!("buddy-codex-scan-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("rollout-sample.jsonl");
        fs::write(
            &file,
            concat!(
                "{\"type\":\"session_meta\",\"payload\":{\"id\":\"sess-1\",\"cwd\":\"/Users/me/Projects/Portfolio\"}}\n",
                "{\"type\":\"turn_context\",\"payload\":{\"model\":\"gpt-6.3-astra\"}}\n",
                "{\"type\":\"event_msg\",\"payload\":{\"type\":\"token_count\",\"info\":{\"total_token_usage\":{\"input_tokens\":1000,\"cached_input_tokens\":800,\"output_tokens\":200,\"total_tokens\":1200}},\"rate_limits\":{\"plan_type\":\"plus\",\"primary\":{\"used_percent\":42.0,\"window_minutes\":300,\"resets_at\":1798613609},\"secondary\":{\"used_percent\":12.0,\"window_minutes\":10080,\"resets_at\":1799200409}}}}\n"
            ),
        )
        .unwrap();
        let (session, limits) = parse_codex_file(&file, 5000, true).unwrap();
        assert_eq!(session.session, "sess-1");
        assert_eq!(session.project, "Portfolio");
        assert_eq!(session.model.as_deref(), Some("gpt-6.3-astra"));
        assert_eq!(session.usage.tokens.unwrap().total, 1200);
        assert_eq!(session.usage.tokens.unwrap().cached, Some(800));
        let rl = limits.unwrap();
        assert_eq!(rl.plan.as_deref(), Some("plus"));
        assert_eq!(rl.primary.unwrap().used_percent, 42.0);
        assert_eq!(rl.secondary.unwrap().used_percent, 12.0);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn parses_antigravity_transcript_tokens_model_and_project() {
        let dir = std::env::temp_dir().join(format!("buddy-agy-scan-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("transcript.jsonl");
        fs::write(
            &file,
            concat!(
                "{\"type\":\"USER_INPUT\",\"content\":\"hi\"}\n",
                "{\"type\":\"PLANNER_RESPONSE\",\"model\":\"gemini-4-neon-high\",\"input_tokens\":500,\"cache_read_tokens\":1500,\"output_tokens\":250,\"tool_calls\":[{\"name\":\"read_file\",\"Path\":\"/Users/me/Projects/Bondex-Buddy/README.md\"}]}\n"
            ),
        )
        .unwrap();
        let session = parse_antigravity_file(&file, "conv-1", 9000).unwrap();
        assert_eq!(session.project, "Bondex-Buddy");
        assert_eq!(session.model.as_deref(), Some("gemini-4-neon-high"));
        assert_eq!(session.usage.tool_calls, 1);
        assert_eq!(session.usage.model_calls, 1);
        assert_eq!(session.usage.tokens.unwrap().total, 2250);
        assert_eq!(session.usage.tokens.unwrap().cached, Some(1500));
        fs::remove_dir_all(dir).unwrap();
    }
}
