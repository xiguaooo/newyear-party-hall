use std::path::PathBuf;

fn main() {
    let mut args = std::env::args_os().skip(1).map(PathBuf::from);
    let Some(config_dir) = args.next() else {
        eprintln!("用法: cargo run -p party-core --example export_usb -- <config目录> <输出目录>");
        std::process::exit(2);
    };
    let Some(output_dir) = args.next() else {
        eprintln!("用法: cargo run -p party-core --example export_usb -- <config目录> <输出目录>");
        std::process::exit(2);
    };
    match party_core::bundle::export_deploy_bundle(&config_dir, &output_dir) {
        Ok(report) => {
            let summary = serde_json::json!({
                "bundle_dir": report.bundle_dir,
                "windows_exe_bundled": report.windows_exe_bundled,
                "webview2_installer_bundled": report.webview2_installer_bundled,
                "copied_media_count": report.copied_media.len(),
                "missing_media_count": report.missing_media.len(),
                "warnings": report.warnings,
            });
            println!("{}", serde_json::to_string_pretty(&summary).unwrap());
            if !report.windows_exe_bundled {
                std::process::exit(3);
            }
        }
        Err(err) => {
            eprintln!("导出失败：{err}");
            std::process::exit(1);
        }
    }
}
