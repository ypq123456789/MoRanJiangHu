import type { GameResponse, OpeningConfig, TavernCommand } from '../../types';
import type { NpcTemplateNameContext } from '../../utils/npcTemplateNamePolicy';
import type { 响应命令处理状态 } from './responseCommandProcessor';
import { normalizeNpcNameKey } from '../../utils/npcName';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { 校验变量命令是否登记 } from '../../utils/variableRegistry';
import { 提取命中新女性角色姓名黑名单 } from '../../utils/femaleNameSelector';
import { 提取命中模板姓名黑名单 } from '../../utils/templateNameBlacklist';
import {
    检测NPC姓名改写风险命令, 检测NPC档案覆写风险命令, 检测社交删除风险命令, 提取NPC档案覆写风险命令索引
} from '../../utils/npcRetentionGuard';
import { 检测NPC境界回退风险命令, 提取NPC境界回退风险命令索引 } from '../../utils/npcRealmRegressionGuard';
import { 检测NPC死亡判定风险命令, 提取NPC死亡风险命令索引 } from '../../utils/npcDeathGuard';
import { 获取境界配置, type 境界配置 } from '../../utils/realmConfig';
const 读取文本 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';

const 允许根路径 = [
    'gameState.角色',
    'gameState.环境',
    'gameState.世界',
    'gameState.社交',
    'gameState.战斗',
    'gameState.玩家门派',
    'gameState.任务列表',
    'gameState.约定列表'
] as const;

const 任务奖励占位正则 = /(?:未知|不明|未明|未定|待定|待确认|暂定|另议|看情况|视情况|暂无|无奖励|无酬劳|无结算|奖励未知|未知奖励|奖励待定|待定奖励|奖励未定|未定奖励)/u;

export const isVariableTaskRewardPlaceholder = (value: unknown): boolean => 任务奖励占位正则.test(读取文本(value));

export class VariableTaskRewardValidationError extends Error {
    readonly commandIndices: readonly number[];
    readonly parseDetail: string;

    constructor(message: string, commandIndices: readonly number[]) {
        super(message);
        this.name = 'VariableTaskRewardValidationError';
        this.parseDetail = message;
        this.commandIndices = Object.freeze([...commandIndices]);
    }
}

