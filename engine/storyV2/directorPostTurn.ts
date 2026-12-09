import {
    将导演圣经投影为剧情规划视图,
    净化玩家可见圣经文案,
    规范化导演圣经,
    type DirectorCharacterProfile,
    type DirectorWorldBible,
    type ForeshadowingStatus,
    type TurnDirectorBrief
} from '../../models/directorBible';
import { 构建即时记忆条目, 构建短期记忆条目, 写入四段记忆, 规范化记忆配置 } from '../../hooks/useGame/memoryUtils';
import { 推断物品默认类型与描述, 规范化环境信息, 规范化社交列表 } from '../../hooks/useGame/stateTransforms';
import { 规范化女主剧情规划状态, 创建空女主剧情规划 } from '../../hooks/useGame/storyState';
import { 构建环境位置路径, 同步在场NPC当前位置, 判断NPC本回合是否在场 } from '../../hooks/useGame/responseCommandProcessor';
import { normalizeCanonicalGameTime, 标准时间串转结构化, 环境时间转标准串, 结构化时间转标准串 } from '../../hooks/useGame/timeUtils';
import { 规范化文本补全消息链, 请求模型文本, type 通用消息 } from '../../services/ai/chatCompletionClient';
import { 提取首个标签内容 } from '../../services/ai/storyResponseParser';
import type { GameResponse, OpeningConfig, 世界进行中事件结构, 世界待执行事件结构 } from '../../types';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { 变更角色货币BaseAmount } from '../../utils/currencyDisplay';
import { 推断单位仙侠 } from '../../utils/realmDisplay';
import { parseJsonWithRepair } from '../../utils/jsonRepair';
import type { StoryV2EngineState } from './types';
import { 首次登记NPC交易资产 } from '../plugins/tradePlugin';
import { 获取交易币制 } from '../plugins/tradeCurrency';
import { 旁白有现场行动, 补录公开局外人物, 补录活跃NPC档案 } from '../../utils/publicOffscreenNpcs';
import { 公开局外人物审计规则 } from '../../prompts/runtime/publicNpcAudit';
import { normalizeNpcNameKey, textMentionsNpcName, 生成NPC稳定ID } from '../../utils/npcName';
import { 维护到期世界池 } from './worldMaintenance';

export interface DirectorPostTurnResult {
    nextState: StoryV2EngineState;
    plantedForeshadows: string[];
    fermentedForeshadows: string[];
    paidOffForeshadows: string[];
    offscreenSpillovers: string[];
    /** 导演本回合一手签发的新世界事件数（进行中+待执行），供 UI 汇报。 */
    directorWorldEventCount: number;
    /** 导演本回合是否刷新了女主剧情规划。 */
    heroinePlanUpdated: boolean;
    replanned: boolean;
    replanReason?: string;
    directorMs: number;
    contextChars: number;
    rawText: string;
}

const 推进标准时间分钟 = (canonical: string, addMinutes: number): string => {
    const t = 标准时间串转结构化(canonical);
    if (!t || !Number.isFinite(addMinutes) || addMinutes <= 0) return canonical;
    let totalMin = t.分 + Math.round(addMinutes);
    let totalHour = t.时 + Math.floor(totalMin / 60);
    totalMin = ((totalMin % 60) + 60) % 60;
    let day = t.日 + Math.floor(totalHour / 24);
    totalHour = ((totalHour % 24) + 24) % 24;
    let month = t.月;
    let year = t.年;
    while (day > 30) {
        day -= 30;
        month += 1;
    }
    while (month > 12) {
        month -= 12;
        year += 1;
    }
    return 结构化时间转标准串({ 年: year, 月: month, 日: day, 时: totalHour, 分: totalMin }) || canonical;
};

const 提取响应正文文本 = (resp: GameResponse): string => (
    Array.isArray(resp?.logs)
        ? resp.logs.map((l) => `${l?.sender || '旁白'}：${l?.text || ''}`.trim()).filter(Boolean).join('\n')
        : ''
);

