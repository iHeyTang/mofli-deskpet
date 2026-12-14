use std::{fs, io, path::Path};
use tauri::{AppHandle, Manager};

const LEGACY_IDENTIFIER: &str = "dev.mofli.deskpet";

pub(crate) fn migrate(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let identifier = &app.config().identifier;
    if identifier == LEGACY_IDENTIFIER {
        return Ok(());
    }

    let data_root = app.path().data_dir()?;
    copy_if_missing(
        &data_root.join(LEGACY_IDENTIFIER).join("plugins"),
        &app.path().app_data_dir()?.join("plugins"),
    )?;

    #[cfg(target_os = "macos")]
    {
        let webkit_root = app.path().home_dir()?.join("Library/WebKit");
        for relative_path in ["WebsiteData/Default", "WebsiteData/LocalStorage"] {
            copy_if_missing(
                &webkit_root.join(LEGACY_IDENTIFIER).join(relative_path),
                &webkit_root.join(identifier).join(relative_path),
            )?;
        }
    }

    #[cfg(target_os = "windows")]
    {
        let storage = "EBWebView/Default/Local Storage";
        copy_if_missing(
            &app.path()
                .local_data_dir()?
                .join(LEGACY_IDENTIFIER)
                .join(storage),
            &app.path().app_local_data_dir()?.join(storage),
        )?;
    }

    Ok(())
}

fn copy_if_missing(source: &Path, destination: &Path) -> io::Result<()> {
    if destination.try_exists()? {
        return Ok(());
    }
    match fs::symlink_metadata(source) {
        Ok(metadata) if metadata.is_dir() => {}
        Ok(_) => return Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    }

    fs::create_dir_all(destination.parent().expect("migration path has a parent"))?;
    let staging = destination.with_extension(format!("migration-{}", std::process::id()));
    fs::create_dir(&staging)?;
    // Publish a complete copy at once so a retry cannot mistake a partial copy for user data.
    let result = copy_contents(source, &staging).and_then(|()| fs::rename(&staging, destination));
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    result
}

fn copy_contents(source: &Path, destination: &Path) -> io::Result<()> {
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        let path = destination.join(entry.file_name());
        if file_type.is_dir() {
            fs::create_dir(&path)?;
            copy_contents(&entry.path(), &path)?;
        } else if file_type.is_file() {
            fs::copy(entry.path(), path)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_legacy_data_once_and_keeps_both_copies() -> io::Result<()> {
        let root = std::env::temp_dir().join(format!("mofli-data-test-{}", std::process::id()));
        fs::create_dir(&root)?;
        let result = (|| {
            let source = root.join("old/plugins");
            let destination = root.join("new/plugins");

            copy_if_missing(&source, &destination)?;
            assert!(!destination.exists());

            let relative_file = "example/settings.json";
            fs::create_dir_all(source.join("example"))?;
            fs::write(source.join(relative_file), "old settings")?;
            copy_if_missing(&source, &destination)?;
            assert_eq!(
                fs::read_to_string(destination.join(relative_file))?,
                "old settings"
            );

            fs::write(destination.join(relative_file), "new settings")?;
            copy_if_missing(&source, &destination)?;
            assert_eq!(
                fs::read_to_string(destination.join(relative_file))?,
                "new settings"
            );
            assert_eq!(
                fs::read_to_string(source.join(relative_file))?,
                "old settings"
            );
            Ok(())
        })();
        let cleanup = fs::remove_dir_all(root);
        result.and(cleanup)
    }
}
