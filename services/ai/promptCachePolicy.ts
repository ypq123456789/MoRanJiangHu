import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { 计算文本短哈希 } from '../../utils/promptBlockHash';

export const MAX_CLAUDE_CACHE_BREAKPOINTS = 4;
export const DEFAULT_ROLLING_ANCHOR_INTERVAL = 3;
const MAX_ROLLING_CONTEXTS = 32;

export type CacheControlValue = {
    type: 'ephemeral';
    ttl?: '5m' | '1h';
};

export type AnthropicTextBlock = {
    type: 'text';
    text: string;
    cache_control?: CacheControlValue;
};

export type AnthropicToolUseBlock = {
    type: 'tool_use';
    id: string;
    name: string;
    input: Record<string, unknown>;
    cache_control?: CacheControlValue;
};

export type AnthropicToolResultBlock = {
    type: 'tool_result';
    tool_use_id: string;
    content: string;
    cache_control?: CacheControlValue;
};

export type AnthropicContentBlock = AnthropicTextBlock | AnthropicToolUseBlock | AnthropicToolResultBlock;

export type AnthropicMessage = {
    role: 'user' | 'assistant';
    content: AnthropicContentBlock[];
};

export type AnthropicToolDefinition = {
    name: string;
    description: string;
    input_schema: Record<string, unknown>;
    cache_control?: CacheControlValue;
};

export type 通用缓存消息输入 = {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    prefix?: boolean;
    tool_call_id?: string;
    name?: string;
    tool_calls?: Array<{
        id: string;
        type: 'function';
        function: {
            name: string;
            arguments: string;
        };
    }>;
};

export type 通用工具定义输入 = {
    type: 'function';
    function: {
        name: string;
        description: string;
        parameters: Record<string, unknown>;
    };
};

type RollingAnchorEntry = {
    prefixHash: string;
    logicalIndex: number;
};

type RollingContextState = {
    scopeKey: string;
    anchors: RollingAnchorEntry[];
    lastUsedOrder: number;
};

type CacheBreakpointCandidate = {
    logicalIndex: number;
    prefixHash: string;
    isHead?: boolean;
    isTailHistory?: boolean;
    apply: (control: CacheControlValue) => void;
};

export type RollingAnchorCommitPlan = {
    scopeKey: string;
    nextAnchors: RollingAnchorEntry[];
};

const rollingContexts = new Map<string, RollingContextState>();
let rollingCommitSeq = 0;

export const __测试__清空滚动缓存锚点 = (): void => {
    rollingContexts.clear();
    rollingCommitSeq = 0;
};

export const 提交滚动缓存锚点 = (plan?: RollingAnchorCommitPlan | null): void => {
    if (!plan || !plan.scopeKey || plan.nextAnchors.length === 0) return;
    rollingContexts.set(plan.scopeKey, {
        scopeKey: plan.scopeKey,
        anchors: plan.nextAnchors.map((item) => ({ ...item })),
        lastUsedOrder: ++rollingCommitSeq
    });
    while (rollingContexts.size > MAX_ROLLING_CONTEXTS) {
        const oldest = [...rollingContexts.values()].sort((a, b) => a.lastUsedOrder - b.lastUsedOrder)[0];
        if (!oldest) break;
        rollingContexts.delete(oldest.scopeKey);
    }
};

const 提取主机名 = (baseUrlRaw: string): string => {
    const raw = (baseUrlRaw || '').trim();
    if (!raw) return '';
    try {
        return new URL(raw).hostname.toLowerCase();
    } catch {
        return raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#]/)[0]?.toLowerCase() || '';
    }
};

