//! Project copies and imports create fresh drafts only. The OS lock spans
//! each read or replay. The UI validates the entire v1 payload between them.
use crate::draft_path;
use std::{
    collections::HashSet,
    fs, io::{self, Write},
    path::{Path, PathBuf},
};

const PENDING: &str = ".studio-group-v1.pending";
const CONFLICT: &str = "中断的项目写入与已有草稿冲突，已保留原稿和待恢复数据。";
const CHANGED: &str = "待恢复记录已变化，请重新检查。";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Pending {
    id: String,
    data: Option<String>,
    can_export: bool,
}

fn fingerprint(bytes: &[u8]) -> String {
    hex::encode(ring::digest::digest(&ring::digest::SHA256, bytes).as_ref())
}

fn read_pending(dir: &Path) -> Result<Option<Vec<u8>>, String> {
    let path = dir.join(PENDING);
    if !present(&path)? {
        return Ok(None);
    }
    fs::read(path).map(Some).map_err(|e| e.to_string())
}

pub(super) fn inspect(dir: &Path) -> Option<Pending> {
    match read_pending(dir) {
        Ok(None) => None,
        Ok(Some(bytes)) => Some(Pending {
            id: fingerprint(&bytes),
            data: String::from_utf8(bytes).ok(),
            can_export: true,
        }),
        Err(_) => Some(Pending {
            id: "unavailable".into(),
            data: None,
            can_export: false,
        }),
    }
}

fn checked_bytes(dir: &Path, id: &str) -> Result<Vec<u8>, String> {
    let bytes = read_pending(dir)?.ok_or(CHANGED)?;
    if fingerprint(&bytes) != id {
        return Err(CHANGED.into());
    }
    Ok(bytes)
}

pub(super) fn export(dir: &Path, id: &str, to: &Path) -> Result<(), String> {
    let target = to.parent().ok_or("缺少文件目录")?;
    if target.canonicalize().map_err(|e| e.to_string())? == dir.canonicalize().map_err(|e| e.to_string())? {
        return Err("请将副本保存在草稿目录之外。".into());
    }
    let bytes = checked_bytes(dir, id)?;
    create_synced(to, &bytes)?;
    if fs::read(to).map_err(|e| e.to_string())? != bytes {
        return Err("导出文件未通过复核，原记录已保留。".into());
    }
    Ok(())
}

// The caller holds the process and disk locks. Preserve the complete original
// bytes outside drafts before retiring the one journal pointer. No row data or
// user-supplied file name participates in constructing the destination.
pub(super) fn quarantine(dir: &Path, id: &str, exported: Option<&str>) -> Result<(), String> {
    if exported != Some(id) {
        return Err("请先导出并确认保存这份待恢复记录。".into());
    }
    let bytes = checked_bytes(dir, id)?;
    let archive = dir.parent().ok_or("缺少应用数据目录")?.join("draft-quarantine");
    match fs::create_dir(&archive) {
        Ok(()) => {}
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
            if !fs::symlink_metadata(&archive).map_err(|e| e.to_string())?.is_dir() {
                return Err("隔离目录不可用，原记录已保留。".into());
            }
        }
        Err(e) => return Err(e.to_string()),
    }
    let target = archive.join(format!("{}.pending", fingerprint(&bytes)));
    if !present(&target)? {
        create_synced(&target, &bytes)?;
    }
    // A previous attempt can be resumed only if the stored copy is exact.
    if fs::read(&target).map_err(|e| e.to_string())? != bytes {
        return Err("隔离副本未通过复核，原记录已保留。".into());
    }
    drop(bytes);
    checked_bytes(dir, id)?;
    fs::remove_file(dir.join(PENDING)).map_err(|e| e.to_string())
}

// Upgrades and new multi-document copies need a complete library. A single
// conflicting original, on the other hand, must still be accessible.
pub(super) fn require_complete(dir: &Path) -> Result<(), String> {
    if present(&dir.join(PENDING))? {
        return Err("有待恢复项目，请先处理后再批量写入或升级。".into());
    }
    Ok(())
}

pub(super) fn protect_member(dir: &Path, target: &Path, current: Option<&str>) -> Result<(), String> {
    let Ok(Some(bytes)) = read_pending(dir) else { return Ok(()); };
    let Ok(serde_json::Value::Array(rows)) = serde_json::from_slice(&bytes) else { return Ok(()); };
    for row in rows.iter().filter_map(|row| row.as_str()) {
        let Ok(path) = draft_path(dir, row) else { continue; };
        if path.as_os_str().to_ascii_lowercase() == target.as_os_str().to_ascii_lowercase() &&
            current.is_none_or(|hash| hash == crate::digest(row))
        {
            return Err("此草稿属于待恢复项目，请先检查写入记录。".into());
        }
    }
    Ok(())
}

