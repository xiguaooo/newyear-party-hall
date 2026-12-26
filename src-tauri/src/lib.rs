use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use chrono::Local;
use rand::Rng;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tauri::Manager;

/// 串行化所有配置文件读写，防止一体机多点同时拍击抽奖按钮造成并发超发。
struct ConfigLock(Mutex<()>);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct QuizItem {
    pub question: String,
    pub answer: String,
    #[serde(default)]
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WordsConfig {
    pub draw_guess: Vec<String>,
    pub bomb_pass: Vec<String>,
    pub charades: Vec<String>,
    pub quiz: Vec<QuizItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Prize {
    pub id: String,
    pub name: String,
    pub rarity: String,
    pub stock: u32,
    pub weight: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub timestamp: String,
    pub prize_id: String,
    pub prize_name: String,
    pub rarity: String,
    pub mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfigPayload {
    pub words: WordsConfig,
    pub prizes: Vec<Prize>,
    pub history: Vec<HistoryEntry>,
    pub config_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawResult {
    pub prize: Prize,
    pub entry: HistoryEntry,
    pub prizes: Vec<Prize>,
    pub history: Vec<HistoryEntry>,
}

fn default_words() -> WordsConfig {
    WordsConfig {
        draw_guess: vec![
            "晚自习偷吃辣条".into(),
            "班主任窗口暗中观察".into(),
            "学霸考前说没复习".into(),
            "体育老师又生病了".into(),
            "早八踩点冲进教室".into(),
            "课间十分钟狂补作业".into(),
            "大扫除集体摸鱼".into(),
            "黑板报画成抽象派".into(),
            "食堂阿姨抖勺绝技".into(),
            "同桌借橡皮不还".into(),
            "数学卷子发下来瞬间".into(),
            "运动会跑接力掉棒".into(),
            "戴耳机大声跟唱".into(),
            "冬天起床与被窝搏斗".into(),
            "猫猫拳".into(),
            "奥特曼打小怪兽".into(),
            "大象滑滑梯".into(),
            "长颈鹿吃火锅".into(),
            "企鹅蹦迪".into(),
            "火箭发射".into(),
            "自由女神喝奶茶".into(),
            "蜘蛛侠织毛衣".into(),
            "恐龙骑自行车".into(),
            "宇航员放风筝".into(),
            "火锅里的毛肚".into(),
            "蓝牙耳机掉一只".into(),
            "雨伞被风吹翻".into(),
            "手机只剩百分之一电".into(),
            "熬夜赶PPT".into(),
            "元旦晚会拆盲盒".into(),
        ],
        bomb_pass: vec![
            "说出一个两个字的水果".into(),
            "说一句班主任最爱说的口头禅".into(),
            "说出一种蓝色或白色的东西".into(),
            "说出一个班上同学的搞笑外号".into(),
            "说出一种冬天必吃的美食".into(),
            "说出一门让你最头疼的科目名".into(),
            "说出一个四个字的成语（带数字）".into(),
            "说出一个你最想去旅游的城市".into(),
            "说出一种校园里常见的小动物或昆虫".into(),
            "说出一首周杰伦的歌名".into(),
            "说出一种带辣味的零食".into(),
            "说出一个让人秒困的课上场景".into(),
            "说出一个以“大”字开头的食物".into(),
            "说出一种球类运动".into(),
            "说出一种你在食堂最爱点的菜".into(),
            "说出一个你手机里天天打开的APP".into(),
            "说出一个带“山”或“水”的地名".into(),
            "说出一种发出来声音很大的乐器".into(),
            "说出一个适合当闹钟铃声的歌名".into(),
            "说出一个形容学霸的四字词".into(),
            "说出一种你小时候最爱的动画片".into(),
            "说出一种容易踩雷的奶茶加料".into(),
            "说出一个新年最想收到的礼物".into(),
            "说出一句用来敷衍“作业写了吗”的话".into(),
        ],
        charades: vec![
            "鸡飞狗跳".into(),
            "掩耳盗铃".into(),
            "对牛弹琴".into(),
            "守株待兔".into(),
            "一石二鸟".into(),
            "划船不用桨".into(),
            "打草惊蛇".into(),
            "亡羊补牢".into(),
            "芭蕾舞".into(),
            "相扑".into(),
            "潜水".into(),
            "跳水".into(),
            "蹦极".into(),
            "拔河".into(),
            "刷牙".into(),
            "吹头发".into(),
            "吃超酸柠檬".into(),
            "踩到乐高".into(),
            "偷吃被抓包".into(),
            "考试抄错答题卡".into(),
            "假装看书其实睡觉".into(),
            "接力跑第一棒".into(),
            "微波炉叮饭".into(),
            "自动扶梯逆行".into(),
            "照镜子挤痘痘".into(),
            "大甩卖抢货".into(),
            "机器人跳舞".into(),
            "霸王龙鼓掌".into(),
            "袋鼠拳击".into(),
            "碰瓷演技".into(),
        ],
        quiz: vec![
            QuizItem {
                question: "化学元素符号“Au”代表哪种金属？".into(),
                answer: "金（黄金）".into(),
                category: "常识".into(),
            },
            QuizItem {
                question: "“床前明月光”出自李白的哪首诗？".into(),
                answer: "《静夜思》".into(),
                category: "诗词".into(),
            },
            QuizItem {
                question: "声音在空气、水、钢铁中，在哪种介质传播最快？".into(),
                answer: "钢铁（固体最快）".into(),
                category: "物理".into(),
            },
            QuizItem {
                question: "太阳系中体积最大、自转最快的行星是哪颗？".into(),
                answer: "木星".into(),
                category: "天文".into(),
            },
            QuizItem {
                question: "一斤棉花和一斤铁，在真空环境里哪个更重？".into(),
                answer: "一样重".into(),
                category: "脑筋急转弯".into(),
            },
            QuizItem {
                question: "电影里“我一定会回来的”是哪个经典反派的台词？".into(),
                answer: "灰太狼".into(),
                category: "影视".into(),
            },
            QuizItem {
                question: "标准钢琴一共有多少个黑白琴键？".into(),
                answer: "88 个（52 白 + 36 黑）".into(),
                category: "音乐".into(),
            },
            QuizItem {
                question: "“素胚勾勒出青花笔锋浓转淡”唱的是哪首歌？".into(),
                answer: "《青花瓷》（周杰伦）".into(),
                category: "听歌猜曲".into(),
            },
            QuizItem {
                question: "“我知道你很难过，感情的付出不是真心就会有结果”？不对，换句耳熟的：唱出“孤勇者”的歌手是谁？".into(),
                answer: "陈奕迅".into(),
                category: "听歌猜曲".into(),
            },
            QuizItem {
                question: "地球上面积最大的大洋是哪一个？".into(),
                answer: "太平洋".into(),
                category: "地理".into(),
            },
            QuizItem {
                question: "我国农历新年（春节）之后紧接着的传统节日是什么？".into(),
                answer: "元宵节".into(),
                category: "文化".into(),
            },
            QuizItem {
                question: "人体最大的器官是什么？".into(),
                answer: "皮肤".into(),
                category: "生物".into(),
            },
            QuizItem {
                question: "什么东西越洗越脏？".into(),
                answer: "水".into(),
                category: "脑筋急转弯".into(),
            },
            QuizItem {
                question: "100 以内最大的质数是多少？".into(),
                answer: "97".into(),
                category: "数学".into(),
            },
            QuizItem {
                question: "《稻香》前奏里反复出现的是什么动物的叫声？".into(),
                answer: "蟋蟀 / 蝉鸣（夏日虫鸣）".into(),
                category: "听歌猜曲".into(),
            },
            QuizItem {
                question: "英语单词“Wednesday”在星期几？".into(),
                answer: "星期三".into(),
                category: "英语".into(),
            },
            QuizItem {
                question: "奥运五环从左到右最上排的三种颜色是什么？".into(),
                answer: "蓝、黑、红".into(),
                category: "体育".into(),
            },
            QuizItem {
                question: "为什么企鹅的肚子是白色的，背是黑色的？".into(),
                answer: "水下伪装（仰看像光，俯看像深海）".into(),
                category: "科普".into(),
            },
            QuizItem {
                question: "哪部动画片里有“真只有一个”的经典台词？".into(),
                answer: "《名侦探柯南》（真相只有一个）".into(),
                category: "动漫".into(),
            },
            QuizItem {
                question: "在没有闰年的年份里，一年共有多少天？".into(),
                answer: "365 天".into(),
                category: "常识".into(),
            },
            QuizItem {
                question: "经典儿歌“两只老虎”跑得快，一只没有耳朵，另一只没有什么？".into(),
                answer: "没有尾巴".into(),
                category: "音乐".into(),
            },
            QuizItem {
                question: "什么门永远关不上？".into(),
                answer: "球门".into(),
                category: "脑筋急转弯".into(),
            },
        ],
    }
}

fn default_prizes() -> Vec<Prize> {
    vec![
        Prize {
            id: "ur_grand".into(),
            name: "机械键盘 / 拍立得礼盒".into(),
            rarity: "UR".into(),
            stock: 1,
            weight: 3,
        },
        Prize {
            id: "ur_pass".into(),
            name: "免作业金牌特权卡 ×1".into(),
            rarity: "UR".into(),
            stock: 2,
            weight: 5,
        },
        Prize {
            id: "ssr_buds".into(),
            name: "头戴式降噪耳机 / 蓝牙音箱".into(),
            rarity: "SSR".into(),
            stock: 3,
            weight: 10,
        },
        Prize {
            id: "ssr_lamp".into(),
            name: "星空氛围投影小夜灯".into(),
            rarity: "SSR".into(),
            stock: 4,
            weight: 12,
        },
        Prize {
            id: "sr_mug".into(),
            name: "不锈钢高颜值保温杯".into(),
            rarity: "SR".into(),
            stock: 6,
            weight: 18,
        },
        Prize {
            id: "sr_snack".into(),
            name: "豪华进口零食大礼包".into(),
            rarity: "SR".into(),
            stock: 8,
            weight: 22,
        },
        Prize {
            id: "sr_blindbox".into(),
            name: "限定潮玩桌面盲盒".into(),
            rarity: "SR".into(),
            stock: 6,
            weight: 18,
        },
        Prize {
            id: "r_note".into(),
            name: "复古烫金手账本套装".into(),
            rarity: "R".into(),
            stock: 15,
            weight: 35,
        },
        Prize {
            id: "r_candy".into(),
            name: "大白兔 + 果汁软糖福袋".into(),
            rarity: "R".into(),
            stock: 25,
            weight: 45,
        },
        Prize {
            id: "r_stickers".into(),
            name: "新年限定贴纸 + 中性笔礼袋".into(),
            rarity: "R".into(),
            stock: 30,
            weight: 50,
        },
    ]
}

fn resolve_config_dir() -> Result<PathBuf, String> {
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(parent) = exe_path.parent() {
            return Ok(parent.join("config"));
        }
    }
    let cwd = std::env::current_dir().map_err(|e| format!("无法获取当前目录: {}", e))?;
    Ok(cwd.join("config"))
}

/// 读取 JSON 文件并自动剥离 UTF-8 BOM（兼容 Windows 记事本另存）。
fn read_json_file<T: DeserializeOwned>(path: &Path) -> Result<T, String> {
    let raw = fs::read_to_string(path).map_err(|e| {
        format!(
            "读取配置文件失败 ({}): {}",
            path.file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| path.display().to_string()),
            e
        )
    })?;
    let trimmed = raw.strip_prefix('\u{FEFF}').unwrap_or(&raw);
    serde_json::from_str(trimmed).map_err(|e| {
        format!(
            "JSON 格式有误 ({}): {}，请检查逗号、引号或括号是否闭合",
            path.file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| path.display().to_string()),
            e
        )
    })
}

/// 先写入临时文件并 sync，再覆盖目标文件，最大限度避免断电写坏 JSON。
fn write_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let json = serde_json::to_string_pretty(value)
        .map_err(|e| format!("序列化配置失败: {}", e))?;
    let mut tmp_name = path
        .file_name()
        .map(|n| n.to_os_string())
        .unwrap_or_default();
    tmp_name.push(".tmp");
    let tmp_path = path.with_file_name(tmp_name);