const 提取路径 = (baseUrlRaw: string): string => {
    const raw = (baseUrlRaw || '').trim();
    if (!raw) return '';
    try {
        return new URL(raw).pathname.replace(/\/+$/, '').toLowerCase();
    } catch {
        return raw.split(/[?#]/)[0]?.replace(/\/+$/, '').toLowerCase() || '';
    }
};

/**
 * 判断配置是否应走 Anthropic 原生 `/v1/messages` 协议：
 * - 显式将 `协议覆盖` 设为 `'claude'` 时必走；
 * - `协议覆盖 === 'auto'` 时，仅针对官方 `api.anthropic.com` 或明确以 `/anthropic`、`/messages` 结尾的端点启用，
 *   避免误伤把 Claude 挂在 OpenAI `/v1/chat/completions` 兼容中转站上的既有玩家配置。
 */
export const 是否Anthropic原生接口配置 = (apiConfig: Pick<当前可用接口结构, 'baseUrl' | '协议覆盖'>): boolean => {
    if (apiConfig.协议覆盖 === 'claude') return true;
    if (apiConfig.协议覆盖 && apiConfig.协议覆盖 !== 'auto') return false;
    const host = 提取主机名(apiConfig.baseUrl || '');
    const pathname = 提取路径(apiConfig.baseUrl || '');
    if (host === 'api.anthropic.com' || host.endsWith('.anthropic.com')) return true;
    if (/\/anthropic(?:\/v1)?$/i.test(pathname)) return true;
    if (/\/v\d+\/messages$/i.test(pathname)) return true;
    return false;
};

export const 构建Anthropic端点 = (baseUrlRaw: string): string => {
    const base = (baseUrlRaw || '').trim().replace(/\/+$/, '');
    if (!base) return '';
    if (/\/messages$/i.test(base)) return base;
    if (/\/v\d+$/i.test(base)) return `${base}/messages`;
    return `${base}/v1/messages`;
};

/**
 * OpenRouter 的 OpenAI 兼容端点支持对 Claude / Gemini 模型在 content block 中附带 `cache_control`。
 * 严格限定主机为 openrouter.ai 且模型为 claude/gemini，防止向不支持该扩展字段的第三方网关发错导致 400。
 */
export const 是否支持OpenRouterCacheControl = (
    apiConfig: Pick<当前可用接口结构, 'baseUrl' | 'model' | '协议覆盖'>
): boolean => {
    if (是否Anthropic原生接口配置(apiConfig)) return false;
    const host = 提取主机名(apiConfig.baseUrl || '');
    if (host !== 'openrouter.ai' && !host.endsWith('.openrouter.ai')) return false;
    const model = (apiConfig.model || '').toLowerCase();
    return model.includes('claude') || model.includes('gemini');
};

const 安全解析工具参数 = (raw: string): Record<string, unknown> => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return {};
    try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : { value: parsed };
    } catch {
        return { raw };
    }
};

/**
 * 按 4 断点预算 + 固定头 + 冻结队列滚动锚点选出要注入 `cache_control` 的候选位置。
 * - 第 1 点（固定头）：锁定静态前缀末尾，不随对话增长漂移；
 * - 剩余槽位：优先沿用已冻结的滚动锚点，达到间隔才淘汰最老槽位并晋升 1 个新边界，
 *   并在仍有余量时把最后 1 个槽位留给最新稳定边界（如多步工具调用的中间轮次）。
 */
