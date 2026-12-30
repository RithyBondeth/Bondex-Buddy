use serde::Serialize;
use std::sync::{
    Mutex,
    atomic::{AtomicU64, Ordering},
};
use tauri::{Emitter, Manager, PhysicalPosition, WebviewWindow};

static POCKET_EPOCH: AtomicU64 = AtomicU64::new(0);

#[derive(Default)]
pub struct PanelState(Mutex<Option<Collapsed>>);
struct Collapsed {
    position: PhysicalPosition<i32>,
    expanded_position: PhysicalPosition<i32>,
    size: PocketSize,
    manual: bool,
    spacious: bool,
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PocketSize {
    width: f64,
    height: f64,
}
fn expanded_size(work_width: f64, work_height: f64, spacious: bool) -> PocketSize {
    let (target_w, target_h) = if spacious {
        (440.0, 500.0)
    } else {
        (348.0, 404.0)
    };
    PocketSize {
        width: work_width.clamp(220.0, target_w),
        height: work_height.clamp(200.0, target_h),
    }
}

fn moved_significantly(a: PhysicalPosition<i32>, b: PhysicalPosition<i32>) -> bool {
    (a.x - b.x).abs() > 2 || (a.y - b.y).abs() > 2
}

fn compute_collapsed(
    saved_position: PhysicalPosition<i32>,
    saved_expanded: PhysicalPosition<i32>,
    current_expanded: PhysicalPosition<i32>,
) -> (PhysicalPosition<i32>, bool) {
    let moved = moved_significantly(current_expanded, saved_expanded);
    let collapsed = if moved {
        PhysicalPosition::new(
            saved_position.x + (current_expanded.x - saved_expanded.x),
            saved_position.y + (current_expanded.y - saved_expanded.y),
        )
    } else {
        saved_position
    };
    (collapsed, moved)
}

pub fn request_open(app: &tauri::AppHandle, tab: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.emit("buddy-tab", tab);
        let _ = window.set_focus();
    }
}
#[tauri::command]
pub fn set_companion_open(
    window: WebviewWindow,
    open: bool,
    spacious: Option<bool>,
) -> Result<PocketSize, String> {
    if window.label() != "main" {
        return Err("Only Ember can open its pocket".into());
    }
    let app = window.app_handle();
    let panel = app.state::<PanelState>();
    let mut previous = panel.0.lock().map_err(|e| e.to_string())?;
    let shell = app.state::<crate::shell::ShellState>();
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    let want_spacious = spacious.unwrap_or(false);
    if open {
        let needs_resize = previous
            .as_ref()
            .is_none_or(|saved| saved.spacious != want_spacious);
        if needs_resize {
            let monitor = window
                .current_monitor()
                .map_err(|e| e.to_string())?
                .or(window.primary_monitor().map_err(|e| e.to_string())?)
                .ok_or("Display unavailable")?;
            let area = monitor.work_area();
            let manual = previous
                .as_ref()
                .map_or(shell.manual_placement.load(Ordering::Relaxed), |saved| {
                    saved.manual
                });
            let base_position = if let Some(saved) = previous.as_ref() {
                let current = window.outer_position().map_err(|e| e.to_string())?;
                let (pos, _) = compute_collapsed(saved.position, saved.expanded_position, current);
                pos
            } else {
                let current = window.outer_position().map_err(|e| e.to_string())?;
                // Keep non-manually-dragged pets anchored on the work-area floor
                // even if the user clicked during a wall climb or dock peek.
                let grounded = if manual {
                    current
                } else {
                    PhysicalPosition::new(
                        current.x,
                        area.position.y + area.size.height as i32 - (200.0 * scale).round() as i32,
                    )
                };
                crate::placement::clamp_for_size(&window, grounded, 220.0, 200.0)
                    .map_err(|e| e.to_string())?
            };
            let size = expanded_size(
                area.size.width as f64 / scale,
                area.size.height as f64 / scale,
                want_spacious,
            );
            let position_expanded = PhysicalPosition::new(
                (base_position.x - ((size.width - 220.0) * scale).round() as i32).clamp(
                    area.position.x,
                    (area.position.x + area.size.width as i32
                        - (size.width * scale).round() as i32)
                        .max(area.position.x),
                ),
                (base_position.y - ((size.height - 200.0) * scale).round() as i32).clamp(
                    area.position.y,
                    (area.position.y + area.size.height as i32
                        - (size.height * scale).round() as i32)
                        .max(area.position.y),
                ),
            );
            POCKET_EPOCH.fetch_add(1, Ordering::Relaxed);
            shell.tools_open.store(true, Ordering::Relaxed);
            if let Err(error) = window
                .set_size(tauri::LogicalSize::new(size.width, size.height))
                .and_then(|_| window.set_position(position_expanded))
            {
                let _ = window.set_size(tauri::LogicalSize::new(220.0, 200.0));
                let _ = window.set_position(base_position);
                shell.tools_open.store(false, Ordering::Relaxed);
                *previous = None;
                return Err(error.to_string());
            }
            *previous = Some(Collapsed {
                position: base_position,
                expanded_position: position_expanded,
                size,
                manual,
                spacious: want_spacious,
            });
        }
        window
            .set_ignore_cursor_events(false)
            .map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        window.set_focus().map_err(|e| e.to_string())?;
        return Ok(previous.as_ref().map_or(
            PocketSize {
                width: 348.0,
                height: 404.0,
            },
            |saved| saved.size,
        ));
    }
    if let Some(saved) = previous.as_ref() {
        let expanded = window.outer_position().map_err(|e| e.to_string())?;
        let (collapsed, moved) =
            compute_collapsed(saved.position, saved.expanded_position, expanded);
        // Clamp using the known 220x200 target size instead of calling keep_visible(),
        // because macOS set_size/set_position dispatch asynchronously on the main queue
        // and reading outer_position() immediately afterward returns the old expanded origin.
        let clamped = crate::placement::clamp_for_size(&window, collapsed, 220.0, 200.0)
            .map_err(|e| e.to_string())?;
        window
            .set_size(tauri::LogicalSize::new(220.0, 200.0))
            .map_err(|e| e.to_string())?;
        window.set_position(clamped).map_err(|e| e.to_string())?;
        shell
            .manual_placement
            .store(saved.manual || moved, Ordering::Relaxed);
        *previous = None;
        // Clear tools_open after the main queue finishes set_size + set_position so
        // the hit-testing/roaming thread never reads the stale expanded outer_position().
        let epoch = POCKET_EPOCH.fetch_add(1, Ordering::Relaxed) + 1;
        let handle = app.clone();
        if window
            .run_on_main_thread(move || {
                if POCKET_EPOCH.load(Ordering::Relaxed) == epoch {
                    handle
                        .state::<crate::shell::ShellState>()
                        .tools_open
                        .store(false, Ordering::Relaxed);
                }
            })
            .is_err()
        {
            shell.tools_open.store(false, Ordering::Relaxed);
        }
    } else {
        shell.tools_open.store(false, Ordering::Relaxed);
    }
    Ok(PocketSize {
        width: 220.0,
        height: 200.0,
    })
}
pub fn require_panel(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Only Ember can access its tools".into());
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pocket_fits_small_and_scaled_work_areas() {
        let regular = expanded_size(1440.0, 816.0, false);
        assert_eq!((regular.width, regular.height), (348.0, 404.0));
        let spacious = expanded_size(1440.0, 816.0, true);
        assert_eq!((spacious.width, spacious.height), (440.0, 500.0));
        let small = expanded_size(240.0, 250.0, true);
        assert_eq!((small.width, small.height), (240.0, 250.0));
    }

    #[test]
    fn collapsing_restores_exact_dock_origin_without_upward_drift() {
        let origin = PhysicalPosition::new(2584, 1374);
        let expanded = PhysicalPosition::new(2328, 966);
        // 1px OS rounding does not mark manual movement or shift the pet upward.
        let (restored, moved) =
            compute_collapsed(origin, expanded, PhysicalPosition::new(2329, 966));
        assert_eq!(restored, origin);
        assert!(!moved);
        // Intentional dragging while open preserves the drag delta cleanly.
        let (dragged, moved) =
            compute_collapsed(origin, expanded, PhysicalPosition::new(2128, 866));
        assert_eq!(dragged, PhysicalPosition::new(2384, 1274));
        assert!(moved);
    }
}
