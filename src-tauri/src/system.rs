use std::{net::UdpSocket, process::Command, sync::Mutex, thread, time::Duration};

#[cfg(target_os = "macos")]
use std::process::{Child, Stdio};

#[cfg(target_os = "windows")]
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::agents::now_ms;

#[derive(Default)]
pub struct SystemState(Mutex<SystemInner>);

#[derive(Default)]
struct SystemInner {
    prev_cpu: Option<(u64, u64)>,
    awake: AwakeRuntime,
}

#[derive(Default)]
struct AwakeRuntime {
    active: bool,
    indefinite: bool,
    expires_at: Option<u64>,
    #[cfg(target_os = "macos")]
    child: Option<Child>,
    #[cfg(target_os = "windows")]
    stop: Option<Arc<AtomicBool>>,
}

impl AwakeRuntime {
    fn stop(&mut self) {
        self.active = false;
        self.indefinite = false;
        self.expires_at = None;
        #[cfg(target_os = "macos")]
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        #[cfg(target_os = "windows")]
        if let Some(flag) = self.stop.take() {
            flag.store(true, Ordering::Relaxed);
        }
    }

    fn refresh(&mut self, now: u64) -> KeepAwakeStatus {
        if self.active {
            if let Some(deadline) = self.expires_at
                && now >= deadline
            {
                self.stop();
            }
            #[cfg(target_os = "macos")]
            if let Some(child) = self.child.as_mut()
                && child.try_wait().ok().flatten().is_some()
            {
                self.child = None;
                self.active = false;
                self.indefinite = false;
                self.expires_at = None;
            }
        }
        KeepAwakeStatus {
            active: self.active,
            indefinite: self.active && self.indefinite,
            remaining_ms: self
                .active
                .then_some(self.expires_at)
                .flatten()
                .map(|deadline| deadline.saturating_sub(now)),
        }
    }

    fn start(&mut self, minutes: Option<u32>, now: u64) -> Result<KeepAwakeStatus, String> {
        if let Some(m) = minutes
            && !(1..=720).contains(&m)
        {
            return Err("Choose a Keep Awake duration from 1 to 720 minutes.".into());
        }
        let already_running = self.active;
        if !already_running {
            #[cfg(target_os = "macos")]
            {
                let pid = std::process::id().to_string();
                let child = Command::new("/usr/bin/caffeinate")
                    .args(["-di", "-w", &pid])
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|_| "Could not start Keep Awake on this Mac.".to_string())?;
                self.child = Some(child);
            }
            #[cfg(target_os = "windows")]
            {
                let stop = Arc::new(AtomicBool::new(false));
                let worker = Arc::clone(&stop);
                thread::spawn(move || {
                    win_keep_awake_loop(&worker);
                });
                self.stop = Some(stop);
            }
        }
        self.active = true;
        self.indefinite = minutes.is_none();
        self.expires_at = minutes.map(|m| now.saturating_add(u64::from(m) * 60_000));
        Ok(self.refresh(now))
    }
}

