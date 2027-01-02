import type { 变量模型校准参数 } from './variableModelWorkflow';
import type { TavernCommand } from '../../types';
import { 构建预设图物品优先提示词 } from '../../prompts/runtime/presetItemNames';
import { variableStepIds, type VariableStepId } from '../../prompts/runtime/variableSteps';
import { 构建数值公式速查提示词, 构建难度速查提示词 } from '../../prompts/runtime/variableCalibrationReference';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { 规范化模式运行时配置 } from '../../utils/modeRuntimeProfile';
import { 按功能开关过滤提示词内容, 裁剪修炼体系上下文数据 } from '../../utils/promptFeatureToggles';
import { 选择生效世界书条目 } from '../../utils/worldbook';

export type VariableStep = {
    id: VariableStepId;
    label: string;
    context: string;
    skip?: string;
    batch?: { root: '社交' | '角色.物品列表'; indices: number[]; first: boolean };
};

const labels: Record<VariableStepId, string> = {
    environment: '环境与时间', player: '主角状态', inventory: '物品与经济', social: 'NPC 与社交',
    battle: '战斗', tasks: '任务与约定', world: '门派与世界'
};
const assets = ['物品列表', '装备', '金钱'];
const membership = ['所属门派ID', '门派职位', '门派贡献'];
// 地图和镜头规划始终不归变量阶段；独立演变关闭时只承接正文已发生的事实。
const worldCues: Record<string, RegExp> = {
    // 只在实际成交时核对账本；在店铺里停留、吃饭、闲聊不触发世界步。
    场所交易账本: /场所交易账本|交易账本|交易|买卖|结账|付钱|付款|支付|买下|买了|卖出|卖掉|出售|赊账/,
    性别比例: /性别比例|男女比例/,
    活跃NPC列表: /活跃\s*NPC|局外人物/i,
    待执行事件: /待执行事件|预定事件/,
    进行中事件: /进行中事件|世界事件|事件发生/,
    已结算事件: /已结算事件|事件结束/,
    江湖史册: /江湖史册|世界大事/,
    势力列表: /势力|阵营/,
    势力互动历史: /势力互动|宣战|结盟/,
    拍卖行待投放物品: /拍卖|寄售/
};
const worldFields = (independent: boolean) => independent ? ['场所交易账本', '性别比例'] : Object.keys(worldCues);
export function variableStepScope(id: VariableStepId, worldEvolutionEnabled: boolean): string {
    switch (id) {
        case 'environment': return '环境';
        case 'player': return `角色子字段（排除${[...assets, '货币桶', ...membership].join('、')}）`;
        case 'inventory': return '角色.物品列表、角色.装备、角色.金钱（含角色.金钱.货币桶）';
        case 'social': return '社交（含 NPC 的装备、背包及金钱）';
        case 'battle': return '战斗';
        case 'tasks': return '任务列表、约定列表';
        case 'world': return ['玩家门派', ...membership.map(k => `角色.${k}`), ...worldFields(worldEvolutionEnabled).map(k => `世界.${k}`)].join('、');
    }
}
const pathOf = (path: string) => normalizeStateCommandKey(path).replace(/^gameState\./, '');
export function variablePathOwner(path: string, worldEvolutionEnabled = true): VariableStepId | undefined {
    const [root, field] = pathOf(path).split(/[.[]/);
    switch (root) {
        case '环境': return 'environment';
        case '角色':
            if (!field || field === '货币桶') return undefined;
            return assets.includes(field) ? 'inventory' : membership.includes(field) ? 'world' : 'player';
        case '社交': return 'social';
        case '战斗': return 'battle';
        case '约定列表': case '任务列表': return 'tasks';
        case '玩家门派': return 'world';
        case '世界': return worldFields(worldEvolutionEnabled).includes(field) ? 'world' : undefined;
    }
}

// 分步模型常把示例索引误带到 push 末尾。只处理结构确定的一维集合，
// 不改写 set/delete 或嵌套字段；结果仍须通过原有权限、类型、身份及落地预检。
// 放在本模块供分批权限检查在校验前先规整，避免 push 社交[6] 这类可纠正追加被误判越批。
export function normalizeStepCommand(command: TavernCommand, state: 变量模型校准参数['baseState']): TavernCommand {
    if (command.action === 'set' && normalizeStateCommandKey(command.key) === 'gameState.世界.性别比例'
        && typeof state.世界?.性别比例 === 'string' && command.value && typeof command.value === 'object'
        && Object.keys(command.value).length === 2) {
        const { 男, 女 } = command.value;
        if (Number.isSafeInteger(男) && Number.isSafeInteger(女) && 男 >= 0 && 女 >= 0 && 男 + 女 > 0) {
            const ratio = /^(\d+):(\d+)$/u.exec(state.世界.性别比例);
            const same = ratio && Number(ratio[1]) + Number(ratio[2]) > 0 && 男 * Number(ratio[2]) === 女 * Number(ratio[1]);
            return { ...command, value: same ? state.世界.性别比例 : `${男}:${女}` };
        }
    }
    // 弱模型常把天气写成纯文本，基态是对象时机械包装，避免严格类型校验整步失败。
    if (command.action === 'set' && normalizeStateCommandKey(command.key) === 'gameState.环境.天气'
        && typeof command.value === 'string' && command.value.trim()) {
        const baseWeather = state.环境?.天气;
        if (baseWeather && typeof baseWeather === 'object' && !Array.isArray(baseWeather)) {
            return { ...command, value: { 天气: command.value.trim(), 结束日期: baseWeather.结束日期 || state.环境?.时间 || '' } };
        }
    }
    if (command.action !== 'push') return command;
    const key = normalizeStateCommandKey(command.key).replace(/^gameState\./u, '').replace(/\[\d+\]$/u, '');
    const value = command.value;
    if (key === '环境.环境变量' && Array.isArray(state.环境?.环境变量)) {
        if (typeof value === 'string' && value.trim()) return { ...command, key, value: { 名称: '环境线索', 描述: value.trim(), 效果: '' } };
        if (value && typeof value === 'object' && !Array.isArray(value)) return { ...command, key };
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (key === '社交' && Array.isArray(state.社交) && typeof value.姓名 === 'string' && value.姓名.trim()) return { ...command, key };
        if (key === '角色.物品列表' && Array.isArray(state.角色?.物品列表) && typeof value.名称 === 'string' && value.名称.trim()) return { ...command, key };
    }
    return command;
}

const cues: Record<VariableStepId, RegExp> = {
    environment: /环境|地点|时辰|时间|日期|昼夜|天色|天气|位置|到达|迁移|行程|地名/,
    player: /玩家|主角|角色|属性|六维|技能|技艺|体力|精力|内力|功法|修炼|境界|经验|血量|受伤|饱腹|口渴|恢复|突破|buff/i,
    // 触发词只认实际发生的收支/得失/消耗：吃饭、想买、提及钱物本身不发请求，
    // 否则每回合多步只回空命令（个位数 token），玩家观感是变量在刷请求。
    inventory: /物品|背包|行囊|装备|储物|道具|打赏|赏了|赏给|小费|赏银|赏金|碎银|几文|文钱|盘缠|花费|花了|付了|付钱|结账|找零|赊账|欠账|钱袋|银子|银两|铜钱|金币|灵石|货币|余额|收入|支出|转账|支付|付款|交易|兑换|买下|买了|购买|卖出|卖掉|出售|入账|收下|收到|获得|获取|得到|拾起|拾取|捡起|递给|赠予|赠送|转赠|交付|交出|丢失|遗失|消耗|服用|服下|吞下|丹药|药丸|药剂|穿上|脱下|采集|炼制|制作|奖励|领奖|战利品|掉落|耐久|损坏|破损|断裂|修复|弹药|补给|物资/,
    // 对话引号、说道、男子/老人等叙事词不触发：具名人物靠姓名命中，未具名新人物靠身份词/结识类词，
    // 已登记人物的发言靠 declaredSpeakers/对白发送者触发。
    social: /NPC|社交|人物|关系|好感|记忆|队友|结识|相遇|遇见|告别|离场|赠予|赠送|递给|交给|交易|打赏|赏给|店小二|商贩|掌柜|陌生人/i,
    battle: /战斗|战况|敌方|交手|攻击|防御|迎击|对战|打斗|打架|开战|交战|迎战|战败|战胜|敌人|出招|袭击|击中|击败|击杀|挥剑|挥刀|挥拳|刺向|砍向|扑向|开火|开枪|厮杀|围攻|脱战|撤退|逃跑|停战|收招|切磋/,
    tasks: /任务|约定|承诺|委托|差事|交差|接取|履约|践约|违约|赴约|约好|答应|许诺|誓言|悬赏|托付|领奖|奖励/,
    world: /玩家门派|门派|宗门|帮派|组织|公会|阵营|势力|拜师|入会|退会|晋升|职位|贡献|师门|场所交易账本|性别比例|世界\./
};
const list = <T>(value: T[] | undefined): T[] => Array.isArray(value) ? value : [];
const pick = (value: any, keys: string[]) => Object.fromEntries(keys.filter(k => value?.[k] !== undefined).map(k => [k, value[k]]));
const mentions = (text: string, ...names: unknown[]) => names.some(n => typeof n === 'string' && !!n.trim() && text.includes(n.trim()));
const privateFields = /私密|胸部描述|小穴|屁穴|肉棒|男娘设定|扶她设定|名器|性癖|敏感点|亲密|欲望|处女|破处|子宫|性经验|怀孕|性行为|NSFW/i;
const cultivation = /境界|功法|修炼|内力|灵根|灵力|神识|道基|丹田|心魔|业力|功德/;
const survival = /饱腹|口渴|饥饿|脱水/;
const genre = /武侠|仙侠|西方奇幻|灵气复苏|都市修仙|现代都市|末日丧尸|无限流/g;

// 只压缩字段，不切序列化结果。长记忆取尾部时显式携带原索引。
function compact(value: any, config: any, key = ''): any {
    if (Array.isArray(value)) {
        if (key === '记忆' && value.length > 3) {
            return Object.fromEntries(value.slice(-3).map((row, i) => [`[${value.length - 3 + i}]`, compact(row, config)]));
        }
        return value.map(row => compact(row, config));
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).filter(([k]) =>
            !/图片|头像|立绘|生图|本地路径|dataUrl|base64|rawJson|地图层级/i.test(k)
            && (config.启用NSFW模式 || !privateFields.test(k))
            && (config.启用修炼体系 || !cultivation.test(k))
            && (config.启用饱腹口渴系统 !== false || !survival.test(k))
        ).map(([k, v]) => [k, compact(v, config, k)]));
    }
    if (typeof value === 'string' && value.length > 400 && /描述|记忆|简介|背景|经历|外貌|说明/.test(key)) return value.slice(0, 400) + '…';
    return value;
}

