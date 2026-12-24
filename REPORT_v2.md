# 《影谷 Shadow Valley》v2 原型验收汇报

## 1. 核心改动与主题模块收口概览

- **彻底移除 v1 影砖/光砖**：`src/`、`test/`、`tools/` 中已完全删除 `SHADOW` 与 `LIGHT` 方块及相关逻辑与测试。
- **纯几何影墙世界与双光源（`src/logic/shadow.mjs`、`src/logic/state.mjs`）**：
  - 使用不依赖 DOM 与 Three.js 的纯三维射线-AABB 求交（Slab Method）实现**太阳平行投影**（`projectSunToWall`）与**街灯点光源透视投影**（`projectPointLightToWall`）。
  - 影墙逻辑分辨率为每体素边长 `4 × 4` 墙格（`cellSize = 0.25`），自动提取影子上表面（`grid[col][row] && !grid[col][row + 1]`）并构建有向二维寻路图（支持平走、上下 `1` 墙格台阶、单向往下落最多 `N = 4` 墙格）。
  - 实现**影门进出校验**（脚下无影子表面禁止进入并提示）与**脚下影子保护规则**（站在影墙上时，任何会导致脚下影子表面消失或被淹没的调光/推木箱操作均被拦截并提示）。
- **三关原型设计（`src/logic/levels.mjs`）**：
  1. **第 1 关 · 对齐**（平行光）：前后高低错落的两座平台互不相连，拨动平行光至 `右斜 45°` 后在影墙上对齐成连续步道与斜阶；场景中每一块可走石砖均为真实必经路线，无任何“纯造影突起”。
  2. **第 2 关 · 双重视角**（平行光 + 相机）：先旋转相机至视角 1（`135°`）借 3D 视错觉走到贴墙影门，再调节平行光方位与仰角（`右斜 45° · 低仰角`）接通影墙道路。
  3. **第 3 关 · 灯前**（点光源街灯 + 轨道木箱）：将中央轨道上的木箱推近街灯（档位 2），利用 `5×` 透视放大影子填平石墙上 `20` 墙格宽的缺口。
- **集中式视觉主题模块（`src/client/theme.mjs`）**：
  - 已按最新要求将所有 CSS 界面配色变量、三维建筑材质、影墙受光/投影/淡青色可走描边渲染配置、角色与剪影配色、平行光/点光源/木箱/终点外观构造统一收口在 `src/client/theme.mjs` 中，后续若切换为**皮影戏、水墨或纸雕灯箱**风格，只需替换该主题模块即可，无需改动逻辑层与主循环。
  - 已彻底删除 v1 的橙色大圆盘地面与孤立小橙色三角形，旅人维持约 `1.4×` 比例并带轮廓光与提灯暖光，进出影墙具备“压平溶入墙面 / 浮现恢复立体”过渡动画。

---

## 2. 单元测试结果（`node --test`）

执行 `node --test` 全部 **7 项测试通过（0 失败）**：

```text
✔ Parallel projection (Sun) matches exact hand-calculated wall cell occupancy for unit cube & L-shape (2.969ms)
✔ Perspective projection (Streetlamp) matches exact hand-calculated magnification & crate shadow grows closer to lamp (4.823ms)
✔ Shadow-wall walkable upper surface extraction and 2D pathfinding (1-cell step up/down & N-cell one-way drop) (0.4236ms)
✔ Protection rule blocks light/crate changes that erase underfoot shadow, while allowing camera rotation (2.5287ms)
✔ Shadow Gate blocks entry when portal wall cell has no shadow surface underfoot (0.5676ms)
✔ 3D screen-space optical illusion connectivity remains intact (0.2102ms)
✔ All 3 v2 prototype levels pass BFS solver and mandatory Section 7 design constraints (280.2763ms)
ℹ tests 7 | pass 7 | fail 0
```

---

## 3. 求解器与强制机制校验输出（`node tools/solve.mjs`）

求解器对全状态空间（`所在世界与位置 × 太阳档位 × 相机视角 × 木箱位置 × 路灯档位`）做无权 BFS，并额外通过禁用对应机制的受限全状态搜索严格证明强制设计约束：