impl Drop for AwakeRuntime {
    fn drop(&mut self) {
        self.stop();
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeepAwakeStatus {
    pub active: bool,
    pub indefinite: bool,
    pub remaining_ms: Option<u64>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemVitals {
    pub cpu_percent: Option<f64>,
    pub cpu_cores: usize,
    pub memory_used_bytes: Option<u64>,
    pub memory_total_bytes: Option<u64>,
    pub memory_percent: Option<f64>,
    pub disk_free_bytes: Option<u64>,
    pub disk_total_bytes: Option<u64>,
    pub disk_used_percent: Option<f64>,
    pub battery_percent: Option<u8>,
    pub battery_charging: Option<bool>,
    pub battery_source: Option<String>,
    pub local_ip: Option<String>,
    pub uptime_seconds: Option<u64>,
    pub awake: KeepAwakeStatus,
    pub sampled_at_ms: u64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortEntry {
    pub pid: u32,
    pub process: String,
    pub port: u16,
    pub address: String,
    pub own: bool,
}

fn cpu_delta_percent(prev: &mut Option<(u64, u64)>, idle: u64, total: u64) -> Option<f64> {
    let previous = prev.replace((idle, total))?;
    let total_delta = total.saturating_sub(previous.1);
    let idle_delta = idle.saturating_sub(previous.0);
    if total_delta == 0 {
        return Some(0.0);
    }
    let busy = total_delta.saturating_sub(idle_delta) as f64;
    Some((busy * 100.0 / total_delta as f64).clamp(0.0, 100.0))
}

fn local_ip() -> Option<String> {
    // Connecting a UDP socket picks the local interface route without sending packets.
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:80").ok()?;
    let addr = socket.local_addr().ok()?.ip();
    (!addr.is_loopback() && !addr.is_unspecified()).then(|| addr.to_string())
}

#[cfg(target_os = "macos")]
fn read_cpu_ticks() -> Option<(u64, u64)> {
    const HOST_CPU_LOAD_INFO: i32 = 3;
    const HOST_CPU_LOAD_INFO_COUNT: u32 = 4;
    unsafe extern "C" {
        fn mach_host_self() -> u32;
        fn host_statistics(
            host_priv: u32,
            flavor: i32,
            host_info_out: *mut u32,
            host_info_out_cnt: *mut u32,
        ) -> i32;
    }
    let mut info = [0u32; 4];
    let mut count = HOST_CPU_LOAD_INFO_COUNT;
    // SAFETY: `info` has length 4 matching HOST_CPU_LOAD_INFO_COUNT (USER, SYSTEM, IDLE, NICE).
    let kr = unsafe {
        host_statistics(
            mach_host_self(),
            HOST_CPU_LOAD_INFO,
            info.as_mut_ptr(),
            &mut count,
        )
    };
    if kr != 0 || count < 4 {
        return None;
    }
    let user = u64::from(info[0]);
    let system = u64::from(info[1]);
    let idle = u64::from(info[2]);
    let nice = u64::from(info[3]);
    let total = user
        .saturating_add(system)
        .saturating_add(idle)
        .saturating_add(nice);
    Some((idle, total))
}

#[cfg(target_os = "macos")]
fn run_text(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    output
        .status
        .success()
        .then(|| String::from_utf8_lossy(&output.stdout).into_owned())
}

#[cfg(target_os = "macos")]
fn read_memory() -> Option<(u64, u64)> {
    let total: u64 = run_text("/usr/sbin/sysctl", &["-n", "hw.memsize"])?
        .trim()
        .parse()
        .ok()?;
    let vm = run_text("/usr/bin/vm_stat", &[])?;
    let used = parse_vm_stat_used(&vm)?;
    Some((used.min(total), total))
}

#[cfg(target_os = "macos")]
fn read_disk() -> Option<(u64, u64)> {
    let out = run_text("/bin/df", &["-k", "/"])?;
    parse_df_k(&out)
}

#[cfg(target_os = "macos")]
fn read_battery() -> (Option<u8>, Option<bool>, Option<String>) {
    match run_text("/usr/bin/pmset", &["-g", "batt"]) {
        Some(out) => parse_pmset_battery(&out),
        None => (None, None, None),
    }
}

#[cfg(target_os = "macos")]
fn read_uptime() -> Option<u64> {
    let out = run_text("/usr/sbin/sysctl", &["-n", "kern.boottime"])?;
    let boot = parse_boottime_sec(&out)?;
    let now_sec = now_ms() / 1000;
    Some(now_sec.saturating_sub(boot))
}

#[cfg(target_os = "macos")]
fn list_ports_native() -> Result<Vec<PortEntry>, String> {
    let output = Command::new("/usr/sbin/lsof")
        .args(["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcPn"])
        .output()
        .map_err(|_| "Could not inspect listening ports.".to_string())?;
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(parse_lsof_ports(&text, std::process::id()))
}

#[cfg(target_os = "macos")]
fn terminate_pid(pid: u32) -> Result<(), String> {
    let status = Command::new("/bin/kill")
        .args(["-TERM", &pid.to_string()])
        .status()
        .map_err(|_| "Could not stop that process.".to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Permission denied or process already exited.".into())
    }
}

#[cfg(target_os = "windows")]
fn win_keep_awake_loop(stop: &AtomicBool) {
    const ES_CONTINUOUS: u32 = 0x8000_0000;
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn SetThreadExecutionState(es_flags: u32) -> u32;
    }
    // SAFETY: documented Win32 power management API with scalar flags.
    unsafe {
        SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED);
    }
    while !stop.load(Ordering::Relaxed) {
        thread::sleep(Duration::from_millis(250));
    }
    // SAFETY: clears previous continuous execution state on this worker thread.
    unsafe {
        SetThreadExecutionState(ES_CONTINUOUS);
    }
}

#[cfg(target_os = "windows")]
fn read_cpu_ticks() -> Option<(u64, u64)> {
    #[repr(C)]
    #[derive(Default)]
    struct FileTime {
        low: u32,
        high: u32,
    }
    impl FileTime {
        fn as_u64(&self) -> u64 {
            (u64::from(self.high) << 32) | u64::from(self.low)
        }
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemTimes(idle: *mut FileTime, kernel: *mut FileTime, user: *mut FileTime) -> i32;
    }
    let (mut idle, mut kernel, mut user) = (
        FileTime::default(),
        FileTime::default(),
        FileTime::default(),
    );
    // SAFETY: valid writable pointers to initialized FILETIME structs.
    if unsafe { GetSystemTimes(&mut idle, &mut kernel, &mut user) } == 0 {
        return None;
    }
    let idle_v = idle.as_u64();
    // On Windows, kernel time includes idle time.
    let total = kernel.as_u64().saturating_add(user.as_u64());
    Some((idle_v, total))
}

#[cfg(target_os = "windows")]
fn read_memory() -> Option<(u64, u64)> {
    #[repr(C)]
    struct MemoryStatusEx {
        length: u32,
        memory_load: u32,
        total_phys: u64,
        avail_phys: u64,
        total_page_file: u64,
        avail_page_file: u64,
        total_virtual: u64,
        avail_virtual: u64,
        avail_extended_virtual: u64,
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GlobalMemoryStatusEx(buffer: *mut MemoryStatusEx) -> i32;
    }
    let mut status = MemoryStatusEx {
        length: std::mem::size_of::<MemoryStatusEx>() as u32,
        memory_load: 0,
        total_phys: 0,
        avail_phys: 0,
        total_page_file: 0,
        avail_page_file: 0,
        total_virtual: 0,
        avail_virtual: 0,
        avail_extended_virtual: 0,
    };
    // SAFETY: `length` matches sizeof(MEMORYSTATUSEX).
    if unsafe { GlobalMemoryStatusEx(&mut status) } == 0 {
        return None;
    }
    Some((
        status.total_phys.saturating_sub(status.avail_phys),
        status.total_phys,
    ))
}

#[cfg(target_os = "windows")]
fn read_disk() -> Option<(u64, u64)> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetDiskFreeSpaceExW(
            directory: *const u16,
            free_bytes_available: *mut u64,
            total_bytes: *mut u64,
            total_free_bytes: *mut u64,
        ) -> i32;
    }
    let path: Vec<u16> = "C:\\\0".encode_utf16().collect();
    let (mut avail, mut total, mut total_free) = (0u64, 0u64, 0u64);
    // SAFETY: null-terminated UTF-16 path and valid output pointers.
    if unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut avail, &mut total, &mut total_free) } == 0 {
        return None;
    }
    Some((avail, total))
}