const 提取命令中的任务奖励占位 = (commands: TavernCommand[]) => {
    const issues = new Set<string>();
    const commandIndices = new Set<number>();
    const collectReward = (reward: unknown, source: string, commandIndex: number) => {
        const list = Array.isArray(reward) ? reward : (typeof reward === 'string' ? [reward] : []);
        list.forEach((item) => {
            const text = 读取文本(item);
            if (isVariableTaskRewardPlaceholder(text)) {
                issues.add(`${source} 奖励描述存在占位词“${text}”`);
                commandIndices.add(commandIndex);
            }
        });
    };
    const collectTask = (task: any, source: string, commandIndex: number) => {
        if (!task || typeof task !== 'object') return;
        collectReward(task.奖励描述, source, commandIndex);
    };

    commands.forEach((cmd: any, index) => {
        const action = cmd?.action || 'set';
        const rawKey = typeof cmd?.key === 'string' ? cmd.key : '';
        const normalizedKey = normalizeStateCommandKey(rawKey).replace(/^gameState\./, '');
        if (!/^任务列表(?:$|\[|\.)/.test(normalizedKey)) return;
        if (/奖励描述(?:\[\d+\])?$/.test(normalizedKey)) {
            collectReward(cmd.value, normalizedKey, index);
            return;
        }
        if ((action === 'set' || action === 'add') && normalizedKey === '任务列表' && Array.isArray(cmd.value)) {
            cmd.value.forEach((task: any, taskIndex: number) => collectTask(task, `任务列表[${taskIndex}]`, index));
            return;
        }
        if (action === 'push' || /^任务列表\[\d+\]$/.test(normalizedKey)) {
            collectTask(cmd.value, normalizedKey, index);
        }
    });
    return { issues: [...issues], commandIndices: [...commandIndices] };
};

const 包含非法伪索引 = (key: string): boolean => /(?:\[(?:-?\d+|last|tail|尾项|最后一项)\])/i.test((key || '').trim())
    && (
        /\[-\d+\]/.test((key || '').trim())
        || /\[(?:last|tail|尾项|最后一项)\]/i.test((key || '').trim())
    );

const 合法变量命令动作 = (action: unknown): boolean => ['set', 'add', 'sub', 'push', 'delete'].includes(action as string);

const 变量生成路径限制原因 = (key: unknown, normalizedKey: string): string | undefined => {
    if (typeof key !== 'string' || !normalizedKey) return '命令缺少可识别的目标路径。';
    if (包含非法伪索引(key)) return '数组索引必须使用非负整数，不能使用负数或 last、尾项等占位写法。';
    if (/^gameState\.世界\.(地图|建筑|地图建筑|地图道路|地图人物)(?:\.|\[|$)/u.test(normalizedKey)) {
        return '命令试图写入已停用的旧地图字段，应使用地图层级。';
    }
    if (!允许根路径.some(root => normalizedKey === root || normalizedKey.startsWith(`${root}.`) || normalizedKey.startsWith(`${root}[`))) {
        return '目标不属于变量生成允许写入的范围。';
    }
};

export const 是否允许变量生成命令 = (cmd: TavernCommand): boolean => 合法变量命令动作(cmd?.action)
    && !变量生成路径限制原因(cmd?.key, typeof cmd?.key === 'string' ? normalizeStateCommandKey(cmd.key) : '');

const 明显称呼型非真名正则 = /^(?:[\u4e00-\u9fff]{1,2}(?:帮主|门主|宗主|寨主|舵主|坛主|香主|堂主|峰主|谷主|阁主|庄主|宫主|教主|城主|岛主|长老|护法|执事|掌柜|管事|总管|掌门|太监|公公|姑姑|嬷嬷|少爷|老爷|太太|夫人|公子|小姐|姑娘|前辈|道长|真人|师兄|师姐|师弟|师妹|师父|师尊|大师|将军|统领|都统|校尉|捕头|县令|大人)|[\u4e00-\u9fff][爷叔伯婶婆])$/u;

const 提取新建称呼型非真名 = (commands: TavernCommand[]): string[] => {
    const hits = new Set<string>();
    for (const cmd of commands) {
        const normalizedKey = normalizeStateCommandKey(typeof cmd?.key === 'string' ? cmd.key : '').replace(/^gameState\./u, '');
        const action = String(cmd?.action || '').trim().toLowerCase();
        if (action === 'push' && normalizedKey === '社交') {
            const list = Array.isArray(cmd.value) ? cmd.value : [cmd.value];
            for (const item of list) {
                // 仅在场的正式登场人物严格禁用称呼型非真名；纯闻其名/不在场的局外人物依规则 21 暂留公开称呼
                if (item && typeof item === 'object' && item.是否在场 === false) continue;
                const name = typeof item?.姓名 === 'string' ? item.姓名.trim() : '';
                if (name && 明显称呼型非真名正则.test(name)) hits.add(name);
            }
        } else if (action === 'set' && /^社交\[\d+\]\.姓名$/u.test(normalizedKey)) {
            const name = typeof cmd.value === 'string' ? cmd.value.trim() : '';
            if (name && 明显称呼型非真名正则.test(name)) hits.add(name);
        }
    }
    return [...hits];
};

export type VariableCommandRejectionCode = 'unregisteredPath' | 'invalidAction' | 'typeError' | 'npcRename' | 'npcDeletion' | 'protagonist' | 'templateName' | 'insufficientEvidence' | 'safety';
export type VariableCommandSafetyDiagnostic = {
    code: VariableCommandRejectionCode | 'taskReward';
    reason: string;
    /** 当前传入整批命令的 0-based 原始下标。 */
    commandIndices: readonly number[];
};

type 变量命令角色安全参数 = {
    baseState: Pick<响应命令处理状态, '角色' | '社交'>;
    parsedResponse: GameResponse;
    openingConfig?: OpeningConfig;
    realmConfig?: 境界配置;
    npcNameContext: NpcTemplateNameContext;
    beforeSocial?: any[];
    reviewNotes?: string;
};

// 只用于相互独立的命令检查。联合守卫必须输入整批，由各自的分析器提供索引。
const 定位独立违规命令 = (commands: TavernCommand[], violates: (command: TavernCommand) => boolean): number[] => {
    const indices: number[] = [];
    commands.forEach((command, index) => {
        if (violates(command)) indices.push(index);
    });
    return indices;
};

const 执行变量命令角色安全检查 = (commands: TavernCommand[], params: 变量命令角色安全参数, diagnostics?: VariableCommandSafetyDiagnostic[]): void => {
    const 拒绝 = (code: VariableCommandSafetyDiagnostic['code'], reason: string, readIndices: () => Iterable<number>) => {
        if (diagnostics) {
            // 只采用守卫确认的归因；即使定位失败也不将无关命令归入重试。
            diagnostics.push({ code, reason, commandIndices: [...new Set(readIndices())].sort((a, b) => a - b) });
            return;
        }
        if (code === 'taskReward') throw new VariableTaskRewardValidationError(reason, [...readIndices()]);
        // 普通校验保持 fail-fast，不额外执行索引扫描。
        throw Object.assign(new Error(reason), { parseDetail: reason });
    };

    const social = params.baseState.社交;
    const nameCheck = { ...params.npcNameContext, commands, currentSocial: social, includeLogSenders: false };
    // 诊断会用同一份可信姓名多次定位；不要重复消费调用方的一次性迭代器。
    if (diagnostics && nameCheck.trustedNames) nameCheck.trustedNames = [...nameCheck.trustedNames];
    const blacklistHits = 提取命中新女性角色姓名黑名单(nameCheck);
    if (blacklistHits.length > 0) {
        const message = `变量生成命中女性模板姓名黑名单：${blacklistHits.join('、')}。请重新生成变量命令，并确保正文 sender、人物称呼与社交姓名使用同一个非模板原创姓名。`;
        拒绝('templateName', message, () => 定位独立违规命令(commands, command =>
            提取命中新女性角色姓名黑名单({ ...nameCheck, commands: [command] }).length > 0));
    }

    const templateNameHits = 提取命中模板姓名黑名单(nameCheck);
    if (templateNameHits.length > 0) {
        const message = `变量生成命中男性/中性模板姓名黑名单：${templateNameHits.join('、')}。这些是被反复使用的模板名，请重新生成变量命令，为本局队友、伙伴、关键 NPC 起不同的原创姓名。`;
        拒绝('templateName', message, () => 定位独立违规命令(commands, command =>
            提取命中模板姓名黑名单({ ...nameCheck, commands: [command] }).length > 0));
    }

    const playerName = 读取文本(params.baseState.角色?.姓名);
    if (playerName) {
        const playerKey = normalizeNpcNameKey(playerName);
        const protagonistAsNpc = (cmd: TavernCommand): boolean => {
            const action = cmd?.action || 'set';
            const rawKey = typeof cmd?.key === 'string' ? cmd.key : '';
            const normalizedKey = normalizeStateCommandKey(rawKey).replace(/^gameState\./, '');
            // push 社交 = {...}：新增 NPC
            if ((action === 'push' || action === 'add' || action === 'set') && (normalizedKey === '社交' || /^社交\[\d+\]$/.test(normalizedKey))) {
                if (Array.isArray(cmd.value)) return cmd.value.some(npc => normalizeNpcNameKey(npc?.姓名) === playerKey);
                const npcName = 读取文本(cmd.value?.姓名);
                return Boolean(npcName && normalizeNpcNameKey(npcName) === playerKey);
            }
            // set 社交[i].姓名 = "主角名"：把既有 NPC 改名成主角
            if (action === 'set' && /^社交\[\d+\]\.姓名$/.test(normalizedKey)) {
                const nextName = 读取文本(cmd.value);
                return Boolean(nextName && normalizeNpcNameKey(nextName) === playerKey);
            }
            return false;
        };
        const protagonistIndices = diagnostics ? 定位独立违规命令(commands, protagonistAsNpc) : undefined;
        if (protagonistIndices ? protagonistIndices.length > 0 : commands.some(protagonistAsNpc)) {
            const message = `变量生成试图将主角「${playerName}」作为 NPC 加入社交列表，这是禁止的。社交列表只存储 NPC 和配角，不包含主角。请重新生成变量命令，移除所有与主角同名的社交条目。`;
            拒绝('protagonist', message, () => protagonistIndices ?? []);
        }
    }

    const titleNameHits = 提取新建称呼型非真名(commands);
    if (titleNameHits.length > 0) {
        const message = `变量生成将叙事称呼写进了真实姓名：${titleNameHits.join('、')}。真实姓名必须是完整的 2-4 字个人全名（如「陈金标」「韩镇山」），「韩帮主」「陈爷」「瘦高个」这类称呼应写入 叙事名称，请重新生成变量命令。`;
        拒绝('safety', message, () => 定位独立违规命令(commands, command => 提取新建称呼型非真名([command]).length > 0));
    }

    const renameIssues = 检测NPC姓名改写风险命令(commands, social);
    if (renameIssues.length > 0) {
        const message = `变量生成试图改写已生成 NPC 姓名：${renameIssues.join('；')}。前端不会修改既有变量，请重新生成变量命令并保留已有 NPC 姓名。`;
        拒绝('npcRename', message, () => 定位独立违规命令(commands, command => 检测NPC姓名改写风险命令([command], social).length > 0));
    }

    const deletionIssues = 检测社交删除风险命令(commands, social);
    if (deletionIssues.length > 0) {
        const message = `变量生成试图删除或替换既有 NPC：${deletionIssues.join('；')}。未经玩家手动确认，变量生成只能更新 NPC 字段，不能删除角色或整组覆盖社交列表。`;
        拒绝('npcDeletion', message, () => 定位独立违规命令(commands, command => 检测社交删除风险命令([command], social).length > 0));
    }

    const realmConfig = params.realmConfig || 获取境界配置(params.openingConfig?.题材模式, params.openingConfig?.modeRuntimeProfile);
    const realmRegressionIssues = 检测NPC境界回退风险命令(commands, social, params.parsedResponse, realmConfig);
    if (realmRegressionIssues.length > 0) {
        const message = `变量生成试图无依据降低既有 NPC 境界：${realmRegressionIssues.join('；')}。NPC 的境界文案与境界层级是持久真值；只有正文明确发生永久跌境、修为被废或证实旧档案有误时才能同步降低。请重新生成变量命令。`;
        拒绝('insufficientEvidence', message, () => 提取NPC境界回退风险命令索引(commands, social, params.parsedResponse, realmConfig));
    }

    const { issues: rewardPlaceholderIssues, commandIndices } = 提取命令中的任务奖励占位(commands);
    if (rewardPlaceholderIssues.length > 0) {
        const message = `变量生成写入了不可结算的任务奖励：${rewardPlaceholderIssues.join('；')}。请重新生成任务变量命令：奖励描述必须明确到可显示、可结算的奖励，例如“奖励点 +100”“D级支线剧情 +1”“可分配属性点 +1”“急救包 x1”，不能写未知、待定、看情况或无奖励。`;
        拒绝('taskReward', message, () => commandIndices);
    }

    const deathIssues = 检测NPC死亡判定风险命令(commands, social, params.parsedResponse);
    if (deathIssues.length > 0) {
        const message = `变量生成试图把 NPC 判定为死亡/已故，但证据不足：${deathIssues.join('；')}。死亡判定必须同时写入：当前血量归零、死亡状态、死亡时间、死亡描述；否则只能写重伤、濒死、失踪或状态未知。请重新生成变量命令。`;
        拒绝('insufficientEvidence', message, () => 提取NPC死亡风险命令索引(commands, social, params.parsedResponse));
    }

    const overwriteOptions = { beforeSocial: params.beforeSocial, reviewNotes: params.reviewNotes };
    const profileOverwriteIssues = 检测NPC档案覆写风险命令(commands, social, params.parsedResponse, overwriteOptions);
    if (profileOverwriteIssues.length > 0) {
        const message = `变量生成试图无依据覆写既有 NPC 核心档案：${profileOverwriteIssues.join('；')}。若本回合发言者或新人物与该 NPC 并非同一人，必须通过 push 社交 = {...} 新建独立档案或更新对应人物原有索引，严禁把他人性别/身份/外貌写入既有角色（尤其是女一/主要角色）。请重新生成变量命令。`;
        拒绝('insufficientEvidence', message, () => 提取NPC档案覆写风险命令索引(commands, social, params.parsedResponse, overwriteOptions));
    }
};

export const 校验变量命令角色安全 = (commands: TavernCommand[], params: 变量命令角色安全参数): void => {
    执行变量命令角色安全检查(commands, params);
};

export const collectVariableCommandSafetyDiagnostics = (
    commands: TavernCommand[], params: Parameters<typeof 校验变量命令角色安全>[1]
): VariableCommandSafetyDiagnostic[] => {
    const diagnostics: VariableCommandSafetyDiagnostic[] = [];
    执行变量命令角色安全检查(commands, params, diagnostics);
    return diagnostics;
};
export const variableCommandProtectionCode = (reason: string): VariableCommandRejectionCode => {
    if (/改写.*姓名/.test(reason)) return 'npcRename';
    if (/删除|替换既有 NPC/.test(reason)) return 'npcDeletion';
    if (/主角.*NPC/.test(reason)) return 'protagonist';
    if (/模板姓名黑名单/.test(reason)) return 'templateName';
    if (/依据|证据/.test(reason)) return 'insufficientEvidence';
    return 'safety';
};

export const readVariableCommandValue = (state: any, rawKey: string): any => {
    const key = normalizeStateCommandKey(rawKey).replace(/^gameState\./, '');
    const tokens = key.replace(/\[(\d+)\]/g, '.$1').split('.');
    let value = state;
    for (const token of tokens) {
        if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, token)) return undefined;
        value = value[token];
    }
    return value;
};

