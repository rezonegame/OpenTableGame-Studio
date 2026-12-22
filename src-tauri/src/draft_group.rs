//! Project copies and imports create fresh drafts only. The OS lock in
//! draft_lock spans preflight, publication and (after a crash) replay.
use crate::draft_path;
use std::{
    collections::HashSet,
    fs, io::{self, Write},
    path::{Path, PathBuf},
};

const PENDING: &str = ".studio-group-v1.pending";
const CONFLICT: &str = "中断的项目写入与已有草稿冲突，已保留原稿和待恢复数据。";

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

pub(super) fn recover(dir: &Path) -> Result<(), String> {
    let pending = dir.join(PENDING);
    if !present(&pending)? {
        return Ok(());
    }
    let journal = fs::File::open(&pending).map_err(|e| e.to_string())?;
    let rows: Vec<String> = serde_json::from_reader(io::BufReader::new(journal))
        .map_err(|_| "项目写入记录损坏，已保留原稿和待恢复数据。")?;
    if rows.len() < 2 {
        return Err(CONFLICT.into());
    }
    for (path, i) in plan(dir, &rows, true)? {
        create_synced(&path, rows[i].as_bytes())?;
    }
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
    fn replay_interrupted_group_once() {
        let (dir, rows) = fixture("replay");
        create_synced(&dir.join(PENDING), &serde_json::to_vec(&rows).unwrap()).unwrap();
        create_synced(&draft_path(&dir, &rows[0]).unwrap(), rows[0].as_bytes()).unwrap();
        recover(&dir).unwrap();
        recover(&dir).unwrap();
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
        assert!(recover(&dir).is_err());
        assert!(!first.exists());
        assert_eq!(fs::read(&last).unwrap(), b"external");
        fs::remove_file(last).unwrap();
        fs::remove_file(dir.join(PENDING)).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