const 构建导演后处理提示词 = (params: {
    state: StoryV2EngineState;
    turnIndex: number;
    playerInput: string;
    storyBody: string;
    shortTerm: string;
    tradeUnit: string;
}): string => {
    const { state, turnIndex, playerInput, storyBody, shortTerm } = params;
    const bible = state.directorBible;
    const activeAct = bible.宏观分幕大纲.find((a) => a.幕次 === bible.当前幕次) || bible.宏观分幕大纲[0];

    // 女主规划快照：导演必须看到已有条目才能维护全量状态，
    // 否则全量替换语义会把未提及的旧条目（如甲女主的有效邀约）静默丢掉。
    const heroinePlanSnapshot = state.女主剧情规划;
    const heroinePlanLines: string[] = [];
    if (heroinePlanSnapshot && (
        (Array.isArray(heroinePlanSnapshot.阶段推进) && heroinePlanSnapshot.阶段推进.length > 0)
        || (Array.isArray(heroinePlanSnapshot.女主条目) && heroinePlanSnapshot.女主条目.length > 0)
        || (Array.isArray(heroinePlanSnapshot.女主互动事件) && heroinePlanSnapshot.女主互动事件.length > 0)
        || (Array.isArray(heroinePlanSnapshot.女主镜头规划) && heroinePlanSnapshot.女主镜头规划.length > 0)
    )) {
        heroinePlanLines.push(`- 女主剧情规划快照（女主规划更新必须在此基础之上维护，未变化的部分原样保留）：${JSON.stringify({
            阶段推进: heroinePlanSnapshot.阶段推进 || [],
            女主条目: heroinePlanSnapshot.女主条目 || [],
            女主互动事件: heroinePlanSnapshot.女主互动事件 || [],
            女主镜头规划: heroinePlanSnapshot.女主镜头规划 || []
        })}`);
    } else {
        heroinePlanLines.push('- 女主剧情规划快照：当前为空（未开启女主规划或尚无剧情线时，女主规划更新返回空对象）');
    }

    const compactCast = bible.核心卡司
        .filter((c) => c.姓名 !== state.角色?.姓名)
        .map((c) => ({
            id: c.id,
            姓名: c.姓名,
            势力与层级: `${c.身份与势力}(L${c.所处层级})`,
            核心诉求: c.真实诉求与利益底线,
            隐藏秘密: c.隐藏秘密,
            当前日程: c.幕后当前日程,
            已登场: c.是否已登场
        }));

    const compactForeshadows = bible.伏笔台账.map((f) => ({
        id: f.id,
        类型: f.类型,
        状态: f.状态,
        表面载体: f.表面载体,
        底层真相: f.底层真相,
        建议回收阶段: f.建议回收阶段,
        触发或回收条件: f.触发或回收条件,
        埋设落点描述: f.埋设落点描述
    }));

    return [
        `现在刚结束第 ${turnIndex} 回合演化，请执行【2.0 统一剧情导演 + 幕后因果推演 + 状态同步】任务。`,
        '',
        '【当前主角与环境快照】',
        `- 已知势力及其对主角的声望（null 表示尚未记录）：${JSON.stringify((state.世界?.势力列表 || []).map(({ ID, 名称, 主角声望 }) => ({ ID, 名称, 主角声望: 主角声望 ?? null })))}`,
        `- 主角：${state.角色?.姓名} | 境界：${state.角色?.境界 || '凡胎境'} | 当前时间：${环境时间转标准串(state.环境)} | 当前地点：${state.环境?.大地点}/${state.环境?.中地点}/${state.环境?.小地点}/${state.环境?.具体地点}`,
        `- 已入档社交人物：${(state.社交 || []).map((n) => `${n.姓名}(关系:${n.关系 || '未知'},好感:${n.好感度 ?? 0},在场:${n.是否在场 !== false})`).join('；') || '暂无'}`,
        '',
        '【2.0 导演圣经核心状态】',
        `- 顶层隐秘秩序：${bible.顶层隐秘秩序}`,
        `- 主角核心困局：${JSON.stringify(bible.主角核心困局)}`,
        `- 当前第 ${bible.当前幕次} 幕：${JSON.stringify(activeAct || {})}`,
        `- 宏观分幕概览：${JSON.stringify(bible.宏观分幕大纲.map((a) => ({ 幕次: a.幕次, 标题: a.标题, 状态: a.当前状态, 跃迁条件: a.跃迁至下一幕条件 })))}`,
        `- 势力暗账摘要：${JSON.stringify(bible.势力暗账.map((f) => ({ id: f.id, 名称: f.名称, 领袖: f.领袖, 裂痕: f.内部裂痕, 暗中图谋: f.真实诉求与暗中图谋 })))}`,
        `- 核心卡司与幕后日程：${JSON.stringify(compactCast)}`,
        `- 伏笔台账：${JSON.stringify(compactForeshadows)}`,
        '- 近期因果轨迹：' + JSON.stringify(bible.动态轨迹记录.slice(-5)),
        ...heroinePlanLines,
        '',
        '【本回合实际发生内容】',
        `- 玩家输入：${playerInput || '(开局初始化)'}`,
        `- 短期记忆：${shortTerm}`,
        '- 完整正文：',
        storyBody,
        '',
        '【你的核心导演职责（与老版不同，严格遵守！）】',
        '1. **事实与逻辑审计**：根据正文提取时间推移分钟数、地点迁移、新登场人物、已有社交人物好感与认知更新、主角得失关键物件或伤势代价（不写战斗数值/拍卖行）。若某件物品在正文中刚拿到但未拆封验证，社交认知里也只写“拿到未拆封信物”，严禁替主角或反派补全未亲眼验证的真相。',
        '2. **伏笔单调进阶审计**：对比正文细节，判断台账里哪些 `FS-xxx` 本回合在正文中**真正出现了**表面载体/线索（`未埋设 -> 已埋设 -> 发酵中 -> 已回收`；状态只能向前推进，不可从“发酵中”倒退回“已埋设”）。严禁虚报未写进正文的伏笔，也严禁在无充分因果的前提下擅自把台账原本锚定在甲处的物件载体（如当铺角落）临时瞬移改写成乙处（如旁人腰间）；若某人已在台前会合主角，勿重复其入场前的旧日程。',
        '3. **核心卡司幕后日程推演（尤其第 2~4 层远端棋手！）**：每回合至少推进 2~3 名**尚未到场**的核心卡司（尤其是 L3~L4 远端掌权派/幕后棋手，确保全盘皆活），将他们的 `行动倒计时回合` 推进 `-1` 并填写 `新目标`/`新推进步骤`。**凡倒计时降为 0 的日程，必须产出 1 条具体可感知的【外溢波及】（追查收网/火并余波/密使抵近/坊市动荡）**；若角色已经到场，请在 `新目标`/`新推进步骤` 中把其日程改写为符合当前场面的新诉求，不要一直卡在过时旧日程上！',
        '4. **积极触发动态重规划（Dynamic Re-planning）**：只要玩家本回合采取了改变预设战术或局面前提的行动（例如：原本定调“潜入救人”，玩家却反客为主持信当面喝退/敲诈强敌、或提前识破埋伏、或抢先改换阵营、或当前据点围困已打破需要转场进入黑市/下一区域），**必须将 `动态重规划.需要重规划` 设为 `true`**，写清 `重规划原因` 并立刻更新 `修订当前幕核心矛盾` 与 `修订当前幕破局路径`；若第 1 幕的初始局部危局已解决或转折到位，请将 `推进到幕次` 推进到 `2`！',
        '5. **签发下回合导演简报 (`下回合导演简报`)**：为主剧情渲染层指定下一回合精准的舞台焦点、必守悬念、下一枚应顺手埋设或发酵的 `伏笔ID` 及其**只演表象不剧透真相的演出方式**，以及在场人物此时真实的心思与绝不能说漏嘴的保密底线。',
        '6. **维护天下大势与女主规划**：当本回合正文或幕后日程推演出**新的远方局势变动**（势力博弈外溢、恩怨发酵、传闻扩散等），写入 `新世界事件`（已爆发的填「进行中」、尚未爆发的填「待执行」+预计时间）。**开局首回合必须产出 2-3 条待执行事件**（远方势力动向、旧怨发酵、商队行程、灾异征兆等，只要与本局世界观和势力关系网自洽即可，不要求与主角直接相关）；此后每回合只要有世界在呼吸的迹象就要继续写入，只有确实毫无动向时才允许返回空数组——连续多回合为空等于忽略了世界的自我运转，必须至少补一条远方动向。同时检查 `女主规划更新`：对照上方的「女主剧情规划快照」，把四个数组（阶段推进/女主条目/女主互动事件/女主镜头规划）的**全量最新状态**整体输出——快照里仍然有效的条目必须原样保留在输出中（可按正文更新其状态），只有确实结束/失效的条目才允许去掉；要清空某个数组就输出空数组 []。**只要本局存在与主角有情感、婚约、师徒暧昧或长期纠葛的女性角色（核心卡司、势力成员、正文已登场者都算），就必须为每人建立女主条目并把「阶段推进 / 女主条目 / 女主互动事件 / 女主镜头规划」写实**，不得因为「还没发展到那一步」就整块留空——红颜卷宗需要展示这些人的关系现状与下一步走向。每条 `女主互动事件` 的 `触发条件 / 阻断条件 / 成功结果 / 失败结果` 都必须各写至少 1 条可直接判定的具体内容（谁、在哪、做到什么算成；什么情况让事件作废或延期），禁止留空数组或写「暂无 / 待定 / 视情况」这类占位；`前置条件` 若确实没有门槛可留空数组。只有确实没有任何女性关系线、或女主规划未开启时才返回空对象，严禁虚构与正文无关的女主事件。',
        '',
        '可选「交易资产初见」：仅当正文明确盘点该人物自己的全部现款或展示真实随身物品，才提供 { "依据": "逐字引用正文", "余额Base": 整数, "背包": [{"名称":"正文中的物品","数量":1}] }。余额以' + params.tradeUnit + '计。未提及余额就省略，不能把某件商品的价格、要价、预算或付掉的一笔钱当余额；不能按身份或境界编造资产。已经在情境交易面板成交的货币、物件和好感不可再次结算。',
        '请只输出 `<thinking>`（可选）与一个合法 `<导演更新JSON>...</导演更新JSON>`（严禁输出额外闲聊）：',
        '{',
        '  "环境变更": { "推进分钟数": 30, "大地点": "", "中地点": "", "小地点": "", "具体地点": "精确到最底层的房间/子地点名称，推荐写成「场所 > 房间」（若在室内或半封闭区域切勿只填外层场所名）", "时间叙述": "" },',
        '  "主角变化": { "境界": "", "金钱变化BaseAmount": 0, "获得物品": [{ "名称": "...", "数量": 1 }], "失去物品": [{ "名称": "...", "数量": 1 }], "状态或伤势变化": "" },',
        '  "势力声望更新": [{ "势力ID": "快照中的ID", "主角声望": 20, "依据": "逐字摘录本回合正文中该组织公开奖惩、通缉、接纳主角或改变对其态度的原句" }],',
        '  "已知局外人物": [{ "姓名": "公开姓名或唯一称呼", "依据": "包含该称呼、能说明其持续牵涉当前事件的一句正文原文", "身份": "可选，仅填原文里的身份" }],',
        '  "社交人物更新": [',
        '    { "姓名": "...", "性别": "女|男", "身份": "...", "关系": "...", "好感度变化": 5, "是否在场": true, "当前位置": "精确到所在房间或具体地点（同处一室可与环境具体地点一致）", "核心性格特征": "...", "新增记忆": "一句话客观记录她眼中本回合发生的事（严禁写入幕后剧透）" }',
        '  ],',
        '  "伏笔迁移": [',
        '    { "id": "FS-001", "nextStatus": "已埋设|发酵中|已回收|已改线", "落点描述": "具体在正文中靠什么细节落地" }',
        '  ],',
        '  "新增伏笔": [',
        '    { "类型": "物件|流言|人物怪癖|前史旧案|地理异象|身份暗桩", "表面载体": "...", "底层真相": "...", "知情人": ["..."], "盲区人物": ["..."], "建议回收阶段": "...", "触发或回收条件": "..." }',
        '  ],',
        '  "幕后人物推进": [',
        '    { "id": "CAST-002", "行动倒计时变化": -1, "新目标": "可选：若角色已转换阶段或到场则更新其新目标，否则留空", "新推进步骤": "...", "触发外溢波及": "仅当倒计时归零或触发阈值时填一条真实可感知的波及结果，否则留空字符串" }',
        '  ],',
        '  "新世界事件": [',
        '    { "事件名": "...", "类型": "势力博弈|恩怨纠葛|资源争夺|秘闻传闻|天象异变", "事件说明": "...", "发生时机": "进行中（已经开始影响局势）或 待执行（尚未爆发，含预计执行时间如 3:01:02:18:30）", "当前进展或执行后影响": "...", "关联人物": ["..."], "关联势力": ["..."], "关联地点": ["..."], "主角参与度": 0.3 }',
        '  ],',
        '  "女主规划更新": {',
        '    "阶段推进": [{ "阶段名": "...", "阶段目标": ["..."], "主推女主": ["..."], "次推女主": ["..."], "禁止越级对象": ["..."], "关联剧情任务": ["..."], "阶段完成判定": ["..."], "切换条件": ["..."] }],',
        '    "女主条目": [{ "女主姓名": "...", "类型": "青梅|红颜|知己|敌意|未知", "当前关系状态": "...", "当前阶段": "...", "已成立事实": ["..."], "阶段目标": ["..."], "推进方式": ["..."], "阻断因素": ["..."], "允许突破条件": ["..."], "失败后回退": ["..."] }],',
        '    "女主互动事件": [{ "女主姓名": "...", "事件名": "...", "事件说明": "...", "计划触发时间": "如 3:01:02:18:30", "最早触发时间": "", "最晚触发时间": "", "前置条件": ["..."], "触发条件": ["..."], "阻断条件": ["..."], "成功结果": ["..."], "失败结果": ["..."], "关联剧情任务": ["..."], "当前状态": "待触发|进行中|已完成|已过期" }],',
        '    "女主镜头规划": [{ "女主姓名": "...", "镜头标题": "...", "镜头内容": "...", "触发时间": "...", "触发条件": ["..."], "关联事件": ["..."], "关联剧情任务": ["..."], "沉淀内容": ["..."], "当前状态": "..." }]',
        '  },',
        '  "动态重规划": {',
        '    "需要重规划": false,',
        '    "重规划原因": "",',
        '    "推进到幕次": null,',
        '    "修订当前幕核心矛盾": "仅当玩家破局重塑主轴时填写（须保持玩家视角可读，严禁写入未回收伏笔底层真相）",',
        '    "修订当前幕破局路径": "",',
        '    "因果偏移摘要": "一句话总结本回合对全局走势的推力或偏转"',
        '  },',
        '  "下回合导演简报": {',
        '    "本回合舞台焦点": "...",',
        '    "必须守住的悬念或冲突": "...",',
        '    "待埋或推进伏笔ID": "FS-002",',
        '    "待埋伏笔演出方式": "怎么不动声色地露出表面载体，绝不点破真相",',
        '    "即将落地的外溢世界波及": ["..."],',
        '    "在场人物私密动向提示": [',
        '      { "姓名": "...", "内心真实算计": "...", "本回合绝不能透露": "..." }',
        '    ],',
        '    "下一拍预计走向": "..."',
        '  }',
        '}',
        '势力声望更新只写对主角态度有明确变化的组织，当前终值为 -100 到 100 的整数，正为好感，负为敌意，0 为中立。没有正文依据就返回空数组，保留未知。NPC 个人好感、门派贡献和势力之间的关系不代表主角声望。',
        '已知局外人物写入专用清单，现场新人物另写入社交人物更新。' + 公开局外人物审计规则
    ].join('\n');
};

