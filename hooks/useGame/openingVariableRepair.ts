import type { TavernCommand } from '../../types';
import { 解析命令块, 提取首尾思考区段, 移除命令单行注释 } from '../../services/ai/storyResponseParser';
import { describeVariableCommandBlockIssue, describeVariableReplyInterruption, inspectVariableCommandBlock, stripVariableOuterHtmlComments } from '../../services/ai/variableCommandBlock';
import { normalizeStateCommandKey } from '../../utils/stateHelpers';
import { isVariableTaskRewardPlaceholder, readVariableCommandValue, validateVariableCommandBasics, 是否允许变量生成命令, type VariableCommandRejectionCode } from './variableCommandValidation';

export type OpeningVariableCommandEntry = { index: number; command: TavernCommand };
export type OpeningVariableCommandFailure = OpeningVariableCommandEntry & { kind: 'basics' | 'taskReward'; reason: string };
export type OpeningVariableRepairPlan = {
    index: number;
    original: TavernCommand;
    key: string;
    kind: 'numericPath' | 'reputation' | 'taskReward';
    reason: string;
    currentValue: unknown;
};

type PathPart = string | number;
const hasOwn = (value: object, key: string | number) => Object.prototype.hasOwnProperty.call(value, key);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const commandActions = new Set(['add', 'set', 'push', 'delete', 'sub']);
const dangerousPathParts = new Set(['__proto__', 'constructor', 'prototype']);

const readStrictJson = (source: string): unknown => {
    const result: unknown = JSON.parse(source);
    // JSON.parse 会取重复字段的最后一个值；补写协议不接受这种有歧义的输入。
    const frames: (Set<string> | null)[] = [];
    for (const token of source.matchAll(/("(?:[^"\\]|\\[\s\S])*")\s*(:)?|[{}\[\]]/gu)) {
        if (token[2]) {
            const fields = frames.at(-1);
            const key: string = JSON.parse(token[1]);
            if (fields?.has(key)) throw new Error('JSON 包含重复字段');
            fields?.add(key);
        } else if (token[0] === '{') frames.push(new Set());
        else if (token[0] === '[') frames.push(null);
        else if (token[0] === '}' || token[0] === ']') frames.pop();
    }
    return result;
};

const equalJson = (left: unknown, right: unknown): boolean => {
    if (Object.is(left, right)) return true;
    if (Array.isArray(left)) return Array.isArray(right) && left.length === right.length && left.every((item, i) => equalJson(item, right[i]));
    if (!isRecord(left) || !isRecord(right)) return false;
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => hasOwn(right, key) && equalJson(left[key], right[key]));
};

const sameCommands = (left: readonly TavernCommand[], right: readonly TavernCommand[]) => left.length === right.length
    && left.every((command, index) => command.action === right[index]?.action && command.key === right[index]?.key
        && equalJson(command.value, right[index].value));

const parseJsonCommands = (value: unknown): TavernCommand[] | null => {
    const entries = Array.isArray(value) ? value : isRecord(value) && Object.keys(value).length === 1 ? value.tavern_commands : undefined;
    if (!Array.isArray(entries)) return null;
    const commands: TavernCommand[] = [];
    for (const entry of entries) {
        if (!isRecord(entry)) return null;
        const [actionField, keyField] = hasOwn(entry, 'action') ? ['action', 'key'] : ['op', 'path'];
        const rawAction = entry[actionField];
        const rawKey = entry[keyField];
        const action = typeof rawAction === 'string' ? rawAction.trim().toLowerCase() as TavernCommand['action'] : null;
        if (!action || !commandActions.has(action) || typeof rawKey !== 'string' || !rawKey.trim()
            || (action !== 'delete' && !hasOwn(entry, 'value'))
            || Object.keys(entry).some(key => key !== actionField && key !== keyField && key !== 'value')) return null;
        commands.push({ action, key: rawKey.trim(), value: entry.value ?? null });
    }
    return commands;
};

const stripLineDelimiter = (text: string) => text.replace(/[；;，,]\s*$/u, '').trimEnd();

// 与通用解析器的多行值边界一致，但要求真实括号配对和合法 JSON，不接受自动补括号或丢行。
const collectJsonValue = (initial: string, lines: readonly string[], index: number) => {
    const stack: string[] = [];
    const chunks: string[] = [];
    let quoted = false;
    let escaped = false;
    for (let chunk = initial; ; chunk = lines[++index]) {
        chunks.push(chunk);
        for (const char of chunk) {
            if (quoted) {
                if (escaped) escaped = false;
                else if (char === '\\') escaped = true;
                else if (char === '"') quoted = false;
            } else if (char === '"') quoted = true;
            else if (char === '{') stack.push('}');
            else if (char === '[') stack.push(']');
            else if ((char === '}' || char === ']') && stack.pop() !== char) return null;
        }
        if (quoted) return null; // JSON 字符串不能跨原始换行。
        if (!stack.length) return { value: readStrictJson(stripLineDelimiter(chunks.join('\n'))), index };
        if (index + 1 >= lines.length) return null;
    }
};