// Sync all bytes in the destination directory, then publish without replacing
// a file that may have appeared since the revision check.
pub(super) fn create_synced(path: &Path, data: &[u8]) -> Result<(), String> {
    let dir = path.parent().ok_or("缺少文件目录")?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    tmp.write_all(data).and_then(|_| tmp.as_file().sync_all()).map_err(|e| e.to_string())?;
    tmp.persist_noclobber(path).map_err(|e| e.to_string())?;
    Ok(())
}

fn present(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_file() => Ok(true),
        Ok(_) => Err(CONFLICT.into()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

// The journal contains only serialized Draft v1 objects. Never accept paths
// or filenames from it, or trust a partial file as an already-committed row.
fn plan(dir: &Path, rows: &[String], replay: bool) -> Result<Vec<(PathBuf, usize)>, String> {
    let mut seen = HashSet::new();
    let mut missing = Vec::new();
    for (i, data) in rows.iter().enumerate() {
        let path = draft_path(dir, data)?;
        if !seen.insert(path.as_os_str().to_ascii_lowercase()) {
            return Err("草稿标识重复".into());
        }
        if !present(&path)? {
            missing.push((path, i));
        } else if !replay {
            return Err("草稿标识重复".into());
        } else if fs::read(&path).map_err(|e| e.to_string())? != data.as_bytes() {
            return Err(CONFLICT.into());
        }
    }
    Ok(missing)
}

pub(super) fn create_group(dir: &Path, rows: Vec<String>) -> Result<(), String> {
    let targets = plan(dir, &rows, false)?;
    let pending = dir.join(PENDING);
    if rows.len() > 1 {
        let journal = serde_json::to_vec(&rows).map_err(|e| e.to_string())?;
        create_synced(&pending, &journal)?;
    }
    for (done, (path, i)) in targets.iter().enumerate() {
        if let Err(e) = create_synced(path, rows[*i].as_bytes()) {
            // Only roll back files created by this invocation that have not
            // been changed since. On a second failure keep the journal.
            for (created, index) in &targets[..done] {
                if present(created)? &&
                    fs::read(created).map_err(|e| e.to_string())? == rows[*index].as_bytes()
                {
                    fs::remove_file(created).map_err(|e| e.to_string())?;
                }
            }
            if rows.len() > 1 {
                fs::remove_file(pending).map_err(|e| e.to_string())?;
            }
            return Err(e);
        }
    }
    if rows.len() > 1 {
        fs::remove_file(pending).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub(super) fn recover(dir: &Path, id: &str) -> Result<(), String> {
    let pending = dir.join(PENDING);
    let bytes = checked_bytes(dir, id)?;
    let rows: Vec<String> = serde_json::from_slice(&bytes)
        .map_err(|_| "项目写入记录损坏，已保留原稿和待恢复数据。")?;
    drop(bytes);
    if rows.len() < 2 {
        return Err(CONFLICT.into());
    }
    for (path, i) in plan(dir, &rows, true)? {
        create_synced(&path, rows[i].as_bytes())?;
    }
    // Do not discard evidence if an external editor touched a target or
    // replaced the journal while files were being published.
    if !plan(dir, &rows, true)?.is_empty() {
        return Err(CONFLICT.into());
    }
    checked_bytes(dir, id)?;
    fs::remove_file(pending).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture(label: &str) -> (PathBuf, Vec<String>) {
        let dir = std::env::temp_dir().join(format!("otgs-{label}-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let rows = vec![
            r#"{"version":1,"id":"11111111-1111-1111-1111-111111111111"}"#.to_string(),
            r#"{"version":1,"id":"22222222-2222-2222-2222-222222222222"}"#.to_string(),
        ];
        (dir, rows)
    }

    #[test]
    fn damaged_journal_is_exportable_without_hiding_independent_files() {
        let dir = tempfile::tempdir().unwrap();
        let dest = tempfile::tempdir().unwrap();
        let data = r#"{"version":1,"id":"33333333-3333-3333-3333-333333333333"}"#;
        let path = draft_path(dir.path(), data).unwrap();
        create_synced(&path, data.as_bytes()).unwrap();
        let bad = [0xff, 0xfe, b'['];
        fs::write(dir.path().join(PENDING), bad).unwrap();
        let snapshot = crate::read_snapshot(dir.path(), None).unwrap();
        assert_eq!(snapshot.rows.len(), 1);
        assert_eq!(snapshot.rows[0].2, data);
        let journal = snapshot.pending.unwrap();
        assert!(journal.data.is_none() && journal.can_export);
        assert!(require_complete(dir.path()).is_err());
        let rescue = dest.path().join("pending.json");
        export(dir.path(), &journal.id, &rescue).unwrap();
        assert_eq!(fs::read(&rescue).unwrap(), bad);
        assert!(export(dir.path(), &journal.id, &rescue).is_err());
        assert!(export(dir.path(), &journal.id, &dir.path().join("copy.json")).is_err());
        fs::write(dir.path().join(PENDING), b"changed").unwrap();
        assert!(export(dir.path(), &journal.id, &dest.path().join("stale.json")).is_err());
        let retry = crate::read_snapshot(dir.path(), Some(&journal.id)).unwrap();
        assert_eq!(retry.rows[0].2, data);
        assert_ne!(retry.pending.unwrap().id, journal.id);
    }

    #[test]
    fn quarantine_requires_export_and_preserves_every_draft_and_exact_record() {
        let base = tempfile::tempdir().unwrap();
        let dir = base.path().join("drafts");
        fs::create_dir(&dir).unwrap();
        let path = dir.join(PENDING);
        let bytes = [0xff, b'[', b'{'];
        fs::write(&path, bytes).unwrap();
        let journal = inspect(&dir).unwrap();
        let data = r#"{"version":1,"id":"11111111-1111-1111-1111-111111111111"}"#;
        let existing = draft_path(&dir, data).unwrap();
        fs::write(&existing, data).unwrap();
        assert!(quarantine(&dir, &journal.id, None).is_err());
        let copy = base.path().join("export.json");
        export(&dir, &journal.id, &copy).unwrap();
        let receipt = Some(journal.id.as_str());
        fs::write(&path, b"new recording").unwrap();
        assert!(quarantine(&dir, &journal.id, receipt).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"new recording");
        fs::write(&path, bytes).unwrap();

        let archive = base.path().join("draft-quarantine");
        fs::write(&archive, b"blocked").unwrap();
        assert!(quarantine(&dir, &journal.id, receipt).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
        fs::remove_file(&archive).unwrap();
        fs::create_dir(&archive).unwrap();
        let saved = archive.join(format!("{}.pending", journal.id));
        fs::write(&saved, b"unrelated").unwrap();
        assert!(quarantine(&dir, &journal.id, receipt).is_err());
        assert_eq!(fs::read(&saved).unwrap(), b"unrelated");
        assert_eq!(fs::read(&path).unwrap(), bytes);
        fs::remove_file(&saved).unwrap();
        quarantine(&dir, &journal.id, receipt).unwrap();
        assert!(inspect(&dir).is_none());
        require_complete(&dir).unwrap();
        assert_eq!(fs::read(&saved).unwrap(), bytes);
        assert_eq!(fs::read(&copy).unwrap(), bytes);
        assert_eq!(fs::read_to_string(&existing).unwrap(), data);
        assert_eq!(crate::read_snapshot(&dir, None).unwrap().rows.len(), 1);
    }

    #[test]
    fn stale_replay_never_publishes_a_replacement_group() {
        let (dir, rows) = fixture("stale-journal");
        let pending = dir.join(PENDING);
        create_synced(&pending, b"bad").unwrap();
        let stale = inspect(&dir).unwrap().id;
        fs::write(&pending, serde_json::to_vec(&rows).unwrap()).unwrap();
        let snapshot = crate::read_snapshot(&dir, Some(&stale)).unwrap();
        assert!(snapshot.rows.is_empty());
        assert!(snapshot.pending.is_some());
        let target = draft_path(&dir, &rows[0]).unwrap();
        assert!(protect_member(&dir, &target, None).is_err());
        assert!(protect_member(&dir, &target, Some(&crate::digest(&rows[0]))).is_err());
        assert!(protect_member(&dir, &target, Some(&crate::digest("external"))).is_ok());
        fs::remove_file(pending).unwrap();
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn replay_interrupted_group_once() {
        let (dir, rows) = fixture("replay");
        create_synced(&dir.join(PENDING), &serde_json::to_vec(&rows).unwrap()).unwrap();
        create_synced(&draft_path(&dir, &rows[0]).unwrap(), rows[0].as_bytes()).unwrap();
        let id = inspect(&dir).unwrap().id;
        recover(&dir, &id).unwrap();
        assert!(inspect(&dir).is_none());
        assert!(recover(&dir, &id).is_err());
        for row in rows {
            let path = draft_path(&dir, &row).unwrap();
            assert_eq!(fs::read_to_string(&path).unwrap(), row);
            fs::remove_file(path).unwrap();
        }
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn conflicting_or_invalid_groups_never_replace_drafts() {
        let (dir, rows) = fixture("group-conflict");
        let first = draft_path(&dir, &rows[0]).unwrap();
        let last = draft_path(&dir, &rows[1]).unwrap();
        assert!(create_group(&dir, vec![rows[0].clone(), rows[0].clone()]).is_err());
        assert!(create_group(&dir, vec![rows[0].clone(), r#"{"version":1,"id":"../x"}"#.into()]).is_err());
        create_synced(&dir.join(PENDING), &serde_json::to_vec(&rows).unwrap()).unwrap();
        fs::write(&last, b"external").unwrap();
        assert!(create_synced(&last, b"different").is_err());
        assert!(recover(&dir, &inspect(&dir).unwrap().id).is_err());
        assert!(!first.exists());
        assert_eq!(fs::read(&last).unwrap(), b"external");
        fs::remove_file(last).unwrap();
        fs::remove_file(dir.join(PENDING)).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
