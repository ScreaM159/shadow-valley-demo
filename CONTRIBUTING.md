# 《影谷长卷》队友协作与开发规范（CONTRIBUTING）

欢迎加入《影谷长卷》的共同打磨！本项目采用**按卷完全隔离的模块化架构**，确保多人同时修改不同季节关卡时几乎零冲突。

---

## 1. 分卷目录边界（多人并行零冲突）

每一卷都严格遵循统一的章节契约（导出 `CHAPTER_META` 与 `createChapter(ctx)`），互相不跨目录依赖：

| 模块 | 负责目录 | 独立验收脚本 |
| :--- | :--- | :--- |
| 统一壳层 / 选关 / 声景 | `fullgame/`、`src/fullgame/appShell.mjs`、`ambientAudio.mjs` | `tools/fullgame/verify_fullgame_e2e.mjs` |
| 卷一 · 早春（2D 水墨） | `src/fullgame/spring/` | `tools/fullgame/verify_spring_v2.mjs` |
| 卷二 · 夏夜（60° 青绿 2.5D） | `src/fullgame/summer/` | `tools/fullgame/verify_summer_v2.mjs` |
| 卷三 · 早秋（45° 真 3D） | `src/fullgame/autumn/` | `tools/fullgame/verify_autumn.mjs` |
| 卷四 · 冬夜（第一人称 3D） | `src/fullgame/winter/` | `tools/fullgame/verify_winter_finale.mjs` |
| 终幕 · 岁终归卷 | `src/fullgame/finale/` | `tools/fullgame/verify_finale_v2.mjs` |

### 章节契约约定
```js
export const CHAPTER_META = { id, title, subtitle, homage, levels: [...] };
export function createChapter(ctx) {
  return {
    async mount(startLevelIdx = 0) {},
    unmount() {},              // 必须完整清理 RAF、事件监听、WebGL/Canvas 资源
    jumpToLevel(levelIdx) {},
    resetLevel() {},
    setQuality(mode) {},       // 'smooth' | 'fine'
    getDebugState() {},
  };
}
```

---

## 2. 美术与性能硬红线

1. **禁止代码硬画山水建筑**：2D 卷与终幕严禁用 `Canvas2D` 几何多边形硬画山峰/亭子/圆管；3D 卷尽量使用 `assets/models/opt/*.glb` 精模或 Blender 脚本生成。
2. **物理光学 A + B 阴影**：3D 场景中所有阴影必须贴合真实接收面（水面/雪地/竖直白粉照壁），禁止悬空漂浮的假影带。
3. **60 FPS 流畅度预算**：
   - 默认 `smooth` 档 DPR 上限 `1.15~1.25`，避免 4×MSAA 全屏离屏 FBO；
   - 3D 场景阴影图按需更新（`shadowMap.autoUpdate = false`），DrawCalls 控制在 `<= 80`；
   - 新增运行时 `.glb` 精模须经 `tools/blender/` 减面优化至 `<= 2.5 MB` 后放入 `assets/models/opt/`（切勿把 10 MB+ 原始高模提交到 Git）。
4. **本地测试端口**：`launch_server.mjs` 自动向系统申请随机空闲端口（`listen(0, '127.0.0.1')`），不占用固定业务端口。

---

## 3. 推荐 Git 协作流程

```bash
# 1. 拉取最新主分支并切出自己的功能分支
git checkout main && git pull
git checkout -b feat/polish-spring-1-3

# 2. 修改对应季节目录，跑完本卷验收脚本确认 0 报错
node tools/fullgame/verify_fullgame_e2e.mjs

# 3. 提交并推送，在 GitHub 提 Pull Request 互相 Review
git add .
git commit -m "polish(spring): unify traveler ink grading and foreground mist"
git push -u origin feat/polish-spring-1-3
```
