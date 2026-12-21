use std::path::Path;

#[cfg(windows)]
pub fn targets_current_exe(name: &str) -> std::io::Result<bool> {
    use std::io;
    use windows_registry::{CURRENT_USER, LOCAL_MACHINE};

    const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    // windows-registry returns HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND).
    const NOT_FOUND: i32 = 0x8007_0002_u32 as i32;

    let current_exe = std::env::current_exe()?;
    for root in [LOCAL_MACHINE, CURRENT_USER] {
        let command = root.open(RUN_KEY).and_then(|key| key.get_string(name));
        match command {
            Ok(command) if points_to_exe(&command, &current_exe) => return Ok(true),
            Ok(_) => {}
            Err(err) if err.code().0 == NOT_FOUND => {}
            Err(err) => return Err(io::Error::from(err)),
        }
    }
    Ok(false)
}

fn points_to_exe(command: &str, current_exe: &Path) -> bool {
    startup_executable(command)
        .filter(|target| target.is_absolute())
        .is_some_and(|target| same_file::is_same_file(target, current_exe).unwrap_or(false))
}

fn startup_executable(command: &str) -> Option<&Path> {
    let command = command.trim();
    if let Some(quoted) = command.strip_prefix('"') {
        let (path, arguments) = quoted.split_once('"')?;
        if arguments.is_empty() || arguments.starts_with([' ', '\t']) {
            return Some(Path::new(path));
        }
        return None;
    }
    command.split_ascii_whitespace().next().map(Path::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_the_quoted_executable_written_by_the_startup_manager() {
        let current_exe = std::env::current_exe().unwrap();
        let command = format!("\"{}\"", current_exe.display());
        assert!(points_to_exe(&command, &current_exe));
        assert!(points_to_exe(&format!("{command} --extra"), &current_exe));
        assert!(!points_to_exe(&format!("{command}.old"), &current_exe));
        assert_eq!(
            startup_executable(r#""C:\Program Files\Mofli 宠物\mofli-deskpet.exe" --extra"#),
            Some(Path::new(r"C:\Program Files\Mofli 宠物\mofli-deskpet.exe"))
        );
    }

    #[test]
    fn rejects_an_old_install_path_even_if_the_entry_still_exists() {
        let current_exe = std::env::current_exe().unwrap();
        let stale_exe = current_exe.with_extension("previous-install.exe");
        let command = format!("\"{}\"", stale_exe.display());
        assert!(!points_to_exe(&command, &current_exe));
        assert!(!points_to_exe("mofli-deskpet.exe", &current_exe));
    }
}
