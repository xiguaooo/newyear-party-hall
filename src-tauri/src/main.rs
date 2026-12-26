// 在 Windows Release 模式下隐藏控制台黑框窗口
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    newyear_party_hall_lib::run()
}