const 选择缓存断点位置 = (
    candidates: CacheBreakpointCandidate[],
    scopeKey: string,
    maxBreakpoints = MAX_CLAUDE_CACHE_BREAKPOINTS,
    intervalBlocks = DEFAULT_ROLLING_ANCHOR_INTERVAL
): RollingAnchorCommitPlan | null => {
    if (candidates.length === 0 || maxBreakpoints <= 0) return null;

    const selected = new Set<CacheBreakpointCandidate>();
    const headCandidates = candidates.filter((c) => c.isHead);
    if (headCandidates.length > 0) {
        for (const head of headCandidates) {
            if (selected.size >= maxBreakpoints) break;
            selected.add(head);
        }
    } else {
        selected.add(candidates[0]);
    }

    const remainingCandidates = candidates.filter((c) => !selected.has(c));
    const remainingBudget = Math.max(0, maxBreakpoints - selected.size);

    if (remainingBudget === 0 || remainingCandidates.length === 0) {
        for (const item of selected) {
            item.apply({ type: 'ephemeral' });
        }
        return null;
    }

    if (remainingCandidates.length <= remainingBudget) {
        for (const item of remainingCandidates) {
            selected.add(item);
        }
        for (const item of selected) {
            item.apply({ type: 'ephemeral' });
        }
        return {
            scopeKey,
            nextAnchors: remainingCandidates.map((item) => ({
                prefixHash: item.prefixHash,
                logicalIndex: item.logicalIndex
            }))
        };
    }

    const existingState = rollingContexts.get(scopeKey);
    const candidateByHash = new Map(remainingCandidates.map((item) => [item.prefixHash, item]));
    const matchedFrozen: CacheBreakpointCandidate[] = [];

    if (existingState) {
        for (const anchor of existingState.anchors) {
            const matched = candidateByHash.get(anchor.prefixHash);
            if (!matched) break;
            matchedFrozen.push(matched);
        }
    }

    const lastFrozen = existingState
        ? matchedFrozen[matchedFrozen.length - 1]
        : undefined;

    let nextRolling: CacheBreakpointCandidate[];
    if (matchedFrozen.length === 0 || !lastFrozen) {
        // 冷启动：冻结当前末尾的 remainingBudget 个候选点，后续增长时保持原位不漂移
        nextRolling = remainingCandidates.slice(-remainingBudget);
    } else {
        const trimmedFrozen = matchedFrozen.slice(-remainingBudget);
        const promotion = remainingCandidates.find((candidate) => (
            candidate.logicalIndex > lastFrozen.logicalIndex
            && candidate.logicalIndex - lastFrozen.logicalIndex >= intervalBlocks
        ));
        if (promotion) {
            nextRolling = [...trimmedFrozen, promotion].slice(-remainingBudget);
        } else {
            nextRolling = trimmedFrozen;
        }
    }

    for (const item of nextRolling) {
        selected.add(item);
    }
    for (const item of selected) {
        item.apply({ type: 'ephemeral' });
    }

    return {
        scopeKey,
        nextAnchors: nextRolling.map((item) => ({
            prefixHash: item.prefixHash,
            logicalIndex: item.logicalIndex
        }))
    };
};

const 文本疑似即时剧情脚本 = (text: string): boolean => (
    typeof text === 'string' && text.trimStart().startsWith('【即时剧情回顾】')
);

