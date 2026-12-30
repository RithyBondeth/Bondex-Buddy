use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{Manager, WebviewWindow};

const MAX_NOTES: usize = 8;
const MAX_TITLE: usize = 40;
const MAX_BODY: usize = 32_768;
const MAX_FILE: u64 = 512 * 1024;

#[derive(Default)]
pub struct ScratchpadState(Mutex<()>);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteTab {
    pub id: String,
    pub title: String,
    pub body: String,
    pub updated_at: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScratchpadData {
    pub version: u8,
    pub active_id: String,
    pub notes: Vec<NoteTab>,
}

fn default_data(now: u64) -> ScratchpadData {
    ScratchpadData {
        version: 1,
        active_id: "note-1".into(),
        notes: vec![NoteTab {
            id: "note-1".into(),
            title: "Scratch".into(),
            body: String::new(),
            updated_at: now,
        }],
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn validate(data: &ScratchpadData) -> Result<(), String> {
    if data.version != 1 || data.notes.is_empty() || data.notes.len() > MAX_NOTES {
        return Err("Scratchpad can hold 1 to 8 tabs.".into());
    }
    let mut seen = std::collections::HashSet::new();
    for note in &data.notes {
        if !valid_id(&note.id) || !seen.insert(&note.id) {
            return Err("Invalid scratchpad tab identifier.".into());
        }
        if note.title.trim().is_empty() || note.title.chars().count() > MAX_TITLE {
            return Err("Tab titles must be 1 to 40 characters.".into());
        }
        if note.body.len() > MAX_BODY {
            return Err("Each note is limited to 32 KB.".into());
        }
    }
    if !seen.contains(&data.active_id) {
        return Err("Active scratchpad tab does not exist.".into());
    }
    Ok(())
}

fn path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("scratchpad.json"))
}

fn read(path: &Path) -> Result<Option<ScratchpadData>, String> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.to_string()),
    };
    let mut raw = Vec::new();
    file.take(MAX_FILE + 1)
        .read_to_end(&mut raw)
        .map_err(|e| e.to_string())?;
    if raw.len() as u64 > MAX_FILE {
        return Err("Scratchpad file exceeds size limit.".into());
    }
    let data: ScratchpadData = serde_json::from_slice(&raw)
        .map_err(|_| "Scratchpad data could not be read.".to_string())?;
    validate(&data)?;
    Ok(Some(data))
}

fn write(path: &Path, data: &ScratchpadData) -> Result<(), String> {
    validate(data)?;
    let bytes = serde_json::to_vec(data).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_FILE {
        return Err("Scratchpad exceeds storage limit.".into());
    }
    crate::clipboard::private_write(path, &bytes)
}

#[tauri::command]
pub fn scratchpad_load(
    window: WebviewWindow,
    state: tauri::State<'_, ScratchpadState>,
) -> Result<ScratchpadData, String> {
    crate::panel::require_panel(&window)?;
    let _guard = state.0.lock().map_err(|e| e.to_string())?;
    Ok(read(&path(window.app_handle())?)?.unwrap_or_else(|| default_data(crate::agents::now_ms())))
}

#[tauri::command]
pub fn scratchpad_save(
    window: WebviewWindow,
    state: tauri::State<'_, ScratchpadState>,
    data: ScratchpadData,
) -> Result<ScratchpadData, String> {
    crate::panel::require_panel(&window)?;
    let _guard = state.0.lock().map_err(|e| e.to_string())?;
    write(&path(window.app_handle())?, &data)?;
    Ok(data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scratchpad_round_trips_and_enforces_limits() {
        let dir =
            std::env::temp_dir().join(format!("buddy-scratchpad-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("scratchpad.json");
        let _ = fs::remove_file(&file);
        assert_eq!(read(&file).unwrap(), None);

        let mut data = default_data(100);
        data.notes[0].body = "# Ideas\n- Build great tools".into();
        write(&file, &data).unwrap();
        assert_eq!(read(&file).unwrap(), Some(data.clone()));

        data.active_id = "missing".into();
        assert!(write(&file, &data).is_err());

        fs::remove_dir_all(dir).unwrap();
    }
}
