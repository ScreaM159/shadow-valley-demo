// Four-Act Blank-Space Narrative & Colophon Data Module for Shadow Valley v9 (`src/logic/story.mjs`)
// Covers Hand-Painted 3-Frame Opening + Chapter 1 (Acts 1..3) + Chapter 2 Playable Demo Act 4 《灯 · 夜渡》

export const V9_ACTS = Object.freeze({
  0: Object.freeze({
    act: 0,
    id: 'act-0-opening',
    tabLabel: '开篇',
    colophonTitle: '开篇 · 夜雨坠墨',
    colophonSub: '影谷长卷 · 落笔入画',
    frames: Object.freeze([
      Object.freeze({
        asset: 'opening_1_inkspill.jpg',
        startSec: 0.0,
        endSec: 4.3,
        lines: Object.freeze([
          '“夜雨叩窗，老画师力竭搁笔，”',
          '“覆翻的宿墨正自卷首漫涌而来。”',
        ]),
      }),
      Object.freeze({
        asset: 'opening_2_awakening.jpg',
        startSec: 4.3,
        endSec: 8.6,
        lines: Object.freeze([
          '“墨中行者自未竟的画卷苏醒，”',
          '“唯有借山间松影与孤灯，方可替他走完残山。”',
        ]),
      }),
      Object.freeze({
        asset: 'opening_3_lantern.jpg',
        startSec: 8.6,
        endSec: 13.0,
        lines: Object.freeze([
          '“寻回山亭遗落的一盏朱砂孤灯，”',
          '“越绝壁、渡寒江——替老画师落下终印。”',
        ]),
      }),
    ]),
    narrativeLines: Object.freeze([
      '“老画师未画完山水便停了笔，打翻的浓墨正从卷首漫来。”',
      '“冒雨入山寻回亭中朱砂灯，赶往高亭替他落下终印。”',
    ]),
  }),
  1: Object.freeze({
    act: 1,
    id: 'act-1-prologue',
    tabLabel: '序·落笔',
    colophonTitle: '序章 · 落笔',
    colophonSub: '影谷长卷 · 冒雨入山',
    narrativeLines: Object.freeze([
      '“老画师未画完山水便停了笔，打翻的浓墨正从卷首漫来。”',
      '“冒雨入山寻回亭中朱砂灯，赶往高亭替他落下终印。”',
    ]),
  }),
  2: Object.freeze({
    act: 2,
    id: 'act-2-foothills',
    tabLabel: '一·入山',
    colophonTitle: '第一章 · 日 · 入山',
    colophonSub: '奇松借影 · 踏雨渡涧',
    narrativeLines: Object.freeze([
      '“山涧未画木桥——拨动天上日轮，借崖上奇松的真影搭过去。”',
    ]),
  }),
  3: Object.freeze({
    act: 3,
    id: 'act-3-cliff',
    tabLabel: '二·绝壁',
    colophonTitle: '第一章 · 日 · 绝壁',
    colophonSub: '山亭取灯 · 两度借影',
    stage1Lines: Object.freeze([
      '“画师把唯一的朱砂宫灯留在了左岸避雨山亭——”',
      '“先调日轮搭松影过崖取灯。”',
    ]),
    stage2Lines: Object.freeze([
      '“取到了亭中朱砂灯！走到亭外石台，”',
      '“再调日轮抬高松影，接通上山云雾断阶。”',
    ]),
    missingLanternAtGoalLines: Object.freeze([
      '“高亭印泥冷寂——需先赴左岸低亭取回朱砂孤灯，方可落印。”',
    ]),
    ch1CompletedBridgeLines: Object.freeze([
      '“第一章朱砂印已落，左侧下山古道已启——”',
      '“提灯顺青石阶西行下山，步入寒江古渡。”',
    ]),
    narrativeLines: Object.freeze([
      '“画师把唯一的朱砂宫灯留在了左岸避雨山亭——”',
      '“先调日轮搭松影过崖取灯。”',
    ]),
    endingLines: Object.freeze([
      '“借两度日影，于山亭取回朱砂孤灯，终在绝顶落下首印。”',
      '“西麓下山石阶已启——提灯赴寒江《灯·夜渡》。”',
    ]),
  }),
  4: Object.freeze({
    act: 4,
    id: 'act-4-night-ferry',
    tabLabel: '三·夜渡',
    colophonTitle: '第二章 · 灯 · 夜渡',
    colophonSub: '近灯大影 · 化拱渡江',
    beforeHangLines: Object.freeze([
      '“寒江雾阔四百尺，岸边残石拱太小，难跨东西——”',
      '“走至石矶竹挑旁挂上朱砂宫灯，借咫尺点光放大残拱之影。”',
    ]),
    afterHangFarLines: Object.freeze([
      '“宫灯悬远则影短——沿竹挑弧轨将孤灯向前推近残石拱右上方，”',
      '“近大远小，化咫尺残拱为跨江长桥巨影！”',
    ]),
    bridgeMagnifiedLines: Object.freeze([
      '“孤灯逼近残拱，近距透视已化出跨江石拱巨影！”',
      '“踏江心墨影西渡，登临彼岸江心孤亭。”',
    ]),
    narrativeLines: Object.freeze([
      '“走至石矶竹挑旁挂上朱砂宫灯，将灯推近残石拱放大巨影渡江。”',
    ]),
    endingLines: Object.freeze([
      '“目渐昏花，唯恐墨尽灯枯，故山终成残卷。”',
      '“借孤灯咫尺之光，化残拱为跨江长虹 —— 第二章《灯·夜渡》试玩礼成（后续《火·寒林》《萤·幽窟》《烬·归画》待展）。”',
    ]),
  }),
});

export const V7_ACTS = V9_ACTS;
export const V6_ACTS = V9_ACTS;

export function getActStory(actNumber) {
  return V9_ACTS[actNumber] || V9_ACTS[1];
}