const parseLineCommands = (text: string): TavernCommand[] | null => {
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const commands: TavernCommand[] = [];
    for (let i = 0; i < lines.length; i += 1) {
        const start = i;
        const line = lines[i].replace(/^\[#\d+\]\s*/i, '').replace(/^#\d+\s*/i, '').replace(/^\[\d+\]\s*/i, '')
            .replace(/^(?:[-*•]\s*|\d+[.)、]\s*)/, '').trim();
        const head = /^([^\s=＝:：]+)\s+([^\s=＝:：]+)([\s\S]*)$/u.exec(line);
        if (!head) return null;
        const tail = head[3].trimStart();
        let valueText = tail.replace(/^[=＝:：]\s*/u, '').trim();
        const isDelete = /^(?:delete|删除|移除)$/iu.test(head[1]);
        let structured: ReturnType<typeof collectJsonValue> = null;
        if (isDelete) {
            if (tail && (!/^[=＝:：]/u.test(tail) || stripLineDelimiter(valueText).toLowerCase() !== 'null')) return null;
        } else {
            if (!valueText && /^[{\[]/u.test(lines[i + 1] ?? '')) valueText = lines[++i];
            if (!valueText) return null;
            if (/^[{\[]/u.test(valueText)) {
                structured = collectJsonValue(valueText, lines, i);
                if (!structured) return null;
                i = structured.index;
            } else {
                const scalar = stripLineDelimiter(valueText);
                if (!scalar || /^[=＝)\]}]/u.test(scalar)) return null;
                if (scalar.startsWith('"') && typeof readStrictJson(scalar) !== 'string') return null;
                if (scalar.startsWith("'") && !/^'(?:[^'\\]|\\.)*'$/u.test(scalar)) return null;
            }
        }
        // 逐条复用既有动词/标量兼容，再和整块解析结果比对，不能把坏行丢掉后再补写。
        const parsed = 解析命令块(lines.slice(start, i + 1).join('\n'));
        if (parsed.length !== 1 || parsed[0].key !== head[2]
            || (!isDelete && parsed[0].value === null && stripLineDelimiter(valueText).toLowerCase() !== 'null')
            || (structured && !equalJson(structured.value, parsed[0].value))) return null;
        commands.push(parsed[0]);
    }
    return commands;
};

const completeFinishReasons = new Set(['stop', 'stop_sequence', 'end_turn', 'done', 'complete', 'completed']);
const thinkingTagToken = /<\s*(\/?)\s*(?:thinking|think)\s*>/giu;
// 前置思考区按平衡计数剥离：模型在思考里举例/嵌套 thinking 标签时，
// 非贪婪匹配会把内层闭合误认成思考区结束，随后又因内部残留标签整批拒绝。
// 深度归零处才是真边界；始终不归零（内层未闭合吞掉命令区）仍拒绝。
const stripLeadingThinkingBlocks = (text: string): string | null => {
    let rest = text;
    for (;;) {
        const opening = /^<\s*(?:thinking|think)\s*>/iu.exec(rest);
        if (!opening) return rest;
        let depth = 0;
        let end = -1;
        for (const token of rest.matchAll(thinkingTagToken)) {
            depth += token[1] ? -1 : 1;
            if (depth === 0) { end = token.index + token[0].length; break; }
            if (depth < 0) break;
        }
        if (end < 0) return null;
        rest = rest.slice(end).trimStart();
    }
};
// 命令区之后的事后复核 thinking 同理剥离（须平衡闭合且其后无其他内容），
// 未闭合或夹带其他文字时不剥，仍由后续协议校验拒绝。
const stripTrailingThinkingBlocks = (text: string): string => {
    const rest = text.trimEnd();
    if (!/<\s*\/\s*(?:thinking|think)\s*>$/iu.test(rest)) return rest;
    // 标签只收集一次，反向连续确定可剥离边界，避免多区段时重复扫描。
    const tokens = [...rest.matchAll(thinkingTagToken)];
    let depth = 0;
    let boundary = rest.length;
    let stripStart = -1;
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
        const token = tokens[i];
        if (depth === 0 && rest.slice(token.index + token[0].length, boundary).trim()) break;
        depth += token[1] ? 1 : -1;
        if (depth < 0) break;
        if (depth === 0) {
            stripStart = token.index;
            boundary = token.index;
        }
    }
    return stripStart < 0 ? rest : rest.slice(0, stripStart).trimEnd();
};
const protocolTag = /<\s*\/?\s*(?:说明|校准说明|校准报告|命令|think(?:ing)?)(?=\s|>|$)/iu;

type OpeningReplyEnd = { sawDone: boolean; finishReason?: string };
const readFinishReason = (end?: OpeningReplyEnd) => end?.finishReason?.trim().toLowerCase().replace(/^finish_reason_/u, '') || '';
// 上游确认截断或拦截时，即使命令看上去闭合，也不能把已解析部分当作完整开局。
export const openingVariableReplyWasInterrupted = (end?: OpeningReplyEnd): boolean => Boolean(describeVariableReplyInterruption(end));

