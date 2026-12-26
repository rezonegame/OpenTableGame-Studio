#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod assistant;
mod draft_group;
mod updates;
use draft_group::create_group;
use std::{fs, path::PathBuf};
use tauri::Manager;

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let p = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("drafts");
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}
// Serialize revision checks and atomic replacement across Studio processes.
// The OS releases this lock even when a process exits unexpectedly.
fn disk_lock(app: &tauri::AppHandle) -> Result<fs::File, String> {
    let lock = fs::OpenOptions::new().read(true).write(true).create(true)
        .truncate(false).open(folder(app)?.join(".studio.lock")).map_err(|e| e.to_string())?;
    lock.lock().map_err(|e| e.to_string())?;
    Ok(lock)
}
// Whole-library writes and upgrade snapshots must observe complete groups.
fn draft_lock(app: &tauri::AppHandle) -> Result<fs::File, String> {
    let lock = disk_lock(app)?;
    draft_group::require_complete(&folder(app)?)?;
    Ok(lock)
}
// Only an exact journal exported and verified during this process may be
// quarantined. Keep that receipt under the same lock as the draft commands.
static DRAFT_LOCK: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
fn digest(data: &str) -> String {
    hex::encode(ring::digest::digest(&ring::digest::SHA256, data.as_bytes()).as_ref())
}
#[derive(serde::Serialize)]
struct DraftSnapshot {
    rows: Vec<(String, String, String)>,
    pending: Option<draft_group::Pending>,
}

fn read_snapshot(dir: &std::path::Path, replay: Option<&str>) -> Result<DraftSnapshot, String> {
    if let Some(id) = replay {
        // Even if a write failed partway, return the remaining journal and
        // actual files together so the UI can isolate only matching rows.
        let _ = draft_group::recover(dir, id);
    }
    let pending = draft_group::inspect(dir);
    let mut rows = Vec::new();
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let p = entry.map_err(|e| e.to_string())?.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") {
            let name = p.file_stem().unwrap_or_default().to_string_lossy().to_string();
            let data = fs::read_to_string(&p).unwrap_or_default();
            rows.push((name, digest(&data), data));
        }
    }
    Ok(DraftSnapshot { rows, pending })
}

#[tauri::command]
async fn read_drafts(app: tauri::AppHandle, replay: Option<String>) -> Result<DraftSnapshot, String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    read_snapshot(&folder(&app)?, replay.as_deref())
}

#[tauri::command]
async fn export_pending(app: tauri::AppHandle, id: String) -> Result<bool, String> {
    let Some(path) = rfd::FileDialog::new()
        .add_filter("Studio", &["json"])
        .set_file_name("Studio.pending.json")
        .save_file()
    else { return Ok(false); };
    let mut exported = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    draft_group::export(&folder(&app)?, &id, &path)?;
    *exported = Some(id);
    Ok(true)
}
#[tauri::command]
async fn quarantine_pending(app: tauri::AppHandle, id: String) -> Result<(), String> {
    let mut exported = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    draft_group::quarantine(&folder(&app)?, &id, exported.as_deref())?;
    *exported = None;
    Ok(())
}
fn draft_path(dir: &std::path::Path, data: &str) -> Result<PathBuf, String> {
    #[derive(serde::Deserialize)]
    struct Header { id: String, version: u8 }
    let Header { id, version } = serde_json::from_str(data).map_err(|e| e.to_string())?;
    if version != 1 {
        return Err("草稿版本不兼容".into());
    }
    path_for_id(dir, &id)
}
fn path_for_id(dir: &std::path::Path, id: &str) -> Result<PathBuf, String> {
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err("invalid id".into());
    }
    Ok(dir.join(format!("{id}.json")))
}
#[tauri::command]
async fn write_group(app: tauri::AppHandle, rows: Vec<String>) -> Result<Vec<String>, String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = if rows.len() > 1 { draft_lock(&app)? } else { disk_lock(&app)? };
    if let [row] = rows.as_slice() {
        let dir = folder(&app)?;
        draft_group::protect_member(&dir, &draft_path(&dir, row)?, None)?;
    }
    let hashes = rows.iter().map(|s| digest(s)).collect();
    create_group(&folder(&app)?, rows)?;
    Ok(hashes)
}
#[tauri::command]
async fn read_current(app: tauri::AppHandle, id: String) -> Result<(String,String),String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    let path = path_for_id(&folder(&app)?, &id)?;
    let data = fs::read_to_string(path).map_err(|e| e.to_string())?;
    Ok((digest(&data),data))
}
#[tauri::command]
async fn write_draft(
    app: tauri::AppHandle,
    data: String,
    expected: Option<String>,
) -> Result<String, String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    let dir = folder(&app)?;
    let path = draft_path(&dir, &data)?;
    let now = match fs::read_to_string(&path) {
        Ok(s) => Some(digest(&s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    if expected != now {
        return Err("草稿已在外部更改，请另存副本并重启".into());
    }
    draft_group::protect_member(&dir, &path, now.as_deref())?;
    if expected.is_none() {
        draft_group::create_synced(&path, data.as_bytes())?;
    } else {
        updates::atomic(&path, data.as_bytes())?;
    }
    Ok(digest(&data))
}
#[tauri::command]
async fn export_file(
    extension: String,
    bytes: Vec<u8>,
    archive: Option<String>,
) -> Result<bool, String> {
    if archive.is_some() && (extension != "json" || !bytes.is_empty()) {
        return Err("invalid archive payload".into());
    }
    let ext = match extension.as_str() {
        "json" => "json",
        "pdf" => "pdf",
        "zip" => "zip",
        "md" => "md",
        "csv" => "csv",
        "png" => "png",
        "html" => "html",
        _ => return Err("unsupported format".into()),
    };
    let name = if archive.is_some() {
        "Studio.archive.json".to_owned()
    } else if ext == "html" {
        "studio-feedback.html".to_owned()
    } else {
        format!("studio.{ext}")
    };
    // Keep native file pickers separate from WebView's synchronous confirm().
    let chosen = rfd::FileDialog::new()
        .add_filter("Studio", &[ext])
        .set_file_name(name)
        .save_file();
    if let Some(path) = chosen {
        if let Some(data) = archive {
            updates::atomic(&path, data.as_bytes())?;
        } else {
            updates::atomic(&path, &bytes)?;
        }
        return Ok(true);
    }
    Ok(false)
}
fn stock_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("inventory.json"))
}

