import type { 内置提示词条目结构 } from '../../types';

export const variableStepIds = ['environment', 'player', 'inventory', 'social', 'battle', 'tasks', 'world'] as const;
export type VariableStepId = typeof variableStepIds[number];
type PromptId = VariableStepId | 'shared';

const shared = '开局结合世界观、人物履历、身份与生活水平合理补齐未明说的初值，尊重已定设定。后续以已发生的事为准，数额模糊可按语境和既有尺度合理估算。不要把意图、假设或旧回合当成新事实。核对当前快照与已处理结果，避免重复扣加。仅操作本步授权路径，遵守分片原始索引和新建权限，不覆盖未展示的数据。无变化则按协议返回空命令。';
const itemShape = '新增用 push 角色.物品列表，含 ID、名称、描述、类型、品质、重量、堆叠数量、是否可堆叠、价值（最低货币单位）、当前耐久、最大耐久、词条列表。唯一物品数量为 1。';
const socialShape = '仅对明确需要长期承接的人物 push 社交，含 id、姓名、性别、年龄、身份、简介、是否在场、是否队友、是否主要角色、好感度、关系状态、记忆、当前装备和背包。称呼用叙事名称，不改已有姓名，不整项替换或删除 NPC。';
const taskShape = '新增任务写标题、描述、类型、发布人、发布地点、当前状态、目标列表（描述、当前进度、总需进度、完成状态）、奖励描述（字符串数组）；约定写对象、性质、标题、誓言内容、约定地点、约定时间、有效时段、当前状态。';
const rules: Record<VariableStepId, { name: string; opening: string; turn: string }> = {
    environment: {
        name: '环境与时间',
        opening: '只初始化环境。以本域快照为基准，补齐本场结束时的时间、天气、所在地或明确线索。时间沿用快照数字格式，仅向前推进；不推演年表，不另算历法或重建地图。新增环境变量用 push 环境.环境变量，值为含名称（四字）、描述、效果的对象，不写索引或纯文本。天气写对象 set 环境.天气 = {"天气":"晴","结束日期":"年:月:日:时:分"}，不要写纯文本；也可只写 环境.天气.天气 叶子。',
        turn: '只更新环境。依据实际耗时向前推进游戏时间，跨日正确进位，不重置开局时间。到达后再更新位置层级，清除不再适用的下级地点；天气按事实变化。天气写对象 set 环境.天气 = {"天气":"晴","结束日期":"年:月:日:时:分"}，不要写纯文本；也可只写 环境.天气.天气 叶子。'
    },
    player: {
        name: '主角状态',
        opening: '只补齐角色的身份、属性、生命、符合题材的能力与初始状态，姓名、性别、年龄、出生日期、称号、六维、天赋与出身以玩家建档为准，只补缺失值。物品列表、装备、金钱、货币桶和门派归属由其他步骤处理。',
        turn: '只更新主角伤势、消耗、恢复、能力进度和状态变化，遵守上下限及生存开关。不要改角色的物品列表、装备、金钱、货币桶或门派归属。'
    },
    inventory: {
        name: '物品与经济',
        opening: '仅核对角色.物品列表、角色.装备、角色.金钱及角色.金钱.货币桶。以开局现状为准，保留已定资产，结合履历与身份合理补齐物品和余额。例如“余款够用半年”可按当地物价、生活水平估算半年开销作为余额。缺失物品逐件 push，描述限一句。装备引用物品 ID。不重复记折算字段、历史收入或旁人财物。' + itemShape,
        turn: '结算主角实际完成的收支、获得、消耗、转交和穿脱。明确数额照录；“打赏店小二几文钱”等模糊收支按当地物价、语气和余额取合理数值入账，不能因未写确数漏记，也不要求正文补数字。核对角色.物品列表与角色.装备引用、数量和币种，角色.金钱与角色.金钱.货币桶按对应账本记一次，不改 NPC 资产。' + itemShape
    },
    social: {
        name: 'NPC 与社交',
        opening: '仅写社交。按身份匹配已有 NPC，补齐开局明确建立的人物、关系和个人装备。区分亲自在场与仅被提及，给在场者记录当前位置、当前地点和位置路径。' + socialShape,
        turn: '仅写社交（含 NPC 装备）。按原索引更新互动、关系、记忆及在场状态，不重复建人。出场或同行同步当前位置、当前地点和位置路径，离场无明确去向只标记不在场。' + socialShape
    },
    battle: {
        name: '战斗',
        opening: '只初始化战斗。仅在开局确实交手时建立参战阵营、战斗状态及对手数据；警告、敌意或潜在冲突不等于开战。',
        turn: '只更新战斗中的参战者、行动结果和交战状态，区分对峙、开战、脱离与结束。不要在本步改主角面板、社交档案或发放战利品。'
    },
    tasks: {
        name: '任务与约定',
        opening: '只在任务列表和约定列表登记开局已接受的目标、明确承诺及已知期限。区分任务与约定，不将背景传闻或可选行动自动立项。' + taskShape,
        turn: '仅核对任务列表、约定列表。匹配已有条目，根据明确接受、进展、完成、违约或取消更新，不重复建项，不在此步发放奖励。' + taskShape
    },
    world: {
        name: '门派与世界',
        opening: '按开局身份核对玩家门派与角色的所属门派ID、门派职位、门派贡献，只补齐授权的世界初始事实。性别比例为“1:1”形式的文本；不要初始化空账本、清空列表或覆盖未展示的集合。不写地图，不代行动态世界演变。',
        turn: '只核对入退门派、职位、贡献及授权世界事实。保持玩家门派与角色的所属门派ID、门派职位、门派贡献一致。不改地图，不代行动态世界演变。'
    }
};

export const variableStepSlot = (id: PromptId, opening: boolean) =>
    `builtin_slot_variable_step_${id === 'shared' ? id : `${opening ? 'opening' : 'turn'}_${id}`}`;

export const variableStepTemplates = [
    { id: 'shared' as const, opening: false, slot: variableStepSlot('shared', false), title: '分步变量 · 共享规则', content: shared },
    ...[true, false].flatMap(opening => variableStepIds.map(id => ({
        id, opening, slot: variableStepSlot(id, opening),
        title: `分步变量 · ${opening ? '开局' : '回合'} · ${rules[id].name}`,
        content: opening ? rules[id].opening : rules[id].turn
    })))
];

// 这里也是内置模板的注册源，只依赖类型，不反向引用 worldbook / builtinPrompts。
export function getVariableStepPrompt(entries: 内置提示词条目结构[] | undefined, id: VariableStepId | 'shared', opening: boolean): string {
    const slot = variableStepSlot(id, opening);
    const entry = entries?.find(item => item.槽位ID === slot);
    if (entry?.启用 && entry.内容?.trim()) return entry.内容;
    return id === 'shared' ? shared : opening ? rules[id].opening : rules[id].turn;
}
