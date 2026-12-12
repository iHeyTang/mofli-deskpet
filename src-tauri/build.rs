fn main() {
    println!("cargo:rerun-if-changed=../config/hosts.json");
    tauri_build::build()
}