export const 构建Anthropic请求体 = (
    messages: 通用缓存消息输入[],
    options: {
        model: string;
        maxTokens: number;
        temperature?: number;
        stream?: boolean;
        tools?: 通用工具定义输入[];
        toolChoice?: 'auto' | 'required' | 'none';
        enableCacheBreakpoints?: boolean;
        cacheScopeKey?: string;
    }
): {
    body: Record<string, unknown>;
    commitPlan: RollingAnchorCommitPlan | null;
    breakpointCount: number;
} => {
    const systemBlocks: AnthropicTextBlock[] = [];
    const convertedMessages: AnthropicMessage[] = [];
    let inLeadingSystemPrefix = true;

    const pushMessageBlocks = (role: 'user' | 'assistant', blocks: AnthropicContentBlock[]) => {
        if (blocks.length === 0) return;
        const last = convertedMessages[convertedMessages.length - 1];
        if (last && last.role === role) {
            last.content.push(...blocks);
            return;
        }
        convertedMessages.push({ role, content: [...blocks] });
    };

    for (const msg of messages) {
        const textContent = typeof msg.content === 'string' ? msg.content : '';
        if (msg.role === 'system') {
            if (!textContent.trim()) continue;
            if (inLeadingSystemPrefix) {
                systemBlocks.push({ type: 'text', text: textContent.trim() });
            } else {
                // 中途 system 保持上下文位置转为 user（与 ST-ClaudeCacheGateway-Continued 默认策略一致）
                pushMessageBlocks('user', [{ type: 'text', text: textContent.trim() }]);
            }
            continue;
        }

        inLeadingSystemPrefix = false;

        if (msg.role === 'tool') {
            if (!msg.tool_call_id) continue;
            pushMessageBlocks('user', [{
                type: 'tool_result',
                tool_use_id: msg.tool_call_id,
                content: textContent
            }]);
            continue;
        }

        if (msg.role === 'assistant') {
            const blocks: AnthropicContentBlock[] = [];
            const trimmed = msg.prefix === true ? textContent : textContent.trim();
            if (trimmed) {
                blocks.push({ type: 'text', text: trimmed });
            }
            if (Array.isArray(msg.tool_calls)) {
                for (const tc of msg.tool_calls) {
                    if (!tc?.id || !tc?.function?.name) continue;
                    blocks.push({
                        type: 'tool_use',
                        id: tc.id,
                        name: tc.function.name,
                        input: 安全解析工具参数(tc.function.arguments || '')
                    });
                }
            }
            pushMessageBlocks('assistant', blocks);
            continue;
        }

        if (textContent.trim()) {
            pushMessageBlocks('user', [{ type: 'text', text: textContent.trim() }]);
        }
    }

    if (convertedMessages.length === 0) {
        convertedMessages.push({
            role: 'user',
            content: [{ type: 'text', text: '请开始执行任务。' }]
        });
    } else if (convertedMessages[0].role !== 'user') {
        convertedMessages.unshift({
            role: 'user',
            content: [{ type: 'text', text: '请根据系统设定继续。' }]
        });
    }

    const anthropicTools: AnthropicToolDefinition[] | undefined = Array.isArray(options.tools) && options.tools.length > 0
        ? options.tools.map((tool) => ({
            name: tool.function.name,
            description: tool.function.description,
            input_schema: tool.function.parameters || { type: 'object', properties: {} }
        }))
        : undefined;

    let commitPlan: RollingAnchorCommitPlan | null = null;
    let breakpointCount = 0;

    if (options.enableCacheBreakpoints !== false) {
        const candidates: CacheBreakpointCandidate[] = [];
        let rollingPrefix = '';
        let logicalIndex = 0;

        // 1) Anthropic 缓存前缀顺序为 tools -> system -> messages：
        //    当存在 system 时，system 固定头已一并覆盖静态 tools，无需额外占用 1 个断点；
        //    仅在无 system 时才单独为 tools 末尾打点。
        if (anthropicTools && anthropicTools.length > 0) {
            for (const t of anthropicTools) {
                rollingPrefix += `|tool:${t.name}:${t.description}`;
            }
            if (systemBlocks.length === 0) {
                const lastTool = anthropicTools[anthropicTools.length - 1];
                candidates.push({
                    logicalIndex: logicalIndex++,
                    prefixHash: 计算文本短哈希(rollingPrefix),
                    isHead: true,
                    apply: (control) => {
                        lastTool.cache_control = control;
                        breakpointCount += 1;
                    }
                });
            }
        }

        // 2) System 前缀区：若最后一块是 append-only 的【即时剧情回顾】，把固定头同时锚定在纯静态设定末尾与剧情脚本末尾，
        //    形成“静态规则 + 历史剧本”两级固定命中（仍保留 2 个断点给后续多轮对话 / Agent 工具调用）。
        if (systemBlocks.length > 0) {
            const lastSysIdx = systemBlocks.length - 1;
            const hasTrailingScript = systemBlocks.length >= 2 && 文本疑似即时剧情脚本(systemBlocks[lastSysIdx].text);
            const staticHeadIdx = hasTrailingScript ? lastSysIdx - 1 : lastSysIdx;

            for (let i = 0; i < systemBlocks.length; i += 1) {
                const block = systemBlocks[i];
                rollingPrefix += `|sys[${i}]:${block.text}`;
                if (i === staticHeadIdx || i === lastSysIdx) {
                    candidates.push({
                        logicalIndex: logicalIndex++,
                        prefixHash: 计算文本短哈希(rollingPrefix),
                        isHead: true,
                        apply: (control) => {
                            block.cache_control = control;
                            breakpointCount += 1;
                        }
                    });
                }
            }
        }

        // 3) 多轮对话区：忽略最后一条 user 消息（通常是每轮必变的动态状态/用户输入），
        //    只在倒数第二条之前稳定的 assistant 或 tool_result 边界落点。
        const lastMsgIndex = convertedMessages.length - 1;
        for (let i = 0; i < convertedMessages.length; i += 1) {
            const msg = convertedMessages[i];
            for (const block of msg.content) {
                rollingPrefix += `|msg[${i}].${msg.role}:${block.type === 'text' ? block.text : JSON.stringify(block)}`;
            }
            if (i >= lastMsgIndex) continue;
            const lastBlock = msg.content[msg.content.length - 1];
            if (!lastBlock) continue;
            const isToolResultTurn = msg.role === 'user' && msg.content.some((b) => b.type === 'tool_result');
            if (msg.role === 'assistant' || isToolResultTurn) {
                candidates.push({
                    logicalIndex: logicalIndex++,
                    prefixHash: 计算文本短哈希(rollingPrefix),
                    apply: (control) => {
                        lastBlock.cache_control = control;
                        breakpointCount += 1;
                    }
                });
            }
        }

        const scopeKey = options.cacheScopeKey || `anthropic:${options.model}`;
        commitPlan = 选择缓存断点位置(candidates, scopeKey);
    }

    const body: Record<string, unknown> = {
        model: options.model,
        max_tokens: options.maxTokens,
        messages: convertedMessages,
        ...(systemBlocks.length > 0 ? { system: systemBlocks } : {}),
        ...(typeof options.temperature === 'number' ? { temperature: options.temperature } : {}),
        ...(typeof options.stream === 'boolean' ? { stream: options.stream } : {}),
        ...(anthropicTools ? { tools: anthropicTools } : {}),
        ...(anthropicTools && options.toolChoice
            ? {
                tool_choice: options.toolChoice === 'required'
                    ? { type: 'any' }
                    : { type: options.toolChoice }
            }
            : {})
    };

    return { body, commitPlan, breakpointCount };
};