    {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("创建临时文件失败 ({}): {}", tmp_path.display(), e))?;
        file.write_all(json.as_bytes())
            .map_err(|e| format!("写入临时文件失败 ({}): {}", tmp_path.display(), e))?;
        let _ = file.sync_all();
    }

    if let Err(_rename_err) = fs::rename(&tmp_path, path) {
        fs::write(path, json.as_bytes())
            .map_err(|e| format!("保存配置文件失败 ({}): {}", path.display(), e))?;
        let _ = fs::remove_file(&tmp_path);
    }
    Ok(())
}

pub fn ensure_config_files(dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("创建 config 目录失败 ({}): {}", dir.display(), e))?;

    let words_path = dir.join("words.json");
    if !words_path.exists() {
        write_json_atomic(&words_path, &default_words())?;
    }

    let prizes_path = dir.join("prizes.json");
    if !prizes_path.exists() {
        write_json_atomic(&prizes_path, &default_prizes())?;
    }

    let history_path = dir.join("history.json");
    if !history_path.exists() {
        let empty: Vec<HistoryEntry> = Vec::new();
        write_json_atomic(&history_path, &empty)?;
    }
    Ok(())
}

pub fn load_config_in_dir(dir: &Path) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    let words: WordsConfig = read_json_file(&dir.join("words.json"))?;
    let prizes: Vec<Prize> = read_json_file(&dir.join("prizes.json"))?;
    let history: Vec<HistoryEntry> = read_json_file(&dir.join("history.json"))?;
    Ok(AppConfigPayload {
        words,
        prizes,
        history,
        config_dir: dir.to_string_lossy().into_owned(),
    })
}