```text
=== 《影谷 Shadow Valley v2》 BFS 关卡求解器与机制校验 ===

第 1 关【对齐】 | 可通关 | 最少步数: 6 | 必须进影墙: 通过 | 搜索状态数: 361
   1. 3D 移动到 l1_gate_in (-2,0,-3)
   2. 从影门 l1_portal_in 步入影墙 (wall_main: col=14, row=11)
   3. 拨动太阳至档位 1 (右斜 45°)
   4. 影墙寻路至 (wall_main: col=29, row=15)
   5. 从影墙出口 l1_portal_out 回到 3D 方块 l1_gate_out
   6. 3D 移动到 l1_goal (0,1,-1)

第 2 关【双重视角】 | 可通关 | 最少步数: 7 | 必须进影墙: 通过 | 必须转相机: 通过 | 搜索状态数: 625
   1. 旋转相机至视角 1 (135°)
   2. 3D 移动到 l2_gate_in (-2,0,-3)
   3. 从影门 l2_portal_in 步入影墙 (wall_main: col=16, row=11)
   4. 拨动太阳至档位 1 (右斜 45° · 低仰角)
   5. 影墙寻路至 (wall_main: col=35, row=15)
   6. 从影墙出口 l2_portal_out 回到 3D 方块 l2_gate_out
   7. 3D 移动到 l2_goal (1,1,-1)

第 3 关【灯前】 | 可通关 | 最少步数: 6 | 必须进影墙: 通过 | 必须推木箱: 通过 | 搜索状态数: 485
   1. 3D 移动到 l3_gate_in (-3,1,-3)
   2. 从影门 l3_portal_in 步入影墙 (wall_main: col=11, row=15)
   3. 推动木箱至轨道位置 2 (0,1,0)
   4. 影墙寻路至 (wall_main: col=32, row=15)
   5. 从影墙出口 l3_portal_out 回到 3D 方块 l3_gate_out
   6. 3D 移动到 l3_goal (4,1,-1)

各关最少步数序列: [6, 7, 6]
校验通过：3 关全部可解，且满足全部强制机制校验（3 关均必进影墙、第 2 关必转相机、第 3 关必推木箱）。
```

---

## 4. 验收截图清单（`shots/v2-*.png`）与端到端浏览器验证

已通过无头 Chrome（CDP）生成全部 7 张验收截图，并完成从第 1 关至第 3 关的带动画全流程端到端通关、重玩按钮、375px 移动端自适应与零控制台报错校验：

1. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-1-initial.png` — 第 1 关【对齐】初始画面（影墙断口清晰可见）
2. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-1-aligned.png` — 第 1 关【对齐】调光对齐后影墙道路连通画面
3. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-1-shadow-walk.png` — 第 1 关【对齐】旅人化为 2D 提灯剪影在影墙道路中央行走画面
4. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-2-initial.png` — 第 2 关【双重视角】初始画面
5. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-2-aligned.png` — 第 2 关【双重视角】转相机走上影门并调光接通影墙后的画面
6. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-3-initial.png` — 第 3 关【灯前】初始画面（木箱在远处，影子太小填不上宽缺口）
7. `C:\Users\Administrator\Documents\shadow-valley\shots\v2-level-3-aligned.png` — 第 3 关【灯前】木箱推到路灯跟前、透视放大影子填平宽缺口后的画面

---

## 5. 觉得还不够好、需要主人进一步判断的地方

1. **新美术风格与“影墙世界”的契合度选择**：
   - 目前为了不白费工时，外观已全部收口至 `src/client/theme.mjs`。在主人考虑的三个方向里，**纸雕灯箱**与**皮影戏**天然拥有“背光幕布 / 多层景深剪影”的物理隐喻（尤其是旅人步入墙面化作剪影的一刻，做成半透宣纸/皮影幕布会比石墙更有惊喜感），建议主人优先从这两个方向拍板。
2. **斜向投影在离散墙格上的细阶梯感**：
   - 当前为严格遵守“画面看到的必须和逻辑网格 100% 一致”，斜向平行光（如第 1、2 关通往高处出口的斜向连接臂）按 `1/4` 体素墙格忠实画出了阶梯状青色上沿。优点是玩家一眼能看出每一格都能踩上去（`1` 墙格高差可上下通行），但视觉上呈像素阶梯而非平滑斜线。若后续换成水墨或纸雕风，需主人判断是保留这种诚实的网格阶梯感，还是提高墙格细分（如 `8×8`）让斜坡更顺滑。
3. **进入影墙后的调光节奏**：
   - 目前支持旅人先站进影门的起始影子格、再在影墙里看着道路接通（只要不把脚下那一格影子撤掉即可），也支持先在 3D 世界把光调好再进影墙。这种自由度玩起来很顺手，但如果后续关卡希望制造“必须在进墙前把光锁死”的谜题限制，需要主人决定是否允许在影墙内继续拨动光源与木箱。
