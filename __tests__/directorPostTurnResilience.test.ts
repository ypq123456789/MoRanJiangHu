import { describe, it, expect, vi } from 'vitest';
import { 执行导演后处理V2 } from '../engine/storyV2/directorPostTurn';
import { 创建空白导演圣经 } from '../models/directorBible';
vi.mock('../services/ai/chatCompletionClient', async (importOriginal) => ({ ...(await importOriginal()), 请求模型文本: vi.fn() }));
import * as chatClient from '../services/ai/chatCompletionClient';

/**
 * 玩家反馈（开局截图）：「导演推演 9.8s / 动态世界 9.4s / 规划分析 0ms」三步全红，
 * 报 `Cannot read properties of undefined (reading 'filter')`。
 *
 * 用真实 AI 局录制的导演输出做离线回放（25 种残缺状态 × 3 局）定位到的触发点：
 * `构建导演后处理提示词` 里的 `bible.核心卡司.filter`——传入的圣经是 truthy 但缺数组字段的
 * 残缺对象。它与女主规划合并处的同名报错是两个不同的崩点（报错文本一致 ≠ 根因一致）。
 * 这里固定住：残缺圣经 / 非数组历史记录都不得再让导演推演整段失败。
 */
const 导演输出样本 = {"环境变更":{"推进分钟数":30,"大地点":"中原皇洲/青云道州/青石镇","中地点":"青云道州/Sect001外门","小地点":"杂役区","具体地点":"杂役西厢","时间叙述":"子时，秋雨连绵"},"主角变化":{"境界":"炼气二层","金钱变化BaseAmount":0,"获得物品":[],"失去物品":[],"状态或伤势变化":"无"},"势力声望更新":[],"已知局外人物":[{"姓名":"沈清璃","依据":"前院都在传，天京那边押运的珍宝在镇外遭了劫，来的还是内门里顶厉害的真传女修沈清璃师姐。","身份":"Sect001内门真传"},{"姓名":"谢如烟","依据":"万象商会青石坊市那边的死限就在明日午时，谢如烟手底下那几个催债的管事已经开始在各家院外转悠了。","身份":"万象商会青石坊市主事"}],"社交人物更新":[{"姓名":"俞月荷","性别":"女","身份":"沧溟俞氏旁支子弟 / 散修同盟","关系":"自幼相识的唯一依靠","好感度变化":0,"是否在场":true,"当前位置":"杂役西厢","核心性格特征":"沉静、谨慎、深陷家族密令与私情两难","新增记忆":"向杨培强询问了父辈落脚往事及是否有遗物交代，并提醒其明日本午时还债死限与今夜的危险。"}],"伏笔迁移":[{"id":"FS-001","nextStatus":"已埋设","落点描述":"主角床板缝隙中藏匿的青铜阵钥，正文证实其位于该处"},{"id":"FS-005","nextStatus":"已埋设","落点描述":"窗外演武天井的干枯古井渗出冷雾，井口青苔呈暗红枯萎状"}],"新增伏笔":[{"类型":"人物怪癖","表面载体":"俞月荷在灯下摩挲袖口内侧的行为","底层真相":"袖口内缝着沧溟俞氏执法堂的催命传讯螺印，是其受胁迫的物证。","知情人":["俞月荷"],"盲区人物":["杨培强"],"建议回收阶段":"第1幕末期或第2幕","触发或回收条件":"主角通过观察力发现袖口异常或直接质问"}],"幕后人物推进":[{"id":"CAST-002","行动倒计时变化":-1,"新目标":"执行深夜试阵","新推进步骤":"在执事药房持续熬药，通过药气和古井煞气布局，准备今夜寻外门弟子下井灭口。","触发外溢波及":""},{"id":"CAST-003","行动倒计时变化":-1,"新目标":"赶赴青石镇","新推进步骤":"御剑途中，预计将于一回合后抵临。","触发外溢波及":""},{"id":"CAST-005","行动倒计时变化":-1,"新目标":"明日午时催债/销赃","新推进步骤":"在坊市后院清点打手，准备收回灵债并择机抛售玉匣。","触发外溢波及":"坊市周围开始有催债管事转悠，压迫感剧增。"}],"新世界事件":[],"女主规划更新":{},"动态重规划":{"需要重规划":false,"重规划原因":"","推进到幕次":null,"修订当前幕核心矛盾":"","修订当前幕破局路径":"","因果偏移摘要":"夜雨气氛加剧，将主角的债务危机与宗门查案线索紧密交织，迫使主角必须在今夜做出应对天井试阵威胁的决策。"},"下回合导演简报":{"本回合舞台焦点":"杂役西厢的沉闷对峙与窗外天井的阴森异动","必须守住的悬念或冲突":"杨培强手中的《百脉归元残谱》及阵钥是否会被俞月荷察觉；陈玄机今夜究竟何时派人传召下井。","待埋或推进伏笔ID":"FS-002","待埋伏笔演出方式":"主角腰间那半块断裂玉牌感受到井口煞气波动，产生共鸣并散发腥气。","即将落地的外溢世界波及":["外门弟子惶惶不安，陈玄机已派手下开始在杂役房走廊逐一排查。"],"在场人物私密动向提示":[{"姓名":"俞月荷","内心真实算计":"确认杨培强底细是否牵涉杨氏阵修，若确认则难保其平安，必须在俞氏执法堂到来前做出决定。","本回合绝不能透露":"袖口的传讯螺印及其背后的执法堂命令。"}],"下一拍预计走向":"陈玄机的手下敲响西厢房门，传来试阵调令，冲突一触即发。"}};