export const 执行导演后处理V2 = async (params: {
    state: StoryV2EngineState;
    apiConfig: 当前可用接口结构;
    storyResponse: GameResponse;
    playerInput: string;
    openingConfig?: OpeningConfig;
    signal?: AbortSignal;
    stream?: boolean;
    onDelta?: (delta: string, accumulated: string) => void;
}): Promise<DirectorPostTurnResult> => {
    const t0 = Date.now();
    // 圣经先规范化再使用。调用方传入的圣经可能来自旧存档或只写了部分字段的对象
    // （truthy 但缺 核心卡司/伏笔台账 等数组字段），直接使用会在下方构建提示词的
    // 核心卡司.filter 处抛 `Cannot read properties of undefined (reading 'filter')`，
    // 整段导演推演（含并入的动态世界 / 规划分析）随之全红。
    // 真实 AI 回放实测：这是「开局导演推演 reading 'filter'」的触发点，
    // 与女主规划合并处同名报错是两个不同的崩点。规范化只补齐缺失的数组/对象字段，已有内容原样保留。
    const state = { ...params.state, directorBible: 规范化导演圣经(params.state?.directorBible) };
    const { apiConfig, storyResponse, playerInput, openingConfig, signal, onDelta } = params;
    const storyBody = 提取响应正文文本(storyResponse);
    const shortTerm = (storyResponse.shortTerm || '').trim() || storyBody.slice(0, 140);

    const prompt = 构建导演后处理提示词({
        tradeUnit: 获取交易币制(openingConfig, state.角色).label,
        state,
        turnIndex: state.turnIndex,
        playerInput,
        storyBody,
        shortTerm
    });

    const messages: 通用消息[] = 规范化文本补全消息链([
        {
            role: 'system',
            content: '你是《墨色江湖 2.0》的中央剧情导演兼因果演化引擎。你掌握全局隐秘圣经与人物认知隔离表，负责在每回合正文之后审计伏笔、推进跨层级人物幕后行动、动态重规划剧情脉络并生成下回合演化简报。只输出合法 JSON（包裹在 <导演更新JSON> 标签内）。'
        },
        { role: 'user', content: prompt }
    ], { 保留System: true, 合并同角色: false });

    const contextChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    const rawText = await 请求模型文本(apiConfig, messages, {
        temperature: 0.35,
        signal,
        streamOptions: { stream: params.stream !== false, onDelta }
    });

    const safeRawText = typeof rawText === 'string'
        ? rawText
        : (typeof (rawText as any)?.text === 'string' ? (rawText as any).text : '');
    const extractedJsonTag = 提取首个标签内容(safeRawText, '导演更新JSON', { 兼容错误闭合: true });
    const jsonBlock = (extractedJsonTag || safeRawText)
        .replace(/^```(?:json|JSON)?\s*/g, '')
        .replace(/\s*```$/g, '')
        .trim();
    const parseResult = parseJsonWithRepair<Record<string, any>>(jsonBlock);
    if (!parseResult.value || typeof parseResult.value !== 'object' || Array.isArray(parseResult.value)) {
        throw Object.assign(new Error(`2.0 导演后处理 JSON 解析失败：${parseResult.error || '返回内容无法解析为合法对象'}`), {
            rawText: safeRawText
        });
    }
    const parsed = parseResult.value;

    // Clone mutable buffers
    const nextBible: DirectorWorldBible = JSON.parse(JSON.stringify(state.directorBible));
    const nextEnv = 规范化环境信息(JSON.parse(JSON.stringify(state.环境)));
    let nextRole = JSON.parse(JSON.stringify(state.角色));
    let nextSocial: any[] = JSON.parse(JSON.stringify(state.社交 || []));
    const nextWorld: StoryV2EngineState['世界'] = JSON.parse(JSON.stringify(state.世界));
    const nextWorldEvents = [...(state.世界大事 || [])];

    if (Array.isArray(parsed.势力声望更新)) {
        for (const update of parsed.势力声望更新) {
            const score = update?.主角声望;
            const evidence = typeof update?.依据 === 'string' ? update.依据.trim() : '';
            if (!Number.isInteger(score) || Math.abs(score) > 100 || !evidence || !storyBody.includes(evidence)) continue;
            const faction = nextWorld.势力列表?.find(item => item.ID === update.势力ID);
            if (faction) faction.主角声望 = score;
        }
    }

    // 1. Environment & Time (support full location hierarchy while keeping unchanged layers)
    const envPatch = parsed.环境变更 || {};
    const prevSpecificPlace = (nextEnv.具体地点 || '').trim();
    const curCanon = 环境时间转标准串(nextEnv) || state.gameInitialTime || '1:01:01:06:00';
    const rawMins = Number(envPatch.推进分钟数);
    const addMins = Number.isFinite(rawMins) && rawMins >= 0 ? rawMins : 20;
    const nextCanon = 推进标准时间分钟(curCanon, addMins);
    nextEnv.时间 = nextCanon;
    if (typeof envPatch.大地点 === 'string' && envPatch.大地点.trim()) nextEnv.大地点 = envPatch.大地点.trim();
    if (typeof envPatch.中地点 === 'string' && envPatch.中地点.trim()) nextEnv.中地点 = envPatch.中地点.trim();
    if (typeof envPatch.小地点 === 'string' && envPatch.小地点.trim()) nextEnv.小地点 = envPatch.小地点.trim();
    if (typeof envPatch.具体地点 === 'string' && envPatch.具体地点.trim()) nextEnv.具体地点 = envPatch.具体地点.trim();
    const specificPlaceMoved = Boolean(nextEnv.具体地点 && nextEnv.具体地点 !== prevSpecificPlace);
    const fullLocationPath = 构建环境位置路径(nextEnv);

    // 2. Protagonist factual updates (currency delta + stackable items)
    const rolePatch = parsed.主角变化 || {};
    if (typeof rolePatch.境界 === 'string' && rolePatch.境界.trim()) {
        nextRole.境界 = rolePatch.境界.trim();
    }
    if (typeof rolePatch.状态或伤势变化 === 'string' && rolePatch.状态或伤势变化.trim()) {
        nextRole.当前状况 = rolePatch.状态或伤势变化.trim();
    }
    const moneyDelta = Number(rolePatch.金钱变化BaseAmount ?? rolePatch.金钱变化);
    if (Number.isFinite(moneyDelta) && moneyDelta !== 0) {
        nextRole = 变更角色货币BaseAmount(nextRole, Math.trunc(moneyDelta), {
            runtimeProfile: openingConfig?.modeRuntimeProfile,
            仙侠模式: 推断单位仙侠(nextRole) || /仙侠|玄幻/.test(String(openingConfig?.题材模式 || ''))
        });
    }
    const 解析物品变更项 = (rawItem: unknown): { name: string; count: number; type?: string; desc?: string } | null => {
        if (typeof rawItem === 'string') {
            const name = rawItem.trim();
            return name ? { name, count: 1 } : null;
        }
        if (rawItem && typeof rawItem === 'object') {
            const name = typeof (rawItem as any).名称 === 'string' ? (rawItem as any).名称.trim() : '';
            if (!name) return null;
            const count = Math.floor(Number((rawItem as any).数量 ?? 1));
            if (!Number.isSafeInteger(count) || count < 1) return null;
            const type = typeof (rawItem as any).类型 === 'string' ? (rawItem as any).类型.trim() : undefined;
            const desc = typeof (rawItem as any).描述 === 'string' ? (rawItem as any).描述.trim() : undefined;
            return { name, count, type, desc };
        }
        return null;
    };
    if (Array.isArray(rolePatch.获得物品)) {
        nextRole.物品列表 = Array.isArray(nextRole.物品列表) ? nextRole.物品列表 : [];
        for (const rawEntry of rolePatch.获得物品) {
            const item = 解析物品变更项(rawEntry);
            if (!item) continue;
            const existing = nextRole.物品列表.find((x: any) => (x?.名称 || x) === item.name);
            if (existing && typeof existing === 'object') {
                const curCount = Math.max(1, Number(existing.堆叠数量 ?? existing.数量) || 1);
                existing.数量 = curCount + item.count;
                if ('堆叠数量' in existing) existing.堆叠数量 = curCount + item.count;
            } else {
                const { 类型, 描述 } = 推断物品默认类型与描述(item.name, item.type, item.desc);
                nextRole.物品列表.push({
                    名称: item.name,
                    类型,
                    数量: item.count,
                    堆叠数量: item.count,
                    描述
                });
            }
        }
    }
    if (Array.isArray(rolePatch.失去物品) && Array.isArray(nextRole.物品列表)) {
        for (const rawEntry of rolePatch.失去物品) {
            const item = 解析物品变更项(rawEntry);
            if (!item) continue;
            const idx = nextRole.物品列表.findIndex((x: any) => (x?.名称 || x) === item.name);
            if (idx < 0) continue;
            const target = nextRole.物品列表[idx];
            if (target && typeof target === 'object') {
                const curCount = Math.max(1, Number(target.堆叠数量 ?? target.数量) || 1);
                const left = curCount - item.count;
                if (left > 0) {
                    target.数量 = left;
                    if ('堆叠数量' in target) target.堆叠数量 = left;
                } else {
                    nextRole.物品列表.splice(idx, 1);
                }
            } else {
                nextRole.物品列表.splice(idx, 1);
            }
        }
    }

    // 3. Social updates (strictly public/grounded fields, NO leaking 隐藏秘密)
    const presentSpeakers = new Set((storyResponse.logs || []).map(log => normalizeNpcNameKey(log.sender)));
    const sceneNarration = (storyResponse.logs || []).filter(log => log.sender === '旁白').map(log => log.text).join('\n');
    const offscreenUpdates = Array.isArray(parsed.已知局外人物) ? [...parsed.已知局外人物] : [];
    if (Array.isArray(parsed.社交人物更新)) {
        for (const upd of parsed.社交人物更新) {
            const name = typeof upd?.姓名 === 'string' ? upd.姓名.trim() : '';
            if (!name || name === nextRole.姓名) continue;
            const idx = nextSocial.findIndex((n) => n?.姓名 === name);
            const presence = 判断NPC本回合是否在场({ 姓名: name }, sceneNarration, presentSpeakers);
            const inScene = presence ?? (旁白有现场行动(sceneNarration, name)
                || (upd.是否在场 === true && textMentionsNpcName(sceneNarration, name)));
            if (idx < 0 || nextSocial[idx].来源 === '正文提及') {
                if (!textMentionsNpcName(storyBody, name)) continue;
                if (upd.是否在场 === false || !inScene) {
                    offscreenUpdates.push(upd);
                    continue;
                }
            }
            const deltaFav = Number.isFinite(Number(upd.好感度变化)) ? Number(upd.好感度变化) : 0;
            const newMem = typeof upd.新增记忆 === 'string' && upd.新增记忆.trim() ? upd.新增记忆.trim() : '';
            const updPos = typeof upd.当前位置 === 'string' && upd.当前位置.trim() ? upd.当前位置.trim() : '';
            if (idx >= 0) {
                const cur = nextSocial[idx];
                if (cur.来源 === '正文提及' && inScene) {
                    cur.是否在场 = true;
                    if (cur.关系 === '已闻其名') cur.关系 = '初识';
                    if (cur.关系状态 === '已闻其名') cur.关系状态 = '初识';
                }
                if (typeof upd.身份 === 'string' && upd.身份.trim()) cur.身份 = upd.身份.trim();
                if (typeof upd.关系 === 'string' && upd.关系.trim()) cur.关系 = upd.关系.trim();
                if (typeof upd.是否在场 === 'boolean') cur.是否在场 = upd.是否在场;
                if (typeof upd.核心性格特征 === 'string' && upd.核心性格特征.trim()) cur.核心性格特征 = upd.核心性格特征.trim();
                if (updPos) {
                    cur.当前位置 = updPos;
                    cur.当前地点 = updPos;
                    cur.位置路径 = cur.是否在场 === true && updPos === nextEnv.具体地点 ? fullLocationPath : updPos;
                } else if (cur.是否在场 === true && specificPlaceMoved && nextEnv.具体地点) {
                    cur.当前位置 = nextEnv.具体地点;
                    cur.当前地点 = nextEnv.具体地点;
                    if (fullLocationPath) cur.位置路径 = fullLocationPath;
                }
                cur.好感度 = Math.max(-100, Math.min(100, (Number(cur.好感度) || 0) + deltaFav));
                if (newMem) {
                    cur.记忆 = Array.isArray(cur.记忆) ? cur.记忆 : [];
                    cur.记忆.push(`【${nextCanon}】${newMem}`);
                    if (cur.记忆.length > 20) cur.记忆 = cur.记忆.slice(-20);
                }
            } else {
                const initPos = updPos || (upd.是否在场 !== false ? nextEnv.具体地点 : '');
                nextSocial.push({
                    id: 生成NPC稳定ID(name, nextSocial, `NPC-${String(nextSocial.length + 1).padStart(3, '0')}`),
                    姓名: name,
                    性别: upd.性别 || '女',
                    身份: upd.身份 || '未知人物',
                    关系: upd.关系 || '初识',
                    好感度: Math.max(-100, Math.min(100, 30 + deltaFav)),
                    是否在场: upd.是否在场 !== false,
                    ...(initPos ? {
                        当前位置: initPos,
                        当前地点: initPos,
                        位置路径: upd.是否在场 !== false && initPos === nextEnv.具体地点 ? fullLocationPath : initPos
                    } : {}),
                    核心性格特征: upd.核心性格特征 || '深浅莫测',
                    简介: upd.核心性格特征 || upd.身份 || '',
                    记忆: newMem ? [`【${nextCanon}】${newMem}`] : []
                });
            }
            if (upd.交易资产初见) {
                const targetIdx = idx >= 0 ? idx : nextSocial.length - 1;
                nextSocial[targetIdx] = 首次登记NPC交易资产(nextSocial[targetIdx], upd.交易资产初见, storyBody, openingConfig, nextRole);
            }
            if (upd.是否在场 !== false && inScene) {
                const castObj = nextBible.核心卡司.find((c) => c.姓名 === name);
                if (castObj) castObj.是否已登场 = true;
            }
        }
    }
    nextSocial = 补录公开局外人物({ social: nextSocial, logs: storyResponse.logs || [], playerName: nextRole.姓名,
        directorBible: nextBible, tasks: state.任务列表, updates: offscreenUpdates });
    // 世界演变已经建档的活跃 NPC 也要进社交，否则正文里出现他们的裸名时既没有悬浮标签也点不开档案。
    nextSocial = 补录活跃NPC档案({ social: nextSocial,
        活跃NPC列表: (state?.世界 as any)?.活跃NPC列表, playerName: nextRole.姓名 });
    nextSocial = 同步在场NPC当前位置(规范化社交列表(nextSocial, { 合并同名: false }), nextEnv);

    // 4. Foreshadowing Ledger Updates (monotonic progression: 未埋设(0) < 已埋设(1) < 发酵中(2) < 已回收/已改线(3))
    const 伏笔状态阶位: Record<ForeshadowingStatus, number> = {
        '未埋设': 0,
        '已埋设': 1,
        '发酵中': 2,
        '已回收': 3,
        '已改线': 3
    };
    const plantedForeshadows: string[] = [];
    const fermentedForeshadows: string[] = [];
    const paidOffForeshadows: string[] = [];
    if (Array.isArray(parsed.伏笔迁移)) {
        for (const item of parsed.伏笔迁移) {
            const id = typeof item?.id === 'string' ? item.id.trim() : '';
            const fsItem = nextBible.伏笔台账.find((f) => f.id === id);
            if (!fsItem) continue;
            const nextStatus = item.nextStatus as ForeshadowingStatus;
            const curRank = 伏笔状态阶位[fsItem.状态] ?? 0;
            const targetRank = 伏笔状态阶位[nextStatus] ?? 0;
            const desc = typeof item.落点描述 === 'string' ? item.落点描述.trim() : '';
            if (targetRank < curRank) {
                // Never downgrade e.g. 发酵中 back to 已埋设; just append evidence if non-empty
                if (desc) fsItem.埋设落点描述 = [fsItem.埋设落点描述, desc].filter(Boolean).join('；');
                if (curRank === 2) fermentedForeshadows.push(`${fsItem.id}:${fsItem.表面载体}`);
                continue;
            }
            if (nextStatus === '已埋设') {
                if (curRank === 0) {
                    fsItem.状态 = '已埋设';
                    fsItem.埋设回合 = state.turnIndex;
                    if (desc) fsItem.埋设落点描述 = desc;
                    plantedForeshadows.push(`${fsItem.id}:${fsItem.表面载体}`);
                } else if (desc && !fsItem.埋设落点描述?.includes(desc)) {
                    fsItem.埋设落点描述 = [fsItem.埋设落点描述, desc].filter(Boolean).join('；');
                }
            } else if (nextStatus === '发酵中') {
                fsItem.状态 = '发酵中';
                if (fsItem.埋设回合 === undefined) fsItem.埋设回合 = state.turnIndex;
                if (desc) fsItem.埋设落点描述 = [fsItem.埋设落点描述, desc].filter(Boolean).join('；');
                fermentedForeshadows.push(`${fsItem.id}:${fsItem.表面载体}`);
            } else if (nextStatus === '已回收' && fsItem.状态 !== '已回收') {
                fsItem.状态 = '已回收';
                fsItem.回收回合 = state.turnIndex;
                if (desc) fsItem.回收落点描述 = desc;
                paidOffForeshadows.push(`${fsItem.id}:${fsItem.表面载体}`);
            } else if (nextStatus === '已改线' && fsItem.状态 !== '已回收') {
                fsItem.状态 = '已改线';
                if (desc) fsItem.触发或回收条件 = desc;
            }
        }
    }
    if (Array.isArray(parsed.新增伏笔)) {
        for (const nf of parsed.新增伏笔.slice(0, 1)) {
            if (typeof nf?.表面载体 === 'string' && nf.表面载体.trim() && typeof nf?.底层真相 === 'string' && nf.底层真相.trim()) {
                const existingIds = new Set(nextBible.伏笔台账.map(entry => entry.id));
                let seq = nextBible.伏笔台账.length + 1;
                while (existingIds.has(`FS-${String(seq).padStart(3, '0')}`)) seq++;
                const newId = `FS-${String(seq).padStart(3, '0')}`;
                nextBible.伏笔台账.push({
                    id: newId,
                    类型: nf.类型 || '物件',
                    表面载体: nf.表面载体.trim(),
                    底层真相: nf.底层真相.trim(),
                    知情人: Array.isArray(nf.知情人) ? nf.知情人 : [],
                    盲区人物: Array.isArray(nf.盲区人物) ? nf.盲区人物 : [nextRole.姓名],
                    建议埋设阶段: `第${state.turnIndex}回合顺水埋设`,
                    建议回收阶段: nf.建议回收阶段 || '后续幕次',
                    触发或回收条件: nf.触发或回收条件 || '等待发酵碰撞',
                    状态: '已埋设',
                    埋设回合: state.turnIndex
                });
                plantedForeshadows.push(`${newId}:${nf.表面载体.trim()}`);
            }
        }
    }

    // 5. Offscreen Cast Agenda Stepping & Causal Spillover
    const offscreenSpillovers: string[] = [];
    const newOngoingEvents: 世界进行中事件结构[] = Array.isArray(nextWorld.进行中事件) ? [...nextWorld.进行中事件] : [];
    if (Array.isArray(parsed.幕后人物推进)) {
        for (const tick of parsed.幕后人物推进) {
            const cast: DirectorCharacterProfile | undefined = nextBible.核心卡司.find(
                (c) => c.id === tick?.id || c.姓名 === tick?.姓名
            );
            if (!cast) continue;
            const delta = Number.isFinite(Number(tick.行动倒计时变化)) ? Number(tick.行动倒计时变化) : -1;
            cast.幕后当前日程.行动倒计时回合 = Math.max(0, (cast.幕后当前日程.行动倒计时回合 || 0) + delta);
            if (typeof tick.新目标 === 'string' && tick.新目标.trim()) {
                cast.幕后当前日程.当前目标 = tick.新目标.trim();
            }
            if (typeof tick.新推进步骤 === 'string' && tick.新推进步骤.trim()) {
                cast.幕后当前日程.正在推进的步骤 = tick.新推进步骤.trim();
            }
            const spillover = typeof tick.触发外溢波及 === 'string' ? tick.触发外溢波及.trim() : '';
            if (spillover) {
                cast.幕后当前日程.已触发影响.push(spillover);
                offscreenSpillovers.push(`【${cast.姓名}/${cast.身份与势力}】${spillover}`);
                nextWorldEvents.push(`[${nextCanon}] ${cast.姓名}行动外溢：${spillover}`);
                newOngoingEvents.push({
                    事件名: `${cast.姓名}引发的变局`,
                    类型: '势力博弈外溢',
                    事件说明: spillover,
                    开始时间: nextCanon,
                    预计结束时间: 推进标准时间分钟(nextCanon, 360),
                    当前进展: cast.幕后当前日程.正在推进的步骤,
                    已产生影响: [spillover],
                    关联人物: [cast.姓名],
                    关联势力: cast.身份与势力 ? [cast.身份与势力] : [],
                    关联地点: [],
                    当前状态: '正在发酵'
                } as any);
                // Reset next countdown phase cleanly
                if (cast.幕后当前日程.行动倒计时回合 <= 0) {
                    cast.幕后当前日程.行动倒计时回合 = 2;
                }
            }
        }
    }
    nextWorld.进行中事件 = newOngoingEvents.slice(-8);
    nextWorld.拍卖行待投放物品 = [];

    // 5.4 到期世界池确定性维护（必须先于 5.5 的待执行->进行中升级）：
    // 玩家反馈「只有风云会自动更新，群英和史册不动」。导演 5.5 只把待执行事件推到进行中，
    // 进行中->已结算->江湖史册与活跃 NPC 到期都等模型自觉写命令，模型通常不写。
    // 这里对「时间已到 / 已显式标记入史册」这类有硬证据的迁移做确定性兜底，
    // 不凭空生成事件、不伪造 NPC 结算结果；世界演变模型仍然可以补充叙事细节。
    // 放在 5.5 之前，避免把本回合刚升级为进行中的事件在同一回合又结算掉。
    // 传 nextCanon 标准时间串，不传 nextEnv：环境对象的「时间」字段在
    // 结构化时间规范化里不一定能被读出，会静默变成 0 变更。
    const 维护结果 = 维护到期世界池(nextWorld, nextCanon);
    if (维护结果.变更数量 > 0) {
        Object.assign(nextWorld, 维护结果.world);
        for (const line of 维护结果.迁移摘要) nextWorldEvents.push(`[${nextCanon}] ${line}`);
    }

    // 5.5 Director-authored world events & heroine plan (2.0 取代旧队列 world/planning 阶段的产出职责)
    // 待执行事件到期规则（确定性迁移，不依赖模型自觉）：
    // 计划/最早执行时间已到达的旧待执行事件，在导演回合直接升级为「进行中」（正在发酵），
    // 并挂到 `分析世界到期触发` 可见的预计结束时间上——它后续要么被正文结算，
    // 要么按进行中事件的到期规则进入【到期触发摘要】交给导演/世界演变处理，
    // 不再无限期停留在待执行队列里、也不会被 slice(-10) 裁剪前悄然丢弃。
    const pendingEventPool: 世界待执行事件结构[] = [];
    let directorAddedEventCount = 0;
    {
        // 与 worldEvolutionUtils 的 任意时间转排序值 同口径：规范化后折算成可比较分钟数
        const 时间排序值 = (raw: unknown): number | null => {
            const canonical = typeof raw === 'string' ? normalizeCanonicalGameTime(raw.trim()) : null;
            if (!canonical) return null;
            const m = canonical.match(/^(\d{1,6}):(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
            if (!m) return null;
            return ((((Number(m[1]) * 12) + Number(m[2])) * 31 + Number(m[3])) * 24 + Number(m[4])) * 60 + Number(m[5]);
        };
        const nowSort = 时间排序值(nextCanon);
        const 迁移到期事件 = (evt: any): 'keep' | 'promote' | 'expire' => {
            if (!evt || typeof evt !== 'object') return 'keep';
            const candidates = [evt?.计划执行时间, evt?.最早执行时间].map((t) => 时间排序值(t)).filter((v) => v !== null);
            if (candidates.length === 0) return 'keep';
            const dueSort = Math.min(...candidates);
            if (nowSort === null || dueSort === null) return 'keep';
            // 未到期 → 留在待执行队列；已到期 → 升级为进行中；超过最晚执行时间太久（>2 天）→ 直接过期结算
            const lateSort = 时间排序值(evt?.最晚执行时间);
            if (lateSort !== null && nowSort > lateSort + 2880) return 'expire';
            return nowSort >= dueSort ? 'promote' : 'keep';
        };
        const oldPending = Array.isArray(nextWorld.待执行事件) ? [...nextWorld.待执行事件] : [];
        for (const evt of oldPending) {
            const verdict = 迁移到期事件(evt);
            if (verdict === 'keep') {
                pendingEventPool.push(evt);
                continue;
            }
            directorAddedEventCount += 1;
            if (verdict === 'expire') {
                nextWorldEvents.push(`[${nextCanon}] 待执行事件「${typeof evt?.事件名 === 'string' ? evt.事件名 : '未知'}」超过最晚执行时间，已失效。`);
                continue;
            }
            // promote：确定性升级为进行中事件，预计结束时间从到期时间再推 12h，保证到期摘要能看到它
            const desc = typeof evt?.事件说明 === 'string' && evt.事件说明.trim() ? evt.事件说明.trim() : '事件开始执行';
            const dueCanon = (typeof evt?.计划执行时间 === 'string' && normalizeCanonicalGameTime(evt.计划执行时间)) || nextCanon;
            newOngoingEvents.push({
                事件名: typeof evt?.事件名 === 'string' ? evt.事件名 : '未命名事件',
                类型: typeof evt?.类型 === 'string' && evt.类型.trim() ? evt.类型.trim() : '势力博弈外溢',
                事件说明: desc,
                开始时间: dueCanon,
                预计结束时间: 推进标准时间分钟(dueCanon, 720),
                当前进展: desc,
                已产生影响: Array.isArray(evt?.执行后影响) ? evt.执行后影响.slice(0, 1) : [],
                关联人物: Array.isArray(evt?.关联人物) ? evt.关联人物 : [],
                关联势力: Array.isArray(evt?.关联势力) ? evt.关联势力 : [],
                关联地点: Array.isArray(evt?.关联地点) ? evt.关联地点 : [],
                关联分解组: [],
                关联分歧线: [],
                主角参与度: Number.isFinite(Number(evt?.主角参与度)) ? Math.max(0, Math.min(1, Number(evt?.主角参与度))) : 0.3,
                当前状态: '正在发酵'
            } as 世界进行中事件结构);
        }
    }
    if (Array.isArray(parsed.新世界事件)) {
        for (const evt of parsed.新世界事件.slice(0, 3)) {
            const name = typeof evt?.事件名 === 'string' ? evt.事件名.trim() : '';
            const desc = typeof evt?.事件说明 === 'string' ? evt.事件说明.trim() : '';
            if (!name || !desc) continue;
            const isOngoing = String(evt?.发生时机 || '').includes('进行中');
            const toArr = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()) : [];
            const participation = Number(evt?.主角参与度);
            const safeParticipation = Number.isFinite(participation) ? Math.max(0, Math.min(1, participation)) : 0.3;
            if (isOngoing) {
                newOngoingEvents.push({
                    事件名: name,
                    类型: typeof evt?.类型 === 'string' && evt.类型.trim() ? evt.类型.trim() : '势力博弈外溢',
                    事件说明: desc,
                    开始时间: nextCanon,
                    预计结束时间: 推进标准时间分钟(nextCanon, 720),
                    当前进展: typeof evt?.当前进展或执行后影响 === 'string' && evt.当前进展或执行后影响.trim()
                        ? evt.当前进展或执行后影响.trim()
                        : desc,
                    已产生影响: toArr(evt?.当前进展或执行后影响).slice(0, 1),
                    关联人物: toArr(evt?.关联人物),
                    关联势力: toArr(evt?.关联势力),
                    关联地点: toArr(evt?.关联地点),
                    关联分解组: [],
                    关联分歧线: [],
                    主角参与度: safeParticipation,
                    当前状态: '正在发酵'
                } as 世界进行中事件结构);
            } else {
                const rawPlanned = typeof evt?.当前进展或执行后影响 === 'string' ? evt.当前进展或执行后影响.trim() : '';
                // 导演可能在「发生时机」里给出预计执行时间（如 "待执行（3:01:02:18:30）"），
                // 必须提取并采纳为计划/最早执行时间，而不是一律回落到当前时间。
                const rawTiming = typeof evt?.发生时机 === 'string' ? evt.发生时机 : '';
                const plannedTimeMatch = rawTiming.match(/(\d{1,6}:\d{1,2}:\d{1,2}:\d{1,2}:\d{1,2})/);
                const plannedCanon = plannedTimeMatch ? normalizeCanonicalGameTime(plannedTimeMatch[1]) : null;
                const plannedStructured = plannedCanon ? 标准时间串转结构化(plannedCanon) : null;
                // 按年/月/日/时/分逐字段比较，不用字符串比较——年份不补零时
                // "10:01..." < "9:12..." 会被误判成过去时间（跨年位数变化时双向都可能误判）。
                const nextStructured = 标准时间串转结构化(nextCanon);
                const 判断预计时间在未来 = (plannedStructured && nextStructured)
                    ? (
                        plannedStructured.年 !== nextStructured.年 ? plannedStructured.年 > nextStructured.年
                            : plannedStructured.月 !== nextStructured.月 ? plannedStructured.月 > nextStructured.月
                                : plannedStructured.日 !== nextStructured.日 ? plannedStructured.日 > nextStructured.日
                                    : plannedStructured.时 !== nextStructured.时 ? plannedStructured.时 > nextStructured.时
                                        : plannedStructured.分 > nextStructured.分
                    )
                    : false;
                const basePendingTime = 判断预计时间在未来 ? plannedCanon! : nextCanon;
                pendingEventPool.push({
                    事件名: name,
                    类型: typeof evt?.类型 === 'string' && evt.类型.trim() ? evt.类型.trim() : '势力博弈外溢',
                    事件说明: desc,
                    计划执行时间: basePendingTime,
                    最早执行时间: basePendingTime,
                    最晚执行时间: 推进标准时间分钟(basePendingTime, 1440),
                    前置条件: [],
                    触发条件: rawPlanned ? [rawPlanned] : [],
                    阻断条件: [],
                    执行后影响: rawPlanned ? [rawPlanned] : [],
                    错过后影响: [],
                    关联人物: toArr(evt?.关联人物),
                    关联势力: toArr(evt?.关联势力),
                    关联地点: toArr(evt?.关联地点),
                    关联分解组: [],
                    关联分歧线: [],
                    当前状态: '待执行',
                    主角参与度: safeParticipation
                } as 世界待执行事件结构);
            }
            directorAddedEventCount += 1;
        }
    }
    // 旧待执行事件的到期迁移/过期也可能改写两个队列（即使导演本回合没产出新事件），
    // 因此 slice 收口必须无条件执行，不能只在 directorAddedEventCount > 0 时写回。
    nextWorld.进行中事件 = newOngoingEvents.slice(-8);
    nextWorld.待执行事件 = pendingEventPool.slice(-10);

    // 5.6 Heroine plan full-state refresh (导演统一产出，替代旧队列规划分析的女主命令)
    // 合并语义（与提示词第 6 职责对齐）：键存在即全量采纳——显式空数组 [] 表示导演确认清空；
    // 键缺失（undefined）才保留快照旧值，防止模型偷懒漏写导致旧条目静默丢失。
    // 非空数组按身份键做条目级合并：导演输出的条目覆盖快照同名条目（后写覆盖先写），
    // 快照中导演本回合未提及的条目原样补回，兜底「模型漏写」造成的静默丢失。
    let nextHeroinePlan = state.女主剧情规划;
    let heroinePlanApplied = false;
    const heroinePatch = parsed.女主规划更新;
    if (heroinePatch && typeof heroinePatch === 'object' && !Array.isArray(heroinePatch)) {
        // 快照必须先过一遍规范化：存档读回、旧版本写回或命令只写到部分字段时，
        // state.女主剧情规划 可能是「只有女主镜头规划、没有阶段推进」的残缺对象，
        // 直接当 base 用会在下方 baseArr.filter 处抛 reading 'filter'，整段导演推演失败。
        const base = 规范化女主剧情规划状态(nextHeroinePlan) || 创建空女主剧情规划();
        const 取数组或空 = (value: unknown): unknown[] | undefined => (Array.isArray(value) ? value : undefined);
        const 取条目文本 = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
        const 身份键 = (v: unknown): string => 取条目文本(v).toLowerCase();
        // 条目级合并：导演条目优先（后写覆盖先写），快照未被导演提及的条目按身份键补回
        const 条目级合并 = (dirArr: unknown[], baseArr: unknown[] | undefined, keyOf: (item: any) => string): unknown[] => {
            const safeBase = Array.isArray(baseArr) ? baseArr : [];
            const safeDir = Array.isArray(dirArr) ? dirArr : [];
            const 导演键集合 = new Set(
                safeDir.map((item: any) => keyOf(item)).filter((k) => k)
            );
            const baseRest = safeBase.filter((item: any) => {
                const k = keyOf(item);
                return k && !导演键集合.has(k);
            });
            return [...baseRest, ...safeDir];
        };
        const 阶段推进数组 = 取数组或空(heroinePatch.阶段推进);
        const 女主条目数组 = 取数组或空(heroinePatch.女主条目);
        const 女主互动事件数组 = 取数组或空(heroinePatch.女主互动事件);
        const 女主镜头规划数组 = 取数组或空(heroinePatch.女主镜头规划);
        const 阶段推进合并 = 阶段推进数组 === undefined
            ? base.阶段推进
            : (Array.isArray(阶段推进数组) && 阶段推进数组.length > 0
                ? 条目级合并(阶段推进数组, base.阶段推进, (item: any) => 身份键(item?.阶段名))
                : []);
        const 女主条目合并 = 女主条目数组 === undefined
            ? base.女主条目
            : (Array.isArray(女主条目数组) && 女主条目数组.length > 0
                ? 条目级合并(女主条目数组, base.女主条目, (item: any) => 身份键(item?.女主姓名))
                : []);
        const 互动事件合并 = 女主互动事件数组 === undefined
            ? base.女主互动事件
            : (Array.isArray(女主互动事件数组) && 女主互动事件数组.length > 0
                ? 条目级合并(
                    女主互动事件数组,
                    base.女主互动事件,
                    (item: any) => `${身份键(item?.女主姓名)}|${身份键(item?.事件名)}`
                )
                : []);
        const 镜头规划合并 = 女主镜头规划数组 === undefined
            ? base.女主镜头规划
            : (Array.isArray(女主镜头规划数组) && 女主镜头规划数组.length > 0
                ? 条目级合并(
                    女主镜头规划数组,
                    base.女主镜头规划,
                    (item: any) => `${身份键(item?.女主姓名)}|${身份键(item?.镜头标题)}`
                )
                : []);
        const merged = {
            阶段推进: 阶段推进合并,
            女主条目: 女主条目合并,
            女主互动事件: 互动事件合并,
            女主镜头规划: 镜头规划合并
        };
        const normalized = 规范化女主剧情规划状态(merged);
        if (normalized && (normalized.阶段推进.length > 0 || normalized.女主条目.length > 0
            || normalized.女主互动事件.length > 0 || normalized.女主镜头规划.length > 0)) {
            nextHeroinePlan = normalized;
            heroinePlanApplied = true;
        }
    }

    // 6. Dynamic Re-planning & Trajectory
    const replanPatch = parsed.动态重规划 || {};
    const replanned = replanPatch.需要重规划 === true;
    const replanReason = typeof replanPatch.重规划原因 === 'string' ? replanPatch.重规划原因.trim() : '';
    const nextActNum = Number(replanPatch.推进到幕次);
    const targetAct = Number.isInteger(nextActNum) && nextActNum > nextBible.当前幕次
        ? nextBible.宏观分幕大纲.find((a) => a.幕次 === nextActNum)
        : undefined;
    if (targetAct) {
        const oldAct = nextBible.宏观分幕大纲.find((a) => a.幕次 === nextBible.当前幕次);
        if (oldAct) oldAct.当前状态 = '已完成';
        nextBible.当前幕次 = nextActNum;
        targetAct.当前状态 = '推进中';
    }
    const curAct = nextBible.宏观分幕大纲.find((a) => a.幕次 === nextBible.当前幕次);
    if (curAct) {
        if (typeof replanPatch.修订当前幕核心矛盾 === 'string' && replanPatch.修订当前幕核心矛盾.trim()) {
            curAct.核心矛盾 = 净化玩家可见圣经文案(replanPatch.修订当前幕核心矛盾.trim(), nextBible);
            if (replanned) curAct.当前状态 = '已重规划';
        }
        if (typeof replanPatch.修订当前幕破局路径 === 'string' && replanPatch.修订当前幕破局路径.trim()) {
            curAct.主角目标与破局路径 = 净化玩家可见圣经文案(replanPatch.修订当前幕破局路径.trim(), nextBible);
        }
    }
    nextBible.动态轨迹记录.push({
        回合: state.turnIndex,
        决策摘要: shortTerm.slice(0, 120),
        因果偏移: typeof replanPatch.因果偏移摘要 === 'string' && replanPatch.因果偏移摘要.trim()
            ? replanPatch.因果偏移摘要.trim()
            : '按当前张力推进'
    });
    if (nextBible.动态轨迹记录.length > 20) nextBible.动态轨迹记录 = nextBible.动态轨迹记录.slice(-20);

    // 7. Next Turn Director Brief
    const rawBrief = parsed.下回合导演简报 || {};
    const nextBrief: TurnDirectorBrief = {
        生成于回合: state.turnIndex,
        本回合舞台焦点: typeof rawBrief.本回合舞台焦点 === 'string' ? rawBrief.本回合舞台焦点.trim() : '承接当前危局推进博弈',
        必须守住的悬念或冲突: typeof rawBrief.必须守住的悬念或冲突 === 'string' ? rawBrief.必须守住的悬念或冲突.trim() : (nextBible.主角核心困局.最大威胁源 || '危机尚未解除'),
        ...(typeof rawBrief.待埋或推进伏笔ID === 'string' && rawBrief.待埋或推进伏笔ID.trim() ? { 待埋或推进伏笔ID: rawBrief.待埋或推进伏笔ID.trim() } : {}),
        ...(typeof rawBrief.待埋伏笔演出方式 === 'string' && rawBrief.待埋伏笔演出方式.trim() ? { 待埋伏笔演出方式: rawBrief.待埋伏笔演出方式.trim() } : {}),
        即将落地的外溢世界波及: [
            ...(Array.isArray(rawBrief.即将落地的外溢世界波及) ? rawBrief.即将落地的外溢世界波及.filter((x: unknown) => typeof x === 'string' && x.trim()) : []),
            ...offscreenSpillovers
        ].slice(0, 5),
        在场人物私密动向提示: Array.isArray(rawBrief.在场人物私密动向提示)
            ? rawBrief.在场人物私密动向提示
                .filter((h: any) => h && typeof h === 'object' && typeof h.姓名 === 'string' && h.姓名.trim())
                .map((h: any) => ({
                    姓名: h.姓名.trim(),
                    内心真实算计: String(h.内心真实算计 || '').trim(),
                    本回合绝不能透露: String(h.本回合绝不能透露 || '').trim()
                }))
            : [],
        下一拍预计走向: typeof rawBrief.下一拍预计走向 === 'string' ? rawBrief.下一拍预计走向.trim() : ''
    };
    nextBible.下回合导演简报 = nextBrief;

    // 8. Project back onto standard Story & StoryPlan & Memory
    const projected = 将导演圣经投影为剧情规划视图(
        nextBible,
        state.剧情,
        state.剧情规划,
        nextHeroinePlan,
        nextWorld.进行中事件,
        [],
        nextCanon
    );

    const memCfg = 规范化记忆配置();
    const immEntry = 构建即时记忆条目(
        nextCanon,
        state.turnIndex === 0 ? '' : playerInput,
        storyResponse,
        state.turnIndex === 0 ? { 省略玩家输入: true } : undefined
    );
    const shortEntry = 构建短期记忆条目(nextCanon, storyResponse);
    const nextMemory = 写入四段记忆(state.记忆系统, immEntry, shortEntry, {
        immediateLimit: memCfg.即时消息上传条数N,
        shortLimit: memCfg.短期记忆阈值,
        midLimit: memCfg.中期记忆阈值,
        recordTime: nextCanon,
        timestamp: nextCanon
    });

    // 历史记录可能缺失或被写成了非数组（旧存档/残缺状态）。这一步在模型调用与全部状态推演之后，
    // 若在这里展开崩溃，整段导演推演的结果都会丢掉。非数组一律当作空历史。
    const nextHistory = [
        ...(Array.isArray(state.历史记录) ? state.历史记录 : []),
        ...(state.turnIndex > 0 ? [{ role: 'user' as const, content: playerInput, gameTime: 环境时间转标准串(state.环境) || nextCanon, timestamp: Date.now() }] : []),
        {
            role: 'assistant' as const,
            content: storyBody,
            structuredResponse: storyResponse,
            gameTime: nextCanon,
            timestamp: Date.now()
        }
    ];

    const nextState: StoryV2EngineState = {
        ...state,
        turnIndex: state.turnIndex + 1,
        directorBible: nextBible,
        角色: nextRole,
        环境: nextEnv,
        社交: nextSocial,
        世界: nextWorld,
        剧情: projected.story,
        剧情规划: projected.storyPlan,
        女主剧情规划: projected.heroinePlan,
        记忆系统: nextMemory,
        历史记录: nextHistory,
        世界大事: nextWorldEvents.slice(-30)
    };

    return {
        nextState,
        plantedForeshadows,
        fermentedForeshadows,
        paidOffForeshadows,
        offscreenSpillovers,
        directorWorldEventCount: directorAddedEventCount,
        heroinePlanUpdated: heroinePlanApplied,
        replanned,
        replanReason: replanReason || undefined,
        directorMs: Date.now() - t0,
        contextChars,
        rawText: safeRawText
    };
};
