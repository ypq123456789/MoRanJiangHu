import type { TavernCommand } from '../../types';
import { 解析命令块, 提取首尾思考区段, 移除命令单行注释 } from '../../services/ai/storyResponseParser';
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
const thinkingBlock = /^<\s*(thinking|think)\s*>([\s\S]*?)<\s*\/\s*\1\s*>\s*/iu;
const thinkingTag = /<\s*\/?\s*(?:thinking|think)(?=\s|>|$)/iu;
const protocolTag = /<\s*\/?\s*(?:说明|校准说明|校准报告|命令|think(?:ing)?)(?=\s|>|$)/iu;

type OpeningReplyEnd = { sawDone: boolean; finishReason?: string };
const readFinishReason = (end?: OpeningReplyEnd) => end?.finishReason?.trim().toLowerCase().replace(/^finish_reason_/u, '') || '';
// 上游确认截断或拦截时，即使命令看上去闭合，也不能把已解析部分当作完整开局。
export const openingVariableReplyWasInterrupted = (end?: OpeningReplyEnd): boolean => end?.sawDone === false
    || /^(?:length|max_tokens|max_output_tokens|max_output_length|incomplete|truncated|content_filter|safety|recitation|prohibited_content|blocklist|spii|image_prohibited_content|malformed_function_call|cancelled|canceled|interrupted|error|failed|insufficient_system_resource)$/u.test(readFinishReason(end));

