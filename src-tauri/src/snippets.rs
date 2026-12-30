use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{Manager, WebviewWindow};

const MAX_SNIPPETS: usize = 60;
const MAX_TITLE: usize = 60;
const MAX_TRIGGER: usize = 32;
const MAX_BODY: usize = 8_192;
const MAX_COPY_TEXT: usize = 32_768;
const MAX_FILE: u64 = 768 * 1024;

#[derive(Default)]
pub struct SnippetsState(Mutex<()>);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snippet {
    pub id: String,
    pub title: String,
    pub trigger: String,
    pub body: String,
    pub updated_at: u64,
}

#[derive(Serialize, Deserialize)]
struct SavedSnippets {
    version: u8,
    snippets: Vec<Snippet>,
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn validate(snippets: &[Snippet]) -> Result<(), String> {
    if snippets.len() > MAX_SNIPPETS {
        return Err("You can save up to 60 snippets.".into());
    }
    let mut seen = std::collections::HashSet::new();
    for snippet in snippets {
        if !valid_id(&snippet.id) || !seen.insert(&snippet.id) {
            return Err("Invalid snippet identifier.".into());
        }
        if snippet.title.trim().is_empty() || snippet.title.chars().count() > MAX_TITLE {
            return Err("Snippet titles must be 1 to 60 characters.".into());
        }
        if snippet.trigger.chars().count() > MAX_TRIGGER {
            return Err("Snippet triggers must be 32 characters or fewer.".into());
        }
        if snippet.body.trim().is_empty() || snippet.body.len() > MAX_BODY {
            return Err("Snippet content must be between 1 byte and 8 KB.".into());
        }
    }
    Ok(())
}

fn path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("snippets.json"))
}

fn read(path: &Path) -> Result<Vec<Snippet>, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    let mut raw = Vec::new();
    file.take(MAX_FILE + 1)
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    if raw.len() as u64 > MAX_FILE {
        return Err("Snippets file exceeds size limit.".into());
    }
    let saved: SavedSnippets =
        serde_json::from_slice(&raw).map_err(|_| "Snippets file could not be read.".to_string())?;
    if saved.version != 1 {
        return Err("Unsupported snippets format.".into());
    }
    validate(&saved.snippets)?;
    Ok(saved.snippets)
}

fn write(path: &Path, snippets: &[Snippet]) -> Result<(), String> {
    validate(snippets)?;
    let bytes = serde_json::to_vec(&SavedSnippets {
        version: 1,
        snippets: snippets.to_vec(),
    })
    .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_FILE {
        return Err("Snippets exceed storage limit.".into());
    }
    crate::clipboard::private_write(path, &bytes)
}

#[tauri::command]
pub fn snippets_list(
    window: WebviewWindow,
    state: tauri::State<'_, SnippetsState>,
) -> Result<Vec<Snippet>, String> {
    crate::panel::require_panel(&window)?;
    let _guard = state.0.lock().map_err(|e| e.to_string())?;
    read(&path(window.app_handle())?)
}

#[tauri::command]
pub fn snippets_save(
    window: WebviewWindow,
    state: tauri::State<'_, SnippetsState>,
    snippets: Vec<Snippet>,
) -> Result<Vec<Snippet>, String> {
    crate::panel::require_panel(&window)?;
    let _guard = state.0.lock().map_err(|e| e.to_string())?;
    write(&path(window.app_handle())?, &snippets)?;
    Ok(snippets)
}

#[tauri::command]
pub fn copy_text(
    window: WebviewWindow,
    clipboard: tauri::State<'_, crate::clipboard::ClipboardState>,
    text: String,
) -> Result<(), String> {
    crate::panel::require_panel(&window)?;
    if text.len() > MAX_COPY_TEXT {
        return Err("Text is too large to copy.".into());
    }
    crate::clipboard::copy_handoff(&window, &clipboard, text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snippets_round_trip_and_validate() {
        let dir = std::env::temp_dir().join(format!("buddy-snippets-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("snippets.json");
        let _ = fs::remove_file(&file);
        assert!(read(&file).unwrap().is_empty());

        let items = vec![Snippet {
            id: "snip-1".into(),
            title: "Daily standup".into(),
            trigger: "/standup".into(),
            body: "Yesterday:\nToday ({date}):\nBlockers:".into(),
            updated_at: 100,
        }];
        write(&file, &items).unwrap();
        assert_eq!(read(&file).unwrap(), items);

        assert!(
            write(
                &file,
                &[Snippet {
                    id: "../bad".into(),
                    title: "Bad".into(),
                    trigger: String::new(),
                    body: "x".into(),
                    updated_at: 100,
                }]
            )
            .is_err()
        );
        fs::remove_dir_all(dir).unwrap();
    }
}