type Row = { index: number; data: any };
function splitRows(rows: Row[], count: number): Row[][] {
    const groups: Row[][] = [[]];
    let size = 0;
    for (const row of rows) {
        const chars = JSON.stringify(row).length;
        const last = groups[groups.length - 1];
        if (last.length && (last.length >= count || size + chars > 9000)) {
            groups.push([]);
            size = 0;
        }
        groups[groups.length - 1].push(row);
        size += chars;
    }
    return groups;
}

export function buildVariableSteps(params: 变量模型校准参数, gameConfig: any): VariableStep[] {
    const { baseState: state, parsedResponse: response, openingConfig: setup } = params;
    const opening = params.isOpeningRound === true;
    const initial = opening ? params.openingTaskContext : undefined;
    const mode = 规范化模式运行时配置(setup?.modeRuntimeProfile, setup?.题材模式);
    const config = { ...gameConfig, 启用修炼体系: gameConfig?.启用修炼体系 !== false && mode.identity.usesCultivation };
    const clean = (value: any) => compact(裁剪修炼体系上下文数据(value, config), config);
    const logs = list(response.logs);
    const story = logs.map(l => `【${l.sender || '旁白'}】${l.text || ''}`).join('\n');
    const plan = (response.t_var_plan || '').split(/[\n；;]/).map(line => line.trim()).filter(Boolean);
    const commands = list(response.tavern_commands);
    const paths = commands.map(c => pathOf(c.key));
    const role = state.角色;
    const origin = opening ? [role?.出身背景?.名称, role?.出身背景?.描述, role?.称号].filter(Boolean).join('；') : '';
    const evidence = [story, params.playerInput, origin, ...plan, ...list(response.declaredSpeakers), ...paths].join('\n');
    const independent = params.worldEvolutionEnabled || params.worldEvolutionUpdated === true;
    const owner = (path: string) => variablePathOwner(path, independent);
    const selectedWorld = worldFields(independent).filter(k => worldCues[k].test(evidence));
    const people = list(state.社交);
    const items = list(role?.物品列表);
    const normalized = evidence.normalize('NFC').toLowerCase();
    const socialMentioned = (p: any, index: number) =>
        [p?.姓名, p?.id, p?.叙事名称, ...list(p?.曾用名)].some(name => typeof name === 'string' && mentions(normalized, name.normalize('NFC').toLowerCase()))
        || evidence.includes(`社交[${index}]`) || paths.some(path => path.split('.').slice(0, 2).join('.') === `社交.${index}`);
    // 在场/队友只决定触发时带哪些人物详档，不再单独触发：静默在场且未被提及的人物本回合无可更新项，
    // 位置同步由本地在场同步处理。战斗中例外，参战 NPC 的血量/状态要随战斗步一起核对。
    const socialHit = people.map((p, index) => ({ index, data: p })).filter(({ data: p, index }) => opening || p?.是否在场 || p?.是否队友
        || socialMentioned(p, index));
    const socialEvidence = people.some((p, index) => socialMentioned(p, index));
    const itemHit = items.map((p, index) => ({ index, data: p })).filter(({ data: p, index }) => opening
        || mentions(evidence, p?.名称, p?.ID, `物品列表[${index}]`) || paths.some(path => path.split('.').slice(0, 3).join('.') === `角色.物品列表.${index}`));
    const hasSpeaker = logs.some(log => log.sender && log.sender !== role?.姓名 && !/^(旁白|系统|主角|玩家|我|你|判定|环境)$/.test(log.sender));
    const taskHit = (t: { 标题: string; 当前状态: string }) => !/^已(完成|失败|作废|过期|履行|违约)$/.test(t?.当前状态) || mentions(evidence, t?.标题);
    const activeTasks = [...list(state.任务列表), ...list(state.约定列表)].some(taskHit);
    // 进行中任务本身不触发任务步：标题被提及、规划/正文出现任务类词或已有命令才核对，
    // 否则挂着长线任务的每个回合都会多发一个只回空命令的请求。开局初始化仍全量核对。
    const taskMentioned = [...list(state.任务列表), ...list(state.约定列表)]
        .some(t => !/^已(完成|失败|作废|过期|履行|违约)$/.test(t?.当前状态) && mentions(evidence, t?.标题));
    const taskRows = (key: '任务列表' | '约定列表') => state[key]?.map((t, index) =>
        taskHit(t) || evidence.includes(`${key}[${index}]`) ? t : pick(t, ['标题', '当前状态', '奖励已发放']));
    const hasSect = [role?.所属门派ID, state.玩家门派?.ID, state.玩家门派?.名称, setup?.开局门派名称].some(s => s && !/^(none|无|无门派|无门无派|散修|散人)$/.test(s));
    const inBattle = !!(state.战斗?.是否战斗中 || state.战斗?.敌方?.length);
    const needed: Record<VariableStepId, boolean> = {
        environment: true, player: true,
        // 物品被顺带提及（长剑挂在腰间）不触发；实际收支/得失靠触发词、规划与已有命令命中。
        inventory: opening || !!state.世界?._汇率生成任务 || mentions(evidence, mode.economy.primaryCurrency, mode.economy.accountingUnit, ...mode.items.activeResources),
        social: !!(socialEvidence || hasSpeaker || inBattle || response.declaredSpeakers?.length || (opening && (people.length || initial?.openingPartnerSetupText || setup?.初始伙伴 || setup?.初始伙伴列表?.length || setup?.开局生成同门))),
        battle: inBattle,
        tasks: opening ? activeTasks : taskMentioned,
        world: selectedWorld.length > 0 || !!(opening && (hasSect || setup?.开局生成门派)) || mentions(evidence, mode.organization.organizationName, mode.organization.contributionName, state.玩家门派?.名称)
    };
    const bookEntries = params.worldbooks?.length ? 选择生效世界书条目({
        books: params.worldbooks, scopes: ['variable_calibration'], environment: state.环境,
        social: socialHit.map(row => row.data), extraTexts: [evidence], gameConfig: config
    }) : [];
    const applicable = (text: string) => !(text.match(genre) || []).some(m => m !== mode.identity.baseMode)
        && (config.启用NSFW模式 || !privateFields.test(text)) && (config.启用修炼体系 || !cultivation.test(text))
        && (config.启用饱腹口渴系统 !== false || !survival.test(text));
    const rulesFor = (id: VariableStepId) => {
        const rules: string[] = [];
        for (const entry of bookEntries) {
            if (entry.内置槽位 || /思维链|COT|命令格式|变量模板/i.test(entry.标题)) continue;
            const title = entry.标题.split(' / ').pop() || '';
            if (!applicable(entry.标题)) continue;
            const targeted = variableStepIds.some(domain => cues[domain].test(title));
            const contentLines = 按功能开关过滤提示词内容(entry.内容, config).split('\n');
            let lines: string[];
            if (targeted) {
                lines = contentLines.filter(line => applicable(line) && cues[id].test(title));
            } else {
                // 规则常是「标题行 + 正文续行」：只取命中行会丢掉正文。
                // 命中本域后保留后续续行，直到出现明确属于其他领域的行。
                lines = [];
                let continuing = false;
                for (const line of contentLines) {
                    if (!applicable(line)) { continuing = false; continue; }
                    if (cues[id].test(line)) { lines.push(line); continuing = true; }
                    else if (continuing && !variableStepIds.some(domain => domain !== id && cues[domain].test(line))) lines.push(line);
                    else continuing = false;
                }
                if (!lines.length && !variableStepIds.some(domain => cues[domain].test(entry.内容))) {
                    // 明确启用于变量作用域但无法判域的自定义全局约束不能静默丢弃。
                    lines.push(...contentLines.filter(applicable));
                }
            }
            if (lines.length) rules.push(`${title}：${lines.join('\n')}`);
        }
        return [...new Set(rules)].join('\n');
    };
    // 开局性别硬约束只随 openingConfigText 下发；分步时须传给所有会创建人物的步骤
    // （社交/门派成员/敌方/任务人物），不能只给社交的原始性别列表。
    // openingConfigText 已提供但为空表示配置约束被关闭，不得再用 setup 列表重新施加。
    const genderConstraint = (() => {
        if (!opening) return '';
        const fromText = initial?.openingConfigText?.split('\n').find(line => line.includes('AI 生成角色性别硬约束'));
        if (fromText) return fromText.replace(/^\s*-\s*/u, '');
        if (initial?.openingConfigText !== undefined) return '';
        const allowed = [...new Set(list(setup?.允许生成性别).filter(g => ['男', '女', '男娘', '扶她'].includes(g)))];
        return allowed.length
            ? `AI 生成角色性别硬约束：本次只允许新生成的 NPC、开局伙伴、组织成员、队友、路人、敌人与任务人物使用这些性别：${allowed.join('、')}。不得生成未允许性别的新角色；不得用“未知性别/待定/不详”绕过限制。`
            : '';
    })();
    // 预设图名称清单只注入会新建物品的步骤（物品/NPC 装备背包/门派兑换），且分批时只有首批能新建。
    let presetItemPrompt: string | undefined;
    const getPresetItemPrompt = () => presetItemPrompt ??= 构建预设图物品优先提示词(setup);
    const modeFacts: Record<VariableStepId, unknown> = {
        environment: pick(mode.time, ['calendarName', 'displayFormat', 'progressionPrompt']),
        player: pick(mode.ability, ['primaryAxis', 'attributePointRules', 'progressionNames']),
        inventory: pick(mode.economy, ['primaryCurrency', 'accountingUnit', 'exchangeRules', 'currencyTiers', 'currencySystem']),
        social: { 允许生成性别: setup?.允许生成性别, 性别比例: state.世界?.性别比例 },
        battle: mode.ability.combatResolution,
        tasks: pick(mode.task, ['sideQuestDedupeKeys', 'rewardDistributor']),
        world: pick(mode.organization, ['organizationName', 'memberName', 'contributionName', 'rankNames'])
    };
    const difficulty = 构建难度速查提示词(params.promptPool || [], config).split('\n');
    const formulas = 构建数值公式速查提示词(config).split('\n').filter(line => {
        if (line.includes(' = floor(') && !line.includes('EXP')) return line.includes('境界层级') === config.启用修炼体系;
        return /EXP|睡眠|短歇|打坐/.test(line);
    });
    // 宁可多核对一次，也不以否定词否决其他线索（例如未接新任务，但旧任务已完成）。
    const active = (id: VariableStepId) => needed[id] || cues[id].test(evidence) || paths.some(path => owner(path) === id);
    const env = pick(state.环境, ['时间', '大地点', '中地点', '小地点', '区地点', '子地点', '具体地点']);
    const anchor = pick(role, ['姓名', '性别', '年龄']);
    const byRole = (id: VariableStepId) => pick(role, Object.keys(role || {}).filter(k => variablePathOwner(`角色.${k}`) === id && k !== '物品列表'));
    const result: VariableStep[] = [];
    for (const id of variableStepIds) {
        const label = labels[id];
        if (!active(id)) {
            result.push({ id, label, context: '', skip: '本回合无相关事实、命令或待核对状态' });
            continue;
        }
        const social = id === 'social';
        const inventory = id === 'inventory';
        const root = social ? '社交' : '角色.物品列表';
        const hit = social ? socialHit : itemHit;
        const source = social ? people : items;
        const batches = social || inventory ? splitRows(hit.map(row => ({ ...row, data: clean(row.data) })), social ? 6 : 20) : [[]];
        const facts = (() => {
            switch (id) {
                case 'environment': return { 环境: state.环境, 开局时间: initial?.currentGameTime || setup?.自定义开局时间 };
                case 'player': return { 角色: byRole(id) };
                case 'inventory': return { 角色: byRole(id), 汇率任务: state.世界?._汇率生成任务 };
                case 'social': return { 对白候选: response.declaredSpeakers, 初始伙伴: initial?.openingPartnerSetupText || (opening ? setup?.初始伙伴列表 || setup?.初始伙伴 : undefined) };
                case 'battle': return { 战斗: state.战斗, 参战者只读: socialHit.map(row => pick(row.data, ['姓名', 'id', '是否队友', '当前血量', '攻击力', '防御力'])) };
                case 'tasks': return { 任务列表: taskRows('任务列表'), 约定列表: taskRows('约定列表') };
                case 'world': return { 角色: byRole(id), 玩家门派: state.玩家门派, 出身归属参考: origin || undefined, 世界: pick(state.世界, selectedWorld), 开局门派: opening ? setup?.开局门派名称 : undefined };
            }
        })();
        const lines = plan.filter(line => cues[id].test(line) || !variableStepIds.some(other => cues[other].test(line)));
        const rules = rulesFor(id);
        const localDifficulty = difficulty.filter(line => id === 'battle' ? line.includes('敌方倍率') : id === 'player' && /生存压力|恢复倍率|行动消耗|自然恢复|每小时/.test(line));
        const multipliers = difficulty.find(line => line.includes('资源经济'))?.split('：')[1]?.split(' / ').filter(part =>
            id === 'player' ? part.includes('经验') : inventory ? /掉落|物价/.test(part) : id === 'tasks' && part.includes('任务'));
        const references = [...localDifficulty, ...(multipliers || []), ...(id === 'player' ? formulas : [])].filter(applicable);
        const common = [
            `【${opening ? '第0轮，核对初始化缺口' : '本轮增量'}·${mode.identity.displayName}】${JSON.stringify(clean(modeFacts[id]))}`,
            opening && params.playerInput && `【玩家开局背景与履历原文，参考现状，不重复结算往事】${params.playerInput}`,
            `【正文】\n${story || '无'}`,
            lines.length && `【相关变量规划】\n${lines.join('\n')}`,
            `【只读定位】${JSON.stringify(clean({ 主角: id === 'player' ? undefined : anchor, 环境: id === 'environment' ? undefined : env }))}`,
            `【本域快照】${JSON.stringify(clean(facts))}`,
            references.length && references.join('\n'), rules && `【相关世界书】\n${rules}`
        ].filter(Boolean).join('\n');
        batches.forEach((rows, i) => {
            const indices = rows.map(r => r.index);
            const batch: VariableStep['batch'] = (social || inventory) && rows.length < source.length ? { root, indices, first: i === 0 } : undefined;
            const existing = commands.filter((_, n) => owner(paths[n]) === id);
            const registry = (social || inventory) && i === 0 ? source.flatMap((p: any, index) => indices.includes(index) ? [] : [[index, p?.id || p?.ID, p?.姓名 || p?.名称]]) : [];
            const context = [
                common,
                i === 0 && genderConstraint && ['social', 'world', 'battle', 'tasks'].includes(id)
                    && `【生成性别硬约束】${genderConstraint}主角性别保持建档值。`,
                opening && id === 'world' && hasSect
                    && '【开局门派梯队初始化】已有所属门派时，`玩家门派.重要成员[]` 必须补全完整晋升梯队：`杂役弟子、外门弟子、内门弟子、真传弟子、执事、长老、副掌门、掌门` 8 个层级每层至少 1 名具名成员，最高层级的 `掌门` 严格只有 1 名（已有掌门不得再新增第二名）；已有成员按原索引保留，只补缺失层级，不得只保留主角本人。',
                i === 0 && ['inventory', 'social', 'world'].includes(id) && getPresetItemPrompt(),
                (social || inventory) && `【${root}原索引详档】${JSON.stringify(Object.fromEntries(rows.map(r => [`${root}[${r.index}]`, r.data])))}`,
                registry.length && `【其余只读防重索引：序号、ID、名称】${JSON.stringify(registry)}`,
                batch && `【分批权限】仅处理${root}原索引${JSON.stringify(indices)}；${batch.first ? '仅本批允许新建和处理其他本域路径。' : '不得新建或处理其他路径。'}`,
                existing.length && `【本域已有命令，不重复执行】${JSON.stringify(clean(existing))}`
            ].filter(Boolean).join('\n');
            result.push({ id, label: batch ? `${label}（${i + 1}/${batches.length}）` : label, context, batch });
        });
    }
    return result;
}