const readClosedCommandBlock = (rawText: string, end?: OpeningReplyEnd, allowCompatibility = false) => {
    const finishReason = readFinishReason(end);
    if (openingVariableReplyWasInterrupted(end) || (!allowCompatibility && finishReason && !completeFinishReasons.has(finishReason))) return null;
    let text = rawText.trim();
    for (let block = thinkingBlock.exec(text); block; block = thinkingBlock.exec(text)) {
        if (thinkingTag.test(block[2])) return null;
        text = text.slice(block[0].length);
    }
    const tagged = /^<(说明|校准说明|校准报告)>([\s\S]*?)<\/\1>\s*<命令>([\s\S]*?)<\/命令>$/u.exec(text);
    let block = tagged && !protocolTag.test(tagged[2]) ? tagged[3] : undefined;
    if (block === undefined && allowCompatibility) {
        // 与生产解析器采用同一个去思考边界。外层的解释、Markdown 围栏等不是命令，不应让内部完整命令段失去补写资格。
        const thinking = 提取首尾思考区段(rawText);
        const visible = (thinking.matched ? thinking.textWithoutThinking : rawText).trim();
        const marks = [...visible.matchAll(/<\s*(\/?)\s*命令\s*>/gu)];
        if (marks.length === 2 && marks[0][1] === '' && marks[1][1] === '/') {
            block = visible.slice(marks[0].index + marks[0][0].length, marks[1].index);
        } else if (marks.length === 0 && !protocolTag.test(visible)) {
            // 无标签的命令列表也被生产解析器支持，但仍须逐项核对，不能从任意文字捞子集。
            block = visible;
        }
    }
    if (block === undefined || protocolTag.test(block)) return null;
    block = block.trim();
    const fence = /^```(?:json|text|plaintext|markdown)?[^\S\r\n]*\r?\n([\s\S]*?)\r?\n```$/iu.exec(block);
    let body = fence ? fence[1].trim() : block;
    if (allowCompatibility) {
        // 仅移除非命令装饰行；下面仍会与生产解析出来的完整列表逐项、按原序比对。
        body = 移除命令单行注释(body).split(/\r?\n/u).filter(line => !/^\s*(?:#{1,6}\s+|-{3,}\s*$)/u.test(line)).join('\n').trim();
    }
    return /^\s*```/mu.test(body) ? null : { block, body };
};

const readCleanCommands = (body: string): TavernCommand[] | null => {
    if (!body || /^(?:无|none)$/iu.test(body)) return [];
    // `[1] set …` 是带序号的逐行格式，不是 JSON 数组。
    if (/^[{\[]/u.test(body) && !/^\[(?:#)?\d+\]\s*\S/u.test(body)) return parseJsonCommands(readStrictJson(body));
    return parseLineCommands(body);
};

export const hasCompleteOpeningVariableReply = (rawText: string, expected: readonly TavernCommand[], end?: OpeningReplyEnd): boolean => {
    const sealed = readClosedCommandBlock(rawText, end);
    if (!sealed) return false;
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

export const parseOpeningVariableRepairReply = (raw: string, plan: OpeningVariableRepairPlan): TavernCommand => {
    const invalid = (): never => { throw new Error('开局变量补写未按限定协议返回有效修正'); };
    let reply: unknown;
    try { reply = readStrictJson(raw.trim()); } catch { return invalid(); }
    if (!isRecord(reply) || Object.keys(reply).length !== 3 || !hasOwn(reply, 'value')
        || reply.index !== plan.index + 1 || reply.key !== plan.key) return invalid();
    const { original } = plan;
    if (plan.kind === 'numericPath') {
        if (!Object.is(reply.value, original.value)) return invalid();
        return { ...original, key: plan.key };
    }
    if (plan.kind === 'reputation') {
        if (!isFiniteNumber(reply.value) || !Number.isInteger(reply.value) || Math.abs(reply.value) > 100) return invalid();
        return { ...original, value: reply.value };
    }
    if (!Array.isArray(reply.value) || reply.value.length === 0 || reply.value.some(item => typeof item !== 'string'
        || !item.trim() || isVariableTaskRewardPlaceholder(item))) return invalid();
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
export const inspectOpeningVariableReply = (rawText: string, expected: readonly TavernCommand[], end?: OpeningReplyEnd): OpeningReplySlot[] | null => {
    const sealed = readClosedCommandBlock(rawText, end, true);
    if (!sealed) return null;
    try {
        if (!sameCommands(解析命令块(sealed.block), expected)) return null;
        const clean = readCleanCommands(sealed.body);
        if (clean && sameCommands(clean, expected)) return [...expected].map(command => ({ command }));
        const body = sealed.body;
        const json = /^[{\[]/u.test(body) && !/^\[(?:#)?\d+\]\s*\S/u.test(body) ? readStrictJson(body) : null;
        const jsonEntries = Array.isArray(json) ? json : isRecord(json) && Array.isArray(json.tavern_commands) ? json.tavern_commands : null;
        const slots: OpeningReplySlot[] = [];
        const parsedSlots: TavernCommand[] = [];
        const append = (parsed: TavernCommand[], action: unknown, key: unknown, value: unknown, hasValue: boolean): boolean => {
            if (typeof action !== 'string' || typeof key !== 'string' || !isWritableKey(normalizeStateCommandKey(key)) || parsed.length > 1) return false;
            const command = parsed[0] || { action: action.trim().toLowerCase() as TavernCommand['action'], key, value };
            const missingValue = !hasValue && command.action !== 'delete';
            const invalidAction = !commandActions.has(command.action);
            if (!missingValue && !invalidAction) return false;
            slots.push({ command, issue: { source: 'basic', code: invalidAction ? 'invalidAction' : 'typeError',
                reason: invalidAction ? `命令动作「${action.slice(0, 100)}」未被识别，请使用合法动作。` : '命令缺少要写入的值。' } });
            parsedSlots.push(...parsed);
            return true;
        };
        if (Array.isArray(jsonEntries)) {
            for (const item of jsonEntries) {
                if (!isRecord(item)) return null;
                const raw = JSON.stringify([item]);
                const parsed = 解析命令块(raw);
                // 生产兼容协议允许附带说明等附属键。只核对实际写入所需的动作、路径和值。
                const keys = hasOwn(item, 'action') ? ['action', 'key'] : ['op', 'path'];
                const fields = Object.fromEntries(Object.entries(item).filter(([key]) => keys.includes(key) || key === 'value'));
                const strict = parseJsonCommands([fields]);
                if (strict?.length === 1 && sameCommands(strict, parsed)) {
                    slots.push({ command: parsed[0] });
                    parsedSlots.push(...parsed);
                } else if (!append(parsed, item.action ?? item.op, item.key ?? item.path, item.value, hasOwn(item, 'value'))) return null;
            }
        } else if (json === null) {
            for (const line of body.split(/\r?\n/u).map(value => value.trim()).filter(Boolean)) {
                const parsed = 解析命令块(line);
                const strict = parseLineCommands(line);
                if (strict?.length === 1 && sameCommands(strict, parsed)) {
                    slots.push({ command: parsed[0] });
                    parsedSlots.push(...parsed);
                    continue;
                }
                // 这里只恢复边界明晰的单行缺值/动作错误，不接收无法划分的半截对象或任意说明文本。
                const match = /^([^\s=＝:：]+)\s+([^\s=＝:：]+)\s*[=＝:：]\s*(.*)$/u.exec(line);
                if (!match) return null;
                const value = match[3].trim();
                const recovered = value ? parseLineCommands(`set ${match[2]} = ${value}`) : null;
                if ((value && recovered?.length !== 1) || !append(parsed, match[1], match[2], recovered?.[0]?.value ?? null, Boolean(value))) return null;
            }
        } else return null;
        return slots.length && sameCommands(parsedSlots, expected) ? slots : null;
    } catch {
        return null;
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
    if (path && (path.length > 1 || command.action === 'push' || rewardOnly)) add(originalKey);
    if (path && command.action === 'set' && isRecord(command.value) && !rewardOnly) {
        // 不因一条坏命令扩大到其未提及的字段，候选仍会经过正式登记、冲突和保护校验。
        const parent = readOwnPathValue(baseState, path);
        if (isRecord(parent)) for (const field of Object.keys(command.value)) {
            if (/^[^.\s\[\]]+$/u.test(field) && hasOwn(parent, field)) add(`${originalKey}.${field}`);
        }
    }

    if (issues.some(issue => issue.code === 'unregisteredPath') && !rewardOnly) {
        if (path && readOwnPathValue(baseState, path) === undefined) {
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

export const parseOpeningVariableRepairBatch = (
    raw: string, targets: readonly OpeningVariableRepairTarget[], protectedCommands: readonly TavernCommand[]
): Map<number, TavernCommand[]> => {
    const invalid = (index?: number): never => { throw new Error(index === undefined
        ? '开局补写必须逐项应答，序号不得缺失、重复或超范围。' : `第 ${index + 1} 条补写超出允许范围或格式不符。`); };
    const reply = readStrictJson(raw.trim());
    const slots = isRecord(reply) && Object.keys(reply).length === 1 && Array.isArray(reply.repairs) ? reply.repairs
        : targets.length === 1 && targets[0].exact ? [reply] : null;
    if (!slots || slots.length !== targets.length) return invalid();
    const wanted = new Map(targets.map(item => [item.index + 1, item]));
    const result = new Map<number, TavernCommand[]>();
    for (const slot of slots) {
        if (!isRecord(slot) || typeof slot.index !== 'number') return invalid();
        const target = wanted.get(slot.index);
        if (!target || result.has(target.index)) return invalid();
        if (target.exact) {
            result.set(target.index, Object.keys(slot).length === 2 && Array.isArray(slot.commands) && slot.commands.length === 0
                ? [] : [parseOpeningVariableRepairReply(JSON.stringify(slot), target.exact)]);
            continue;
        }
        const withFields = hasOwn(slot, 'fields');
        if (Object.keys(slot).length !== 2 || (!withFields && (!Array.isArray(slot.commands) || slot.commands.length > 12))) return invalid(target.index);
        const original = target.command;
        const originalKey = normalizeStateCommandKey(original.key);
        const rewardOnly = target.issues.every(issue => issue.code === 'taskReward');
        const paths = new Set(target.paths);
        let commands = slot.commands as unknown[];
        if (withFields) {
            if (!isRecord(original.value) || !isRecord(slot.fields) || !Object.keys(slot.fields).length
                || !['set', 'push'].includes(original.action) || !paths.has(originalKey)
                || Object.keys(slot.fields).some(field => !hasOwn(original.value, field) || dangerousPathParts.has(field)
                    || /^(?:id|任务ID)$/iu.test(field))) return invalid(target.index);
            commands = [{ action: original.action, key: originalKey, value: { ...original.value, ...slot.fields } }];
        }
        const replacements: TavernCommand[] = [];
        const usedPaths: PathPart[][] = [];
        for (const entry of commands) {
            if (!isRecord(entry) || Object.keys(entry).length !== 3 || !hasOwn(entry, 'value')
                || typeof entry.action !== 'string' || !commandActions.has(entry.action) || typeof entry.key !== 'string') return invalid(target.index);
            const action = entry.action as TavernCommand['action'];
            const key = normalizeStateCommandKey(entry.key);
            const path = readPath(key);
            if (!path || !paths.has(key)) return invalid(target.index);
            // 允许纠正 push 到标量、整对象下一空槽需追加等明确动作错误，不凭空制造删除或数值增减。
            const actionAllowed = action === original.action || (!commandActions.has(original.action) && action !== 'delete')
                || (action === 'set' && original.action === 'push' && key === originalKey)
                || (action === 'push' && (key === target.appendPath || (original.action === 'add' && key === originalKey && isRecord(original.value))));
            if (!actionAllowed || (action === 'delete' && key !== originalKey)) return invalid(target.index);
            const replacement: TavernCommand = { action, key, value: entry.value };
            if (rewardOnly && (key !== originalKey || action !== original.action || replacements.length > 0
                || !(key.endsWith('.奖励描述') ? validRewards(entry.value) : onlyRepairBadTaskRewards(original.value, entry.value)))) return invalid(target.index);
            if ((action === 'push' && replacements.length > 0) || replacements.some(command => command.action === 'push')
                || usedPaths.some(used => isPrefix(used, path) || isPrefix(path, used))) return invalid(target.index);
            if (protectedCommands.some(other => !sameArrayPush(replacement, other) && (hasPathConflict(path, replacement, other)
                || Boolean(readPath(normalizeStateCommandKey(other.key)) && hasPathConflict(readPath(normalizeStateCommandKey(other.key))!, other, replacement))))) return invalid(target.index);
            usedPaths.push(path);
            replacements.push(replacement);
        }
        // 空数组是明确撤去该条未通过命令，不会修改既有变量。
        result.set(target.index, replacements);
    }
    return result;
};
