fn main() {
    // 前端文件改动（build-dist 后）须触发重编译，否则 exe 嵌入的仍是旧 dist
    println!("cargo:rerun-if-changed=../dist");
    tauri_build::build()
}
