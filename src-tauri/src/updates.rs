//! Studio update protocol. Only verified releases can be staged. No user-provided URLs.
#[path = "retention.rs"]
mod retention;
use ring::{digest, signature};
use serde::{Deserialize, Serialize};
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};
type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub const PREVIEW: bool = option_env!("STUDIO_PREVIEW").is_some();
const VERSION: &str = env!("CARGO_PKG_VERSION");
const LIMIT: usize = 400 * 1024 * 1024;
const PUBLIC: &str = include_str!("../update.pub");
fn build() -> u64 {
    option_env!("STUDIO_BUILD")
        .unwrap_or("0")
        .parse()
        .unwrap_or(0)
}
fn target() -> String {
    format!("{}-{}", env::consts::OS, env::consts::ARCH)
}
fn now() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis()
}
fn root() -> PathBuf {
    dirs::data_local_dir()
        .expect("no local data directory")
        .join("com.rezonegame.opentablegame")
        .join("versions")
}
pub(crate) fn atomic(path: &Path, data: &[u8]) -> Result<()> {
    use std::io::Write;
    static SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let parent = path.parent().ok_or("缺少文件目录")?;
    fs::create_dir_all(parent).map_err(err)?;
    let tmp = parent.join(format!(".studio-{}-{}-{}.tmp", std::process::id(), now(),
        SEQ.fetch_add(1, Ordering::Relaxed)));
    let mut file = fs::OpenOptions::new().create_new(true).write(true).open(&tmp).map_err(err)?;
    let result = file.write_all(data).and_then(|_| file.sync_all());
    drop(file);
    if let Err(e) = result.and_then(|_| fs::rename(&tmp, path)) {
        let _ = fs::remove_file(&tmp);
        return Err(err(e));
    }
    Ok(())
}
fn hash(data: &[u8]) -> String {
    hex::encode(digest::digest(&digest::SHA256, data))
}
fn channel_ok(s: &str) -> bool {
    matches!(s, "nightly" | "beta" | "stable")
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Meta {
    version: String,
    build: u64,
    channel: String,
    target: String,
    size: usize,
    sha256: String,
    notes: String,
    schema: u32,
}
fn verify(header: &[u8], key: &str) -> Result<Meta> {
    if header.len() <= 128 || header.len() > 16384 {
        return Err("无效更新头".into());
    }
    let (sig, json) = header.split_at(128);
    signature::UnparsedPublicKey::new(&signature::ED25519, hex::decode(key.trim()).map_err(err)?)
        .verify(json, &hex::decode(sig).map_err(err)?)
        .map_err(|_| "更新签名不可信")?;
    let m: Meta = serde_json::from_slice(json).map_err(err)?;
    if m.target != target()
        || m.schema != 1
        || !channel_ok(&m.channel)
        || m.size == 0
        || m.size > LIMIT
        || m.build == 0
    {
        return Err("平台、格式或版本不兼容".into());
    }
    let version = semver::Version::parse(&m.version).map_err(err)?;
    if m.channel == "stable" && !version.pre.is_empty() {
        return Err("正式通道不接受预发布版本".into());
    }
    Ok(m)
}
fn newer(m: &Meta) -> bool {
    (semver::Version::parse(&m.version).unwrap(), m.build)
        > (semver::Version::parse(VERSION).unwrap(), build())
}
fn split(data: &[u8]) -> Result<(&[u8], &[u8])> {
    let i = data
        .iter()
        .take(16385)
        .position(|b| *b == 10)
        .ok_or("无效更新包")?;
    Ok((&data[..i], &data[i + 1..]))
}
fn check_bytes(m: &Meta, data: &[u8]) -> Result<()> {
    if data.len() != m.size || hash(data) != m.sha256 {
        return Err("更新包不完整或内容被更改".into());
    }
    Ok(())
}
fn local(path: &Path) -> Result<Vec<u8>> {
    let f = fs::File::open(path).map_err(err)?;
    if !f.metadata().map_err(err)?.is_file() {
        return Err("无效文件".into());
    }
    use std::io::Read;
    let mut data = Vec::new();
    f.take((LIMIT + 16386) as u64)
        .read_to_end(&mut data)
        .map_err(err)?;
    Ok(data)
}
#[derive(Serialize, Deserialize, Default)]
struct State {
    current: u64,
    previous: Option<u64>,
}
fn state() -> State {
    fs::read(root().join("state.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default()
}
fn point(current: u64, previous: Option<u64>) -> Result<()> {
    atomic(
        &root().join("state.json"),
        &serde_json::to_vec(&State { current, previous }).map_err(err)?,
    )
}
fn dir(n: u64) -> PathBuf {
    root().join(n.to_string())
}
fn executable(n: u64) -> PathBuf {
    dir(n).join(retention::PROGRAM)
}
fn verified(n: u64) -> Result<Meta> {
    let m = verify(&fs::read(dir(n).join("signed")).map_err(err)?, PUBLIC)?;
    if m.build != n {
        return Err("版本号不匹配".into());
    }
    check_bytes(&m, &local(&executable(n))?)?;
    Ok(m)
}
fn stage(header: &[u8], data: &[u8], expected: &Meta) -> Result<()> {
    let m = verify(header, PUBLIC)?;
    if &m != expected || !newer(&m) {
        return Err("发布内容已改变，请重新检查".into());
    }
    check_bytes(&m, data)?;
    let path = executable(m.build);
    atomic(&path, data)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o755)).map_err(err)?;
    }
    atomic(&dir(m.build).join("signed"), header)
}
fn launcher() -> Result<PathBuf> {
    if let Some(p) = env::var_os("OTGS_ORIGIN") {
        return Ok(p.into());
    }
    #[cfg(target_os = "linux")]
    if let Some(p) = env::var_os("APPIMAGE") {
        return Ok(p.into());
    }
    env::current_exe().map_err(err)
}
fn running() -> u64 {
    if env::var_os("OTGS_CHILD").is_some() {
        build()
    } else {
        0
    }
}
// Keep the original executable. On failure restore the previous pointer without touching drafts.
fn start(n: u64) -> Result<()> {
    let origin = launcher()?;
    let path = if n == 0 {
        origin.clone()
    } else {
        verified(n)?;
        executable(n)
    };
    let token = now().to_string();
    let ack = root().join(format!("ready-{token}"));
    let mut cmd = Command::new(path);
    cmd.env("OTGS_ORIGIN", origin).env("OTGS_READY", &token);
    if n == 0 {
        cmd.env_remove("OTGS_CHILD");
    } else {
        cmd.env("OTGS_CHILD", "1");
    }
    #[cfg(target_os = "linux")]
    {
        cmd.env_remove("APPIMAGE")
            .env_remove("APPDIR")
            .env_remove("LD_LIBRARY_PATH");
    }
    let mut child = cmd.spawn().map_err(err)?;
    for _ in 0..300 {
        if child.try_wait().map_err(err)?.is_some() {
            return Err("新版启动失败，已保留原版本".into());
        }
        if ack.exists() {
            let _ = fs::remove_file(ack);
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    let _ = child.wait();
    Err("新版未通过启动检查，仍使用原版本".into())
}
pub fn redirect() -> bool {
    if cfg!(debug_assertions) || env::var_os("OTGS_READY").is_some() {
        return false;
    }
    let s = state();
    if s.current == 0 {
        return false;
    }
    if let Ok(m) = verified(s.current) {
        if !newer(&m) {
            return false;
        }
    }
    if start(s.current).is_ok() {
        return true;
    }
    if let Some(prev) = s.previous.filter(|v| *v != 0 && *v != s.current) {
        if start(prev).is_ok() {
            let _ = point(prev, None);
            return true;
        }
    }
    let _ = point(0, None);
    false
}
fn prune_after_boot() {
    let s = state();
    let Some(previous) = s.previous else { return };
    if running() == 0 || running() != s.current {
        return;
    }
    let Ok(origin) = launcher() else { return };
    // Avoid re-reading large binaries when there are no stale updates.
    let safe = std::cell::OnceCell::new();
    retention::prune(
        &root(),
        s.current,
        previous,
        &origin,
        |id| {
            *safe.get_or_init(|| {
                verified(s.current).is_ok() && (previous == 0 || verified(previous).is_ok())
            }) && verified(id).is_ok()
        },
        || {
            let latest = state();
            !UPDATING.load(Ordering::SeqCst)
                && latest.current == s.current
                && latest.previous == s.previous
        },
    );
}
#[tauri::command]
pub fn update_ready() -> Result<()> {
    if PREVIEW {
        return Ok(());
    }
    if let Ok(token) = env::var("OTGS_READY") {
        let id = token.parse::<u128>().map_err(err)?;
        let ack = root().join(format!("ready-{id}"));
        atomic(&ack, b"ok")?;
        // The parent consumes the acknowledgement only after start() succeeds.
        // Do not block the UI, or clean up during a failed or unconfirmed boot.
        let _ = std::thread::Builder::new().name("studio-retention".into()).spawn(move || {
            for _ in 0..300 {
                if matches!(ack.try_exists(), Ok(false)) {
                    prune_after_boot();
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        });
    }
    Ok(())
}
#[tauri::command]
pub fn update_info() -> serde_json::Value {
    if PREVIEW {
        return serde_json::json!({"version":VERSION, "build":0, "rollback":false, "channel":"preview"});
    }
    let s = state();
    serde_json::json!({"version":VERSION,"build":build(),"rollback":s.current==running()&&s.previous.is_some(),"channel":option_env!("STUDIO_CHANNEL").unwrap_or("stable")})
}
enum Source {
    File(PathBuf),
    Online,
}
static FOUND: Mutex<Option<(Meta, Source)>> = Mutex::new(None);
static UPDATING: AtomicBool = AtomicBool::new(false);
async fn fetch(channel: &str, ext: &str, limit: usize) -> Result<Option<Vec<u8>>> {
    if !channel_ok(channel) {
        return Err("未知更新通道".into());
    }
    let url=format!("https://github.com/rezonegame/OpenTableGame-Studio/releases/download/studio-{channel}/{}.{ext}",target());
    let client = reqwest::Client::builder()
        .user_agent("OpenTableGame-Studio")
        .https_only(true)
        .timeout(Duration::from_secs(if ext == "otgs" { 900 } else { 20 }))
        .build()
        .map_err(err)?;
    let mut response = client.get(url).send().await.map_err(err)?;
    if response.status().as_u16() == 404 {
        return Ok(None);
    }
    response.error_for_status_ref().map_err(err)?;
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(err)? {
        if data.len() + chunk.len() > limit {
            return Err("下载大小异常".into());
        }
        data.extend_from_slice(&chunk)
    }
    Ok(Some(data))
}
#[tauri::command]
pub async fn update_check(
    channel: String,
    offline: bool,
) -> Result<Option<Meta>> {
    if PREVIEW {
        return Err("Updates disabled for development previews".into());
    }
    *FOUND.lock().unwrap() = None;
    let (m, source) = if offline {
        let Some(path) = rfd::FileDialog::new()
            .add_filter("Studio", &["otgs"])
            .pick_file()
        else {
            return Err("已取消选择".into());
        };
        let data = local(&path)?;
        let (header, bytes) = split(&data)?;
        let m = verify(header, PUBLIC)?;
        check_bytes(&m, bytes)?;
        (m, Source::File(path))
    } else {
        let header = fetch(&channel, "signed", 16384)
            .await?
            .ok_or("此通道尚未发布适用版本")?;
        let m = verify(&header, PUBLIC)?;
        if m.channel != channel {
            return Err("发布通道不匹配".into());
        }
        (m, Source::Online)
    };
    if !newer(&m) {
        return Ok(None);
    }
    *FOUND.lock().unwrap() = Some((m.clone(), source));
    Ok(Some(m))
}
fn backup_files(base: &Path, dest: &Path) -> Result<()> {
    fn copy_checked(src: &Path, path: &Path, draft: bool) -> Result<()> {
        let data = fs::read(src).map_err(err)?;
        if draft {
            let value: serde_json::Value = serde_json::from_slice(&data).map_err(err)?;
            if value["version"] != 1 {
                return Err("存在不兼容的草稿，升级已暂停".into());
            }
        }
        atomic(path, &data)?;
        if fs::read(path).map_err(err)? != data {
            return Err("备份复核失败，已取消版本切换".into());
        }
        Ok(())
    }
    // Never overwrite an existing (possibly complete) snapshot on a name collision.
    fs::create_dir_all(dest.parent().ok_or("缺少备份目录")?).map_err(err)?;
    fs::create_dir(dest).map_err(err)?;
    for name in ["inventory.json", "personal-library.json", "design-resources.json"] {
        let src = base.join(name);
        if src.try_exists().map_err(err)? {
            copy_checked(&src, &dest.join(name), false)?;
        }
    }
    // Quarantine holds raw journals, including damaged or non-UTF8 data.
    // Copy those byte-for-byte, without treating them as live v1 drafts.
    for name in ["drafts", "draft-history", "draft-quarantine"] {
        let from = base.join(name);
        if !from.try_exists().map_err(err)? { continue; }
        if !fs::symlink_metadata(&from).map_err(err)?.is_dir() {
            return Err("无法确认本机资料目录，升级已暂停".into());
        }
        let draft = name == "drafts";
        let ext = if name == "draft-quarantine" { "pending" } else { "json" };
        let to = if draft { dest.to_path_buf() } else { dest.join(name) };
        for entry in fs::read_dir(from).map_err(err)? {
            let entry = entry.map_err(err)?;
            if entry.path().extension().and_then(|e| e.to_str()) == Some(ext) {
                let target = to.join(entry.file_name());
                if !entry.file_type().map_err(err)?.is_file() || target.try_exists().map_err(err)? {
                    return Err("备份文件类型异常或重名，升级已暂停".into());
                }
                copy_checked(&entry.path(), &target, draft)?;
            }
        }
    }
    // Only mark a snapshot complete once every file has been read back.
    atomic(&dest.join("COMPLETE"), VERSION.as_bytes())
}
fn backup(app: &tauri::AppHandle) -> Result<()> {
    let _disk = crate::draft_lock(app)?;
    let dir = crate::folder(app)?;
    let dest = root().join("backups").join(format!("{}-{}-{}",build(),now(),std::process::id()));
    backup_files(dir.parent().ok_or("无法定位本机资料")?, &dest)
}
async fn install(app: &tauri::AppHandle, expected: Option<Meta>) -> Result<()> {
    let n = if let Some(want) = expected {
        let (m, source) = FOUND.lock().unwrap().take().ok_or("请重新检查更新")?;
        if m != want {
            return Err("版本已改变，请重新确认".into());
        }
        let data = match source {
            Source::File(p) => local(&p)?,
            Source::Online => fetch(&m.channel, "otgs", m.size + 16385)
                .await?
                .ok_or("未找到对应的更新包")?,
        };
        let (h, b) = split(&data)?;
        stage(h, b, &m)?;
        m.build
    } else {
        let s = state();
        if s.current != running() {
            return Err("请重新启动后再回退".into());
        }
        s.previous.ok_or("没有可回退的版本")?
    };
    backup(app)?;
    switch(n, running(), state(), point, start)
}
fn switch(
    n: u64,
    old: u64,
    prior: State,
    mut save: impl FnMut(u64, Option<u64>) -> Result<()>,
    boot: impl FnOnce(u64) -> Result<()>,
) -> Result<()> {
    save(n, Some(old))?;
    if let Err(e) = boot(n) {
        save(prior.current, prior.previous)?;
        return Err(e);
    }
    Ok(())
}
#[tauri::command]
pub async fn update_apply(app: tauri::AppHandle, expected: Option<Meta>) -> Result<()> {
    if PREVIEW {
        return Err("Updates disabled for development previews".into());
    }
    if UPDATING.swap(true, Ordering::SeqCst) {
        return Err("更新进行中".into());
    }
    let result = install(&app, expected).await;
    UPDATING.store(false, Ordering::SeqCst);
    if result.is_ok() {
        app.exit(0)
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use ring::signature::{Ed25519KeyPair, KeyPair};
    #[test]
    fn failed_launch_reverts_pointer_and_preserves_history() {
        let mut writes = Vec::new();
        let old = State {
            current: 4,
            previous: Some(2),
        };
        let r = switch(
            5,
            4,
            old,
            |n, p| {
                writes.push((n, p));
                Ok(())
            },
            |_| Err("test startup failure".into()),
        );
        assert!(r.is_err());
        assert_eq!(writes, vec![(5, Some(4)), (4, Some(2))]);
    }
    #[test]
    fn interrupted_pointer_write_never_launches() {
        assert!(switch(
            1,
            0,
            State::default(),
            |_, _| Err("disk full".into()),
            |_| panic!("must not launch")
        )
        .is_err());
    }
    #[test]
    fn signature_and_payload() {
        let keys = Ed25519KeyPair::from_seed_unchecked(&[1u8; 32]).unwrap();
        let key = hex::encode(keys.public_key().as_ref());
        let mut m = Meta {
            version: "999.0.0".into(),
            build: 123,
            channel: "beta".into(),
            target: target(),
            size: 4,
            sha256: hash(b"test"),
            notes: String::new(),
            schema: 1,
        };
        let sign = |m: &Meta| {
            let body = serde_json::to_string(m).unwrap();
            format!(
                "{}{}",
                hex::encode(keys.sign(body.as_bytes()).as_ref()),
                body
            )
        };
        let h = sign(&m);
        assert_eq!(verify(h.as_bytes(), &key).unwrap(), m);
        assert!(newer(&m));
        assert!(verify(h.replace("beta", "nightly").as_bytes(), &key).is_err());
        assert!(verify(h.as_bytes(), PUBLIC).is_err());
        assert!(check_bytes(&m, b"test").is_ok());
        assert!(check_bytes(&m, b"edit").is_err());
        m.channel = "stable".into();
        assert_eq!(verify(sign(&m).as_bytes(), &key).unwrap(), m);
        m.version = "999.0.0-rc.1".into();
        assert!(verify(sign(&m).as_bytes(), &key).is_err());
        m.version = "999.0.0".into();
        m.target = "wrong".into();
        assert!(verify(sign(&m).as_bytes(), &key).is_err());
    }
}

#[cfg(test)]
mod backup_checks {
    use super::*;
    #[test]
    fn rollback_snapshot_preserves_card_links_media_history_and_raw_quarantine() {
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("data");
        let snapshot = root.path().join("backups").join("rollback");
        let draft = br#"{"version":1,"items":[{"assetLink":{"id":"snow","version":1},"price":4}],"media":{"img":"data:image/png;base64,YQ=="}}"#;
        let library = br#"[{"name":"snow","media":{},"card":{"id":"snow","version":2}}]"#;
        let history = br#"[{"locked":true,"data":"exact bytes"}]"#;
        let raw = b"\xff\x00interrupted journal";
        let files: [(&str, &str, &[u8]); 4] = [
            ("drafts/snow.json", "snow.json", draft),
            ("draft-history/snow.json", "draft-history/snow.json", history),
            ("personal-library.json", "personal-library.json", library),
            ("draft-quarantine/bad.pending", "draft-quarantine/bad.pending", raw),
        ];
        for (source, _, bytes) in files {
            atomic(&base.join(source), bytes).unwrap();
        }
        atomic(&base.join("draft-quarantine/incomplete.tmp"), b"temp").unwrap();
        backup_files(&base, &snapshot).unwrap();
        assert_eq!(fs::read(snapshot.join("COMPLETE")).unwrap(), VERSION.as_bytes());
        assert!(!snapshot.join("draft-quarantine/incomplete.tmp").exists());

        let mut writes = vec![];
        let prior = State { current: 7, previous: Some(6) };
        let failed = switch(
            6,
            7,
            prior,
            |n, p| { writes.push((n, p)); Ok(()) },
            |_| Err("old version failed to boot".into()),
        );
        assert!(failed.is_err());
        assert_eq!(writes, vec![(6, Some(7)), (7, Some(6))]);
        for (source, target, bytes) in files {
            assert_eq!(fs::read(base.join(source)).unwrap(), bytes);
            assert_eq!(fs::read(snapshot.join(target)).unwrap(), bytes);
        }
        atomic(&base.join("personal-library.json"), b"[]").unwrap();
        assert!(backup_files(&base, &snapshot).is_err());
        assert_eq!(fs::read(snapshot.join("personal-library.json")).unwrap(), library.as_slice());
    }

    #[test]
    fn failed_snapshot_does_not_publish_an_incomplete_or_ambiguous_backup() {
        let root = tempfile::tempdir().unwrap();
        let base = root.path().join("data");
        let draft = base.join("drafts/snow.json");
        atomic(&draft, br#"{"version":2}"#).unwrap();
        let unsupported = root.path().join("unsupported");
        assert!(backup_files(&base, &unsupported).is_err());
        assert!(!unsupported.join("COMPLETE").exists());

        // A draft file placed by hand must never overwrite a personal file
        // with the same name in the existing flat snapshot format.
        atomic(&draft, br#"{"version":1}"#).unwrap();
        atomic(&base.join("personal-library.json"), b"[]").unwrap();
        atomic(&base.join("drafts/personal-library.json"), br#"{"version":1}"#).unwrap();
        let collision = root.path().join("collision");
        assert!(backup_files(&base, &collision).is_err());
        assert!(!collision.join("COMPLETE").exists());
        assert_eq!(fs::read(collision.join("personal-library.json")).unwrap(), b"[]".as_slice());
    }

    #[test]
    fn checked_backup_includes_history_and_excludes_incomplete_files() {
        let root = std::env::temp_dir().join(format!("studio-backup-{}-{}",std::process::id(),now()));
        let base = root.join("data");
        let dest = root.join("snapshot");
        atomic(&base.join("drafts/test.json"),br#"{"version":1}"#).unwrap();
        for name in ["inventory.json","personal-library.json","design-resources.json","draft-history/test.json"] {
            atomic(&base.join(name),b"[]").unwrap();
        }
        atomic(&base.join("drafts/unfinished.tmp"),b"partial").unwrap();
        backup_files(&base,&dest).unwrap();
        for name in ["inventory.json","personal-library.json","design-resources.json","draft-history/test.json","test.json","COMPLETE"] {
            assert!(dest.join(name).is_file());
        }
        assert!(!dest.join("unfinished.tmp").exists());
        atomic(&base.join("drafts/test.json"),b"broken").unwrap();
        assert!(backup_files(&base,&root.join("failed")).is_err());
        assert!(!root.join("failed/COMPLETE").exists());
        assert_eq!(fs::read(dest.join("test.json")).unwrap(),br#"{"version":1}"#);
        fs::remove_dir_all(root).unwrap();
    }
}