const 构造状态 = (): any => ({
    turnIndex: 0, gameInitialTime: '3027:09:14:23:45', worldPrompt: '修真世界',
    directorBible: 创建空白导演圣经(),
    角色: { 姓名: '杨培强', 当前血量: 100, 最大血量: 100 },
    环境: { 时间: '3027:09:14:23:45', 大地点: '南荒灵域', 中地点: '青云山脉', 小地点: '黑石镇', 具体地点: '回春堂西厢旧舍' },
    社交: [],
    世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [], 活跃NPC列表: [] },
    剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] },
    剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] },
    女主剧情规划: undefined,
    记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
    历史记录: [], 任务列表: [], 世界大事: []
});

const 跑一次 = async (state: any) => {
    vi.mocked(chatClient.请求模型文本).mockReset();
    vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(`<导演更新JSON>${JSON.stringify(导演输出样本)}</导演更新JSON>` as any);
    return 执行导演后处理V2({
        state,
        apiConfig: { id: 'd', 名称: 't', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
        storyResponse: { logs: [{ sender: '旁白', text: '俞月荷把油纸包推到你面前的桌上。' }], shortTerm: '', tavern_commands: [] } as any,
        stream: false,
        playerInput: '(开局初始化)'
    });
};

describe('导演推演：残缺圣经与残缺历史记录不再整段崩溃', () => {
    it('圣经缺 核心卡司 时不再抛 reading filter，导演推演照常完成', async () => {
        const state = 构造状态();
        delete (state.directorBible as any).核心卡司;
        const result = await 跑一次(state).catch((e: any) => { throw new Error(`不应抛错，实际：${e?.message}`); });
        expect(Array.isArray(result.nextState.directorBible.核心卡司)).toBe(true);
        expect(result.directorMs).toBeGreaterThanOrEqual(0);
    });

    it('圣经只剩一个空对象也能完成推演', async () => {
        const state = 构造状态();
        state.directorBible = {} as any;
        const result = await 跑一次(state).catch((e: any) => { throw new Error(`不应抛错，实际：${e?.message}`); });
        expect(Array.isArray(result.nextState.directorBible.核心卡司)).toBe(true);
        expect(Array.isArray(result.nextState.directorBible.伏笔台账)).toBe(true);
    });

    it('历史记录不是数组时，推演结果不丢失', async () => {
        const state = 构造状态();
        state.历史记录 = null;
        const result = await 跑一次(state).catch((e: any) => { throw new Error(`不应抛错，实际：${e?.message}`); });
        expect(Array.isArray(result.nextState.历史记录)).toBe(true);
        expect(result.nextState.历史记录.at(-1)?.role).toBe('assistant');
    });

    it('完整状态下行为不变：历史记录追加一条 assistant 记录，回合计数加一', async () => {
        const state = 构造状态();
        const result = await 跑一次(state);
        expect(result.nextState.历史记录).toHaveLength(1);
        expect(result.nextState.turnIndex).toBe(1);
    });

    it('规范化只补缺失字段，不覆盖圣经里已有的内容', async () => {
        const state = 构造状态();
        (state.directorBible as any).核心卡司 = [{ id: 'c1', 姓名: '俞月荷', 身份与势力: '散修', 所处层级: 1, 真实诉求与利益底线: '护住杨培强', 隐藏秘密: '受胁迫', 当前状态: '在堂中', 核心诉求: '护人' }];
        delete (state.directorBible as any).伏笔台账;
        const result = await 跑一次(state);
        const 卡司 = result.nextState.directorBible.核心卡司 as any[];
        expect(卡司.some(item => item.姓名 === '俞月荷')).toBe(true);
    });
});
