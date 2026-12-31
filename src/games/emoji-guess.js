/* ============================================================
 * games/emoji-guess.js — 猜梗大挑战 + 你比我猜（双玩法合一）
 * 1. 猜梗大挑战：内置扩充 130+ 题 + AI 现场出题 + 提示/揭晓/烟花
 * 2. 你比我猜：大屏比划猜词 + AI 出词 + 防窥按住看词 + 主持人隐藏小灶
 * 已彻底移除独立“触控抢答器”。
 * ============================================================ */
(function () {
  "use strict";

  const EMOJI_CATEGORIES = ["新年祝福", "成语脑洞", "校园日常", "影视动漫", "美食生活", "热门玩梗", "地理学科"];
  const AI_EMOJI_LS = "ny_emoji_ai_cache_v1";
  const AI_CH_LS = "ny_charades_ai_cache_v1";
  const TEAM_NAMES = ["红队", "金队", "蓝队", "绿队"];
  const TEAM_COLORS = ["#d63226", "#d99a26", "#2e6fb7", "#2f8f5b"];

  // [clue, answer, hint, category] —— 全部转换为与 words.emoji_guess 完全一致的字段
  const EXTRA_EMOJI_RAW = [
    // 新年祝福（16）
    ["🧧🤲💰🎊", "恭喜发财", "过年递红包时最常喊的吉祥话", "新年祝福"],
    ["💰🌊🌊➡️", "财源滚滚", "钱财像大水一样滚滚而来", "新年祝福"],
    ["🐱💰🏠✨", "招财进宝", "店里常摆的招手小猫寓意", "新年祝福"],
    ["5️⃣🧧🚪🎉", "五福临门", "五种福气一起进家门", "新年祝福"],
    ["3️⃣🐐☀️🌅", "三阳开泰", "三只羊迎着太阳，开年大吉", "新年祝福"],
    ["6️⃣6️⃣👍🛤️", "六六大顺", "两个六，寓意做什么都顺", "新年祝福"],
    ["7️⃣⭐✨🔆", "七星高照", "七颗亮星高高照着头顶", "新年祝福"],
    ["8️⃣🧭💰🏠", "八方来财", "东、南、西、北等各个方向都来财", "新年祝福"],
    ["9️⃣9️⃣💞🤝", "九九同心", "两个九，代表长久齐心", "新年祝福"],
    ["📅📅🐟🐟", "年年有余", "年夜饭必有的一道鱼菜寓意", "新年祝福"],
    ["🌸🌼💰👑", "花开富贵", "花朵盛开象征荣华显贵", "新年祝福"],
    ["🎋📩🍎😌", "竹报平安", "竹子传消息，报一句平平安安", "新年祝福"],
    ["🏆💛🏠💰", "金玉满堂", "金子和美玉装满了厅堂", "新年祝福"],
    ["🧨🌱🍊🧧", "新春大吉", "炮竹一响迎来新一年的大吉", "新年祝福"],
    ["🐎💨🎯🏆", "马到成功", "战马一到就立下功劳，祝旗开得胜", "新年祝福"],
    ["🍎🍎🕯️🎂", "岁岁平安", "每一岁都平平安安，谐音年糕的岁", "新年祝福"],

    // 成语脑洞（42）
    ["🎨🫓🍽️😋", "画饼充饥", "画出来的大饼假装能填饱肚子", "成语脑洞"],
    ["🌳👀😋💧", "望梅止渴", "盯着酸梅子看，嘴里流出口水", "成语脑洞"],
    ["🍵🏹🐍🌫️", "杯弓蛇影", "把酒杯里的弓影错看成了蛇", "成语脑洞"],
    ["🦊🍻🐶🤝", "狐朋狗友", "狐狸和狗凑一桌喝酒，指不正经的朋友", "成语脑洞"],
    ["🐺🐯😋🍚", "狼吞虎咽", "像两种猛兽抢饭一样吃得飞快", "成语脑洞"],
    ["🐯🔝🐍🔚", "虎头蛇尾", "开头威风像老虎，收尾像小蛇", "成语脑洞"],
    ["🐭👀📏✨", "鼠目寸光", "老鼠的眼睛只看得到一寸远的光", "成语脑洞"],
    ["🐰💀🦊😭", "兔死狐悲", "兔子没了，狐狸也跟着伤心", "成语脑洞"],
    ["👃🐔💃🕺", "闻鸡起舞", "听见鸡叫就起来练剑起舞", "成语脑洞"],
    ["🛏️🪵😝💚", "卧薪尝胆", "睡在柴草上，还天天尝苦胆提醒自己", "成语脑洞"],
    ["3️⃣🚶🛖🙏", "三顾茅庐", "三次亲自跑到草屋里去拜访", "成语脑洞"],
    ["🌿🚢🤲🏹", "草船借箭", "诸葛亮用扎满草的船去借箭", "成语脑洞"],
    ["🐑🚪🔨🏠", "亡羊补牢", "羊丢了以后赶紧把羊圈修好", "成语脑洞"],
    ["🕶️🖐️🐘❓", "盲人摸象", "蒙眼的人只摸到象的一部分就乱猜", "成语脑洞"],
    ["💰🧳↩️🦪", "买椟还珠", "买下木盒子却把里面的珍珠还回去", "成语脑洞"],
    ["🍃👴❤️🐉", "叶公好龙", "有位古人嘴上喜欢龙，真龙来了却吓跑", "成语脑洞"],
    ["👴⛏️⛰️➡️", "愚公移山", "老爷爷带领全家挖山，要把山搬走", "成语脑洞"],
    ["🏃‍♂️🌞💨🏃", "夸父追日", "巨人迈开大步追赶天上的太阳", "成语脑洞"],
    ["🐦🪨⬇️🌊", "精卫填海", "小鸟衔着石子要把大海填满", "成语脑洞"],
    ["8️⃣🧝🌊✨", "八仙过海", "八位仙人各显神通渡大海", "成语脑洞"],
    ["🔥🫗🛢️➕", "火上浇油", "往火苗上倒油，让火更旺", "成语脑洞"],
    ["🧣➕🌸✨", "锦上添花", "漂亮的绸缎上再绣上鲜花", "成语脑洞"],
    ["🚪🚪❤️👫", "门当户对", "两家的门第相当，结亲很般配", "成语脑洞"],
    ["🧠🔍🤝🧠", "知己知彼", "既了解自己，又了解对方", "成语脑洞"],
    ["👈👀👉👀", "左顾右盼", "一会儿看看左边，一会儿看看右边", "成语脑洞"],
    ["🌅👀🌇👀", "东张西望", "日出方向望望，日落方向也望望", "成语脑洞"],
    ["👐💃🦶✨", "手舞足蹈", "双手舞动、双脚也蹦跳，高兴坏了", "成语脑洞"],
    ["🤨✈️🎨💃", "眉飞色舞", "眉毛像要飞起来，满脸得意兴奋", "成语脑洞"],
    ["👀😲👄🗿", "目瞪口呆", "眼睛瞪圆、嘴巴张着，呆住像雕像", "成语脑洞"],
    ["❤️💥🦵🥶", "心惊胆战", "心里狂跳，腿肚子直发抖", "成语脑洞"],
    ["7️⃣⬆️8️⃣⬇️", "七上八下", "七个上去八个下来，心里忐忑", "成语脑洞"],
    ["3️⃣❤️2️⃣💭", "三心二意", "心思分成好几份，不专一", "成语脑洞"],
    ["5️⃣🏞️4️⃣🌊", "五湖四海", "全国各地，四面八方", "成语脑洞"],
    ["9️⃣🐮1️⃣🪶", "九牛一毛", "九头牛身上的一根毛，数量极少", "成语脑洞"],
    ["1️⃣0️⃣0️⃣0️⃣👥🐎", "千军万马", "成千的兵马，声势浩大", "成语脑洞"],
    ["👥👥1️⃣❤️", "万众一心", "千千万万的人一条心", "成语脑洞"],
    ["🎯👀💯🧠", "全神贯注", "全部精神都集中在一处", "成语脑洞"],
    ["🌙🚫🛌🍚🚫", "废寝忘食", "顾不上睡觉，也忘了吃饭", "成语脑洞"],
    ["🙇‍♂️⛏️📚💦", "埋头苦干", "低着头一声不响地卖力干", "成语脑洞"],
    ["🏃🛑🚧↩️", "半途而废", "事情做到一半就停下不干了", "成语脑洞"],
    ["🪨⬆️🌍⚖️", "给我一个支点", "阿基米德狂言：给我一个支点能撬地球", "成语脑洞"],

    // 校园日常（18）
    ["📖😴💤🔔", "早读犯困", "早上念书时眼皮打架", "校园日常"],
    ["📚✍️🌙😱", "作业写不完", "深夜还在赶那永远写不完的练习", "校园日常"],
    ["🦶🙏🪷⏰", "临时抱佛脚", "考试前最后一刻才突击复习", "校园日常"],
    ["🎒🏋️‍♂️⚖️😩", "书包超重", "课本练习册塞满，背起来像举重", "校园日常"],
    ["🔔⏰🏃‍♂️💨", "下课铃响", "那一声铃是全场最动听的音乐", "校园日常"],
    ["🍚🥢🏃‍♂️💨", "食堂干饭", "一下课就冲向打饭窗口", "校园日常"],
    ["🧋🔄❤️✨", "奶茶续命", "一杯奶茶下肚瞬间回血", "校园日常"],
    ["🌧️🏀😭📚", "体育课下雨", "最怕窗外下雨，只能回教室", "校园日常"],
    ["⏰🏃💨😰", "跑操迟到", "广播响了还在楼梯上狂奔", "校园日常"],
    ["🙋‍♂️🖐️🗣️✨", "举手发言", "把手高高举起回答老师问题", "校园日常"],
    ["👫📚✏️🤝", "同桌的你", "和你共用一张课桌的那个人", "校园日常"],
    ["✉️🤫🤲📖", "传纸条", "课堂上悄悄递的小纸条", "校园日常"],
    ["👀💆‍♂️🎵😌", "眼保健操", "闭眼按揉穴位保护视力", "校园日常"],
    ["🔟⏰☕🎉", "课间十分钟", "两节课之间最宝贵的休息时间", "校园日常"],
    ["📚🏃‍♂️💨🎯", "期末冲刺", "到期末考试前拼命往前赶", "校园日常"],
    ["🥇📜✍️🎉", "金榜题名", "考试榜单上写上了自己的名字", "校园日常"],
    ["🎒😱😴💔", "开学综合征", "假期结束返校时的浑身不对劲", "校园日常"],
    ["📚⛰️😭🌋", "作业成山", "练习册堆得像一座高山", "校园日常"],

    // 影视动漫（20）
    ["🐵🐷👨‍🦲🐎", "西游记", "师徒四人和一匹白马去取经", "影视动漫"],
    ["🐒🪄☁️👑", "孙悟空", "花果山美猴王，会七十二变", "影视动漫"],
    ["🐷8️⃣💍", "猪八戒", "把“八”和一枚戒指连起来想", "影视动漫"],
    ["🪷🛞🌊🔥", "哪吒闹海", "踩着风火轮在东海翻江倒海", "影视动漫"],
    ["🐒💥🏯☁️", "大闹天宫", "猴子把玉帝的天宫搅了个天翻地覆", "影视动漫"],
    ["7️⃣🎃👬🐍", "葫芦兄弟", "七个葫芦娃救爷爷斗蛇精", "影视动漫"],
    ["🐈‍⬛👮‍♂️🔦🚨", "黑猫警长", "一只戴警帽的黑猫维护森林治安", "影视动漫"],
    ["🐑😄☀️🌿", "喜羊羊", "青青草原上最聪明的那只羊", "影视动漫"],
    ["🐺🌪️🍳😅", "灰太狼", "天天抓羊却总被平底锅打飞", "影视动漫"],
    ["🐻🐻🌲🪚", "熊出没", "森林里的两只熊阻止伐木工砍树", "影视动漫"],
    ["💡👨🪚🪵", "光头强", "名字里有个“亮”的伐木工", "影视动漫"],
    ["🔔🐱🔵🦘", "哆啦A梦", "蓝色机器猫，口袋里有任意门", "影视动漫"],
    ["🔥🥷🌀🦊", "火影忍者", "鸣人当上火影的热血动漫", "影视动漫"],
    ["👑🏴‍☠️⚓🌊", "海贼王", "路飞寻找 One Piece 的航海故事", "影视动漫"],
    ["🔍🕵️‍♂️👓⚽", "名侦探柯南", "戴眼镜的小学生侦探真相只有一个", "影视动漫"],
    ["🏀🤾‍♂️🔥🏆", "灌篮高手", "樱木花道拼命练投篮的篮球动画", "影视动漫"],
    ["🐰🦊🏙️🚓", "疯狂动物城", "兔子朱迪和狐狸尼克在动物都市破案", "影视动漫"],
    ["🥋🐼🎋🥟", "功夫熊猫", "爱吃包子的熊猫练成了神龙大侠", "影视动漫"],
    ["⚡👓🧙‍♂️🧹", "哈利波特", "额头有闪电伤疤的魔法男孩", "影视动漫"],
    ["❄️👸🏰⛄", "冰雪奇缘", "艾莎公主用冰雪魔法建造城堡", "影视动漫"],

    // 美食生活（16）
    ["🍲🔥🥩🌶️", "火锅", "一群人围着沸腾的红汤涮菜", "美食生活"],
    ["🌊🥢🙋‍♂️🍲", "海底捞", "以服务热情出名的那家火锅店", "美食生活"],
    ["🐉🧺🥟🔥", "小笼包", "竹笼里一屉皮薄汤多的一口包子", "美食生活"],
    ["🦆🔥🥒🫓", "北京烤鸭", "片皮鸭子配薄饼甜面酱黄瓜条", "美食生活"],
    ["🍜🤲💪🐂", "兰州拉面", "师傅手工把面团拉成细长面条", "美食生活"],
    ["🌶️🌶️🍜🔥", "重庆小面", "红油麻辣汤底的一碗麻辣面条", "美食生活"],
    ["🐚🍜🌶️🤤", "螺蛳粉", "闻着有点上头、吃着停不下来的广西粉", "美食生活"],
    ["⬜⬛🤢😋", "臭豆腐", "闻起来冲鼻，吃起来很香", "美食生活"],
    ["🍬🍓📿❄️", "糖葫芦", "红果子串成串裹上脆糖衣", "美食生活"],
    ["🍠🔥😋🍯", "烤红薯", "冬天路边捧在手心的热乎蜜薯", "美食生活"],
    ["🧋🟤🥛⚫", "珍珠奶茶", "里面有黑色 Q 弹小圆子的奶茶", "美食生活"],
    ["🥚🍚🔥🥢", "蛋炒饭", "鸡蛋和米饭在锅里跳踢踏舞", "美食生活"],
    ["🐜🌳⬆️🍜", "蚂蚁上树", "肉末像小蚂蚁爬在粉丝树上", "美食生活"],
    ["🌅⛰️🍖🍚", "东坡肉", "姓苏的大文豪命名的红亮大块肉", "美食生活"],
    ["🍔🍟🥤😋", "快乐套餐", "汉堡薯条加可乐的快餐三件套", "美食生活"],
    ["🌽🍿🎬😄", "爆米花", "看电影时抱在怀里咔嚓咔嚓的零食", "美食生活"],

    // 热门玩梗（30）
    ["👀✨🎒😆", "显眼包", "人群中最爱抢镜、特别出彩的那位", "热门玩梗"],
    ["🪖🏃‍♂️📸🗺️", "特种兵旅游", "一天暴走打卡十个景点的极限旅行", "热门玩梗"],
    ["🍚🥢🤝😋", "饭搭子", "每天一起吃饭的好伙伴", "热门玩梗"],
    ["🏙️🚶🚶‍♀️🌇", "城市漫步", "英文叫 Citywalk，慢慢逛城市", "热门玩梗"],
    ["🪣🌧️💰👑", "泼天的富贵", "像一桶水泼下来那么大的好运和富贵", "热门玩梗"],
    ["🏃‍♂️🥇🔭⬆️", "遥遥领先", "远远跑在最前面，甩开通行选手", "热门玩梗"],
    ["⛏️🕳️🌱🌸", "挖呀挖呀挖", "小小的花园里拿铲子种花的热歌梗", "热门玩梗"],
    ["🤺🤺🚫😤", "退退退", "遇到糟心事挥手连喊三个字赶走", "热门玩梗"],
    ["👂🗣️🙏❤️", "听我说谢谢你", "一手捂心口想表达感激的经典热句", "热门玩梗"],
    ["🍋🧚😒💛", "柠檬精", "别人一晒幸福就酸溜溜的“精怪”", "热门玩梗"],
    ["🌀📚🏃‍♂️😩", "内卷", "大家拼命加码竞争，像卷心菜一样往里卷", "热门玩梗"],
    ["🛌😌📱☁️", "躺平", "往床上一躺，不参与激烈竞争", "热门玩梗"],
    ["🛡️💥😭💔", "破防", "心理防线被一句话击穿，绷不住了", "热门玩梗"],
    ["🤏😎🎯✨", "拿捏", "手指一捏，事情稳稳掌握在手里", "热门玩梗"],
    ["😰👥🫣🚪", "社恐", "一到人多场合就想躲起来", "热门玩梗"],
    ["🐮🎉👥🗣️", "社牛", "到哪都能自来熟聊嗨的社交高手", "热门玩梗"],
    ["🌅8️⃣⏰😵", "早八", "早上八点钟的第一节课", "热门玩梗"],
    ["🍔🍟🙏♾️", "麦门永存", "汉堡薯条信徒心中的永存口号", "热门玩梗"],
    ["🦆🍐⛰️😰", "鸭梨山大", "鸭子和梨堆成山，谐音“压力山大”", "热门玩梗"],
    ["💙🥺🍄😢", "蓝瘦香菇", "蓝色蘑菇配哭脸，谐音“难受想哭”", "热门玩梗"],
    ["🍌🟢😰➡️😌", "拒绝蕉绿", "青香蕉让人焦虑？把它拒绝掉", "热门玩梗"],
    ["🧄🫵😡💰", "蒜你狠", "大蒜瞪眼发狠，调侃它涨价厉害", "热门玩梗"],
    ["🫘🤝🎮🫘", "豆你玩", "小豆子拉你一起玩游戏，谐音逗你玩", "热门玩梗"],
    ["🎋🧍💚🎯", "胸有成竹", "胸膛里已经长好一棵竹子，心里早有把握", "热门玩梗"],
    ["🏺💥🚣🌊", "破釜沉舟", "砸锅凿船，下定决心拼到底", "热门玩梗"],
    ["🌿🌑🌸☀️", "柳暗花明", "柳树浓密花又明，绝处逢生好风景", "热门玩梗"],
    ["💧➡️🏞️🌾", "水到渠成", "水流到了，沟渠自然就成了", "热门玩梗"],
    ["🎆🧧🥳🎊", "新年快乐", "元旦跨年必喊的四个字祝福", "热门玩梗"],
    ["🐟🌊💧🚫", "如鱼得水", "鱼儿回到水里，自在得不得了", "热门玩梗"],
    ["🎁☁️⬇️😄", "喜从天降", "大喜事像礼物一样从云端掉下来", "热门玩梗"],

    // 地理学科（18）
    ["🍎⬇️🌎🧲", "万有引力", "苹果落地背后的物理吸引力", "地理学科"],
    ["🌍🔄🌞🌙", "地球自转", "地球自己转一圈，就有了白天黑夜", "地理学科"],
    ["☀️🌿💨➡️🍬", "光合作用", "绿色植物晒太阳把二氧化碳变成养分", "地理学科"],
    ["♻️🔄🌱💪", "新陈代谢", "身体不断更新换代的小循环", "地理学科"],
    ["🧔🛁💡👑", "阿基米德", "洗澡时发现浮力原理光着身子喊 Eureka", "地理学科"],
    ["🔺3️⃣4️⃣5️⃣📏", "勾股定理", "直角三角形三边长 3、4、5 的定理", "地理学科"],
    ["😡🈚➗🔢", "无理数", "不是“不讲理”，是无限不循环小数", "地理学科"],
    ["🧵📏🌐🧭", "经纬线", "地球仪上横横竖竖的坐标网线", "地理学科"],
    ["🌴🔴🌐🔥", "赤道", "地球中间最热、周长最长的一圈", "地理学科"],
    ["⏰0️⃣🌍🧵", "本初子午线", "穿过格林尼治天文台的 0 度经线", "地理学科"],
    ["⛰️📏🗺️📈", "等高线", "地图上把一样高度的点连成线", "地理学科"],
    ["🪟🏠🌡️⬆️🌍", "温室效应", "玻璃房子留住热量，地球像住进暖棚", "地理学科"],
    ["🧩🌍🤲💥", "板块构造", "地壳像大拼图块互相碰撞漂移", "地理学科"],
    ["🧪💥✨🔄", "化学反应", "试管里变颜色冒气泡生成新物质", "地理学科"],
    ["🧪🔠📋🧱", "元素周期表", "门捷列夫整理的一百多种元素表格", "地理学科"],
    ["🌊🔄🌙🌊", "潮汐现象", "大海涨落跟着月亮脚步走", "地理学科"],
    ["🌋🌋🔥🌋", "火山喷发", "地球肚子里岩浆冲破山口喷出来", "地理学科"],
    ["🌪️🌀🥛🥛", "龙卷风", "旋转的大风柱子像发疯的陀螺", "地理学科"],
  ];

  const EXTRA_CHARADES = [
    // 动物萌态
    "孔雀开屏", "企鹅走路", "猴子捞月", "熊猫打滚", "猫咪伸懒腰", "小狗摇尾巴", "青蛙跳水", "鸵鸟奔跑",
    "螃蟹横着走", "树懒慢动作", "袋鼠装口袋", "长颈鹿吃树叶", "大象甩鼻子", "河马打哈欠", "鹦鹉学舌", "公鸡打鸣",
    "鸭子游泳", "蜘蛛织网", "毛毛虫变蝴蝶", "海豹拍肚皮", "兔子拔萝卜", "小猫玩毛线球",
    // 成语动作
    "惊弓之鸟", "狐朋狗友", "抱头鼠窜", "东倒西歪", "手舞足蹈", "抓耳挠腮", "东张西望", "垂头丧气",
    "得意忘形", "眉飞色舞", "火上浇油", "拔苗助长", "坐井观天", "南辕北辙", "盲人摸象", "刻舟求剑",
    "杯弓蛇影", "闻鸡起舞", "狼吞虎咽", "蹑手蹑脚", "画饼充饥", "挤眉弄眼",
    // 职业与影视角色
    "理发师剪头发", "外卖小哥送餐", "厨师颠勺", "交警指挥交通", "医生听诊", "消防员灭火", "摄影师拍照", "拳击教练出拳",
    "魔术师变鸽子", "孙悟空耍金箍棒", "奥特曼打怪兽", "白雪公主照镜子", "诸葛亮摇羽扇", "唐僧念经", "哈利波特骑扫帚",
    "蜘蛛侠吐丝", "超人起飞", "林黛玉葬花", "广场舞领队", "班主任查作业", "体育老师吹哨", "哪吒踩风火轮", "熊二吃蜂蜜",
    // 校园生活
    "升旗敬礼", "课桌里偷吃零食", "被粉笔头砸中", "体育课测长跑", "课间操摸鱼", "默写单词卡壳", "耳机线缠住",
    "书包拉链卡住", "大扫除擦玻璃", "值日倒垃圾", "早读打瞌睡", "黑板报写字", "军训踢正步", "下课冲去食堂",
    "实验室点酒精灯", "书法课蘸墨汁", "体育课抢球", "上台领奖手抖",
    // 爆笑生活
    "拧不开瓶盖", "吃柠檬酸到变形", "吃超烫火锅", "挤地铁被门夹包", "踩到香蕉皮", "自拍摆造型", "手机掉进沙发缝",
    "半夜偷吃泡面", "被蚊子追着咬", "打嗝停不下来", "打喷嚏打不出", "吹生日蜡烛", "拆快递撕不开", "洗衣机里找袜子",
    "举哑铃练手臂", "贴面膜吓人", "穿高跟鞋崴脚", "快递拆到空盒子",
    // 运动与才艺
    "打羽毛球扣杀", "踢足球射门", "打篮球投篮", "游泳自由泳", "打乒乓球", "滑滑板", "骑独轮车", "弹吉他",
    "拉二胡", "敲架子鼓", "唱京剧亮相", "跳街舞地板动作", "耍太极", "射箭中靶", "扔铅球", "花样滑冰旋转",
  ];

  function bucketOf(cat) {
    const c = String(cat || "");
    if (/祝福|新年|吉祥/.test(c)) return "新年祝福";
    if (/校园|学校|课堂|学生/.test(c)) return "校园日常";
    if (/影视|电影|动画|动漫|电视剧/.test(c)) return "影视动漫";
    if (/美食|食物|生活|吃/.test(c)) return "美食生活";
    if (/地理|学科|物理|化学|生物|数学/.test(c)) return "地理学科";
    if (/谐音|玩梗|热梗|网络|热门/.test(c)) return "热门玩梗";
    return "成语脑洞";
  }

  const CH_CATEGORIES = ["全部", "动物萌态", "成语动作", "校园日常", "职业与角色", "爆笑生活", "运动与才艺", "AI 新词"];

  function chBucket(w, aiSet) {
    if (aiSet && aiSet.has(w)) return "AI 新词";
    if (/鸡|鸭|狗|猫|虎|兔|龙|蛇|马|牛|羊|猴|猪|鼠|象|狼|狐|熊|鹿|鹤|鱼|虾|蟹|蛙|虫|鸟|鹰|鲸|鲨|豹|狮|长颈鹿|企鹅|孔雀|鸵鸟|袋鼠|考拉|鹦鹉|蜘蛛|蝴蝶|树懒|河马|海豹/.test(w)) return "动物萌态";
    if (/升旗|课|考试|作业|早读|晚自习|老师|同桌|黑板|粉笔|书包|操场|跑操|军训|值日|食堂|实验室|默写|广播/.test(w)) return "校园日常";
    if (/师$|员$|警察|医生|护士|厨师|交警|外卖|摄影|教练|魔术|老板|农民|司机|演员|歌手|孙悟空|猪八戒|唐僧|奥特曼|白雪公主|诸葛亮|哈利波特|蜘蛛侠|超人|林黛玉|哪吒|广场舞|皇上|公主/.test(w)) return "职业与角色";
    if (/羽毛球|足球|篮球|乒乓球|游泳|跳|跑|滑板|独轮车|吉他|二胡|鼓|京剧|街舞|太极|射箭|铅球|滑冰|拳击|相扑|芭蕾|蹦极|跳绳/.test(w)) return "运动与才艺";
    if (/孔雀|企鹅|熊猫|猴子|猫咪|小狗|青蛙|鸵鸟|螃蟹|树懒|袋鼠|长颈鹿|大象|河马|鹦鹉|公鸡|鸭子|蜘蛛|毛毛虫|海豹|兔子/.test(w)) return "动物萌态";
    const idioms = new Set(EXTRA_CHARADES.slice(22, 44));
    if (idioms.has(w)) return "成语动作";
    return "爆笑生活";
  }

  const isInputTarget = (el) => {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  };

  const hasEmoji = (s) => {
    try { return /\p{Extended_Pictographic}/u.test(s); } catch (_e) { return /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(s); }
  };

  const module = {
    container: null,
    app: null,
    tab: "emoji",
    allItems: [],
    aiItems: [],
    deck: [],
    emojiQueue: [],
    emojiCategory: "全部",
    aiOnly: false,
    current: null,
    hintLevel: 0,
    revealed: false,
    aiTopic: "新年热梗",
    aiCount: 10,
    aiDiff: "简单好猜",
    aiLoading: false,
    aiStatus: "",
    aiStatusKind: "",
    aiOnlyBanner: "",
    chAiLoading: false,
    chAiStatus: "",
    chAiStatusKind: "",
    chAiTopic: "爆笑动物",
    chAiCount: 20,

    stealthMode: true,
    hostDrawerOpen: false,
    drawerSearch: "",
    titleClicks: [],
    _unmounted: false,
    _aiReqSeq: 0,

    chWords: [],
    chAiWords: [],
    chAiSet: null,
    chDeck: [],
    chQueue: [],
    chFilter: "全部",
    chWord: "",
    chDuration: 90,
    chLeftMs: 90000,
    chEndAt: 0,
    chPhase: "ready",
    chCorrect: 0,
    chPassed: [],
    chSkipped: [],
    teamCount: 1,
    chTeamIdx: 0,
    chTeamScores: [0, 0, 0, 0],
    chPeekHeld: false,
    peekWinOpen: false,
    peekWinEndAt: 0,

    _chTimer: null,
    _lastTickSec: -1,
    _holdTimer: null,
    _spaceTimer: null,
    _spaceDown: false,
    _spacePeeked: false,
    _peekWinTimer: null,
    _keyDownFn: null,
    _keyUpFn: null,
    _blurFn: null,
    _winUpFn: null,

    mount(container, app) {
      this.container = container;
      this.app = app;
      this._unmounted = false;
      this.tab = "emoji";
      this.hintLevel = 0;
      this.revealed = false;
      this.current = null;
      this.emojiQueue = [];
      this.emojiCategory = "全部";
      this.aiOnly = false;
      this.aiLoading = false;
      this.aiStatus = "";
      this.aiStatusKind = "";
      this.aiOnlyBanner = "";
      this.chAiLoading = false;
      this.chAiStatus = "";
      this.chAiStatusKind = "";
      this.hostDrawerOpen = false;
      this.drawerSearch = "";
      this.titleClicks = [];
      this.chPeekHeld = false;
      this.peekWinOpen = false;
      this.chPhase = "ready";
      this.teamCount = 1;
      this.chTeamIdx = 0;
      this.chTeamScores = [0, 0, 0, 0];

      const extra = EXTRA_EMOJI_RAW.map(([clue, answer, hint, category]) => ({ clue, answer, hint, category }));
      const base = (app.getWords().emoji_guess || []).filter((x) => x && x.clue && x.answer).map((x) => ({
        clue: String(x.clue).trim(),
        answer: String(x.answer).trim(),
        hint: String(x.hint || ""),
        category: String(x.category || "成语"),
      }));
      const cachedEmoji = this._loadJsonCache(AI_EMOJI_LS).map((x) => ({
        clue: String(x.clue), answer: String(x.answer), hint: String(x.hint || ""), category: String(x.category || "热门玩梗"), _ai: true,
      }));
      const seen = new Set();
      this.allItems = [];
      base.concat(extra, cachedEmoji).forEach((it) => {
        const key = `${it.answer}||${it.clue}`;
        if (!seen.has(key) && it.answer && it.clue) { seen.add(key); this.allItems.push(it); }
      });
      this.aiItems = cachedEmoji.filter((it) => this.allItems.includes(it));

      const cachedCh = this._loadJsonCache(AI_CH_LS).filter((w) => typeof w === "string");
      const baseCh = (app.getWords().charades || []).map((w) => String(w || "").trim()).filter(Boolean);
      this.chWords = Array.from(new Set(baseCh.concat(EXTRA_CHARADES, cachedCh)));
      this.chAiWords = cachedCh.slice();
      this.chAiSet = new Set(this.chAiWords);

      this._rebuildEmojiDeck(false);
      this._nextEmoji(false);
      this._rebuildChDeck();
      this._nextChWord(false);

      this.render();
      this._bindGlobalInput();
    },

    unmount() {
      this._unmounted = true;
      this._aiReqSeq += 1;
      this._stopChTimer();
      this._clearHoldTimers();
      this._closePeekWindow(true);
      this._spaceDown = false;
      this.stealthMode = true;
      if (this._keyDownFn) window.removeEventListener("keydown", this._keyDownFn, true);
      if (this._keyUpFn) window.removeEventListener("keyup", this._keyUpFn, true);
      if (this._blurFn) window.removeEventListener("blur", this._blurFn);
      if (this._winUpFn) window.removeEventListener("pointerup", this._winUpFn, true);
      this._keyDownFn = this._keyUpFn = this._blurFn = this._winUpFn = null;
      if (this.app && this.app.setDangerEdge) this.app.setDangerEdge(0, false);
      this.container = null;
      this.app = null;
    },

    onEscape() {
      if (this.hostDrawerOpen) {
        this._closeHostDrawer();
        return true;
      }
      if (this.peekWinOpen) {
        this._closePeekWindow();
        return true;
      }
      if (this.chPhase === "done") {
        this._closeSummary();
        return true;
      }
      return false;
    },

    _loadJsonCache(key) {
      try {
        const v = JSON.parse(localStorage.getItem(key) || "[]");
        return Array.isArray(v) ? v : [];
      } catch (_e) { return []; }
    },

    _saveJsonCache(key, value, max) {
      try { localStorage.setItem(key, JSON.stringify(value.slice(-max))); } catch (_e) {}
    },

    _tapSound() { if (window.AudioEngine && window.AudioEngine.playTap) window.AudioEngine.playTap(); },
    _toast(msg, err) { if (this.app && this.app.toast) this.app.toast(msg, !!err); },

    // ================= 题库牌堆 =================
    _pool() {
      return this.allItems.filter((it) => {
        if (this.aiOnly && !it._ai) return false;
        if (this.emojiCategory !== "全部" && bucketOf(it.category) !== this.emojiCategory) return false;
        return true;
      });
    },

    _rebuildEmojiDeck(excludeCurrent) {
      const pool = this._pool();
      const list = excludeCurrent && this.current && pool.length > 1 ? pool.filter((x) => x !== this.current) : pool;
      this.deck = this.app.shuffle(list.slice());
    },

    _nextEmoji(renderNow = true) {
      if (this.emojiQueue.length) this.current = this.emojiQueue.shift();
      else {
        if (!this.deck.length) this._rebuildEmojiDeck(true);
        this.current = this.deck.pop() || this.current || null;
      }
      this.hintLevel = 0;
      this.revealed = false;
      if (renderNow) this._renderEmojiStage();
    },

    _chPool() {
      return this.chWords.filter((w) => {
        if (this.chFilter === "全部") return true;
        if (this.chFilter === "AI 新词") return this.chAiSet.has(w);
        if (this.chFilter === "成语动作" && EXTRA_CHARADES.slice(22, 44).includes(w)) return true;
        return chBucket(w, null) === this.chFilter;
      });
    },

    _rebuildChDeck(excludeCurrent = true) {
      const pool = this._chPool();
      const list = excludeCurrent && this.chWord && pool.length > 1 ? pool.filter((w) => w !== this.chWord) : pool;
      this.chDeck = this.app.shuffle(list.slice());
    },

    _nextChWord(renderNow = true) {
      if (this.chQueue.length) this.chWord = this.chQueue.shift();
      else {
        if (!this.chDeck.length) this._rebuildChDeck(true);
        this.chWord = this.chDeck.pop() || this.chWord || "举手示意";
      }
      if (renderNow) this._renderChWord();
    },

    // ================= 总渲染 =================
    render() {
      if (!this.container) return;
      const esc = (s) => this.app.escapeHtml(String(s));
      const stealthLabel = this.stealthMode ? "🔒 防窥已开" : "🔓 防窥已关";
      this.container.innerHTML = `
        <div class="eg-shell" id="eg-shell">
          <div class="eg-topbar">
            <div class="eg-brand" id="eg-brand-title" title="连点标题 3 下，有主持人的小秘密">
              <span class="eg-brand-main">🎭 猜梗大挑战</span>
              <span class="eg-brand-sub">脑洞猜图 · 你比我猜</span>
            </div>
            <div class="eg-tabs" role="tablist">
              <button class="eg-tab-btn ${this.tab === "emoji" ? "is-active" : ""}" id="eg-tab-emoji" type="button">🧧 猜梗大挑战</button>
              <button class="eg-tab-btn ${this.tab === "charades" ? "is-active" : ""}" id="eg-tab-ch" type="button">🎭 你比我猜</button>
            </div>
            <div class="eg-top-actions">
              <button class="eg-top-pill ${this.stealthMode ? "is-on" : ""}" id="eg-stealth-top" type="button" title="开启后大屏你比我猜默认遮词，按住才亮词">${stealthLabel}</button>
              <button class="eg-top-pill eg-hidden-pill" id="eg-hidden-btn" type="button" title="快捷键 H / 连点标题 3 下">🤫 隐藏功能</button>
              <button class="eg-top-pill" id="eg-lottery-top" type="button">🎁 去抽奖</button>
            </div>
          </div>
          <div class="eg-body" id="eg-body"></div>
          ${this._hostDrawerHtml()}
        </div>
      `;
      void esc;
      this._bindTop();
      const body = this.container.querySelector("#eg-body");
      if (this.tab === "emoji") this._buildEmojiTab(body);
      else this._buildCharadesTab(body);
      this._bindHostDrawer();
      this._syncStealthButtons();
    },

    _bindTop() {
      const q = (s) => this.container.querySelector(s);
      q("#eg-tab-emoji").addEventListener("click", () => this._switchTab("emoji"));
      q("#eg-tab-ch").addEventListener("click", () => this._switchTab("charades"));
      q("#eg-lottery-top").addEventListener("click", () => { this._tapSound(); this.app.navigate("lottery"); });
      q("#eg-stealth-top").addEventListener("click", () => {
        this.stealthMode = !this.stealthMode;
        this.chPeekHeld = false;
        this._tapSound();
        this._syncStealthButtons();
        if (this.tab === "charades") this._renderChWord();
        this._toast(this.stealthMode ? "防窥模式已开：大屏默认遮词，按住按钮/长按空格看词" : "防窥模式已关：大屏直接亮出词条");
      });
      q("#eg-hidden-btn").addEventListener("click", () => {
        this._tapSound();
        if (this.hostDrawerOpen) this._closeHostDrawer(); else this._openHostDrawer();
      });
      q("#eg-brand-title").addEventListener("click", () => {
        const now = Date.now();
        this.titleClicks = this.titleClicks.filter((t) => now - t < 1100).concat(now);
        if (this.titleClicks.length >= 3) {
          this.titleClicks = [];
          this._openHostDrawer();
        }
      });
    },

    _switchTab(next) {
      if (this.tab === next) return;
      this._clearHoldTimers();
      this.chPeekHeld = false;
      this._closePeekWindow(true);
      if (next !== "charades" && this.chPhase === "running") this._pauseCharades(true);
      this.tab = next;
      this.render();
    },

    _syncStealthButtons() {
      if (!this.container) return;
      const b = this.container.querySelector("#eg-stealth-top");
      if (b) {
        b.textContent = this.stealthMode ? "🔒 防窥已开" : "🔓 防窥已关";
        b.classList.toggle("is-on", this.stealthMode);
      }
      const c = this.container.querySelector("#ch-stealth-toggle");
      if (c) {
        c.textContent = this.stealthMode ? "🛡 防窥遮词：已开启" : "🛡 防窥遮词：已关闭";
        c.classList.toggle("is-active", this.stealthMode);
      }
    },

    // ================= 猜梗大挑战页 =================
    _buildEmojiTab(body) {
      const esc = (s) => this.app.escapeHtml(String(s));
      const topics = ["新年热梗", "校园名场面", "班级日常", "影视动画", "成语谐音", "八上学科趣味梗"];
      const llmOn = !!(window.LLMHelper && window.LLMHelper.isEnabled(this.app.getSettings()));
      body.innerHTML = `
        <div class="eg-emoji-layout">
          <section class="eg-paper-stage">
            <div class="eg-meta-row">
              <div class="eg-badges">
                <span class="eg-cat-badge" id="eg-cat-badge"></span>
                <span class="eg-ai-badge" id="eg-ai-badge" style="display:none">✨ AI 新题</span>
              </div>
              <span class="eg-progress-txt tabular" id="eg-progress-txt"></span>
            </div>
            <div class="eg-clue-card"><div class="eg-clue-big" id="eg-clue-big"></div></div>
            <div class="eg-hint-area" id="eg-hint-area"></div>
            <div class="eg-reveal-box" id="eg-reveal-box">
              <div class="eg-reveal-label" id="eg-reveal-label">答案还藏着</div>
              <div class="eg-reveal-text" id="eg-reveal-text"></div>
            </div>
            <div class="eg-main-btns">
              <button class="eg-btn eg-btn-soft" id="eg-btn-hint" type="button">💡 看提示</button>
              <button class="eg-btn eg-btn-gold" id="eg-btn-reveal" type="button">🎉 揭晓答案</button>
              <button class="eg-btn eg-btn-crimson" id="eg-btn-next" type="button">下一题 →</button>
            </div>
          </section>

          <aside class="eg-side-panel">
            <div class="eg-side-card">
              <div class="eg-side-head">
                <b>✨ AI 现场出题</b>
                <span class="eg-llm-state ${llmOn ? "ok" : ""}">${llmOn ? "● AI 已就绪" : "○ AI 未开启"}</span>
              </div>
              <div class="eg-chip-grid" id="eg-topic-chips">
                ${topics.map((t) => `<button type="button" class="eg-chip ${this.aiTopic === t ? "is-sel" : ""}" data-topic="${esc(t)}">${esc(t)}</button>`).join("")}
              </div>
              <input class="eg-input" id="eg-ai-topic" type="text" maxlength="30" value="${esc(this.aiTopic)}" placeholder="输入想要的主题…" />
              <div class="eg-opt-row">
                <span class="eg-opt-lbl">数量</span>
                <div class="eg-seg" id="eg-count-seg">
                  ${[10, 20, 30].map((n) => `<button type="button" data-cnt="${n}" class="${this.aiCount === n ? "is-sel" : ""}">${n}</button>`).join("")}
                </div>
                <span class="eg-opt-lbl">难度</span>
                <div class="eg-seg" id="eg-diff-seg">
                  ${["简单好猜", "脑洞进阶"].map((d) => `<button type="button" data-diff="${d}" class="${this.aiDiff === d ? "is-sel" : ""}">${d === "简单好猜" ? "简单" : "进阶"}</button>`).join("")}
                </div>
              </div>
              <button class="eg-btn eg-btn-ai" id="eg-ai-btn" type="button">✨ AI 现场出题</button>
              <div class="eg-ai-status ${this.aiStatusKind}" id="eg-ai-status">${esc(this.aiStatus || "内置已扩充至 140+ 题；AI 题会自动缓存复用")}</div>
            </div>

            <div class="eg-side-card">
              <div class="eg-side-head"><b>🎚 本轮怎么玩</b></div>
              <label class="eg-filter-label">分类筛选
                <select class="eg-select" id="eg-cat-select">
                  ${["全部"].concat(EMOJI_CATEGORIES).map((c) => `<option value="${esc(c)}" ${this.emojiCategory === c ? "selected" : ""}>${c === "全部" ? "全部（混合大杂烩）" : esc(c)}</option>`).join("")}
                </select>
              </label>
              <div class="eg-filter-btns">
                <button class="eg-btn-mini ${this.aiOnly ? "is-on" : ""}" id="eg-ai-only-btn" type="button">只玩 AI 新题 <span id="eg-ai-cnt">(${this.aiItems.length})</span></button>
                <button class="eg-btn-mini" id="eg-reshuffle-btn" type="button">🔀 重洗内置题库</button>
              </div>
              <p class="eg-side-tip" id="eg-pool-tip"></p>
            </div>
          </aside>
        </div>
      `;

      const q = (s) => body.querySelector(s);
      q("#eg-btn-hint").addEventListener("click", () => {
        if (!this.current || this.hintLevel >= 2) return;
        this.hintLevel += 1;
        this._tapSound();
        this._renderEmojiStage();
      });
      q("#eg-btn-reveal").addEventListener("click", () => {
        if (!this.current) return;
        this.revealed = !this.revealed;
        if (this.revealed) {
          if (window.AudioEngine) {
            if (window.AudioEngine.playCorrect) window.AudioEngine.playCorrect();
            if (window.AudioEngine.playCoinBurst) setTimeout(() => { if (!this._unmounted && this.revealed && window.AudioEngine) window.AudioEngine.playCoinBurst(); }, 160);
          }
          if (window.FX) {
            const colors = ["#fae09b", "#d9a63c", "#e8483f", "#fff8eb", "#9fe07a"];
            if (window.FX.confetti) window.FX.confetti(colors, 46);
            if (window.FX.burst) window.FX.burst(window.innerWidth * 0.36, window.innerHeight * 0.48, colors, 32);
          }
        } else this._tapSound();
        this._renderEmojiStage();
      });
      q("#eg-btn-next").addEventListener("click", () => { this._tapSound(); this._nextEmoji(true); });
      q("#eg-ai-topic").addEventListener("input", (e) => {
        this.aiTopic = e.target.value;
        body.querySelectorAll("#eg-topic-chips .eg-chip").forEach((c) => c.classList.toggle("is-sel", c.dataset.topic === this.aiTopic.trim()));
      });
      q("#eg-topic-chips").querySelectorAll("[data-topic]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.aiTopic = btn.dataset.topic || "新年热梗";
          q("#eg-ai-topic").value = this.aiTopic;
          body.querySelectorAll("#eg-topic-chips .eg-chip").forEach((c) => c.classList.toggle("is-sel", c === btn));
          this._tapSound();
        });
      });
      q("#eg-count-seg").querySelectorAll("[data-cnt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.aiCount = Number(btn.dataset.cnt) || 10;
          q("#eg-count-seg").querySelectorAll("button").forEach((b) => b.classList.toggle("is-sel", b === btn));
          this._tapSound();
        });
      });
      q("#eg-diff-seg").querySelectorAll("[data-diff]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.aiDiff = btn.dataset.diff || "简单好猜";
          q("#eg-diff-seg").querySelectorAll("button").forEach((b) => b.classList.toggle("is-sel", b === btn));
          this._tapSound();
        });
      });
      q("#eg-ai-btn").addEventListener("click", () => this.generateEmojiAi());
      q("#eg-cat-select").addEventListener("change", (e) => {
        this.emojiCategory = e.target.value || "全部";
        this.aiOnlyBanner = "";
        this._rebuildEmojiDeck(true);
        this._nextEmoji(true);
        this._tapSound();
      });
      q("#eg-ai-only-btn").addEventListener("click", () => {
        if (!this.aiItems.length) {
          this.aiStatus = "目前还没有 AI 新题（缓存也为空），先生成一批或先玩内置扩充题。";
          this.aiStatusKind = "warn";
          this._renderAiStatusBox();
          this._toast("还没有 AI 新题，先点上方「AI 现场出题」生成一批吧", true);
          return;
        }
        this.aiOnly = !this.aiOnly;
        this.aiOnlyBanner = "";
        this._rebuildEmojiDeck(true);
        this._nextEmoji(true);
        this._tapSound();
      });
      q("#eg-reshuffle-btn").addEventListener("click", () => {
        this.aiOnly = false;
        this.emojiCategory = "全部";
        q("#eg-cat-select").value = "全部";
        this.emojiQueue = [];
        this.aiOnlyBanner = "已重洗内置扩充题库（含 AI 缓存题），重新抽题";
        this._rebuildEmojiDeck(true);
        this._nextEmoji(true);
        this._tapSound();
        this._toast("已重洗题库，内置扩充 140+ 题不重样轮抽");
      });

      this._renderEmojiStage();
    },

    _renderEmojiStage() {
      if (!this.container || this.tab !== "emoji") return;
      const qEl = (s) => this.container.querySelector(s);
      const esc = (s) => this.app.escapeHtml(String(s));
      const item = this.current;
      const answer = item ? String(item.answer || "") : "";
      const remaining = this.emojiQueue.length + this.deck.length + (item ? 1 : 0);
      const catEl = qEl("#eg-cat-badge");
      if (catEl) catEl.textContent = item ? `${item.category || bucketOf(item.category)}${item._ai ? " · AI" : ""}` : "脑洞猜猜";
      const aiBadge = qEl("#eg-ai-badge");
      if (aiBadge) aiBadge.style.display = item && item._ai ? "inline-flex" : "none";
      const prog = qEl("#eg-progress-txt");
      if (prog) {
        const filterLabel = this.aiOnly ? "只玩 AI 新题" : this.emojiCategory;
        prog.textContent = item ? `${filterLabel} · 本轮剩 ${remaining} 题 / 池 ${this._pool().length} 题` : "题库为空";
      }
      const clue = qEl("#eg-clue-big");
      if (clue) clue.textContent = item ? item.clue : "题库空空，点下方「重洗内置题库」";

      const hintArea = qEl("#eg-hint-area");
      if (hintArea) {
        let html = "";
        if (item && this.hintLevel >= 1) html += `<div class="eg-hint-pill">一级提示：答案共 <b>${Array.from(answer).length}</b> 个字，首字是「${esc(answer.slice(0, 1) || "？")}」</div>`;
        if (item && this.hintLevel >= 2) html += `<div class="eg-hint-pill gold">二级提示：${esc(item.hint || "发挥全场脑洞，答案就在眼前！")}</div>`;
        hintArea.innerHTML = html || '<div class="eg-hint-empty">先别急着看提示～观察表情谐音、数量和动作，脑洞一下！</div>';
      }
      const rbox = qEl("#eg-reveal-box");
      if (rbox) rbox.classList.toggle("is-revealed", this.revealed);
      const rl = qEl("#eg-reveal-label");
      if (rl) rl.textContent = this.revealed ? "🎉 答案揭晓" : "答案还藏着";
      const rt = qEl("#eg-reveal-text");
      if (rt) {
        rt.textContent = this.revealed ? answer : "？ ？ ？";
        if (this.revealed) { rt.classList.remove("eg-ans-pop"); void rt.offsetWidth; rt.classList.add("eg-ans-pop"); }
      }
      const hb = qEl("#eg-btn-hint");
      if (hb) {
        hb.disabled = !item || this.hintLevel >= 2;
        hb.textContent = this.hintLevel >= 2 ? "✓ 提示已全开" : `💡 看提示 (${this.hintLevel + 1}/2)`;
      }
      const rb = qEl("#eg-btn-reveal");
      if (rb) { rb.disabled = !item; rb.textContent = this.revealed ? "收起答案" : "🎉 揭晓答案"; }
      const onlyBtn = qEl("#eg-ai-only-btn");
      if (onlyBtn) onlyBtn.classList.toggle("is-on", this.aiOnly);
      this._renderAiStatusBox();
    },

    _renderAiStatusBox() {
      if (!this.container) return;
      const box = this.container.querySelector("#eg-ai-status");
      if (box) {
        const defaultMsg = `内置共 ${this.allItems.length - this.aiItems.length} 题，AI 新题 ${this.aiItems.length} 题（自动缓存）`;
        box.textContent = this.aiStatus || defaultMsg + (this.aiOnlyBanner ? ` · ${this.aiOnlyBanner}` : "");
        box.className = `eg-ai-status ${this.aiStatusKind || ""}`;
      }
      const cnt = this.container.querySelector("#eg-ai-cnt");
      if (cnt) cnt.textContent = `(${this.aiItems.length})`;
      const onlyBtn = this.container.querySelector("#eg-ai-only-btn");
      if (onlyBtn) onlyBtn.classList.toggle("is-on", this.aiOnly);
      const poolTip = this.container.querySelector("#eg-pool-tip");
      if (poolTip) {
        const poolN = this._pool().length;
        poolTip.textContent = `当前筛选池共 ${poolN} 题，抽完一轮自动重洗，不会连着重复。${this.emojiQueue.length ? `主持人已插队 ${this.emojiQueue.length} 题。` : ""}`;
      }
      const btn = this.container.querySelector("#eg-ai-btn");
      if (btn) { btn.disabled = this.aiLoading; btn.textContent = this.aiLoading ? "⏳ AI 正在脑洞大开…" : "✨ AI 现场出题"; }
    },

    async generateEmojiAi() {
      if (this.aiLoading) return;
      const topic = String(this.aiTopic || "").trim() || "新年热梗";
      const count = [10, 20, 30].includes(this.aiCount) ? this.aiCount : 10;
      const H = window.LLMHelper;
      if (!H || !H.isEnabled(this.app.getSettings())) {
        this.aiStatus = "AI 尚未启用：请老师在配置端开启 LLM 并保存配置后再来点。当前内置扩充 140+ 题照样够玩全场！";
        this.aiStatusKind = "warn";
        this._renderAiStatusBox();
        this._toast("AI 未开启（配置端 LLM 未启用），已为你保留 140+ 内置扩充题", true);
        return;
      }
      const seq = ++this._aiReqSeq;
      this.aiLoading = true;
      this.aiStatus = `正在请 AI 围绕「${topic}」出 ${count} 道新梗题，稍等十几秒…`;
      this.aiStatusKind = "";
      this._renderAiStatusBox();

      const avoid = this.allItems.map((it) => it.answer).filter((v, i, arr) => arr.indexOf(v) === i);
      const avoidSample = this.app.shuffle(avoid.slice()).slice(0, 80).join("、");
      const diffTip = this.aiDiff === "脑洞进阶" ? "谐音双关可以稍微绕一道弯，但线索必须合理、有迹可循，不能冷到全场沉默" : "以秒懂谐音和直观画面为主，保证初中生 10 秒内能反应过来";
      const system = "你是初中班级元旦晚会的金牌出题官，擅长用 Emoji 编谐音梗、成语、影视动画名、校园梗和学科梗。严格输出 JSON，内容积极健康、不低俗、不擦边、不涉政，不出现同学姓名或人身攻击。";
      const prompt = `请围绕主题「${topic}」，出 ${count} 道全新的 Emoji 猜梗题。难度：${this.aiDiff}（${diffTip}）。
只返回一个合法 JSON 对象（不要 Markdown 代码块、不要任何解释），格式严格为：
{"items":[{"clue":"🐔✈️🐶🦘","answer":"鸡飞狗跳","hint":"四种会飞会跳的小动物","category":"成语脑洞"}]}
硬性要求：
1. clue 由 2~6 个 Emoji 表情或数字符号组成，绝对不能出现汉字、拼音或英文单词，更不能直接写出 answer 的文字；
2. answer 为 2~10 个字的常见中文成语、祝福语、影视/动画作品名、美食名、校园词或健康网络热梗（不带书名号），答案必须明确不歧义；
3. hint 是 10~28 字的辅助提示，不能原样照抄完整 answer；
4. category 必须从「新年祝福、成语脑洞、校园日常、影视动漫、美食生活、热门玩梗、地理学科」中选择一个；
5. 本次 ${count} 道题答案互不重复，并避开以下已存在的答案：${avoidSample}。`;

      try {
        const res = await H.chat((cmd, args) => this.app.invoke(cmd, args), { system, prompt, json: true });
        const parsed = H.parseJsonLoose(res && res.content);
        const rawItems = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : []);
        const existPair = new Set(this.allItems.map((it) => `${it.answer}||${it.clue}`));
        const batchAns = new Set();
        const valid = [];
        rawItems.forEach((it) => {
          if (!it || typeof it !== "object") return;
          const clue = String(it.clue || "").trim();
          const answer = String(it.answer || "").trim().replace(/[《》「」"“”]/g, "");
          let hint = String(it.hint || "").trim();
          if (!clue || !answer || clue.length > 40 || answer.length > 20) return;
          if (!hasEmoji(clue) || clue.includes(answer)) return;
          const key = `${answer}||${clue}`;
          if (existPair.has(key) || batchAns.has(answer)) return;
          if (!hint || hint === answer) hint = `答案共 ${Array.from(answer).length} 个字，仔细想谐音与画面组合`;
          const catRaw = String(it.category || "");
          const category = EMOJI_CATEGORIES.includes(catRaw) ? catRaw : bucketOf(catRaw === "校园" ? "校园日常" : catRaw);
          existPair.add(key);
          batchAns.add(answer);
          valid.push({ clue, answer, hint, category, _ai: true });
        });
        if (this._unmounted || seq !== this._aiReqSeq) return;
        if (!valid.length) {
          throw new Error("AI 返回的线索或答案格式不达标（可能重复或混了汉字），请换个主题再试一次");
        }
        this.allItems = this.allItems.concat(valid);
        this.aiItems = this.aiItems.concat(valid);
        this._saveJsonCache(AI_EMOJI_LS, this.aiItems.map(({ clue, answer, hint, category }) => ({ clue, answer, hint, category })), 300);
        // 新题放到牌堆尾端（pop 优先抽到），保证本轮立即能玩到
        this.deck.push(...this.app.shuffle(valid.slice()));
        this.aiOnly = false;
        const dropped = Math.max(0, rawItems.length - valid.length);
        this.aiStatus = `AI 新题 +${valid.length}（已并入本轮，接下来优先出现！）${dropped ? ` · 已自动过滤重复/无效 ${dropped} 条` : ""}`;
        this.aiStatusKind = "ok";
        this.aiOnlyBanner = "";
        this._nextEmoji(true);
        this._toast(`✨ AI 新题 +${valid.length}，已加入本轮优先题堆`);
        if (window.AudioEngine && window.AudioEngine.playCorrect) window.AudioEngine.playCorrect();
      } catch (err) {
        if (this._unmounted || seq !== this._aiReqSeq) return;
        this.aiStatus = `AI 出题未成功：${(err && err.message) || String(err)}。没有塞假题！可先点「重洗内置题库」玩 140+ 内置题，或检查配置后重试。`;
        this.aiStatusKind = "err";
        this._renderAiStatusBox();
        this._toast("AI 出题失败，请查看面板原因（内置题库仍可正常玩）", true);
      } finally {
        if (seq === this._aiReqSeq) { this.aiLoading = false; this._renderAiStatusBox(); }
      }
    },

    // ================= 你比我猜页 =================
    _buildCharadesTab(body) {
      const esc = (s) => this.app.escapeHtml(String(s));
      const chTopics = ["爆笑动物", "校园百态", "西游记人物", "运动项目", "影视剧名", "八上知识名词"];
      const llmOn = !!(window.LLMHelper && window.LLMHelper.isEnabled(this.app.getSettings()));
      body.innerHTML = `
        <div class="eg-ch-wrap">
          <div class="eg-ch-top-strip">
            <div class="eg-ch-pill-group" id="ch-team-btns">
              <span class="eg-strip-lbl">队伍</span>
              ${[[1, "不分队"], [2, "2 队轮"], [4, "4 队轮"]].map(([n, label]) => `<button type="button" class="eg-strip-btn ${this.teamCount === n ? "is-sel" : ""}" data-team-cnt="${n}">${label}</button>`).join("")}
            </div>
            <div class="eg-ch-pill-group" id="ch-dur-btns">
              <span class="eg-strip-lbl">时长</span>
              ${[60, 90, 120].map((d) => `<button type="button" class="eg-strip-btn ${this.chDuration === d ? "is-sel" : ""}" data-dur="${d}">${d}s</button>`).join("")}
            </div>
            <select class="eg-select eg-ch-cat-sel" id="ch-cat-select" title="比划词分类筛选">
              ${CH_CATEGORIES.map((c) => `<option value="${esc(c)}" ${this.chFilter === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
            </select>
            <button class="eg-strip-btn stealth-btn ${this.stealthMode ? "is-sel" : ""}" id="ch-stealth-toggle" type="button">${this.stealthMode ? "🛡 防窥遮词：已开启" : "🛡 防窥遮词：已关闭"}</button>
          </div>

          <div class="eg-ch-stage-grid">
            <div class="eg-ch-main-card">
              <div class="eg-ch-info-row">
                <div class="eg-ch-turn-tag" id="ch-turn-tag"></div>
                <div class="eg-ch-timer-box tabular" id="ch-timer-box">${this.chLeftMs ? Math.ceil(this.chLeftMs / 1000) : this.chDuration}s</div>
              </div>
              <div class="eg-ch-word-card ${this.stealthMode ? "is-stealth" : ""}" id="ch-word-card">
                <div class="eg-ch-word-big" id="ch-word-display"></div>
                <div class="eg-ch-word-sub" id="ch-word-sub"></div>
              </div>
              <div class="eg-ch-hold-row">
                <button class="eg-hold-btn" id="ch-hold-btn" type="button">👀 按住看词（松手即遮）</button>
                <button class="eg-btn-mini" id="ch-peek-win-btn" type="button" title="在右下角弹 5 秒小窗，只有主持人偷看">🕵 仅主持人窥视窗</button>
              </div>
              <div class="eg-ch-action-row">
                <button class="eg-ch-big-btn correct" id="ch-btn-correct" type="button">猜对了 ✓<small>空格轻点</small></button>
                <button class="eg-ch-big-btn skip" id="ch-btn-skip" type="button">跳过 →<small>→ 或 S 键</small></button>
              </div>
              <div class="eg-ch-sub-btns">
                <button class="eg-btn eg-btn-gold" id="ch-btn-start" type="button">▶ 开始挑战</button>
                <button class="eg-btn eg-btn-soft" id="ch-btn-pause" type="button">⏸ 暂停</button>
                <button class="eg-btn-mini" id="ch-btn-swap" type="button">换一题（不计跳过）</button>
                <button class="eg-btn-mini" id="ch-btn-reshuffle" type="button">🔀 洗牌</button>
              </div>
              <div class="eg-ch-key-hint">空格轻点=猜对 ｜ 按住空格 0.4 秒=偷看词（松手即遮） ｜ P=暂停/继续 ｜ 按 H 开主持人暗箱</div>
            </div>

            <aside class="eg-ch-side">
              <div class="eg-side-card">
                <div class="eg-side-head"><b>✨ AI 出比划词</b><span class="eg-llm-state ${llmOn ? "ok" : ""}">${llmOn ? "已就绪" : "未开启"}</span></div>
                <div class="eg-chip-grid two-col" id="ch-topic-chips">
                  ${chTopics.map((t) => `<button type="button" class="eg-chip ${this.chAiTopic === t ? "is-sel" : ""}" data-ch-topic="${esc(t)}">${esc(t)}</button>`).join("")}
                </div>
                <input class="eg-input" id="ch-ai-topic" type="text" maxlength="24" value="${esc(this.chAiTopic)}" placeholder="比划词主题…" />
                <div class="eg-ai-inline-row">
                  <div class="eg-seg" id="ch-ai-cnt-seg">
                    ${[20, 30].map((n) => `<button type="button" data-ch-cnt="${n}" class="${this.chAiCount === n ? "is-sel" : ""}">${n} 个</button>`).join("")}
                  </div>
                  <button class="eg-btn-mini ai-mini" id="ch-ai-btn" type="button">✨ AI 出词</button>
                </div>
                <div class="eg-ai-status ${this.chAiStatusKind}" id="ch-ai-status">${esc(this.chAiStatus || `内置共 ${this.chWords.length} 个比划词，也可加 AI 新词`)}</div>
              </div>
              <div class="eg-side-card eg-ch-team-card">
                <div class="eg-side-head"><b>🏆 各队本轮战绩</b><span class="eg-score-now" id="ch-score-now"></span></div>
                <div class="eg-team-scores" id="ch-team-scores"></div>
                <p class="eg-side-tip">比划的人不能说出词里的字，可以让主持人拿「窥视窗」或看词牌提示；时间到自动统计本轮答对词。</p>
              </div>
            </aside>
          </div>

          <div class="eg-summary-modal" id="ch-summary" style="display:none">
            <div class="eg-summary-card">
              <div class="eg-summary-title" id="ch-sum-title">⏱ 时间到！</div>
              <div class="eg-summary-score" id="ch-sum-score"></div>
              <div class="eg-summary-cols">
                <div class="eg-sum-col ok"><b>答对词条</b><div id="ch-sum-pass"></div></div>
                <div class="eg-sum-col skip"><b>跳过词条</b><div id="ch-sum-skip"></div></div>
              </div>
              <div class="eg-summary-btns">
                <button class="eg-btn eg-btn-gold" id="ch-sum-next-team" type="button">下一队 ▶</button>
                <button class="eg-btn eg-btn-crimson" id="ch-sum-again" type="button">再来一轮</button>
                <button class="eg-btn eg-btn-soft" id="ch-sum-close" type="button">收起结算</button>
              </div>
            </div>
          </div>

          <div class="eg-peek-window" id="ch-peek-card" style="display:none">
            <div class="eg-peek-head"><span>🕵 仅主持人窥视窗</span><button type="button" id="ch-peek-close">✕</button></div>
            <div class="eg-peek-word" id="ch-peek-word"></div>
            <div class="eg-peek-cd" id="ch-peek-cd">5 秒后自动关闭</div>
          </div>
        </div>
      `;

      const q = (s) => body.querySelector(s);
      q("#ch-team-btns").querySelectorAll("[data-team-cnt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.teamCount = Number(btn.dataset.teamCnt) || 1;
          this.chTeamIdx = 0;
          this.chTeamScores = [0, 0, 0, 0];
          this._stopChTimer();
          this.chPhase = "ready";
          q("#ch-summary").style.display = "none";
          body.querySelectorAll("[data-team-cnt]").forEach((b) => b.classList.toggle("is-sel", b === btn));
          this._chTimeReset();
          this._renderChMeta();
        });
      });
      q("#ch-dur-btns").querySelectorAll("[data-dur]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.chDuration = Number(btn.dataset.dur) || 90;
          if (this.chPhase !== "running") {
            this.chPhase = this.chPhase === "paused" ? "ready" : this.chPhase;
            this._chTimeReset();
          }
          body.querySelectorAll("[data-dur]").forEach((b) => b.classList.toggle("is-sel", b === btn));
          this._tapSound();
          this._renderChMeta();
        });
      });
      q("#ch-cat-select").addEventListener("change", (e) => {
        this.chFilter = e.target.value || "全部";
        this.chQueue = [];
        this._rebuildChDeck(false);
        this._nextChWord(true);
        this._tapSound();
      });
      q("#ch-stealth-toggle").addEventListener("click", () => {
        this.stealthMode = !this.stealthMode;
        this.chPeekHeld = false;
        this._syncStealthButtons();
        this._renderChWord();
      });
      q("#ch-btn-correct").addEventListener("click", () => this.markCorrect());
      q("#ch-btn-skip").addEventListener("click", () => this.skipWord(true));
      q("#ch-btn-swap").addEventListener("click", () => {
        if (this.chPhase === "running" || this.chPhase === "paused" || this.chPhase === "ready") {
          this._nextChWord(true);
          this._tapSound();
        }
      });
      q("#ch-btn-start").addEventListener("click", () => this.startCharadesRound());
      q("#ch-btn-pause").addEventListener("click", () => this.toggleCharadesPause());
      q("#ch-btn-reshuffle").addEventListener("click", () => {
        this._rebuildChDeck(true);
        this._nextChWord(true);
        this._tapSound();
        this._toast("比划词已重新洗牌");
      });

      // 按住看词：专用按钮按下即亮；舞台卡片长按 0.4 秒亮
      const holdBtn = q("#ch-hold-btn");
      holdBtn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        if (!this.chWord || this.chPhase === "done") return;
        this.chPeekHeld = true;
        this._renderChWord();
      });
      const releaseHold = () => { if (this.chPeekHeld) { this.chPeekHeld = false; this._renderChWord(); } };
      holdBtn.addEventListener("pointerup", releaseHold);
      holdBtn.addEventListener("pointercancel", releaseHold);
      holdBtn.addEventListener("pointerleave", releaseHold);

      const card = q("#ch-word-card");
      card.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        this._clearHoldTimers();
        if (!this.stealthMode) return;
        this._holdTimer = setTimeout(() => {
          this._holdTimer = null;
          this.chPeekHeld = true;
          this._renderChWord();
        }, 400);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => card.addEventListener(ev, () => {
        this._clearHoldTimers();
        if (this.chPeekHeld) { this.chPeekHeld = false; this._renderChWord(); }
      }));

      q("#ch-peek-win-btn").addEventListener("click", () => this._openPeekWindow());
      q("#ch-peek-close").addEventListener("click", () => this._closePeekWindow());
      q("#ch-sum-next-team").addEventListener("click", () => {
        this.chTeamIdx = (this.chTeamIdx + 1) % this.teamCount;
        q("#ch-summary").style.display = "none";
        this.startCharadesRound();
      });
      q("#ch-sum-again").addEventListener("click", () => {
        q("#ch-summary").style.display = "none";
        this.startCharadesRound();
      });
      q("#ch-sum-close").addEventListener("click", () => this._closeSummary());

      // AI 出词绑定
      q("#ch-ai-topic").addEventListener("input", (e) => {
        this.chAiTopic = e.target.value;
        body.querySelectorAll("[data-ch-topic]").forEach((c) => c.classList.toggle("is-sel", c.dataset.chTopic === this.chAiTopic.trim()));
      });
      q("#ch-topic-chips").querySelectorAll("[data-ch-topic]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.chAiTopic = btn.dataset.chTopic || "爆笑动物";
          q("#ch-ai-topic").value = this.chAiTopic;
          body.querySelectorAll("[data-ch-topic]").forEach((c) => c.classList.toggle("is-sel", c === btn));
          this._tapSound();
        });
      });
      q("#ch-ai-cnt-seg").querySelectorAll("[data-ch-cnt]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.chAiCount = Number(btn.dataset.chCnt) || 20;
          q("#ch-ai-cnt-seg").querySelectorAll("button").forEach((b) => b.classList.toggle("is-sel", b === btn));
        });
      });
      q("#ch-ai-btn").addEventListener("click", () => this.generateCharadesAi());

      this._renderChWord();
      this._renderChMeta();
    },

    _chTimeReset() {
      this.chLeftMs = this.chDuration * 1000;
      const t = this.container && this.container.querySelector("#ch-timer-box");
      if (t) { t.textContent = `${this.chDuration}s`; t.classList.remove("urgent"); }
      if (this.app.setDangerEdge) this.app.setDangerEdge(0, false);
    },

    startCharadesRound() {
      this._stopChTimer();
      this.chLeftMs = this.chDuration * 1000;
      this.chCorrect = 0;
      this.chPassed = [];
      this.chSkipped = [];
      this.chPeekHeld = false;
      this.chPhase = "running";
      this.chEndAt = Date.now() + this.chLeftMs;
      if (this.chQueue.length) this._nextChWord(false);
      else if (!this.chWord || !this._chPool().includes(this.chWord)) this._nextChWord(false);
      const sum = this.container && this.container.querySelector("#ch-summary");
      if (sum) sum.style.display = "none";
      if (window.AudioEngine && window.AudioEngine.playCountdown) window.AudioEngine.playCountdown(true);
      this._lastTickSec = this.chDuration;
      this._chTimer = setInterval(() => this._tickCharades(), 150);
      this._renderChWord();
      this._renderChMeta();
      this._tickCharades();
    },

    _tickCharades() {
      if (this.chPhase !== "running" || !this.container || this._unmounted) return;
      this.chLeftMs = Math.max(0, this.chEndAt - Date.now());
      const sec = Math.ceil(this.chLeftMs / 1000);
      const t = this.container.querySelector("#ch-timer-box");
      if (t) {
        t.textContent = `${sec}s`;
        t.classList.toggle("urgent", sec <= 10 && sec > 0);
      }
      if (sec !== this._lastTickSec) {
        this._lastTickSec = sec;
        if (sec <= 10 && sec > 0) {
          if (window.AudioEngine && window.AudioEngine.playTick) window.AudioEngine.playTick(1 - sec / 10);
          if (this.app.setDangerEdge) this.app.setDangerEdge(0.45 + (10 - sec) * 0.04, sec <= 5 ? "fast" : true);
        }
      }
      if (this.chLeftMs <= 0) this._finishCharadesRound();
    },

    _pauseCharades(silent) {
      if (this.chPhase !== "running") return;
      this.chLeftMs = Math.max(0, this.chEndAt - Date.now());
      this.chPhase = "paused";
      this._stopChTimer();
      if (!silent) this._tapSound();
      this._renderChMeta();
    },

    _resumeCharades() {
      if (this.chPhase !== "paused") return;
      this.chEndAt = Date.now() + this.chLeftMs;
      this.chPhase = "running";
      this._stopChTimer();
      this._chTimer = setInterval(() => this._tickCharades(), 150);
      this._tapSound();
      this._renderChMeta();
    },

    toggleCharadesPause() {
      if (this.chPhase === "running") this._pauseCharades(false);
      else if (this.chPhase === "paused") this._resumeCharades();
    },

    _stopChTimer() {
      if (this._chTimer) { clearInterval(this._chTimer); this._chTimer = null; }
      if (this.app && this.app.setDangerEdge) this.app.setDangerEdge(0, false);
    },

    markCorrect() {
      if (this.chPhase !== "running") return;
      this.chCorrect += 1;
      this.chPassed.push(this.chWord);
      if (this.teamCount > 1) this.chTeamScores[this.chTeamIdx] = (this.chTeamScores[this.chTeamIdx] || 0) + 1;
      if (window.AudioEngine && window.AudioEngine.playCorrect) window.AudioEngine.playCorrect();
      if (window.FX && window.FX.confetti) window.FX.confetti(["#fae09b", "#6be38b", "#ffd166"], 22);
      this._nextChWord(false);
      this._renderChWord();
      this._renderChMeta();
    },

    skipWord(countIt) {
      if (this.chPhase !== "running") return;
      if (countIt) this.chSkipped.push(this.chWord);
      if (window.AudioEngine && window.AudioEngine.playWrong) window.AudioEngine.playWrong();
      this._nextChWord(false);
      this._renderChWord();
      this._renderChMeta();
    },

    _finishCharadesRound() {
      this._stopChTimer();
      this.chPhase = "done";
      this.chPeekHeld = false;
      if (window.AudioEngine && window.AudioEngine.playVictory) window.AudioEngine.playVictory();
      if (window.FX && window.FX.confetti) window.FX.confetti(["#fae09b", "#d9a63c", "#e8483f", "#6be38b"], 48);
      if (this.container) {
        const t = this.container.querySelector("#ch-timer-box");
        if (t) { t.textContent = "0s"; t.classList.remove("urgent"); }
        const st = this.container.querySelector("#ch-sum-title");
        if (st) st.textContent = `⏱ 时间到！${this.teamCount > 1 ? `${TEAM_NAMES[this.chTeamIdx]} · ` : ""}本轮结算`;
        const sc = this.container.querySelector("#ch-sum-score");
        if (sc) sc.textContent = `本轮共猜对 ${this.chCorrect} 题`;
        const pass = this.container.querySelector("#ch-sum-pass");
        if (pass) pass.textContent = this.chPassed.length ? this.chPassed.join("、") : "（暂无，下一轮加油！）";
        const skip = this.container.querySelector("#ch-sum-skip");
        if (skip) skip.textContent = this.chSkipped.length ? this.chSkipped.join("、") : "无跳过";
        const nextBtn = this.container.querySelector("#ch-sum-next-team");
        if (nextBtn) {
          nextBtn.style.display = this.teamCount > 1 ? "inline-flex" : "none";
          nextBtn.textContent = `下一队（${TEAM_NAMES[(this.chTeamIdx + 1) % this.teamCount]}）▶`;
        }
        const modal = this.container.querySelector("#ch-summary");
        if (modal) modal.style.display = "flex";
      }
      this._renderChWord();
      this._renderChMeta();
    },

    _closeSummary() {
      const modal = this.container && this.container.querySelector("#ch-summary");
      if (modal) modal.style.display = "none";
      if (this.chPhase === "done") {
        this.chPhase = "ready";
        this._chTimeReset();
        this._renderChMeta();
        this._renderChWord();
      }
    },

    _renderChWord() {
      if (!this.container || this.tab !== "charades") return;
      const locked = this.stealthMode && !this.chPeekHeld && this.chPhase !== "done";
      const disp = this.container.querySelector("#ch-word-display");
      const sub = this.container.querySelector("#ch-word-sub");
      const card = this.container.querySelector("#ch-word-card");
      const holdBtn = this.container.querySelector("#ch-hold-btn");
      if (card) card.classList.toggle("is-stealth", locked);
      if (disp) disp.textContent = locked ? "🔒 词已隐藏 · 按住看词" : (this.chWord || "暂无词");
      if (sub) {
        if (locked) sub.textContent = "按住下方按钮 / 长按卡片 0.4 秒 / 按住空格 → 松手立即遮回";
        else if (this.chPeekHeld || this.stealthMode) sub.textContent = "👁 正在亮词中——松开马上遮回，别让台下偷看！";
        else sub.textContent = "比划的人看大屏，猜的人背对屏幕；不可说出答案里的字";
      }
      if (holdBtn) holdBtn.textContent = this.chPeekHeld ? "👁 正在亮词 · 松手即遮" : (locked ? "👀 按住看词（松手即遮）" : "👀 按住临时遮挡/查看");
      const pw = this.container.querySelector("#ch-peek-word");
      if (pw) pw.textContent = this.chWord || "—";
    },

    _renderChMeta() {
      if (!this.container || this.tab !== "charades") return;
      const tag = this.container.querySelector("#ch-turn-tag");
      if (tag) {
        const stateLabel = { ready: "准备就绪", running: "进行中", paused: "已暂停", done: "本轮结束" }[this.chPhase] || "准备就绪";
        tag.innerHTML = this.teamCount > 1
          ? `<span class="eg-team-dot" style="background:${TEAM_COLORS[this.chTeamIdx]}"></span>当前：<b>${TEAM_NAMES[this.chTeamIdx]}</b> 表演 · <span class="eg-state-chip">${stateLabel}</span> · 本轮已答对 <b class="eg-gold-num">${this.chCorrect}</b>`
          : `自由挑战 · <span class="eg-state-chip">${stateLabel}</span> · 本轮已答对 <b class="eg-gold-num">${this.chCorrect}</b>`;
      }
      const scoreNow = this.container.querySelector("#ch-score-now");
      if (scoreNow) scoreNow.textContent = `本轮 ${this.chCorrect} 题`;
      const scores = this.container.querySelector("#ch-team-scores");
      if (scores) {
        if (this.teamCount === 1) {
          scores.innerHTML = `<div class="eg-free-stat">不分队模式：全班合作冲纪录！<br/>词库共 <b>${this._chPool().length}</b> 个 · 已插队 <b>${this.chQueue.length}</b> 个</div>`;
        } else {
          scores.innerHTML = TEAM_NAMES.slice(0, this.teamCount).map((n, i) => `<div class="eg-team-row ${i === this.chTeamIdx ? "is-now" : ""}">
            <span><i style="background:${TEAM_COLORS[i]}"></i>${n}${i === this.chTeamIdx ? "（进行中）" : ""}</span><b class="tabular">${this.chTeamScores[i]}</b>
          </div>`).join("");
        }
      }
      const startBtn = this.container.querySelector("#ch-btn-start");
      if (startBtn) startBtn.textContent = this.chPhase === "ready" ? "▶ 开始挑战" : "↺ 重新开始本队";
      const pauseBtn = this.container.querySelector("#ch-btn-pause");
      if (pauseBtn) {
        pauseBtn.disabled = this.chPhase !== "running" && this.chPhase !== "paused";
        pauseBtn.textContent = this.chPhase === "paused" ? "▶ 继续计时" : "⏸ 暂停";
      }
      const corrBtn = this.container.querySelector("#ch-btn-correct");
      const skipBtn = this.container.querySelector("#ch-btn-skip");
      if (corrBtn) corrBtn.disabled = this.chPhase !== "running";
      if (skipBtn) skipBtn.disabled = this.chPhase !== "running";
      const t = this.container.querySelector("#ch-timer-box");
      if (t && this.chPhase !== "running") t.textContent = `${Math.max(0, Math.ceil(this.chLeftMs / 1000))}s`;
      const aiBtn = this.container.querySelector("#ch-ai-btn");
      if (aiBtn) { aiBtn.disabled = this.chAiLoading; aiBtn.textContent = this.chAiLoading ? "出词中…" : "✨ AI 出词"; }
      const aiSt = this.container.querySelector("#ch-ai-status");
      if (aiSt) {
        if (this.chAiStatus) { aiSt.textContent = this.chAiStatus; aiSt.className = `eg-ai-status ${this.chAiStatusKind}`; }
      }
    },

    async generateCharadesAi() {
      if (this.chAiLoading) return;
      const H = window.LLMHelper;
      const topic = String(this.chAiTopic || "").trim() || "爆笑动物";
      const count = this.chAiCount === 30 ? 30 : 20;
      if (!H || !H.isEnabled(this.app.getSettings())) {
        this.chAiStatus = "AI 未开启（请在配置端开启 LLM 并保存）。内置 140+ 比划词可直接玩，离线不影响游戏！";
        this.chAiStatusKind = "warn";
        this._renderChMeta();
        this._toast("AI 尚未启用：请先在配置端开启 LLM（内置词库已扩充）", true);
        return;
      }
      const seq = ++this._aiReqSeq;
      this.chAiLoading = true;
      this.chAiStatus = `AI 正在按「${topic}」想 ${count} 个适合比划的词…`;
      this.chAiStatusKind = "";
      this._renderChMeta();
      const avoid = this.app.shuffle(this.chWords.slice()).slice(0, 90).join("、");
      const system = "你是初中班级元旦晚会互动游戏导演，专门设计‘你比我猜’比划词。词要具体、好笑、动作画面强、适合初中生，拒绝低俗、擦边、政治和人身攻击。严格输出 JSON。";
      const prompt = `请围绕主题「${topic}」出 ${count} 个适合现场大屏比划的“你比我猜”词条。
只返回一个合法 JSON 对象（不要代码块、不要解释）：
{"words":["孔雀开屏","孙悟空","考试迟到"]}
硬性要求：
1. 每个词为 2~10 个字的短词（可以是动作短语、动物、职业、人物角色、影视名或具体事物，不带《》等书名号和标点）；
2. 直观好演好猜，避免抽象概念词和四字冷僻典故；
3. 本批不重复，且尽量避开以下已有词：${avoid}。`;
      try {
        const res = await H.chat((cmd, args) => this.app.invoke(cmd, args), { system, prompt, json: true });
        const parsed = H.parseJsonLoose(res && res.content);
        const raw = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.words) ? parsed.words : []);
        const exist = new Set(this.chWords);
        const added = [];
        raw.forEach((w0) => {
          if (typeof w0 !== "string") return;
          const w = w0.trim();
          const len = Array.from(w).length;
          if (len < 2 || len > 10 || /\s|[，。！？、；：《》“”‘’（）()【】\[\]<>]/.test(w)) return;
          if (exist.has(w)) return;
          exist.add(w);
          added.push(w);
        });
        if (this._unmounted || seq !== this._aiReqSeq) return;
        if (!added.length) throw new Error("返回的词全部重复或不符合 2~10 字短词要求，请重试");
        this.chWords = this.chWords.concat(added);
        this.chAiWords = this.chAiWords.concat(added);
        this.chAiSet = new Set(this.chAiWords);
        this._saveJsonCache(AI_CH_LS, this.chAiWords, 400);
        // 直接放到牌堆尾部优先出，并把筛选切到 AI 新词方便连续玩
        this.chFilter = "AI 新词";
        const sel = this.container && this.container.querySelector("#ch-cat-select");
        if (sel) sel.value = "AI 新词";
        this._rebuildChDeck(true);
        this.chDeck.push(...this.app.shuffle(added.slice()));
        if (this.chPhase === "running" || this.chPhase === "paused") this._nextChWord(true);
        else this._nextChWord(false);
        this.chAiStatus = `AI 比划词 +${added.length}（已并入词池并切到「AI 新词」筛选）`;
        this.chAiStatusKind = "ok";
        this._renderChWord();
        this._renderChMeta();
        this._toast(`✨ 新增 ${added.length} 个 AI 比划词`);
      } catch (err) {
        if (this._unmounted || seq !== this._aiReqSeq) return;
        this.chAiStatus = `AI 出词失败：${(err && err.message) || String(err)}。未伪造结果，内置 140+ 比划词可直接离线玩。`;
        this.chAiStatusKind = "err";
        this._renderChMeta();
        this._toast("AI 出词失败，内置比划词可继续玩", true);
      } finally {
        if (seq === this._aiReqSeq) { this.chAiLoading = false; this._renderChMeta(); }
      }
    },

    // ================= 窥视小窗 =================
    _openPeekWindow() {
      if (!this.container || this.tab !== "charades" || !this.chWord) return;
      if (!this.stealthMode) {
        this.stealthMode = true;
        this._syncStealthButtons();
        this._renderChWord();
      }
      this.peekWinOpen = true;
      this.peekWinEndAt = Date.now() + 5000;
      const card = this.container.querySelector("#ch-peek-card");
      if (card) card.style.display = "block";
      this._renderChWord();
      if (this._peekWinTimer) clearInterval(this._peekWinTimer);
      const tick = () => {
        if (!this.peekWinOpen || this._unmounted) { if (this._peekWinTimer) { clearInterval(this._peekWinTimer); this._peekWinTimer = null; } return; }
        const left = Math.max(0, (this.peekWinEndAt - Date.now()) / 1000);
        const cd = this.container && this.container.querySelector("#ch-peek-cd");
        if (cd) cd.textContent = `${left.toFixed(1)} 秒后自动关闭`;
        if (left <= 0) this._closePeekWindow();
      };
      tick();
      this._peekWinTimer = setInterval(tick, 100);
    },

    _closePeekWindow(silent) {
      this.peekWinOpen = false;
      if (this._peekWinTimer) { clearInterval(this._peekWinTimer); this._peekWinTimer = null; }
      const card = this.container && this.container.querySelector("#ch-peek-card");
      if (card) card.style.display = "none";
      if (!silent) this._tapSound();
    },

    _clearHoldTimers() {
      if (this._holdTimer) { clearTimeout(this._holdTimer); this._holdTimer = null; }
      if (this._spaceTimer) { clearTimeout(this._spaceTimer); this._spaceTimer = null; }
    },

    // ================= 主持人隐藏小灶 =================
    _hostDrawerHtml() {
      const esc = (s) => this.app.escapeHtml(String(s));
      const cats = this.tab === "emoji" ? ["全部"].concat(EMOJI_CATEGORIES) : CH_CATEGORIES;
      const curCat = this.tab === "emoji" ? this.emojiCategory : this.chFilter;
      return `
        <div class="eg-host-drawer" id="eg-host-drawer" style="display:${this.hostDrawerOpen ? "flex" : "none"}">
          <div class="eg-hd-head">
            <div>
              <div class="eg-hd-title">🤫 主持人隐藏小灶</div>
              <div class="eg-hd-sub">主持人隐藏小灶（学生看到也没关系，但最好偷偷用）</div>
            </div>
            <button class="eg-btn-mini" id="eg-hd-close" type="button">收起 Esc</button>
          </div>
          <div class="eg-hd-tabswitch">
            <span>当前小灶作用于：<b>${this.tab === "emoji" ? "🧧 猜梗大挑战" : "🎭 你比我猜"}</b></span>
            <button class="eg-btn-mini" id="eg-hd-swap-tab" type="button">切到另一个玩法 ›</button>
          </div>
          <div class="eg-hd-block">
            <label class="eg-hd-label">① 搜题库指定下一题（输入答案/线索关键字）</label>
            <input class="eg-input dark" id="eg-hd-search" type="text" placeholder="${this.tab === "emoji" ? "例如：龙 / 新年 / 🐔" : "例如：孙悟空 / 鸡 / 考试"}" value="${esc(this.drawerSearch)}" />
            <div class="eg-hd-results" id="eg-hd-results"></div>
          </div>
          <div class="eg-hd-block">
            <label class="eg-hd-label">② 手动临时词/梗插队下一题</label>
            ${this.tab === "emoji" ? '<input class="eg-input dark eg-hd-clue-input" id="eg-hd-clue" type="text" maxlength="24" placeholder="Emoji 线索（可留空自动配 🎉🤔✨）" />' : ""}
            <div class="eg-hd-inline">
              <input class="eg-input dark" id="eg-hd-word" type="text" maxlength="${this.tab === "emoji" ? "20" : "12"}" placeholder="${this.tab === "emoji" ? "临时梗答案，如：寒假作业不见了" : "临时比划词，如：班主任（回车插队）"}" />
              <button class="eg-btn-mini gold" id="eg-hd-add" type="button">插队下一题</button>
            </div>
          </div>
          <div class="eg-hd-block">
            <label class="eg-hd-label">③ 跳到指定分类</label>
            <div class="eg-hd-inline">
              <select class="eg-select dark" id="eg-hd-cat">
                ${cats.map((c) => `<option value="${esc(c)}" ${curCat === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
              </select>
              <button class="eg-btn-mini gold" id="eg-hd-go-cat" type="button">跳转开抽</button>
            </div>
          </div>
          <div class="eg-hd-foot" id="eg-hd-foot">小秘密：快捷键 H 开关本抽屉；Esc 优先收起本抽屉而不退出游戏。</div>
        </div>
      `;
    },

    _bindHostDrawer() {
      const q = (s) => this.container.querySelector(s);
      q("#eg-hd-close").addEventListener("click", () => this._closeHostDrawer());
      q("#eg-hd-swap-tab").addEventListener("click", () => {
        this._switchTab(this.tab === "emoji" ? "charades" : "emoji");
        this._openHostDrawer();
      });
      q("#eg-hd-search").addEventListener("input", (e) => {
        this.drawerSearch = e.target.value;
        this._renderDrawerResults();
      });
      q("#eg-hd-add").addEventListener("click", () => this._hostManualInsert());
      q("#eg-hd-word").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); this._hostManualInsert(); }
      });
      q("#eg-hd-go-cat").addEventListener("click", () => {
        const val = q("#eg-hd-cat").value || "全部";
        if (this.tab === "emoji") {
          this.emojiCategory = val;
          this.aiOnly = false;
          this.emojiQueue = [];
          this._rebuildEmojiDeck(true);
          this._nextEmoji(true);
          const sel = this.container.querySelector("#eg-cat-select");
          if (sel) sel.value = val;
        } else {
          this.chFilter = val;
          this.chQueue = [];
          this._rebuildChDeck(true);
          this._nextChWord(true);
          const sel = this.container.querySelector("#ch-cat-select");
          if (sel) sel.value = val;
        }
        this._closeHostDrawer();
        this._toast(`主持人暗箱：已跳到「${val}」分类`);
      });
      this._renderDrawerResults();
    },

    _openHostDrawer() {
      this.hostDrawerOpen = true;
      const el = this.container && this.container.querySelector("#eg-host-drawer");
      if (el) el.style.display = "flex";
      this._renderDrawerResults();
      setTimeout(() => {
        const inp = this.container && this.container.querySelector("#eg-hd-search");
        if (inp && this.hostDrawerOpen) inp.focus();
      }, 30);
    },

    _closeHostDrawer() {
      this.hostDrawerOpen = false;
      const el = this.container && this.container.querySelector("#eg-host-drawer");
      if (el) el.style.display = "none";
      const active = document.activeElement;
      if (active && this.container && this.container.contains(active) && active.blur) active.blur();
      this._tapSound();
    },

    _drawerPool() {
      if (this.tab === "emoji") return this.allItems;
      return this.chWords.map((w) => ({ clue: "", answer: w, category: chBucket(w, this.chAiSet) }));
    },

    _renderDrawerResults() {
      const box = this.container && this.container.querySelector("#eg-hd-results");
      if (!box) return;
      const kw = String(this.drawerSearch || "").trim().toLowerCase();
      const matches = this._drawerPool().filter((it) => !kw || `${it.answer} ${it.clue} ${it.hint || ""} ${it.category}`.toLowerCase().includes(kw)).slice(0, 16);
      box.innerHTML = matches.length ? matches.map((it, idx) => `
        <div class="eg-hd-res-row">
          <span class="eg-hd-res-txt">${it.clue ? `<i>${this.app.escapeHtml(it.clue)}</i> ` : ""}<b>${this.app.escapeHtml(it.answer)}</b></span>
          <button type="button" class="eg-hd-pick" data-hd-idx="${idx}">设为下一题</button>
        </div>`).join("") : '<div class="eg-hd-none">没搜到，试试下面手动输入临时词插队</div>';
      box.querySelectorAll("[data-hd-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const item = matches[Number(btn.dataset.hdIdx)];
          if (!item) return;
          if (this.tab === "emoji") {
            this.emojiQueue.unshift(this.allItems.find((x) => x.answer === item.answer && x.clue === item.clue) || item);
            const foot = this.container.querySelector("#eg-hd-foot");
            if (foot) foot.textContent = `✅ 已把「${item.answer}」排为下一题（当前题结束后自动出现）`;
          } else {
            this.chQueue.unshift(item.answer);
            if (this.chPhase === "ready") this._nextChWord(true);
            const foot = this.container.querySelector("#eg-hd-foot");
            if (foot) foot.textContent = `✅ 已把「${item.answer}」排为下一题`;
          }
          this._tapSound();
          this._renderEmojiStage();
          this._renderChMeta();
        });
      });
    },

    _hostManualInsert() {
      if (!this.container) return;
      const input = this.container.querySelector("#eg-hd-word");
      const val = String(input ? input.value : "").trim();
      if (!val) { this._toast("先输入一个临时词或梗再插队", true); return; }
      if (this.tab === "emoji") {
        const clueInput = this.container.querySelector("#eg-hd-clue");
        const clue = (clueInput && clueInput.value.trim()) || "🎉🤔✨🎁";
        const item = { clue, answer: val.slice(0, 20), hint: "主持人临时加送的本场彩蛋梗", category: "新年祝福", _custom: true };
        this.emojiQueue.unshift(item);
        input.value = "";
      } else {
        if (Array.from(val).length > 12) { this._toast("比划词尽量控制在 12 字以内", true); return; }
        this.chQueue.unshift(val);
        if (!this.chWords.includes(val)) this.chWords.push(val);
        if (this.chPhase === "ready") this._nextChWord(true);
        input.value = "";
      }
      const foot = this.container.querySelector("#eg-hd-foot");
      if (foot) foot.textContent = `🎁 临时彩蛋「${val}」已插队为下一题！`;
      this._tapSound();
      this._renderEmojiStage();
      this._renderChMeta();
    },

    // ================= 键盘全局 =================
    _bindGlobalInput() {
      this._winUpFn = () => {
        if (this._holdTimer) this._clearHoldTimers();
        if (this.chPeekHeld) { this.chPeekHeld = false; this._renderChWord(); }
      };
      window.addEventListener("pointerup", this._winUpFn, true);

      this._blurFn = () => {
        this._spaceDown = false;
        this._spacePeeked = false;
        this._clearHoldTimers();
        if (this.chPeekHeld) { this.chPeekHeld = false; this._renderChWord(); }
      };
      window.addEventListener("blur", this._blurFn);

      this._keyDownFn = (e) => {
        if (this._unmounted || !this.container) return;
        if (e.key === "Escape") return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (isInputTarget(e.target)) return;
        const k = e.key;
        const lower = k.toLowerCase();
        if (lower === "h" && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          if (this.hostDrawerOpen) this._closeHostDrawer(); else this._openHostDrawer();
          return;
        }
        if (this.tab !== "charades" || this.hostDrawerOpen) return;
        if (k === " ") {
          e.preventDefault();
          e.stopPropagation();
          if (e.repeat || this._spaceDown) return;
          if (this.stealthMode) {
            this._spaceDown = true;
            this._spacePeeked = false;
            if (this._spaceTimer) clearTimeout(this._spaceTimer);
            this._spaceTimer = setTimeout(() => {
              this._spaceTimer = null;
              if (this._spaceDown) {
                this._spacePeeked = true;
                this.chPeekHeld = true;
                this._renderChWord();
              }
            }, 400);
          } else {
            this.markCorrect();
          }
        } else if (k === "ArrowRight" || lower === "s") {
          if (e.repeat) return;
          e.preventDefault();
          e.stopPropagation();
          this.skipWord(true);
        } else if (lower === "p" && !e.repeat) {
          e.preventDefault();
          e.stopPropagation();
          this.toggleCharadesPause();
        }
      };

      this._keyUpFn = (e) => {
        if (e.key !== " ") return;
        if (!this._spaceDown) return;
        e.preventDefault();
        e.stopPropagation();
        this._spaceDown = false;
        if (this._spaceTimer) { clearTimeout(this._spaceTimer); this._spaceTimer = null; }
        if (this._spacePeeked) {
          this._spacePeeked = false;
          this.chPeekHeld = false;
          this._renderChWord();
        } else {
          this.markCorrect();
        }
      };

      window.addEventListener("keydown", this._keyDownFn, true);
      window.addEventListener("keyup", this._keyUpFn, true);
    },
  };

  window.Games = window.Games || {};
  window.Games["emoji-guess"] = module;
})();