pub fn draw_prize_in_dir(dir: &Path, mode: &str) -> Result<DrawResult, String> {
    ensure_config_files(dir)?;
    let prizes_path = dir.join("prizes.json");
    let history_path = dir.join("history.json");

    let mut prizes: Vec<Prize> = read_json_file(&prizes_path)?;
    let eligible: Vec<(usize, u64)> = prizes
        .iter()
        .enumerate()
        .filter(|(_, p)| p.stock > 0 && p.weight > 0)
        .map(|(idx, p)| (idx, p.weight as u64))
        .collect();

    if eligible.is_empty() {
        return Err("奖池库存已全部抽空！请打开 config/prizes.json 补货后按 F9 重载。".into());
    }

    let total_weight: u64 = eligible.iter().map(|(_, w)| *w).sum();
    let mut roll = rand::thread_rng().gen_range(0..total_weight);
    let mut chosen_idx = eligible[0].0;
    for (idx, w) in eligible {
        if roll < w {
            chosen_idx = idx;
            break;
        }
        roll -= w;
    }

    prizes[chosen_idx].stock = prizes[chosen_idx].stock.saturating_sub(1);
    let won = prizes[chosen_idx].clone();
    write_json_atomic(&prizes_path, &prizes)?;

    let mut history: Vec<HistoryEntry> = read_json_file(&history_path).unwrap_or_default();
    let entry = HistoryEntry {
        timestamp: Local::now().format("%Y-%m-%d %H:%M:%S").to_string(),
        prize_id: won.id.clone(),
        prize_name: won.name.clone(),
        rarity: won.rarity.clone(),
        mode: mode.to_string(),
    };
    history.push(entry.clone());
    write_json_atomic(&history_path, &history)?;

    Ok(DrawResult {
        prize: won,
        entry,
        prizes,
        history,
    })
}