// “亲密边界档案”的子字段长挂在 `社交[i].亲密边界档案.*` 下。模型偶尔把基准矜持度这类子字段
// 写成扁平路径 `社交[i].基准矜持度`，注册表会按未登记路径拦截。只要没有任何 NPC 把它当顶层
// 字段用过，就在这里改写成正确的嵌套路径；有既有用法时尊重现状，不做改写。
const 亲密边界档案子字段集合 = new Set([
    '边界原型', 'ASD权重',
    '好感阈值', '私密度阈值', '欲望阈值', '当前欲望值',
    '基准矜持度', 'ASD基准值', '欲望基准', '场合敏感度', '公开场合克制', '关系门槛', 'ASD部位阈值', '部位边界', '越界反应'
]);

export const 归一化亲密边界档案命令键 = (cmd: TavernCommand, stateLike: any): TavernCommand => {
    if (!cmd || typeof cmd.key !== 'string') return cmd;
    const key = normalizeStateCommandKey(cmd.key);
    const match = key.match(/^gameState\.社交\[(\d+)\]\.([^.[\]]+)$/u);
    if (!match || !亲密边界档案子字段集合.has(match[2])) return cmd;
    const socialList = Array.isArray(stateLike?.社交) ? stateLike.社交 : [];
    const field = match[2];
    const usedTopLevel = socialList.some((item: any) => item && typeof item === 'object' && !Array.isArray(item) && field in item);
    if (usedTopLevel) return cmd;
    return { ...cmd, key: `gameState.社交[${match[1]}].亲密边界档案.${field}` };
};

