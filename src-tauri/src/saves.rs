//! Save files in the app's own folder. A write lands in a temporary file, is read back, then
//! replaces the current copy, which becomes the backup. Only the fixed slot names are accepted, so
//! nothing the player types ever becomes a path.

use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use tauri::Manager;

const SLOTS: [&str; 4] = ["auto", "slot.1", "slot.2", "slot.3"];

fn known(slot: &str) -> Result<(), String> {
    if SLOTS.contains(&slot) {
        Ok(())
    } else {
        Err("unknown slot".into())
    }
}

fn explain(error: std::io::Error) -> String {
    if error.kind() == ErrorKind::StorageFull {
        "full".into()
    } else {
        error.to_string()
    }
}

fn optional(path: &Path) -> Result<Option<String>, String> {
    match fs::read_to_string(path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(explain(e)),
    }
}

/// The current copy and the one before it. A crash between renames leaves only the backup.
pub fn read_slot(dir: &Path, slot: &str) -> Result<(Option<String>, Option<String>), String> {
    known(slot)?;
    let current = optional(&dir.join(format!("{slot}.json")))?;
    let previous = optional(&dir.join(format!("{slot}.bak")))?;
    Ok((current, previous))
}

pub fn write_slot(dir: &Path, slot: &str, text: &str) -> Result<(), String> {
    known(slot)?;
    fs::create_dir_all(dir).map_err(explain)?;
    let current = dir.join(format!("{slot}.json"));
    let temporary = dir.join(format!("{slot}.tmp"));
    {
        let mut file = File::create(&temporary).map_err(explain)?;
        file.write_all(text.as_bytes()).map_err(explain)?;
        file.sync_all().map_err(explain)?;
    }
    if fs::read_to_string(&temporary).map_err(explain)? != text {
        return Err("the file did not read back".into());
    }
    if current.exists() {
        fs::rename(&current, dir.join(format!("{slot}.bak"))).map_err(explain)?;
    }
    fs::rename(&temporary, &current).map_err(explain)
}

/// Copy a slot's current save into a folder, making the folder if it isn't there.
pub fn export_slot(saves: &Path, target: &Path, slot: &str) -> Result<PathBuf, String> {
    let (current, _) = read_slot(saves, slot)?;
    let text = current.ok_or("empty slot")?;
    fs::create_dir_all(target).map_err(explain)?;
    let file = target.join(format!("rig-bottom-{slot}.json"));
    fs::write(&file, text).map_err(explain)?;
    Ok(file)
}

fn folder(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("saves"))
}

#[tauri::command]
pub fn save_read(
    app: tauri::AppHandle,
    slot: String,
) -> Result<(Option<String>, Option<String>), String> {
    read_slot(&folder(&app)?, &slot)
}

#[tauri::command]
pub fn save_write(app: tauri::AppHandle, slot: String, text: String) -> Result<(), String> {
    write_slot(&folder(&app)?, &slot, &text)
}

#[tauri::command]
pub fn save_slots(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let dir = folder(&app)?;
    Ok(SLOTS
        .iter()
        .filter(|slot| {
            dir.join(format!("{slot}.json")).exists() || dir.join(format!("{slot}.bak")).exists()
        })
        .map(|slot| slot.to_string())
        .collect())
}

#[tauri::command]
pub fn save_remove(app: tauri::AppHandle, slot: String) -> Result<(), String> {
    known(&slot)?;
    let dir = folder(&app)?;
    for name in [format!("{slot}.json"), format!("{slot}.bak")] {
        match fs::remove_file(dir.join(name)) {
            Err(e) if e.kind() != ErrorKind::NotFound => return Err(explain(e)),
            _ => {}
        }
    }
    Ok(())
}

/// Copy a slot into the Downloads folder and say where it went. A profile with no Downloads folder
/// set up gets one in the home directory.
#[tauri::command]
pub fn save_export(app: tauri::AppHandle, slot: String) -> Result<String, String> {
    let downloads = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|home| home.join("Downloads")))
        .map_err(|e| e.to_string())?;
    export_slot(&folder(&app)?, &downloads, &slot).map(|file| file.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_previous_copy_and_reads_back() {
        let dir = tempfile::tempdir().unwrap();
        write_slot(dir.path(), "slot.1", "first").unwrap();
        write_slot(dir.path(), "slot.1", "second").unwrap();
        let (current, previous) = read_slot(dir.path(), "slot.1").unwrap();
        assert_eq!(current.as_deref(), Some("second"));
        assert_eq!(previous.as_deref(), Some("first"));
    }

    #[test]
    fn survives_a_crash_between_the_renames() {
        let dir = tempfile::tempdir().unwrap();
        write_slot(dir.path(), "auto", "kept").unwrap();
        fs::rename(dir.path().join("auto.json"), dir.path().join("auto.bak")).unwrap();
        assert_eq!(
            read_slot(dir.path(), "auto").unwrap(),
            (None, Some("kept".into()))
        );
    }

    #[test]
    fn exports_into_a_folder_that_does_not_exist_yet() {
        let saves = tempfile::tempdir().unwrap();
        let home = tempfile::tempdir().unwrap();
        write_slot(saves.path(), "slot.1", "kept").unwrap();
        let file = export_slot(saves.path(), &home.path().join("Downloads"), "slot.1").unwrap();
        assert_eq!(fs::read_to_string(file).unwrap(), "kept");
        assert!(export_slot(saves.path(), home.path(), "slot.2").is_err());
    }

    #[test]
    fn accepts_only_known_slots() {
        let dir = tempfile::tempdir().unwrap();
        for slot in ["../escape", "slot.9", "My Station", ""] {
            assert!(write_slot(dir.path(), slot, "x").is_err(), "{slot}");
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }
}
