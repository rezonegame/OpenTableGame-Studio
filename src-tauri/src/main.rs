#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod updates;
use std::{fs, io::Write, path::PathBuf};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let p = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("drafts");
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}
#[tauri::command]
async fn read_drafts(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mut list = Vec::new();
    for entry in fs::read_dir(folder(&app)?).map_err(|e| e.to_string())? {
        let p = entry.map_err(|e| e.to_string())?.path();
        if p.extension().and_then(|s| s.to_str()) == Some("json") {
            list.push(fs::read_to_string(p).map_err(|e| e.to_string())?);
        }
    }
    Ok(list)
}
#[tauri::command]
async fn write_draft(app: tauri::AppHandle, data: String) -> Result<(), String> {
    let v: serde_json::Value = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    let id = v["id"].as_str().ok_or("missing id")?;
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err("invalid id".into());
    }
    let path = folder(&app)?.join(format!("{id}.json"));
    let tmp = path.with_extension("tmp");
    let mut file = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    file.write_all(data.as_bytes())
        .and_then(|_| file.sync_all())
        .map_err(|e| e.to_string())?;
    drop(file);
    fs::rename(tmp, path).map_err(|e| e.to_string())
}
#[tauri::command]
async fn export_file(
    app: tauri::AppHandle,
    extension: String,
    bytes: Vec<u8>,
) -> Result<bool, String> {
    let ext = match extension.as_str() {
        "json" => "json",
        "pdf" => "pdf",
        "md" => "md",
        "csv" => "csv",
        _ => return Err("unsupported format".into()),
    };
    let chosen = app
        .dialog()
        .file()
        .add_filter("Studio", &[ext])
        .set_file_name(format!("studio.{ext}"))
        .blocking_save_file();
    if let Some(file) = chosen {
        let path = file.into_path().map_err(|e| e.to_string())?;
        fs::write(path, bytes).map_err(|e| e.to_string())?;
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
async fn write_versions(app: tauri::AppHandle, id: String, data: String) -> Result<(), String> {
    let _: Vec<serde_json::Value> = serde_json::from_str(&data).map_err(|e| e.to_string())?;
    updates::atomic(&versions_path(&app, &id)?, data.as_bytes())
}
fn main() {
    if updates::redirect() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_resources,
            write_resources,
            read_library,
            write_library,
            read_stock,
            write_stock,
            read_versions,
            write_versions,
            read_drafts,
            write_draft,
            export_file,
            updates::update_info,
            updates::update_check,
            updates::update_apply,
            updates::update_ready
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start Studio");
}