#[cfg(target_os = "windows")]
fn read_battery() -> (Option<u8>, Option<bool>, Option<String>) {
    #[repr(C)]
    struct PowerStatus {
        ac_line_status: u8,
        battery_flag: u8,
        battery_life_percent: u8,
        system_status_flag: u8,
        battery_life_time: u32,
        battery_full_life_time: u32,
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemPowerStatus(status: *mut PowerStatus) -> i32;
    }
    let mut status = PowerStatus {
        ac_line_status: 255,
        battery_flag: 255,
        battery_life_percent: 255,
        system_status_flag: 0,
        battery_life_time: 0,
        battery_full_life_time: 0,
    };
    // SAFETY: documented Win32 SYSTEM_POWER_STATUS struct layout.
    if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
        return (None, None, None);
    }
    let percent = (status.battery_life_percent <= 100).then_some(status.battery_life_percent);
    let charging = match status.ac_line_status {
        1 => Some(true),
        0 => Some(false),
        _ => None,
    };
    let source = match status.ac_line_status {
        1 => Some("AC Power".into()),
        0 => Some("Battery".into()),
        _ => None,
    };
    (percent, charging, source)
}

#[cfg(target_os = "windows")]
fn read_uptime() -> Option<u64> {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetTickCount64() -> u64;
    }
    // SAFETY: GetTickCount64 takes no parameters.
    Some(unsafe { GetTickCount64() } / 1000)
}