#[tauri::command]
async fn read_stock(app: tauri::AppHandle) -> Result<String, String> {
    let path = stock_path(&app)?;
    match fs::read_to_string(path) {
        Ok(data) => Ok(data),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("[]".into()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn write_stock(app: tauri::AppHandle, data: String, expected: Option<String>) -> Result<(), String> {
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    write_personal(&stock_path(&app)?, data, expected, "[]")
}
fn library_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("personal-library.json"))
}

#[tauri::command]
async fn read_library(app: tauri::AppHandle) -> Result<String, String> {
    let path = library_path(&app)?;
    match fs::read_to_string(path) {
        Ok(data) => Ok(data),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("[]".into()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn write_library(app: tauri::AppHandle, data: String, expected: Option<String>) -> Result<(), String> {
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    write_personal(&library_path(&app)?, data, expected, "[]")
}

// Call with the process-wide on-disk lock held. A restore must never
// overwrite edits made between preflight and publishing personal data.
fn write_personal(path: &std::path::Path, data: String, expected: Option<String>, empty: &str) -> Result<(), String> {
    if let Some(previous) = expected {
        let current = match fs::read_to_string(path) {
            Ok(value) => value,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => empty.into(),
            Err(e) => return Err(e.to_string()),
        };
        if previous != current {
            return Err("本机资料已在其他窗口更改，请重新打开后再试。".into());
        }
    }
    updates::atomic(path, data.as_bytes())
}
fn resources_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("design-resources.json"))
}

#[tauri::command]
async fn read_resources(app: tauri::AppHandle) -> Result<String, String> {
    match fs::read_to_string(resources_path(&app)?) {
        Ok(data) => Ok(data),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn write_resources(app: tauri::AppHandle, data: String, expected: Option<String>) -> Result<(), String> {
    let _: serde_json::Map<String, serde_json::Value> =
        serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    write_personal(&resources_path(&app)?, data, expected, "")
}

fn versions_path(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err("invalid id".into());
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("draft-history");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{id}.json")))
}

#[tauri::command]
async fn read_versions(app: tauri::AppHandle, id: String) -> Result<String, String> {
    match fs::read_to_string(versions_path(&app, &id)?) {
        Ok(data) => Ok(data),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok("[]".into()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn write_versions(app: tauri::AppHandle, id: String, data: String, expected: String) -> Result<(), String> {
    let _disk = disk_lock(&app)?;
    let path = versions_path(&app, &id)?;
    let prior = match fs::read_to_string(&path) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => "[]".into(),
        Err(e) => return Err(e.to_string()),
    };
    if expected != prior {
        return Err("另一窗口更新了版本历史，请重新打开后再试".into());
    }
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    updates::atomic(&path, data.as_bytes())
}
fn main() {
    if !updates::PREVIEW && updates::redirect() {
        return;
    }
    let context = tauri::generate_context!();
    assert_eq!(
        context.config().identifier.ends_with(".preview11"),
        updates::PREVIEW,
        "Studio build profile mismatch"
    );
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            read_resources,
            write_resources,
            read_library,
            write_library,
            read_stock,
            write_stock,
            read_versions,
            write_versions,
            assistant::list_models,
            assistant::suggest,
            read_drafts,
            export_pending,
            quarantine_pending,
            read_current,
            write_draft,
            write_group,
            export_file,
            updates::update_info,
            updates::update_check,
            updates::update_apply,
            updates::update_ready
        ])
        .run(context)
        .expect("Unable to start Studio");
}

#[test]
fn project_copy_never_overwrites_a_draft() {
    let dir = std::env::temp_dir().join(format!("otgs-copy-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let first = r#"{"version":1,"id":"11111111-1111-1111-1111-111111111111"}"#.to_string();
    let next = r#"{"version":1,"id":"22222222-2222-2222-2222-222222222222"}"#.to_string();
    create_group(&dir, vec![first.clone()]).unwrap();
    assert!(create_group(&dir, vec![next.clone(), first.clone()]).is_err());
    assert!(!draft_path(&dir, &next).unwrap().exists());
    let path = draft_path(&dir, &first).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), first);
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
}