// 生成/审查共用路径与动作入口。审查进一步执行严格类型检查，避免旧档兼容转换成为写入依据。
export const validateVariableCommandBasics = (cmd: TavernCommand, state: any, strictTypes = false): { code: VariableCommandRejectionCode; reason: string } | null => {
    if (!合法变量命令动作(cmd?.action)) return { code: 'invalidAction', reason: '命令动作无效，仅允许 set、add、sub、push 和 delete。' };
    const key = typeof cmd?.key === 'string' ? normalizeStateCommandKey(cmd.key) : '';
    const pathIssue = 变量生成路径限制原因(cmd?.key, key);
    if (pathIssue) return { code: 'unregisteredPath', reason: pathIssue };
    if (strictTypes && !/^gameState\.[^.\s\[\]]+(?:\.[^.\s\[\]]+|\[\d+\])*$/.test(key)) {
        return { code: 'unregisteredPath', reason: '目标路径格式无效，字段之间应以点分隔，数组位置应使用方括号和数字。' };
    }
    if (/(?:^|[.\[])(?:__proto__|constructor|prototype)(?:[.\]]|$)/.test(key)) {
        return { code: 'unregisteredPath', reason: '目标路径包含程序保留字段，禁止写入。' };
    }
    const validation = 校验变量命令是否登记(cmd, state);
    if (!validation.allowed) return { code: 'unregisteredPath', reason: validation.reason || '未登记路径' };
    if (!strictTypes || cmd.action === 'delete') return null;
    const current = readVariableCommandValue(state, key);
    const typeError = (reason: string) => ({ code: 'typeError' as const, reason });
    if (cmd.action === 'push' && !Array.isArray(current)) return typeError('push 的目标必须为现有数组。');
    if (cmd.action === 'add' || cmd.action === 'sub') {
        if (typeof current !== 'number') return typeError('add 或 sub 的目标必须是现有数值字段。');
        if (typeof cmd.value !== 'number' || !Number.isFinite(cmd.value)) return typeError('add 或 sub 的增减值必须是有限数字。');
    }
    if (cmd.action === 'set' && current != null) {
        const mismatch = Array.isArray(current) ? !Array.isArray(cmd.value)
            : typeof current !== typeof cmd.value || (typeof current === 'object' && (cmd.value === null || Array.isArray(cmd.value)));
        if (mismatch) {
            const names: Record<string, string> = { string: '文本', number: '数字', boolean: '布尔值', object: '对象', undefined: '未提供值' };
            const describeType = (value: unknown) => value === null ? '空值' : Array.isArray(value) ? '数组' : names[typeof value] || '不支持的类型';
            return typeError(`set 的目标需要${describeType(current)}，但 AI 返回了${describeType(cmd.value)}。`);
        }
    }
    const invalidValueReason = (value: unknown): string | undefined => {
        if (typeof value === 'number' && !Number.isFinite(value)) return '命令值含有非有限数字，无法写入。';
        if (!value || typeof value !== 'object') return;
        for (const [key, child] of Object.entries(value)) {
            if (['__proto__', 'constructor', 'prototype'].includes(key)) return '命令值包含程序保留的对象字段，禁止写入。';
            const reason = invalidValueReason(child);
            if (reason) return reason;
        }
    };
    const invalid = invalidValueReason(cmd.value);
    if (invalid) return typeError(invalid);
    return null;
};
