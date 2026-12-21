#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod assistant;
mod updates;
use std::{fs, io::Write, path::PathBuf};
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
static DRAFT_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
fn digest(data: &str) -> String {
    hex::encode(ring::digest::digest(&ring::digest::SHA256, data.as_bytes()).as_ref())
}
#[tauri::command]
async fn read_drafts(app: tauri::AppHandle) -> Result<Vec<(String, String, String)>, String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    let mut list = Vec::new();
    for entry in fs::read_dir(folder(&app)?).map_err(|e| e.to_string())? {
        let p = entry.map_err(|e| e.to_string())?.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") {
            let name = p
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .to_string();
            let data = fs::read_to_string(&p).unwrap_or_default();
            list.push((name, digest(&data), data));
        }
    }
    Ok(list)
}
fn draft_path(dir: &std::path::Path, data: &str) -> Result<PathBuf, String> {
    let v: serde_json::Value = serde_json::from_str(data).map_err(|e| e.to_string())?;
    let id = v["id"].as_str().ok_or("missing id")?;
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err("invalid id".into());
    }
    Ok(dir.join(format!("{id}.json")))
}
fn create_group(dir: &std::path::Path, rows: Vec<String>) -> Result<(), String> {
    let mut created = Vec::new();
    let result = rows.into_iter().try_for_each(|data| {
        let path = draft_path(dir, &data)?;
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
            .map_err(|e| e.to_string())?;
        created.push(path);
        file.write_all(data.as_bytes())
            .and_then(|_| file.sync_all())
            .map_err(|e| e.to_string())
    });
    if result.is_err() {
        for path in created {
            let _ = fs::remove_file(path);
        }
    }
    result
}
#[tauri::command]
async fn write_group(app: tauri::AppHandle, rows: Vec<String>) -> Result<Vec<String>, String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    let hashes = rows.iter().map(|s| digest(s)).collect();
    create_group(&folder(&app)?, rows)?;
    Ok(hashes)
}
#[tauri::command]
async fn read_current(app: tauri::AppHandle, id: String) -> Result<(String,String),String> {
    let _guard = DRAFT_LOCK.lock().map_err(|_| "draft lock")?;
    let _disk = disk_lock(&app)?;
    let path = draft_path(&folder(&app)?, &serde_json::json!({"id":id}).to_string())?;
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
    let path = draft_path(&folder(&app)?, &data)?;
    let now = match fs::read_to_string(&path) {
        Ok(s) => Some(digest(&s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(e) => return Err(e.to_string()),
    };
    if expected != now {
        return Err("草稿已在外部更改，请另存副本并重启".into());
    }
    let tmp = path.with_extension("tmp");
    let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    file.write_all(data.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    drop(file);
    fs::rename(tmp, path).map_err(|e| e.to_string())?;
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
        "md" => "md",
        "csv" => "csv",
        "png" => "png",
        _ => return Err("unsupported format".into()),
    };
    let name = if archive.is_some() {
        "Studio.archive.json".to_owned()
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
async fn write_stock(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    updates::atomic(&stock_path(&app)?, data.as_bytes())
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
async fn write_library(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    updates::atomic(&library_path(&app)?, data.as_bytes())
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
async fn write_resources(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let _: serde_json::Map<String, serde_json::Value> =
        serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let _disk = disk_lock(&app)?;
    updates::atomic(&resources_path(&app)?, data.as_bytes())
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
    let first = r#"{"id":"11111111-1111-1111-1111-111111111111"}"#.to_string();
    let next = r#"{"id":"22222222-2222-2222-2222-222222222222"}"#.to_string();
    create_group(&dir, vec![first.clone()]).unwrap();
    assert!(create_group(&dir, vec![next.clone(), first.clone()]).is_err());
    assert!(!draft_path(&dir, &next).unwrap().exists());
    let path = draft_path(&dir, &first).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), first);
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
}
