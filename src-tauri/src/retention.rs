//! Housekeeping for verified update payloads only. Never recursively remove a directory.
use std::{fs, path::Path};

pub(super) const PROGRAM: &str = if cfg!(windows) { "Studio.exe" } else { "Studio" };

fn plain(path: &Path, directory: bool) -> bool {
    let Ok(meta) = path.symlink_metadata() else { return false };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Includes directory junctions as well as symlinks.
        if meta.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    if directory { meta.is_dir() } else { meta.is_file() }
}

pub(super) fn prune(
    root: &Path,
    current: u64,
    previous: u64,
    origin: &Path,
    verified: impl Fn(u64) -> bool,
    still_current: impl Fn() -> bool,
) {
    if current == 0 || current == previous || !plain(root, true) {
        return;
    }
    let Ok(launcher) = origin.canonicalize() else { return };
    let Ok(entries) = fs::read_dir(root) else { return };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let Some(name) = name.to_str() else { continue };
        let Ok(id) = name.parse::<u64>() else { continue };
        // An update may already be staging a newer build in another window.
        if id == 0
            || id.to_string() != name
            || id >= current.max(previous)
            || id == current
            || id == previous
        {
            continue;
        }
        let dir = entry.path();
        let program = dir.join(PROGRAM);
        let signed = dir.join("signed");
        if !plain(&dir, true) || !plain(&program, false) || !plain(&signed, false) {
            continue;
        }
        let Ok(real_dir) = dir.canonicalize() else { continue };
        let Ok(files) = fs::read_dir(&dir) else { continue };
        if launcher.starts_with(real_dir)
            || files.count() != 2
            || !matches!(signed.metadata(), Ok(m) if m.len() <= 16384)
            || !matches!(program.metadata(), Ok(m) if m.len() <= super::LIMIT as u64)
            || !verified(id)
        {
            continue;
        }
        if !still_current() {
            return;
        }
        // A locked executable leaves the complete installation for a later retry.
        if fs::remove_file(program).is_ok() && fs::remove_file(signed).is_ok() {
            let _ = fs::remove_dir(dir);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keep_pair_and_skip_foreign_files_and_pending_updates() {
        let base = std::env::temp_dir().join(format!(
            "studio-retention-{}-{}",
            std::process::id(),
            super::super::now()
        ));
        fs::create_dir(&base).unwrap();
        let builds = ["1", "2", "3", "4", "5", "6", "7", "8", "02", "backups"];
        for name in builds {
            let dir = base.join(name);
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join(PROGRAM), b"fixture").unwrap();
            fs::write(dir.join("signed"), b"header").unwrap();
        }
        let origin = base.join("1").join(PROGRAM);
        let extra = base.join("3").join("design.json");
        fs::write(&extra, b"draft").unwrap();
        prune(&base, 7, 6, &origin, |_| true, || false);
        assert!(base.join("2").exists());
        prune(&base, 7, 6, &origin, |id| id != 4, || true);
        assert!(!base.join("2").exists() && !base.join("5").exists());
        #[cfg(unix)]
        std::os::unix::fs::symlink(base.join("backups"), base.join("2")).unwrap();
        // Manual rollback reverses the pair. Keep both, even when previous is higher.
        prune(&base, 6, 7, &origin, |id| id != 4, || true);
        for name in ["1", "3", "4", "6", "7", "8", "02", "backups"] {
            assert!(base.join(name).join(PROGRAM).is_file());
        }
        assert_eq!(fs::read(&extra).unwrap(), b"draft");
        fs::remove_file(extra).unwrap();
        #[cfg(unix)]
        fs::remove_file(base.join("2")).unwrap();
        for name in builds {
            let dir = base.join(name);
            if dir.exists() {
                fs::remove_file(dir.join(PROGRAM)).unwrap();
                fs::remove_file(dir.join("signed")).unwrap();
                fs::remove_dir(dir).unwrap();
            }
        }
        fs::remove_dir(base).unwrap();
    }
}
