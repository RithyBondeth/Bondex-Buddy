# Release preparation

The manual `Package desktop app` workflow builds ad-hoc-signed QA disk images for Apple Silicon and Intel Macs, plus an unsigned Windows NSIS installer. Each job uploads its installer and third-party notices as an Actions artifact. The website can link to the public installers from a GitHub release or another HTTPS host. See the [website configuration](../website/README.md#repository-and-deployment) for the download URLs.

Dependency notices are described in [the notice workflow](../third-party/README.md) and [verification report](verification/release-notices.md). `npm run notices:generate` builds the supported desktop dependency inventory and copies available texts; `npm run notices:check` verifies snapshot freshness. Desktop packaging performs that check automatically and includes the files under `third-party/` in the application resources. The manual packaging workflow also stages a standalone copy beside its app/installer artifacts.

The packaging workflow runs `npm run notices:require-texts` to verify the pinned license evidence. Review the [generated notices](../third-party/generated/NOTICES.md) and choose a project license before publishing.

For resource measurements, identify the app and its associated WebView PIDs in the OS process viewer, then run `python3 scripts/profile_processes.py --pid APP_PID --pid WEBVIEW_PID --seconds 10 --label visible-idle`. Repeat for hidden, focusing, and audio-on states. CPU is expressed as a percentage of one core; summed RSS can double-count shared pages. Supplying only the main PID does not measure the entire application. The helper uses `ps` on macOS and `Get-Process` on Windows; Windows execution still needs native verification.

Before distributing:

- Install the DMG on Apple Silicon and Intel and the NSIS bundle on Windows. Check that the tray opens, roaming settings survive Hide/Show and restart, and a task-bound timer resumes after quit. Reopen after a focus deadline to check that Today and the task are each credited once. Finish the [native acceptance checklist](verification/phase-1.md) for click-through, placement, and display scaling.
- Run the release app from a stable installed location before enabling login. Debug builds disable login registration. Do not enable startup for a disposable build path.
- Profile both the Rust process and its associated WebView processes while visible, hidden, focusing, and muted/unmuted. No resource budget is claimed yet.
- Replace provisional fox poses and wardrobe layers with approved sprite sheets; review procedural sound or supply approved Foley.
- Review the app identifier, version, icons, and distribution notice obligations.
- Configure [Apple signing and notarization](https://v2.tauri.app/distribute/sign/macos/) and [Windows signing](https://v2.tauri.app/distribute/sign/windows/) for public installers.
- Review `PRIVACY.md` against the final shipped behavior and bundle third-party license notices.

Signing and native OS acceptance are not established by a frontend build or unit tests. The manual packaging workflow intentionally keeps distribution separate from compilation.
