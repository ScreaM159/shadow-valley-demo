# 《影谷长卷》 Shadow Valley Demo

> **中国宋画美学 × 物理光学阴影解谜独立游戏（12 关 + 终幕完整可玩原型）**  
> 四时入画，踏影寻灯：从 **2D 宋画水墨横卷（早春）** → **60° 俯视《千里江山》青绿 2.5D（夏夜）** → **45° 斜俯真 3D 溪山秋色（早秋）** → **第一人称 3D 暴风雪举灯（冬夜）** → **博物馆级宋画全景手卷归卷（终幕）**。

![《影谷长卷》终幕宋锦装裱真宋画全景长卷](./shots/fullgame-finale-v2-check.jpg)

### 实机画质预览（四季视角递进）

| 卷一 · 早春（2D 真宋画人画一体） | 卷二 · 夏夜 2-1（60°《千里江山》WebGL2 2.5D） |
| :---: | :---: |
| ![卷一早春人画一体](./shots/pilot-spring-fusion-check.jpg) | ![卷二夏夜路径B](./shots/pilot-summer-2-1-pathb.jpg) |

| 卷三 · 早秋（45° 真 3D 溪山秋色） | 卷四 · 冬夜（第一人称 3D 暴风雪举灯） |
| :---: | :---: |
| ![卷三早秋3D](./shots/fullgame-autumn-check.jpg) | ![卷四冬夜3D](./shots/fullgame-winter-check.jpg) |

---

## 核心特色

- **剧情即视角递进（《归灯录 · 墨守之约》）**：观画（2D） → 入画（60° 俯视 2.5D） → 游画（45° 真 3D） → 身在画中（第一人称 3D） → 出画展轴（终幕归卷）。详见完整企划与 12 关规格：[《影谷长卷》完整设计文档.md](./《影谷长卷》完整设计文档.md)。
- **A + B 物理光学阴影解谜**：
  - **A 机制（影落平面·踏水/踏雪凝实）**：光线将古松、乌篷舟、假山的阴影平铺投射在水面/雪面上，影落处墨凝成实路；
  - **B 机制（影落照壁·沿墙踩影）**：光线穿透 3D 真镂空冰裂纹花窗与石屏，在宋式白粉照壁上投出可攀行的立体墨影石阶；
  - 全部 12 关均经纯逻辑 BFS 求解器验证 **0 不可逆死锁（2~6 步精巧解法）**。
- **按季流式加载与 60 FPS 轻量化管线**：切季自动 `unmount()` 净场释放显存；全套 8 件 Blender 5.3 优化 3D 精模（`assets/models/opt/`）总计仅 `9.48 MB`。

---

## 快速启动（仅需 Node.js >= 18）

无需安装任何 `npm` 依赖，克隆后一行命令或双击即可开玩：

```bash
# Windows 直接双击根目录：
启动影谷长卷_完整流程.bat

# 或任意系统命令行启动（自动在随机空闲端口启服并打开浏览器）：
node tools/fullgame/launch_server.mjs
```

### 基础操作
| 操作 | 按键 / 交互 |
| :--- | :--- |
| 移动 / 漫步 | `WASD` / 方向键，或**左键点击地面/影路** |
| 旋转视角 / 环顾 | 鼠标右键拖动（早秋） / 鼠标左键按住拖动（冬夜第一人称） |
| 机关交互 / 举灯 | `E` 互动机关 · `F` 冬夜举灯前探 · `R` 重来本关 |
| 逐关试玩 | 游戏右上角点 **「选关」** 可直接跳至 `1-1` ~ `4-3` 或 `终幕` |

---

## 工程目录一览（方便队友按卷并行开发）

```text
shadow-valley/
├── fullgame/                  # 统一游戏壳层入口 (index.html, style.css)
├── src/fullgame/
│   ├── appShell.mjs           # 顶栏选关印匣、跨季过场、玩家足迹收集、画质切换
│   ├── ambientAudio.mjs       # 纯 WebAudio 四季衔接声景
│   ├── spring/                # 卷一 · 早春（2D 真宋画水墨横卷 3 关）
│   ├── summer/                # 卷二 · 夏夜（60° 俯视青绿荷塘流萤 3 关）
│   ├── autumn/                # 卷三 · 早秋（45° 真 3D 秋涧古道 3 关）
│   ├── winter/                # 卷四 · 冬夜（第一人称真 3D 暴风雪 3 关）
│   └── finale/                # 终幕 · 岁终归卷（真宋画手卷展轴 + 玩家足迹回放）
├── assets/
│   ├── ink/                   # 宋画水墨原画、夏夜荷塘原画、四季全景手卷原画
│   ├── models/opt/            # 8 件优化后的运行时 3D .glb 精模（共 9.48 MB）
│   └── sfx/                   # 脚步与材质拟音
├── tools/
│   ├── fullgame/              # 本地随机端口启动器 & 各卷/全流程无头验收脚本
│   └── blender/               # Blender 5.3.0 建模、减面、去浮枝、绑骨自动化脚本
├── vendor/                    # 本地离线 Three.js r170 (three.module.min.js)
├── 《影谷长卷》完整设计文档.md  # 完整剧情、玩法、12 关与美术规格书
└── CONTRIBUTING.md            # 队友分卷协作与开发规范
```

---

## 自动化验证脚本

```bash
# 卷一早春 / 卷二夏夜 / 卷三早秋 / 卷四冬夜 / 全流程 E2E 验收：
node tools/fullgame/verify_spring_v2.mjs
node tools/fullgame/verify_summer_v2.mjs
node tools/fullgame/verify_autumn.mjs
node tools/fullgame/verify_winter_finale.mjs
node tools/fullgame/verify_fullgame_e2e.mjs
```

## License

MIT License — see [LICENSE](./LICENSE).
