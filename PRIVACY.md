# Bondex Buddy privacy

The current application has no accounts, analytics, telemetry, cloud saves, or application network calls. Development tooling and dependency installation use the network; app behavior does not require a server.

The activity observer reads elapsed system idle time every five seconds. It does not read key contents, record typing, inspect app names, or capture screens. Cursor position is used transiently for hit testing and Ghost Mode. The left mouse-button state is checked while dragging to detect release. These values are not logged or stored.

Local `progress.json` in the operating system's application-data directory stores tasks, companion and timer preferences, equipped items, and focus totals. An active timer stores its deadline or paused time remaining and its linked task, so it can resume on restart. The Today view stores aggregate counts by task for the latest local day with a completed session. Saved tasks include their titles, completion state, focus-session counts, and any scheduled reminder. Choosing **Task** on a clipboard entry saves up to 120 characters of that entry as a task title. Water-break timing resets when the app launches. The landing page stores its selected companion and timer durations in your browser. Sound starts muted on each desktop launch.

Launch at login is an explicit option in menu bar or tray Settings in release builds. It uses the OS startup mechanism through Tauri's autostart plugin, and is never automatically enabled. Debug builds disable the option so a development executable is not accidentally registered.

The **Files** tab stores local copies of files you drop onto Ember or the thought bubble. The copies, file names, sizes, and expiration times live in `file-pouch/` in the app-data directory. Copies expire after 24 hours by default. The app removes expired copies while it runs and when it next starts. Removing a copy from the pouch leaves the original on disk.

The **Notes** scratchpad (`scratchpad.json`) and **Snippets** templates (`snippets.json`) are stored locally with owner-only file permissions on Unix. Optional clipboard **Auto-clean URLs** strips common tracking parameters locally, and **Auto-clear** clears the system clipboard after inactivity while preserving saved pins. The **Tools** tab reads local CPU, memory, disk, battery, uptime, local interface IP (without sending network packets), and local listening TCP ports only while inspected. **Keep Awake** uses local OS sleep-prevention APIs (`caffeinate` on macOS, `SetThreadExecutionState` on Windows) and stops automatically when disabled or when the app exits.

When you allow an agent in Quick Allow or Settings, Bondex Buddy stores its provider, session identifier, project folder name, activity, timestamps, reported model identifier, and observed usage counters locally, and scans recent local session files (last 7 days) only for allowed providers to display recent project names, models, numeric token totals, and local plan rate-limit windows. Records expire 24 hours after the latest hook signal. Buddy discards prompts, conversation text, tool inputs and outputs, and full working-directory and log paths. Turning Codex and Claude token usage off in Settings stops reading those numeric token totals and hides them.

Audio is generated locally. No microphone permission or recordings are used. To remove local progress, quit the app and remove its `progress.json`; this resets rewards and preferences. OS login registration can be disabled in Settings before removing the app.

The optional debug `native-test` feature creates an owned acceptance-test surface. It displays a transient click counter and coordinates for clicks on that surface, plus current window geometry and hit-test flags. These diagnostics are not saved or sent anywhere. The feature is inactive in normal builds and release builds, including release builds compiled with the feature enabled. It never enables OS login registration.

Relaunch handling uses local operating-system inter-process messaging. Forwarded command-line arguments and working directories are discarded by the application callback.