pub fn reset_history_in_dir(dir: &Path) -> Result<AppConfigPayload, String> {
    ensure_config_files(dir)?;
    let empty: Vec<HistoryEntry> = Vec::new();
    write_json_atomic(&dir.join("history.json"), &empty)?;
    load_config_in_dir(dir)
}

#[tauri::command]
fn load_config(lock: tauri::State<'_, ConfigLock>) -> Result<AppConfigPayload, String> {
    let _guard = lock
        .0
        .lock()
        .map_err(|_| "配置锁异常，请重启软件".to_string())?;
    let dir = resolve_config_dir()?;
    load_config_in_dir(&dir)
}

#[tauri::command]
fn draw_prize(mode: String, lock: tauri::State<'_, ConfigLock>) -> Result<DrawResult, String> {
    let _guard = lock
        .0
        .lock()
        .map_err(|_| "配置锁异常，请重启软件".to_string())?;
    let dir = resolve_config_dir()?;
    let safe_mode = if mode.trim().is_empty() {
        "未知模式"
    } else {
        mode.trim()
    };
    draw_prize_in_dir(&dir, safe_mode)
}

#[tauri::command]
fn reset_history(lock: tauri::State<'_, ConfigLock>) -> Result<AppConfigPayload, String> {
    let _guard = lock
        .0
        .lock()
        .map_err(|_| "配置锁异常，请重启软件".to_string())?;
    let dir = resolve_config_dir()?;
    reset_history_in_dir(&dir)
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let current = window
        .is_fullscreen()
        .map_err(|e| format!("查询全屏状态失败: {}", e))?;
    let next = !current;
    window
        .set_fullscreen(next)
        .map_err(|e| format!("切换全屏失败: {}", e))?;
    window
        .set_decorations(!next)
        .map_err(|e| format!("切换边框失败: {}", e))?;
    Ok(next)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ConfigLock(Mutex::new(())))
        .setup(|app| {
            if let Ok(dir) = resolve_config_dir() {
                if let Err(err) = ensure_config_files(&dir) {
                    eprintln!("[NewYearPartyHall] 初始化 config/ 失败: {}", err);
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_decorations(false);
                let _ = window.set_fullscreen(true);
                let _ = window.set_focus();
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_config,
            draw_prize,
            reset_history,
            toggle_fullscreen
        ])
        .run(tauri::generate_context!())
        .expect("启动元旦晚会互动游戏大厅失败");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("ny_party_hall_{}_{}", tag, nanos));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn creates_defaults_and_loads_with_bom() {
        let dir = make_temp_dir("bom");
        let cfg = load_config_in_dir(&dir).unwrap();
        assert!(cfg.words.draw_guess.len() >= 25);
        assert!(cfg.words.bomb_pass.len() >= 22);
        assert!(cfg.words.charades.len() >= 25);
        assert!(cfg.words.quiz.len() >= 20);
        assert_eq!(cfg.prizes.len(), 10);
        assert!(cfg.history.is_empty());

        let prizes_path = dir.join("prizes.json");
        let original = fs::read_to_string(&prizes_path).unwrap();
        fs::write(&prizes_path, format!("\u{FEFF}{}", original)).unwrap();
        let reloaded = load_config_in_dir(&dir).unwrap();
        assert_eq!(reloaded.prizes.len(), 10);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn draws_deducts_stock_persists_and_resets() {
        let dir = make_temp_dir("draw");
        ensure_config_files(&dir).unwrap();

        let single_prize = vec![Prize {
            id: "only_one".into(),
            name: "测试限定奖".into(),
            rarity: "UR".into(),
            stock: 1,
            weight: 100,
        }];
        write_json_atomic(&dir.join("prizes.json"), &single_prize).unwrap();

        let drawn = draw_prize_in_dir(&dir, "CS卷轴").unwrap();
        assert_eq!(drawn.prize.id, "only_one");
        assert_eq!(drawn.prizes[0].stock, 0);
        assert_eq!(drawn.history.len(), 1);
        assert_eq!(drawn.entry.mode, "CS卷轴");

        let empty_err = draw_prize_in_dir(&dir, "撕开盲袋").unwrap_err();
        assert!(empty_err.contains("抽空"));

        let after_reset = reset_history_in_dir(&dir).unwrap();
        assert!(after_reset.history.is_empty());
        assert_eq!(after_reset.prizes[0].stock, 0);

        let _ = fs::remove_dir_all(&dir);
    }
}