#[cfg(target_os = "windows")]
fn list_ports_native() -> Result<Vec<PortEntry>, String> {
    let netstat = Command::new("netstat")
        .args(["-ano", "-p", "tcp"])
        .output()
        .map_err(|_| "Could not inspect listening ports.".to_string())?;
    let tasklist = Command::new("tasklist")
        .args(["/FO", "CSV", "/NH"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
        .unwrap_or_default();
    Ok(parse_windows_ports(
        &String::from_utf8_lossy(&netstat.stdout),
        &tasklist,
        std::process::id(),
    ))
}

#[cfg(target_os = "windows")]
fn terminate_pid(pid: u32) -> Result<(), String> {
    let status = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/F"])
        .status()
        .map_err(|_| "Could not stop that process.".to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("Permission denied or process already exited.".into())
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn read_cpu_ticks() -> Option<(u64, u64)> {
    None
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn read_memory() -> Option<(u64, u64)> {
    None
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn read_disk() -> Option<(u64, u64)> {
    None
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn read_battery() -> (Option<u8>, Option<bool>, Option<String>) {
    (None, None, None)
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn read_uptime() -> Option<u64> {
    None
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn list_ports_native() -> Result<Vec<PortEntry>, String> {
    Ok(Vec::new())
}
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
fn terminate_pid(_pid: u32) -> Result<(), String> {
    Err("Port management is available on macOS and Windows.".into())
}

#[allow(dead_code)]
fn parse_vm_stat_used(text: &str) -> Option<u64> {
    let mut page_size: u64 = 4096;
    let mut wired: u64 = 0;
    let mut anon: u64 = 0;
    let mut purgeable: u64 = 0;
    let mut compressed: u64 = 0;
    let mut active: u64 = 0;
    let mut has_anon = false;
    for line in text.lines() {
        if let Some(rest) = line.split("page size of ").nth(1)
            && let Some(num) = rest.split_whitespace().next()
            && let Ok(parsed) = num.parse::<u64>()
        {
            page_size = parsed;
            continue;
        }
        let Some((key, value)) = line.split_once(':') else {
            continue;
        };
        let Ok(pages) = value.trim().trim_end_matches('.').parse::<u64>() else {
            continue;
        };
        match key.trim() {
            "Pages wired down" => wired = pages,
            "Anonymous pages" => {
                anon = pages;
                has_anon = true;
            }
            "Pages purgeable" => purgeable = pages,
            "Pages occupied by compressor" => compressed = pages,
            "Pages active" => active = pages,
            _ => {}
        }
    }
    let app_pages = if has_anon {
        anon.saturating_sub(purgeable)
    } else {
        active
    };
    let used_pages = app_pages.saturating_add(wired).saturating_add(compressed);
    (used_pages > 0).then(|| used_pages.saturating_mul(page_size))
}

#[allow(dead_code)]
fn parse_df_k(text: &str) -> Option<(u64, u64)> {
    let line = text.lines().nth(1)?;
    let cols: Vec<_> = line.split_whitespace().collect();
    if cols.len() < 4 {
        return None;
    }
    let total_kb: u64 = cols[1].parse().ok()?;
    let avail_kb: u64 = cols[3].parse().ok()?;
    Some((avail_kb.saturating_mul(1024), total_kb.saturating_mul(1024)))
}

#[allow(dead_code)]
fn parse_pmset_battery(text: &str) -> (Option<u8>, Option<bool>, Option<String>) {
    let mut source = None;
    if let Some(first) = text.lines().next() {
        if first.contains("AC Power") {
            source = Some("AC Power".into());
        } else if first.contains("Battery Power") {
            source = Some("Battery".into());
        }
    }
    for line in text.lines().skip(1) {
        if let Some(pos) = line.find('%') {
            let prefix = &line[..pos];
            let digits: String = prefix
                .chars()
                .rev()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .chars()
                .rev()
                .collect();
            if let Ok(pct) = digits.parse::<u8>() {
                let charging = line.contains("charging") && !line.contains("discharging")
                    || line.contains("charged")
                    || source.as_deref() == Some("AC Power");
                return (Some(pct.min(100)), Some(charging), source);
            }
        }
    }
    (None, None, source)
}

#[allow(dead_code)]
fn parse_boottime_sec(text: &str) -> Option<u64> {
    let after = text.split("sec =").nth(1)?;
    after.split(',').next()?.trim().parse().ok()
}

#[allow(dead_code)]
fn parse_lsof_ports(text: &str, own_pid: u32) -> Vec<PortEntry> {
    let mut entries = Vec::new();
    let mut pid: Option<u32> = None;
    let mut process = String::new();
    for line in text.lines() {
        let mut chars = line.chars();
        let Some(tag) = chars.next() else { continue };
        let value = chars.as_str();
        match tag {
            'p' => {
                pid = value.parse::<u32>().ok();
                process.clear();
            }
            'c' => {
                process = value.chars().filter(|c| !c.is_control()).take(48).collect();
            }
            'n' => {
                let Some(current_pid) = pid else { continue };
                let Some((host, port_str)) = value.rsplit_once(':') else {
                    continue;
                };
                let Ok(port) = port_str.parse::<u16>() else {
                    continue;
                };
                let address = host.trim_matches(['[', ']']).to_string();
                if !entries
                    .iter()
                    .any(|e: &PortEntry| e.pid == current_pid && e.port == port)
                {
                    entries.push(PortEntry {
                        pid: current_pid,
                        process: if process.is_empty() {
                            "process".into()
                        } else {
                            process.clone()
                        },
                        port,
                        address,
                        own: current_pid == own_pid,
                    });
                }
            }
            _ => {}
        }
    }
    entries.sort_by_key(|e| (e.port, e.pid));
    entries
}

#[allow(dead_code)]
fn parse_windows_ports(netstat: &str, tasklist: &str, own_pid: u32) -> Vec<PortEntry> {
    let mut names = std::collections::HashMap::new();
    for line in tasklist.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with('"') {
            continue;
        }
        let mut parts = trimmed.split("\",\"");
        if let (Some(raw_name), Some(raw_pid)) = (parts.next(), parts.next())
            && let Ok(pid) = raw_pid.trim_matches('"').parse::<u32>()
        {
            let name = raw_name
                .trim_matches('"')
                .strip_suffix(".exe")
                .unwrap_or(raw_name.trim_matches('"'))
                .chars()
                .filter(|c| !c.is_control())
                .take(48)
                .collect::<String>();
            names.insert(pid, name);
        }
    }
    let mut entries = Vec::new();
    for line in netstat.lines() {
        let cols: Vec<_> = line.split_whitespace().collect();
        if cols.len() < 5 || cols[0] != "TCP" || cols[3] != "LISTENING" {
            continue;
        }
        let Ok(pid) = cols[4].parse::<u32>() else {
            continue;
        };
        let Some((host, port_str)) = cols[1].rsplit_once(':') else {
            continue;
        };
        let Ok(port) = port_str.parse::<u16>() else {
            continue;
        };
        if !entries
            .iter()
            .any(|e: &PortEntry| e.pid == pid && e.port == port)
        {
            entries.push(PortEntry {
                pid,
                process: names
                    .get(&pid)
                    .cloned()
                    .unwrap_or_else(|| format!("PID {pid}")),
                port,
                address: host.trim_matches(['[', ']']).to_string(),
                own: pid == own_pid,
            });
        }
    }
    entries.sort_by_key(|e| (e.port, e.pid));
    entries
}

pub fn start(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        loop {
            if let Ok(mut inner) = app.state::<SystemState>().0.lock() {
                inner.awake.refresh(now_ms());
            }
            thread::sleep(Duration::from_secs(10));
        }
    });
}

#[tauri::command]
pub async fn system_vitals(window: WebviewWindow) -> Result<SystemVitals, String> {
    crate::panel::require_panel(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        let sampled_at_ms = now_ms();
        let cpu_ticks = read_cpu_ticks();
        let memory = read_memory();
        let disk = read_disk();
        let (battery_percent, battery_charging, battery_source) = read_battery();
        let ip = local_ip();
        let uptime_seconds = read_uptime();
        let cpu_cores = thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1);
        let state = window.state::<SystemState>();
        let mut inner = state.0.lock().map_err(|e| e.to_string())?;
        let cpu_percent =
            cpu_ticks.and_then(|(idle, total)| cpu_delta_percent(&mut inner.prev_cpu, idle, total));
        let awake = inner.awake.refresh(sampled_at_ms);
        let (memory_used_bytes, memory_total_bytes, memory_percent) = match memory {
            Some((used, total)) if total > 0 => (
                Some(used),
                Some(total),
                Some((used as f64 * 100.0 / total as f64).clamp(0.0, 100.0)),
            ),
            _ => (None, None, None),
        };
        let (disk_free_bytes, disk_total_bytes, disk_used_percent) = match disk {
            Some((free, total)) if total > 0 => (
                Some(free),
                Some(total),
                Some((total.saturating_sub(free) as f64 * 100.0 / total as f64).clamp(0.0, 100.0)),
            ),
            _ => (None, None, None),
        };
        Ok(SystemVitals {
            cpu_percent,
            cpu_cores,
            memory_used_bytes,
            memory_total_bytes,
            memory_percent,
            disk_free_bytes,
            disk_total_bytes,
            disk_used_percent,
            battery_percent,
            battery_charging,
            battery_source,
            local_ip: ip,
            uptime_seconds,
            awake,
            sampled_at_ms,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn keep_awake_status(
    window: WebviewWindow,
    state: tauri::State<'_, SystemState>,
) -> Result<KeepAwakeStatus, String> {
    crate::panel::require_panel(&window)?;
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    Ok(inner.awake.refresh(now_ms()))
}

#[tauri::command]
pub fn set_keep_awake(
    window: WebviewWindow,
    state: tauri::State<'_, SystemState>,
    active: bool,
    minutes: Option<u32>,
) -> Result<KeepAwakeStatus, String> {
    crate::panel::require_panel(&window)?;
    let mut inner = state.0.lock().map_err(|e| e.to_string())?;
    let now = now_ms();
    if active {
        inner.awake.start(minutes, now)
    } else {
        inner.awake.stop();
        Ok(inner.awake.refresh(now))
    }
}

#[tauri::command]
pub async fn listening_ports(window: WebviewWindow) -> Result<Vec<PortEntry>, String> {
    crate::panel::require_panel(&window)?;
    tauri::async_runtime::spawn_blocking(list_ports_native)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn kill_port_process(window: WebviewWindow, pid: u32) -> Result<(), String> {
    crate::panel::require_panel(&window)?;
    if pid <= 1 || pid == std::process::id() {
        return Err("Cannot stop this system or companion process.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let ports = list_ports_native()?;
        if !ports.iter().any(|entry| entry.pid == pid && !entry.own) {
            return Err("That listening port is no longer active.".into());
        }
        terminate_pid(pid)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_cpu_delta_and_clamps_bounds() {
        let mut prev = None;
        assert_eq!(cpu_delta_percent(&mut prev, 100, 200), None);
        assert_eq!(cpu_delta_percent(&mut prev, 150, 300), Some(50.0));
        assert_eq!(cpu_delta_percent(&mut prev, 150, 300), Some(0.0));
        assert_eq!(cpu_delta_percent(&mut prev, 150, 400), Some(100.0));
    }

    #[test]
    fn parses_macos_memory_disk_battery_and_boottime() {
        let vm = "\
Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages wired down:                             100.
Pages purgeable:                               10.
Anonymous pages:                              210.
Pages occupied by compressor:                  50.
";
        assert_eq!(parse_vm_stat_used(vm), Some(350 * 16384));

        let df = "\
Filesystem     1024-blocks      Used Available Capacity iused ifree %iused Mounted on
/dev/disk3s3s1   1000        100       400     10%      1     2     0%   /
";
        assert_eq!(parse_df_k(df), Some((400 * 1024, 1000 * 1024)));

        let batt = "\
Now drawing from 'Battery Power'
 -InternalBattery-0 (id=1)	84%; discharging; 5:12 remaining present: true
";
        assert_eq!(
            parse_pmset_battery(batt),
            (Some(84), Some(false), Some("Battery".into()))
        );
        assert_eq!(
            parse_boottime_sec("{ sec = 1700000000, usec = 123456 } Tue Nov 14"),
            Some(1_700_000_000)
        );
    }

    #[test]
    fn parses_macos_lsof_and_windows_netstat_ports() {
        let lsof = "p301\ncnode\nf11\nPTCP\nn127.0.0.1:3000\nn[::1]:3000\np999\ncbondex\nf4\nPTCP\nn*:1420\n";
        let entries = parse_lsof_ports(lsof, 999);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].port, 1420);
        assert!(entries[0].own);
        assert_eq!(entries[1].port, 3000);
        assert_eq!(entries[1].process, "node");
        assert!(!entries[1].own);

        let netstat = "\
  TCP    0.0.0.0:5173           0.0.0.0:0              LISTENING       4200
  TCP    127.0.0.1:8080         0.0.0.0:0              ESTABLISHED     4200
";
        let tasks = "\"node.exe\",\"4200\",\"Console\",\"1\",\"50,000 K\"\n";
        let win = parse_windows_ports(netstat, tasks, 100);
        assert_eq!(win.len(), 1);
        assert_eq!(win[0].port, 5173);
        assert_eq!(win[0].process, "node");
    }
}