const readClosedCommandBlock = (rawText: string, end?: OpeningReplyEnd, allowCompatibility = false):
    { block: string; body: string } | { reason: string } => {
    const blockInspection = inspectVariableCommandBlock(rawText);
    if (blockInspection.kind !== 'complete' && blockInspection.kind !== 'absent') {
        return { reason: describeVariableCommandBlockIssue(blockInspection.kind) };
    }
    const interruption = describeVariableReplyInterruption(end);
    if (interruption) return { reason: interruption };
    const finishReason = readFinishReason(end);
    if (!allowCompatibility && finishReason && !completeFinishReasons.has(finishReason)) {
        return { reason: 'AI 接口返回了无法识别的结束状态，无法确认命令是否生成完整。' };
    }
    if (!rawText.trim()) return { reason: 'AI 返回空响应，没有可校验的变量命令。' };
    const withoutHtmlComments = stripVariableOuterHtmlComments(rawText);
    const strippedLeading = stripLeadingThinkingBlocks(withoutHtmlComments.trim());
    if (strippedLeading === null) return { reason: '思考标签嵌套或没有正确配对，无法确认命令区块的起点。' };
    const text = stripTrailingThinkingBlocks(strippedLeading);
    // 命令块结尾缺 </命令> 时与 inspectVariableCommandBlock 同口径容错补闭合。
    const tagged = /^<(说明|校准说明|校准报告)>([\s\S]*?)<\/\1>\s*<命令>([\s\S]*?)(?:<\/命令>)?$/u.exec(text);
    let block = tagged && !protocolTag.test(tagged[2]) ? tagged[3] : undefined;
    if (block === undefined && allowCompatibility) {
        // 无标签的命令列表也被生产解析器兼容，但必须逐项核对，不能从任意文字捞子集。
        const thinking = 提取首尾思考区段(withoutHtmlComments);
        const visible = (thinking.matched ? stripVariableOuterHtmlComments(thinking.textWithoutThinking) : withoutHtmlComments).trim();
        if (blockInspection.kind === 'complete') block = blockInspection.content;
        else if (visible && !protocolTag.test(visible)) block = visible;
    }
    if (block === undefined) return { reason: '回复中没有可单独识别的 <命令> 区块，请将命令放在配对标签内。' };
    if (protocolTag.test(block)) return { reason: '命令区块混入了其他协议标签，无法逐项核对。' };
    block = block.trim();
    const fence = /^```(?:json|text|plaintext|markdown)?[^\S\r\n]*\r?\n([\s\S]*?)\r?\n```$/iu.exec(block);
    let body = fence ? fence[1].trim() : block;
    if (allowCompatibility) {
        // 仅移除非命令装饰行；下面仍会与生产解析出来的完整列表逐项、按原序比对。
        body = 移除命令单行注释(body).split(/\r?\n/u).filter(line => !/^\s*(?:#{1,6}\s+|-{3,}\s*$)/u.test(line)).join('\n').trim();
    }
    return /^\s*```/mu.test(body) ? { reason: '命令区块的代码围栏没有正确闭合，或混入了额外代码围栏。' } : { block, body };
};

const readCleanCommands = (body: string): TavernCommand[] | null => {
    if (!body || /^(?:无|none)$/iu.test(body)) return [];
    // `[1] set …` 是带序号的逐行格式，不是 JSON 数组。
    if (/^[{\[]/u.test(body) && !/^\[(?:#)?\d+\]\s*\S/u.test(body)) return parseJsonCommands(readStrictJson(body));
    return parseLineCommands(body);
};

export const hasCompleteOpeningVariableReply = (rawText: string, expected: readonly TavernCommand[], end?: OpeningReplyEnd): boolean => {
    const sealed = readClosedCommandBlock(rawText, end);
    if ('reason' in sealed) return false;
    try {
        const complete = readCleanCommands(sealed.body);
        return complete !== null && sameCommands(complete, expected) && sameCommands(解析命令块(sealed.block), expected);
    } catch {
        return false;
    }
};

const readPath = (key: string): PathPart[] | null => {
    if (!/^gameState\.[^.\s\[\]]+(?:\.[^.\s\[\]]+|\[\d+\])*$/u.test(key)) return null;
    const parts = Array.from(key.slice('gameState.'.length).matchAll(/([^.[\]]+)|\[(\d+)\]/gu), match => match[1] ?? Number(match[2]));
    if (parts.some(part => typeof part === 'number' ? !Number.isSafeInteger(part) : dangerousPathParts.has(part))) return null;
    return parts;
};

const readOwnPathValue = (state: Record<string, unknown>, path: readonly PathPart[]): unknown => {
    let current: unknown = state;
    for (const part of path) {
        if (typeof part === 'number') {
            if (!Array.isArray(current) || !hasOwn(current, part)) return undefined;
            current = current[part];
        } else {
            if (!isRecord(current) || !hasOwn(current, part)) return undefined;
            current = current[part];
        }
    }
    return current;
};

// 路径中形如 `.0` 的旧写法与 `[0]` 可能触碰同一个位置；冲突判断时合并比较。
const isPrefix = (shorter: readonly PathPart[], longer: readonly PathPart[]): boolean => shorter.length <= longer.length
    && shorter.every((part, index) => String(part) === String(longer[index]));

const taskIdentityText = (value: unknown) => typeof value === 'string'
    ? value.normalize('NFKC').replace(/[\s\p{P}]/gu, '').toLowerCase()
    : '';

const taskIdentity = (task: unknown) => {
    if (!isRecord(task)) return null;
    const title = taskIdentityText(task.标题);
    const id = [task.ID, task.id, task.任务ID].map(taskIdentityText).find(Boolean);
    return (title && !/^(?:未知|未命名|待定|无)$/u.test(title)) || id ? { title, id } : null;
};

const areDistinctTasks = (left: unknown, right: unknown): boolean => {
    const a = taskIdentity(left);
    const b = taskIdentity(right);
    if (!a || !b || (a.id && a.id === b.id) || (a.title && a.title === b.title)) return false;
    return Boolean((a.title && b.title) || (a.id && b.id));
};

const hasPathConflict = (path: readonly PathPart[], original: TavernCommand, other: TavernCommand): boolean => {
    const key = typeof other?.key === 'string' ? normalizeStateCommandKey(other.key) : '';
    const otherPath = readPath(key);
    if (!otherPath) {
        // 通用状态应用器对路径较宽容；同根畸形路径不能断言互不影响。
        const root = `gameState.${path[0]}`;
        return key === root || key.startsWith(`${root}.`) || key.startsWith(`${root}[`);
    }
    if (isPrefix(path, otherPath) || isPrefix(otherPath, path)) {
        return !(path.length === 1 && otherPath.length === 1 && path[0] === '任务列表'
            && original.action === 'push' && other.action === 'push' && areDistinctTasks(original.value, other.value));
    }
    const last = otherPath.at(-1);
    const targetIndex = path[otherPath.length - 1];
    if (targetIndex === undefined || !/^\d+$/u.test(String(targetIndex)) || !isPrefix(otherPath.slice(0, -1), path)) return false;
    // 数组 length 的赋值可截掉条目；通过数字索引删除则会把后面的条目前移。
    return last === 'length' || (other.action === 'delete' && typeof last === 'number' && Number(targetIndex) > last);
};

const differsByOneEdit = (left: string, right: string): boolean => {
    const a = Array.from(left);
    const b = Array.from(right);
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
    if (a.length === b.length && i === a.length) return false;
    return a.slice(i + Number(a.length >= b.length)).join('') === b.slice(i + Number(b.length >= a.length)).join('');
};

const isReputationPath = (path: readonly PathPart[]) => path.length === 4 && path[0] === '世界' && path[1] === '势力列表'
    && typeof path[2] === 'number' && path[3] === '主角声望';
const isTaskRewardPath = (path: readonly PathPart[]) => path.length === 3 && path[0] === '任务列表'
    && typeof path[1] === 'number' && path[2] === '奖励描述';
const rewardItems = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : [value];

export const createOpeningVariableRepairPlan = ({ baseState, storyCommands, accepted, failure }: {
    baseState: Record<string, any>;
    storyCommands: readonly TavernCommand[];
    accepted: readonly OpeningVariableCommandEntry[];
    failure: OpeningVariableCommandFailure;
}): OpeningVariableRepairPlan | null => {
    const { index, command: original, reason } = failure;
    if (!Number.isSafeInteger(index + 1) || index < 0 || typeof original?.key !== 'string'
        || accepted.some(entry => entry.index === index)) return null;
    const originalKey = normalizeStateCommandKey(original.key);
    const path = readPath(originalKey);
    if (!path) return null;
    const parentPath = path.slice(0, -1);
    const parent = readOwnPathValue(baseState, parentPath);
    const basics = validateVariableCommandBasics(original, baseState);
    let key = originalKey;
    let targetPath = path;
    let kind: OpeningVariableRepairPlan['kind'];
    let currentValue = readOwnPathValue(baseState, path);

    if (failure.kind === 'basics') {
        if (basics?.code !== 'unregisteredPath' || !isFiniteNumber(original.value)) return null;
        if (isReputationPath(path)) {
            if (original.action !== 'set' || Math.abs(original.value) <= 100 || !isRecord(parent)
                || validateVariableCommandBasics({ ...original, value: 0 }, baseState, true)) return null;
            kind = 'reputation';
        } else {
            const leaf = path.at(-1);
            if (basics.reason !== '目标路径未登记' || path.length < 2 || typeof leaf !== 'string' || !isRecord(parent)
                || !['set', 'add', 'sub'].includes(original.action)) return null;
            const prefix = originalKey.slice(0, -leaf.length);
            const candidates = Object.keys(parent).filter(field => /^[^.\s\[\]]+$/u.test(field) && !dangerousPathParts.has(field)
                && isFiniteNumber(parent[field]) && differsByOneEdit(leaf, field));
            if (candidates.length !== 1) return null;
            key = prefix + candidates[0];
            if (validateVariableCommandBasics({ ...original, key }, baseState, true)) return null;
            targetPath = [...parentPath, candidates[0]];
            currentValue = parent[candidates[0]];
            kind = 'numericPath';
        }
    } else {
        if (basics) return null;
        let invalidReward: unknown;
        if (original.action === 'push' && path.length === 1 && path[0] === '任务列表') {
            if (!isRecord(original.value) || !taskIdentity(original.value)
                || !Array.isArray(currentValue) || currentValue.some(task => !areDistinctTasks(original.value, task))
                || validateVariableCommandBasics(original, baseState, true)) return null;
            invalidReward = original.value.奖励描述;
            currentValue = undefined; // push 没有现存同一任务，不需要把整份任务列表发给补写模型。
        } else if (original.action === 'set' && isTaskRewardPath(path) && isRecord(parent)) {
            if (validateVariableCommandBasics({ ...original, value: [] }, baseState, true)) return null;
            invalidReward = original.value;
        } else return null;
        if (!rewardItems(invalidReward).some(isVariableTaskRewardPlaceholder)) return null;
        kind = 'taskReward';
    }

    const conflicts = (other: TavernCommand) => hasPathConflict(targetPath, original, other)
        || (key !== originalKey && hasPathConflict(path, original, other));
    if (storyCommands.some(conflicts) || accepted.some(entry => conflicts(entry.command))) return null;
    return { index, original, key, kind, reason, currentValue };
};

/** 只携带程序构造的补写诊断；不得附加供应商原文或 JSON.parse 的自由文本。 */
export class OpeningVariableRepairProtocolError extends Error {
    constructor(description: string, index?: number) {
        super(`${index === undefined ? '开局变量补写协议' : `第 ${index + 1} 条开局变量补写`}：${description}`);
        this.name = 'OpeningVariableRepairProtocolError';
    }
}

const readRepairProtocolJson = (raw: string, index?: number): unknown => {
    if (!raw.trim()) throw new OpeningVariableRepairProtocolError('回复为空，必须返回完整的纯 JSON。', index);
    try { return readStrictJson(raw.trim()); } catch (error) {
        // SyntaxError.message 可能包含整段原响应，不能原样显示或写日志。
        const description = error instanceof Error && error.message === 'JSON 包含重复字段'
            ? 'JSON 包含重复字段，无法确定应使用哪一个值。'
            : '回复不是合法的 JSON；请返回完整的纯 JSON，不要添加说明文字、Markdown 围栏或协议标签。';
        throw new OpeningVariableRepairProtocolError(description, index);
    }
};

const repairProtocolFields = (reply: Record<string, unknown>, fields: readonly string[], invalid: (reason: string) => never, label = '补写回复') => {
    const missing = fields.filter(field => !hasOwn(reply, field));
    if (missing.length) invalid(`${label}缺少必填字段：${missing.join('、')}。`);
    if (Object.keys(reply).some(field => !fields.includes(field))) invalid(`${label}包含协议外字段；仅允许 ${fields.join('、')}。`);
};

const repairRewards = (value: unknown, invalid: (reason: string) => never): void => {
    if (!Array.isArray(value)) invalid('奖励描述必须是字符串数组。');
    const items = value as unknown[];
    if (!items.length) invalid('奖励描述数组不能为空。');
    for (const [position, item] of items.entries()) {
        if (typeof item !== 'string') invalid(`奖励描述第 ${position + 1} 项必须是字符串。`);
        if (!(item as string).trim()) invalid(`奖励描述第 ${position + 1} 项不能为空或仅包含空白。`);
        if (isVariableTaskRewardPlaceholder(item)) invalid(`奖励描述第 ${position + 1} 项仍为占位内容，必须给出具体可结算的奖励。`);
    }
};

export const parseOpeningVariableRepairReply = (raw: string, plan: OpeningVariableRepairPlan): TavernCommand => {
    const invalid = (description: string): never => { throw new OpeningVariableRepairProtocolError(description, plan.index); };
    const reply = readRepairProtocolJson(raw, plan.index);
    if (!isRecord(reply)) return invalid('回复必须是 JSON 对象。');
    repairProtocolFields(reply, ['index', 'key', 'value'], invalid);
    if (!Number.isSafeInteger(reply.index) || (reply.index as number) < 1) return invalid('index（原命令序号）必须是从 1 开始的安全整数。');
    if (reply.index !== plan.index + 1) return invalid(`补写序号必须为 ${plan.index + 1}，不能应答其他原命令。`);
    if (typeof reply.key !== 'string' || !reply.key.trim()) return invalid('key 路径必须是非空字符串。');
    if (reply.key !== plan.key) return invalid(`补写必须使用指定的路径 ${plan.key}，不能改写其他路径。`);
    const { original } = plan;
    if (plan.kind === 'numericPath') {
        if (!Object.is(reply.value, original.value)) return invalid('本条数值路径补写只允许修正路径，不得改变原命令的 value。');
        return { ...original, key: plan.key };
    }
    if (plan.kind === 'reputation') {
        if (!isFiniteNumber(reply.value)) return invalid('声望修正值必须是有限数值。');
        if (!Number.isInteger(reply.value)) return invalid('声望修正值必须是整数。');
        if (Math.abs(reply.value) > 100) return invalid('声望修正值必须在 -100 至 100 范围内。');
        return { ...original, value: reply.value };
    }
    repairRewards(reply.value, invalid);
    return { ...original, value: original.action === 'push' ? { ...original.value, 奖励描述: reply.value } : reply.value };
};

export type OpeningVariableRepairIssue = {
    code: VariableCommandRejectionCode | 'taskReward';
    reason: string;
    source: 'basic' | 'guard' | 'execution';
};

export type OpeningVariableRepairTarget = OpeningVariableCommandEntry & {
    issues: OpeningVariableRepairIssue[];
    /** 保留既有可机械确定的修正：模型不用重写完整任务对象。 */
    exact?: OpeningVariableRepairPlan;
    paths: string[];
    appendPath?: string;
};

const isWritableKey = (key: string) => Boolean(readPath(key) && !/(?:\.|\])length$/u.test(key)
    && 是否允许变量生成命令({ action: 'set', key, value: null }));
type OpeningReplySlot = { command: TavernCommand; issue?: OpeningVariableRepairIssue };

/** 只有逐项位置及路径都能核对时，才把完整命令块中的缺值/非法动作也纳入补写。 */
export const inspectOpeningVariableReply = (rawText: string, expected: readonly TavernCommand[], end?: OpeningReplyEnd):
    { slots: OpeningReplySlot[] } | { reason: string } => {
    const sealed = readClosedCommandBlock(rawText, end, true);
    if ('reason' in sealed) return sealed;
    const inconsistent = { reason: '原始命令与解析后的命令在数量、顺序或内容上不一致，不能只写入其中一部分。' };
    try {
        const clean = readCleanCommands(sealed.body);
        if (!sameCommands(解析命令块(sealed.block), expected)) return inconsistent;
        if (clean && sameCommands(clean, expected)) return { slots: [...expected].map(command => ({ command })) };
        const body = sealed.body;
        const json = /^[{\[]/u.test(body) && !/^\[(?:#)?\d+\]\s*\S/u.test(body) ? readStrictJson(body) : null;
        const jsonEntries = Array.isArray(json) ? json : isRecord(json) && Array.isArray(json.tavern_commands) ? json.tavern_commands : null;
        const slots: OpeningReplySlot[] = [];
        const parsedSlots: TavernCommand[] = [];
        const append = (parsed: TavernCommand[], action: unknown, key: unknown, value: unknown, hasValue: boolean): string | undefined => {
            if (typeof action !== 'string') return '缺少命令动作，或动作不是文本。';
            if (typeof key !== 'string' || !key.trim()) return '缺少目标路径，或路径不是文本。';
            if (!isWritableKey(normalizeStateCommandKey(key))) return '目标路径无效或禁止写入，无法确定补写范围。';
            if (parsed.length > 1) return '同一位置解析出了多条命令，无法逐项定位。';
            const command = parsed[0] || { action: action.trim().toLowerCase() as TavernCommand['action'], key, value };
            const missingValue = !hasValue && command.action !== 'delete';
            const invalidAction = !commandActions.has(command.action);
            if (!missingValue && !invalidAction) return '命令动作或值的解析结果与原始数据不一致。';
            slots.push({ command, issue: { source: 'basic', code: invalidAction ? 'invalidAction' : 'typeError',
                reason: invalidAction ? '命令动作未被识别，仅允许 set、add、sub、push 和 delete。' : '命令缺少要写入的值。' } });
            parsedSlots.push(...parsed);
        };
        if (Array.isArray(jsonEntries)) {
            for (const [index, item] of jsonEntries.entries()) {
                if (!isRecord(item)) return { reason: `命令列表第 ${index + 1} 项不是命令对象。` };
                const raw = JSON.stringify([item]);
                const parsed = 解析命令块(raw);
                // 生产兼容协议允许附带说明等附属键。只核对实际写入所需的动作、路径和值。
                const keys = hasOwn(item, 'action') ? ['action', 'key'] : ['op', 'path'];
                const fields = Object.fromEntries(Object.entries(item).filter(([key]) => keys.includes(key) || key === 'value'));
                const strict = parseJsonCommands([fields]);
                if (strict?.length === 1 && sameCommands(strict, parsed)) {
                    slots.push({ command: parsed[0] });
                    parsedSlots.push(...parsed);
                } else {
                    const reason = append(parsed, item.action ?? item.op, item.key ?? item.path, item.value, hasOwn(item, 'value'));
                    if (reason) return { reason: `命令列表第 ${index + 1} 项：${reason}` };
                }
            }
        } else if (json === null) {
            for (const [index, line] of body.split(/\r?\n/u).map((value, index) => [index, value.trim()] as const).filter(([, value]) => value)) {
                const parsed = 解析命令块(line);
                const strict = parseLineCommands(line);
                if (strict?.length === 1 && sameCommands(strict, parsed)) {
                    slots.push({ command: parsed[0] });
                    parsedSlots.push(...parsed);
                    continue;
                }
                // 这里只恢复边界明晰的单行缺值/动作错误，不接收无法划分的半截对象或任意说明文本。
                const match = /^([^\s=＝:：]+)\s+([^\s=＝:：]+)\s*[=＝:：]\s*(.*)$/u.exec(line);
                if (!match) return { reason: `命令区块第 ${index + 1} 行不是完整命令，或包含未闭合的多行值。` };
                const value = match[3].trim();
                const recovered = value ? parseLineCommands(`set ${match[2]} = ${value}`) : null;
                if (value && recovered?.length !== 1) return { reason: `命令区块第 ${index + 1} 行的值格式无效，或括号、引号未闭合。` };
                const reason = append(parsed, match[1], match[2], recovered?.[0]?.value ?? null, Boolean(value));
                if (reason) return { reason: `命令区块第 ${index + 1} 行：${reason}` };
            }
        } else return { reason: '命令区块的 JSON 不是命令数组，也未包含 tavern_commands 数组。' };
        return slots.length && sameCommands(parsedSlots, expected) ? { slots } : inconsistent;
    } catch (error) {
        if (error instanceof SyntaxError) return { reason: '命令中的 JSON 语法不正确（例如括号、引号或分隔符不成对），无法核对完整命令。' };
        if (error instanceof Error && error.message === 'JSON 包含重复字段') return { reason: '命令中的 JSON 含重复字段，无法确定应使用哪一个值。' };
        return { reason: '命令格式校验未能完成，无法确认哪部分可以安全写入。' };
    }
};

const writePath = (parts: readonly PathPart[]) => parts.reduce<string>((key, part) => typeof part === 'number' ? `${key}[${part}]` : `${key}.${part}`, 'gameState');

/** 有诊断就建立修补槽；无合法写入范围的槽仍可明确确认不落地。 */
export const createOpeningVariableRepairTarget = (input: {
    entry: OpeningVariableCommandEntry;
    issues: OpeningVariableRepairIssue[];
    baseState: Record<string, any>;
    storyCommands: readonly TavernCommand[];
    accepted: readonly OpeningVariableCommandEntry[];
}): OpeningVariableRepairTarget => {
    const { entry, issues, baseState, storyCommands, accepted } = input;
    const fallback = { ...entry, issues, paths: [] as string[] };
    const command = entry.command;
    const rewardOnly = issues.every(issue => issue.code === 'taskReward');
    const kind = rewardOnly ? 'taskReward' : issues.every(issue => issue.source === 'basic') ? 'basics' : null;
    const exact = kind ? createOpeningVariableRepairPlan({ baseState, storyCommands, accepted,
        failure: { ...entry, kind, reason: issues.map(issue => issue.reason).join('；') } }) : null;
    if (exact) return { ...fallback, paths: [exact.key], exact };

    const originalKey = normalizeStateCommandKey(typeof command.key === 'string' ? command.key : '');
    const protectedCommands = [...storyCommands, ...accepted.map(item => item.command)];
    const scopes = new Set<string>();
    const add = (key: string) => { if (isWritableKey(key)) scopes.add(key); };
    // 整根强制改成小范围的字段写入。任务奖励可由下方的专门规则仅修改占位字段。
    const path = readPath(originalKey);
    // push 误指数组元素时只能追加到已存在的数组，不能用 set 覆盖那个元素。
    if (path && command.action === 'push' && typeof path.at(-1) === 'number' && !rewardOnly) {
        const parent = path.slice(0, -1);
        const key = writePath(parent);
        if (['gameState.社交', 'gameState.角色.物品列表', 'gameState.环境.环境变量'].includes(key)
            && Array.isArray(readOwnPathValue(baseState, parent)) && !Array.isArray(readOwnPathValue(baseState, path)) && isWritableKey(key)) {
            return { ...fallback, paths: [key], appendPath: key };
        }
    }
    if (path && (path.length > 1 || command.action === 'push' || rewardOnly)) add(originalKey);
    if (path && command.action === 'set' && isRecord(command.value) && !rewardOnly) {
        // 不因一条坏命令扩大到其未提及的字段，候选仍会经过正式登记、冲突和保护校验。
        const parent = readOwnPathValue(baseState, path);
        if (isRecord(parent)) for (const field of Object.keys(command.value)) {
            if (/^[^.\s\[\]]+$/u.test(field) && hasOwn(parent, field)) add(`${originalKey}.${field}`);
        }
    }
    if (path && command.action === 'set' && !isRecord(command.value) && !rewardOnly) {
        // 基态是对象而模型给了标量（如天气字符串）时，展开基态子字段让补写可只写叶子。
        const parent = readOwnPathValue(baseState, path);
        if (isRecord(parent)) for (const field of Object.keys(parent)) {
            if (/^[^.\s\[\]]+$/u.test(field)) add(`${originalKey}.${field}`);
        }
    }

    if (issues.some(issue => issue.code === 'unregisteredPath') && !rewardOnly) {
        if (path && readOwnPathValue(baseState, path) === undefined) {
            scopes.delete(originalKey);
            // 不将未登记的场所账本改写到别的世界字段。
            if (originalKey === 'gameState.世界.场所交易账本') return fallback;
            const parent = path.slice(0, -1);
            const owner = readOwnPathValue(baseState, parent);
            if (path.length > 1 && isRecord(owner) && typeof path.at(-1) === 'string') {
                // 同一已知对象下能核对的字段，不再要求一定是唯一一字笔误。
                const candidateFields = Object.keys(owner).filter(field => /^[^.\s\[\]]+$/u.test(field)
                    && (command.value == null || owner[field] == null || typeof owner[field] === typeof command.value
                        || (command.action === 'push' && Array.isArray(owner[field]))));
                for (const field of candidateFields) add(writePath([...parent, field]));
            }
            if (!hasOwn(baseState, path[0])) {
                for (const root of Object.keys(baseState)) {
                    const candidate = [root, ...path.slice(1)];
                    if (candidate.length > 1 && readOwnPathValue(baseState, candidate) !== undefined) add(writePath(candidate));
                }
            }
        }
        const tail = /^(.*)\[(?:last|tail|尾项|最后一项|-1)\](.*)$/iu.exec(originalKey);
        if (tail) {
            const list = readVariableCommandValue(baseState, tail[1]);
            const arrayPath = readPath(tail[1]);
            if (arrayPath && Array.isArray(list) && list.length && !protectedCommands.some(other => hasPathConflict(arrayPath, command, other))) {
                add(`${tail[1]}[${list.length - 1}]${tail[2]}`);
            }
        }
    }
    let appendPath: string | undefined;
    if (path && typeof path.at(-1) === 'number' && command.action === 'set' && isRecord(command.value)) {
        const parent = path.slice(0, -1);
        const list = readOwnPathValue(baseState, parent);
        const key = writePath(parent);
        // 只把下一空槽的完整对象改为追加，不猜测跳号或既有条目。
        if (Array.isArray(list) && path.at(-1) === list.length && isWritableKey(key)) {
            appendPath = key;
            add(key);
        }
    }
    return { ...fallback, paths: [...scopes].slice(0, 48), ...(appendPath ? { appendPath } : {}) };
};

const sameArrayPush = (candidate: TavernCommand, other: TavernCommand): boolean => {
    if (candidate.action !== 'push' || other.action !== 'push'
        || normalizeStateCommandKey(candidate.key) !== normalizeStateCommandKey(other.key)) return false;
    const a = candidate.value;
    const b = other.value;
    if (!isRecord(a) || !isRecord(b)) return !equalJson(a, b);
    // 同数组可追加不同实体，但不能用另一个值覆盖/合并已通过命令里的同名或同 ID 条目。
    const entityKeys = (item: Record<string, unknown>) => [item.id, item.ID, item.任务ID, item.标题, item.姓名, item.名称]
        .map(taskIdentityText).filter(Boolean);
    const keys = entityKeys(a);
    const otherKeys = entityKeys(b);
    return keys.length > 0 && otherKeys.length > 0 && !keys.some(key => otherKeys.includes(key));
};

const validRewards = (value: unknown): boolean => Array.isArray(value) && value.length > 0 && value.every(item =>
    typeof item === 'string' && Boolean(item.trim()) && !isVariableTaskRewardPlaceholder(item));
const onlyRepairBadTaskRewards = (before: unknown, after: unknown): boolean => {
    if (Array.isArray(before)) return Array.isArray(after) && before.length === after.length
        && before.every((item, index) => onlyRepairBadTaskRewards(item, after[index]));
    if (!isRecord(before) || !isRecord(after)) return equalJson(before, after);
    const { 奖励描述: oldReward, ...oldOther } = before;
    const { 奖励描述: newReward, ...newOther } = after;
    return equalJson(oldOther, newOther) && (rewardItems(oldReward).some(isVariableTaskRewardPlaceholder)
        ? validRewards(newReward) : equalJson(oldReward, newReward));
};

const taskRewardRepairReason = (before: unknown, after: unknown): string => {
    if (Array.isArray(before)) {
        if (!Array.isArray(after) || before.length !== after.length) return '奖励补写不得改变任务数组结构、增删任务或调整数组长度。';
        const index = before.findIndex((item, position) => !onlyRepairBadTaskRewards(item, after[position]));
        return index < 0 ? '只能修正原命令中不合法的奖励描述。' : `第 ${index + 1} 个任务：${taskRewardRepairReason(before[index], after[index])}`;
    }
    if (!isRecord(before) || !isRecord(after)) return '奖励补写不得改变任务对象结构或其他非奖励字段。';
    const { 奖励描述: oldReward, ...oldOther } = before;
    const { 奖励描述: newReward, ...newOther } = after;
    if (!equalJson(oldOther, newOther)) return '奖励补写不允许改动任务身份、目标、状态或其他非奖励字段。';
    if (!rewardItems(oldReward).some(isVariableTaskRewardPlaceholder)) return '原命令中已有效的奖励描述不得被补写改动。';
    if (!Array.isArray(newReward)) return '修正后的奖励描述必须是字符串数组。';
    if (!newReward.length) return '修正后的奖励描述数组不能为空。';
    if (newReward.some(item => typeof item !== 'string' || !item.trim())) return '修正后的奖励描述各项必须是非空字符串。';
    return '修正后的奖励描述仍包含占位内容，必须给出具体可结算的奖励。';
};

export const parseOpeningVariableRepairBatch = (
    raw: string, targets: readonly OpeningVariableRepairTarget[], protectedCommands: readonly TavernCommand[]
): Map<number, TavernCommand[]> => {
    const invalid = (description: string, index?: number): never => { throw new OpeningVariableRepairProtocolError(description, index); };
    const reply = readRepairProtocolJson(raw);
    if (!isRecord(reply)) return invalid('回复必须是 JSON 对象。');
    let slots: unknown[];
    if (hasOwn(reply, 'repairs')) {
        if (Object.keys(reply).length !== 1) return invalid('补写顶层包含协议外字段；仅允许 repairs。');
        if (!Array.isArray(reply.repairs)) return invalid('repairs 必须是补写条目数组。');
        slots = reply.repairs;
    } else if (targets.length === 1 && targets[0].exact) slots = [reply];
    else return invalid('缺少 repairs 数组，必须逐项应答本组原失败命令。');
    if (slots.length !== targets.length) return invalid(`补写条目数必须为 ${targets.length}，实际为 ${slots.length}；本组原命令序号为 ${targets.map(item => item.index + 1).join('、')}，不得漏项或增加条目。`);
    const wanted = new Map(targets.map(item => [item.index + 1, item]));
    const result = new Map<number, TavernCommand[]>();
    for (const [position, slot] of slots.entries()) {
        if (!isRecord(slot)) return invalid(`第 ${position + 1} 个补写条目必须是 JSON 对象。`);
        if (!hasOwn(slot, 'index')) return invalid(`第 ${position + 1} 个补写条目缺少 index（原命令序号）。`);
        if (!Number.isSafeInteger(slot.index) || (slot.index as number) < 1) return invalid(`第 ${position + 1} 个補写条目的 index 必须是从 1 开始的安全整数。`);
        const target = wanted.get(slot.index as number);
        if (!target) return invalid(`补写序号 ${slot.index} 不属于本组允许的原命令序号 ${[...wanted.keys()].join('、')}。`);
        if (result.has(target.index)) return invalid('原命令序号重复；每条失败命令只能应答一次。', target.index);
        if (target.exact) {
            result.set(target.index, Object.keys(slot).length === 2 && Array.isArray(slot.commands) && slot.commands.length === 0
                ? [] : [parseOpeningVariableRepairReply(JSON.stringify(slot), target.exact)]);
            continue;
        }
        const fail = (description: string): never => invalid(description, target.index);
        const withFields = hasOwn(slot, 'fields');
        if (withFields && hasOwn(slot, 'commands')) return fail('commands 与 fields 不能同时出现，必须选择一种补写方式。');
        if (!withFields && !hasOwn(slot, 'commands')) return fail('缺少 commands 或 fields，不能确定本条补写内容。');
        repairProtocolFields(slot, ['index', withFields ? 'fields' : 'commands'], fail, '补写条目');
        if (!withFields && !Array.isArray(slot.commands)) return fail('commands 必须是修正命令数组。');
        if (!withFields && (slot.commands as unknown[]).length > 12) return fail('本条补写最多允许 12 个修正命令，不能增加无关命令。');
        const original = target.command;
        const originalKey = normalizeStateCommandKey(original.key);
        const rewardOnly = target.issues.every(issue => issue.code === 'taskReward');
        const paths = new Set(target.paths);
        let commands = slot.commands as unknown[];
        if (withFields) {
            if (!isRecord(original.value)) return fail('原失败命令的 value 不是对象，不能使用 fields 补字段。');
            if (!isRecord(slot.fields)) return fail('fields 必须是待修正字段的 JSON 对象。');
            const fields = Object.keys(slot.fields);
            if (!fields.length) return fail('fields 不能为空；需要撤去本条命令时请明确返回 commands: []。');
            if (!['set', 'push'].includes(original.action)) return fail('原失败命令动作不支持 fields；只有 set 或 push 对象命令可按字段补写。');
            if (!paths.has(originalKey)) return fail('原对象路径未列入本条允许范围，不能使用 fields 整体改写。');
            if (fields.some(field => dangerousPathParts.has(field))) return fail('fields 包含 __proto__、constructor 或 prototype 等危险字段，禁止写入。');
            if (fields.some(field => /^(?:id|任务ID)$/iu.test(field))) return fail('fields 不允许修改 ID 或任务ID 等身份字段。');
            if (fields.some(field => !hasOwn(original.value, field))) return fail('fields 包含原对象未提供的字段，不允许新增字段。');
            commands = [{ action: original.action, key: originalKey, value: { ...original.value, ...slot.fields } }];
        }
        const replacements: TavernCommand[] = [];
        const usedPaths: PathPart[][] = [];
        for (const [commandPosition, entry] of commands.entries()) {
            const commandInvalid = (description: string): never => fail(`第 ${commandPosition + 1} 个修正命令：${description}`);
            if (!isRecord(entry)) return commandInvalid('命令必须是 JSON 对象。');
            repairProtocolFields(entry, ['action', 'key', 'value'], commandInvalid, '命令');
            if (typeof entry.action !== 'string' || !commandActions.has(entry.action)) return commandInvalid('动作未被识别；只允许 add、set、push、delete、sub。');
            if (typeof entry.key !== 'string' || !entry.key.trim()) return commandInvalid('key 路径必须是非空字符串。');
            const action = entry.action as TavernCommand['action'];
            const key = normalizeStateCommandKey(entry.key);
            const path = readPath(key);
            if (!path) return commandInvalid('路径格式不合法；必须使用可核对的字段和非负数字索引，不能包含危险字段或猜测尾项。');
            if (!paths.has(key)) return commandInvalid(`写入路径不在本条允许范围；${paths.size ? `允许路径为 ${[...paths].join('、')}` : '本条没有获准的写入路径，只能明确撤去命令'}。`);
            // 允许纠正 push 到标量、整对象下一空槽需追加等明确动作错误，不凭空制造删除或数值增减。
            const actionAllowed = action === original.action || (!commandActions.has(original.action) && action !== 'delete')
                || (action === 'set' && original.action === 'push' && key === originalKey)
                || (action === 'push' && (key === target.appendPath || (original.action === 'add' && key === originalKey && isRecord(original.value))));
            if (!actionAllowed) return commandInvalid('动作不符合原失败命令允许的修正规则，不允许凭空新增删除或数值增减。');
            if (action === 'delete' && key !== originalKey) return commandInvalid('删除动作只能作用于原失败命令路径，不能改为删除其他字段。');
            const replacement: TavernCommand = { action, key, value: entry.value };
            if (rewardOnly) {
                if (key !== originalKey) return commandInvalid('任务奖励补写不得改变原命令的路径。');
                if (action !== original.action) return commandInvalid('任务奖励补写不得改变原命令的动作。');
                if (replacements.length > 0) return commandInvalid('同一任务奖励失败项最多允许一个修正命令。');
                if (key.endsWith('.奖励描述')) repairRewards(entry.value, commandInvalid);
                else if (!onlyRepairBadTaskRewards(original.value, entry.value)) return commandInvalid(taskRewardRepairReason(original.value, entry.value));
            }
            if ((action === 'push' && replacements.length > 0) || replacements.some(command => command.action === 'push')) return commandInvalid('push 追加不能与其他修正命令混在同一补写条目，也不能重复追加实体。');
            if (usedPaths.some(used => isPrefix(used, path) || isPrefix(path, used))) return commandInvalid('本条修正命令的路径互相重叠（同路径或父子路径），不能重复或覆盖写入。');
            const conflict = protectedCommands.findIndex(other => !sameArrayPush(replacement, other) && (hasPathConflict(path, replacement, other)
                || Boolean(readPath(normalizeStateCommandKey(other.key)) && hasPathConflict(readPath(normalizeStateCommandKey(other.key))!, other, replacement))));
            if (conflict !== -1) return commandInvalid(`与受保护命令列表第 ${conflict + 1} 项冲突，可能覆盖已通过写入、重复追加同一实体或改变其数组索引，禁止并入。`);
            usedPaths.push(path);
            replacements.push(replacement);
        }
        // 空数组是明确撤去该条未通过命令，不会修改既有变量。
        result.set(target.index, replacements);
    }
    return result;
};
