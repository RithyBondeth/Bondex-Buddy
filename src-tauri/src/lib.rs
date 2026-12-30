mod activity;
mod agent_bridge;
mod agent_local;
mod agent_usage;
mod agents;
mod clipboard;
mod native_check;
mod panel;
mod placement;
mod pouch;
mod roaming;
mod scratchpad;
mod settings;
mod shell;
mod snippets;
mod storage;
mod system;
mod tray;

use tauri::{Emitter, Manager};

fn reveal_existing(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main")
        && let Err(error) = shell::show_existing(&window)
    {
        eprintln!("Could not restore habitat: {error}");
    }
}

pub fn run() {
    if agents::handle_hook_cli() || agent_bridge::handle_alert_cli() {
        return;
    }
    let app = tauri::Builder::default()
        // Detect a second process before startup observers or storage are initialized.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            reveal_existing(app);
        }))
        .manage(shell::ShellState::default())
        .manage(roaming::PlayState::default())
        .manage(storage::ProgressStorage::default())
        .manage(clipboard::ClipboardState::default())
        .manage(agents::AgentSetup::default())
        .manage(agent_bridge::BridgeState::default())
        .manage(pouch::PouchState::default())
        .manage(panel::PanelState::default())
        .manage(settings::SettingsState::default())
        .manage(system::SystemState::default())
        .manage(scratchpad::ScratchpadState::default())
        .manage(snippets::SnippetsState::default())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            panel::set_companion_open,
            settings::open_settings,
            settings::read_habitat_settings,
            settings::publish_habitat_settings,
            settings::change_habitat_setting,
            settings::launch_at_login,
            settings::set_launch_at_login,
            clipboard::clipboard_snapshot,
            clipboard::clipboard_capture_status,
            clipboard::set_clipboard_capture,
            clipboard::allow_clipboard,
            clipboard::set_clipboard_options,
            clipboard::clipboard_edit,
            clipboard::clipboard_copy,
            pouch::pouch_files,
            pouch::pouch_edit,
            pouch::pouch_drag,
            scratchpad::scratchpad_load,
            scratchpad::scratchpad_save,
            snippets::snippets_list,
            snippets::snippets_save,
            snippets::copy_text,
            system::system_vitals,
            system::keep_awake_status,
            system::set_keep_awake,
            system::listening_ports,
            system::kill_port_process,
            agents::agent_snapshot,
            agents::agent_handoff,
            agents::agent_connections,
            agents::agent_token_usage,
            agents::set_agent_token_usage,
            agents::agent_connect,
            agents::agent_connect_all,
            agent_bridge::agent_bridge_snapshot,
            agent_bridge::set_agent_bridge_prefs,
            agent_bridge::agent_respond_approval,
            agent_bridge::agent_dismiss_alert,
            agent_bridge::agent_send_prompt,
            agent_bridge::agent_send_test_alert,
            shell::set_pet_alert_interactive,
            roaming::play_snapshot,
            roaming::set_play_context,
            roaming::set_play_companion,
            roaming::set_playful_roaming,
            roaming::start_water_walk,
            roaming::return_water_walk,
            shell::show_shell,
            shell::show_shell_error,
            shell::update_shell_mask,
            shell::set_habitat_focused,
            shell::set_working,
            shell::set_ghost_mode,
            placement::hold_pet_pointer,
            placement::begin_drag,
            placement::nudge_habitat,
            shell::shell_visibility,
            shell::shell_focused,
            activity::activity_snapshot,
            storage::load_progress,
            storage::save_progress,
            native_check::native_check_status,
            native_check::native_check_action
        ])
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            settings::setup(app)?;
            tray::setup(app)?;
            clipboard::start(app.handle())?;
            pouch::start(app.handle());
            system::start(app.handle());
            agent_bridge::start(app.handle());
            native_check::setup(app)?;
            let window = app
                .get_webview_window("main")
                .ok_or("Habitat window missing")?;
            window.set_ignore_cursor_events(true)?;
            if let Some(monitor) = window.primary_monitor()? {
                shell::dock(&window, &monitor)?;
            }
            activity::start_observer(window.clone());
            shell::start_hit_testing(window);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main"
                && let tauri::WindowEvent::DragDrop(event) = event
                && let Some(main) = window.app_handle().get_webview_window("main")
            {
                pouch::drop_event(&main, event);
            }
            if let tauri::WindowEvent::Focused(focused) = event {
                match window.label() {
                    "main" => {
                        let _ = window.emit("habitat-focus", focused);
                    }
                    "settings" => settings::set_focused(window.app_handle(), *focused),
                    _ => {}
                }
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "settings" {
                    settings::set_focused(window.app_handle(), false);
                }
                api.prevent_close();
                if let Err(error) = window.hide() {
                    eprintln!("Could not hide habitat: {error}");
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to build Bondex Buddy");

    app.run(|handle, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            agent_bridge::clear_heartbeat();
        }
        // LaunchServices reuses the process on macOS and sends Reopen instead.
        #[cfg(target_os = "macos")]
        if matches!(event, tauri::RunEvent::Reopen { .. }) {
            reveal_existing(handle);
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (handle, event);
    });
}