/**
 * 为支持 `cache_control` 的 OpenRouter（Claude / Gemini）Chat Completions 请求注入最多 4 个断点。
 */
export const 注入OpenRouter缓存断点 = (
    messages: Array<{ role: string; content: unknown; prefix?: boolean; tool_call_id?: string; name?: string; tool_calls?: unknown[] }>,
    cacheScopeKey: string
): {
    messages: Array<Record<string, unknown>>;
    commitPlan: RollingAnchorCommitPlan | null;
    breakpointCount: number;
} => {
    const cloned = messages.map((msg) => ({ ...msg })) as Array<Record<string, unknown>>;
    const candidates: CacheBreakpointCandidate[] = [];
    let rollingPrefix = '';
    let logicalIndex = 0;
    let breakpointCount = 0;

    let lastLeadingSystemIdx = -1;
    for (let i = 0; i < cloned.length; i += 1) {
        if (cloned[i].role === 'system') {
            lastLeadingSystemIdx = i;
        } else {
            break;
        }
    }

    // 若前导 system 里最后一个块是【即时剧情回顾】，把固定头放在它之前的静态块上
    const staticHeadSystemIdx = (
        lastLeadingSystemIdx >= 1
        && typeof cloned[lastLeadingSystemIdx].content === 'string'
        && 文本疑似即时剧情脚本(String(cloned[lastLeadingSystemIdx].content))
    )
        ? lastLeadingSystemIdx - 1
        : lastLeadingSystemIdx;

    const lastMsgIdx = cloned.length - 1;
    for (let i = 0; i < cloned.length; i += 1) {
        const msg = cloned[i];
        const rawText = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content ?? '');
        rollingPrefix += `|${msg.role}:${rawText}`;

        const canAttachTextControl = typeof msg.content === 'string' && msg.content.trim().length > 0 && msg.prefix !== true;
        if (!canAttachTextControl) continue;

        const isHeadSystem = i === staticHeadSystemIdx;
        const isLastSystem = i === lastLeadingSystemIdx && i !== staticHeadSystemIdx;
        const isStableHistoryBoundary = i < lastMsgIdx && (msg.role === 'assistant' || msg.role === 'tool');

        if (isHeadSystem || isLastSystem || isStableHistoryBoundary) {
            candidates.push({
                logicalIndex: logicalIndex++,
                prefixHash: 计算文本短哈希(rollingPrefix),
                isHead: isHeadSystem,
                apply: (control) => {
                    msg.content = [
                        {
                            type: 'text',
                            text: String(msg.content),
                            cache_control: control
                        }
                    ];
                    breakpointCount += 1;
                }
            });
        }
    }

    const commitPlan = 选择缓存断点位置(candidates, cacheScopeKey);
    return { messages: cloned, commitPlan, breakpointCount };
};
