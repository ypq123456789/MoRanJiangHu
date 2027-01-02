import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { 当前可用接口结构 } from '../../utils/apiConfig';
import { isNativeCapacitorEnvironment } from '../../utils/nativeRuntime';
import { OpenAI兼容地址已包含版本路径, 去除OpenAI兼容聊天端点 } from '../../utils/openAICompatibleEndpoint';
import { 小米MiMo稳定输出预设 } from '../../prompts/providers/xiaomiMiMoStablePreset';
import { GLM稳定输出预设 } from '../../prompts/providers/glmStablePreset';
import { fetchWithCorsRelay, 疑似浏览器跨域失败, 中转可用, 构建AI中转地址, 翻译跨域中转拒绝 } from './corsRelay';
import { supportsVariableReviewTopP } from '../../utils/variableReviewSampling';
import { 从残片抢救文本, 终局宽限毫秒, type 流活动种类 } from './streamResilience';
import { 构建http本地服务提示 } from '../../utils/httpLocalServiceHint';
import { 合并请求头, 构建内置补充请求头, 解析自定义请求头 } from '../../utils/customRequestHeaders';
import { 确保Nova令牌已就绪 } from '../../utils/novaClientToken';
import { 应用请求改写钩子, 广播插件事件 } from '../../utils/pluginHost';
import {
    构建Anthropic端点,
    构建Anthropic请求体,
    注入OpenRouter缓存断点,
    提交滚动缓存锚点,
    是否Anthropic原生接口配置,
    是否支持OpenRouterCacheControl
} from './promptCachePolicy';

export type 通用消息角色 = 'system' | 'user' | 'assistant' | 'tool';

export type 工具函数定义 = {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
};

export type 工具定义结构 = {
    type: 'function';
    function: 工具函数定义;
};

export type 工具调用结构 = {
    id: string;
    type: 'function';
    function: {
        name: string;
        arguments: string;
    };
};

export type 通用消息 = {
    role: 通用消息角色;
    content: string;
    prefix?: boolean;
    tool_call_id?: string;
    name?: string;
    tool_calls?: 工具调用结构[];
};

export type 工具轮次响应结果 = {
    content: string;
    toolCalls: 工具调用结构[];
    finishReason?: string;
    usage?: 通用Token用量;
    rawUsage?: Record<string, unknown>;
};

export type 响应格式类型 = 'json_object';

export type 通用Token用量 = {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens: number;
    cacheHitRate: number;
    cacheCreationTokens?: number;
};

export type 通用流式结束信息 = {
    /** 是否收到了上游的 [DONE] 结束信号；false 表示连接被上游提前关闭（常见于内容审核拦截或代理断流）。 */
    sawDone: boolean;
    /** SSE 最后一帧的 finish_reason（如有）；'content_filter' 表示明确命中上游内容审核。 */
    finishReason?: string;
    /** 流结束时的累积文本长度。 */
    accumulatedLength: number;
    /** 本次请求返回的上游 Token 与缓存命中统计（如有）。 */
    usage?: 通用Token用量;
    /** 结束信号后上游迟迟不关连接，宽限到期后由客户端主动收尾。 */
    terminalGrace?: boolean;
    /** 尾部残片中抢救回了已到达但未完整解析的正文增量。 */
    salvaged?: boolean;
};

export type 文本补全续接快照 = {
    readonly messages: readonly Readonly<通用消息>[];
    readonly 请求续接: (args: {
        assistantText: string;
        userText: string;
        maxTokens: number;
        signal?: AbortSignal;
        onEnd?: (info: 通用流式结束信息) => void;
    }) => Promise<string>;
};

export const 提取响应Token用量 = (json: any): 通用Token用量 | undefined => {
    if (!json || typeof json !== 'object') return undefined;
    const usage = (json.usage && typeof json.usage === 'object' ? json.usage : null)
        || (json.choices?.[0]?.usage && typeof json.choices[0].usage === 'object' ? json.choices[0].usage : null);
    if (usage) {
        const promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
        const completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
        const totalTokens = Number(usage.total_tokens ?? (promptTokens + completionTokens));
        const cachedTokens = Number(
            usage.prompt_tokens_details?.cached_tokens
            ?? usage.input_tokens_details?.cached_tokens
            ?? usage.prompt_cache_hit_tokens
            ?? usage.cache_read_input_tokens
            ?? usage.cached_tokens
            ?? usage.cache_read_tokens
            ?? usage.cached_content_token_count
            ?? 0
        );
        if (Number.isFinite(promptTokens) && promptTokens > 0) {
            const safeCached = Number.isFinite(cachedTokens) && cachedTokens > 0 ? Math.min(promptTokens, cachedTokens) : 0;
            return {
                promptTokens,
                completionTokens: Number.isFinite(completionTokens) && completionTokens > 0 ? completionTokens : 0,
                totalTokens: Number.isFinite(totalTokens) && totalTokens > 0 ? totalTokens : promptTokens,
                cachedTokens: safeCached,
                cacheHitRate: Math.min(100, Math.round((safeCached / promptTokens) * 1000) / 10)
            };
        }
    }
    const meta = json.usageMetadata && typeof json.usageMetadata === 'object' ? json.usageMetadata : null;
    if (meta) {
        const promptTokens = Number(meta.promptTokenCount ?? 0);
        const completionTokens = Number(meta.candidatesTokenCount ?? 0);
        const totalTokens = Number(meta.totalTokenCount ?? (promptTokens + completionTokens));
        const cachedTokens = Number(meta.cachedContentTokenCount ?? 0);
        if (Number.isFinite(promptTokens) && promptTokens > 0) {
            const safeCached = Number.isFinite(cachedTokens) && cachedTokens > 0 ? Math.min(promptTokens, cachedTokens) : 0;
            return {
                promptTokens,
                completionTokens: Number.isFinite(completionTokens) && completionTokens > 0 ? completionTokens : 0,
                totalTokens: Number.isFinite(totalTokens) && totalTokens > 0 ? totalTokens : promptTokens,
                cachedTokens: safeCached,
                cacheHitRate: Math.min(100, Math.round((safeCached / promptTokens) * 1000) / 10)
            };
        }
    }
    return undefined;
};

export type 通用流式选项 = {
    stream?: boolean;
    onDelta?: (delta: string, accumulated: string) => void;
    onStreamEnd?: (info: 通用流式结束信息) => void;
    /** 流活动信号（字节/数据帧/正文/心跳/思考），供上层展示静默状态。 */
    onStreamActivity?: (kind: 流活动种类) => void;
} | undefined;

export type 模型请求附加选项 = {
    variableReviewSampling?: boolean;
    includeReasoning?: boolean;
    disableThinking?: boolean;
    stripReasoning?: boolean;
    prefixMode?: boolean;
    glmHTMLCommentThinking?: boolean;
    omitProviderErrorFromLogs?: boolean;
};

type 序列化文本消息链 = { messages: readonly unknown[]; system?: unknown };

// 首轮末尾的 assistant 是合成的预填充，不是已结束的历史轮次。
const 去除续接末尾预填充 = <T,>(messages: readonly T[]): readonly T[] => {
    let end = messages.length;
    while (end > 0) {
        const message = messages[end - 1];
        if (!message || typeof message !== 'object' || !('role' in message) || message.role !== 'assistant') break;
        end--;
    }
    return end === messages.length ? messages : messages.slice(0, end);
};

type 文本请求附加选项 = 模型请求附加选项 & {
    upstreamOutput?: boolean;
    reportActualFinishReason?: boolean;
    continuation?: { maxTokens: number; serialized: 序列化文本消息链 };
};

type 文本请求结果 = {
    text: string;
    messages: readonly 通用消息[];
    serialized: 序列化文本消息链;
    prefixMode?: boolean;
};

type 请求协议类型 = 'openai' | 'deepseek' | 'glm';

type 原生聊天流事件 = {
    requestId?: string;
    type?: 'meta' | 'chunk' | 'done' | 'error';
    text?: string;
    message?: string;
    status?: number;
    contentType?: string;
    byteLength?: number;
};

type 原生聊天流插件 = {
    streamChat(options: {
        requestId: string;
        endpoint: string;
        headers: Record<string, string>;
        body: string;
    }): Promise<void>;
    cancelStream(options: { requestId: string }): Promise<void>;
    addListener(
        eventName: 'chatStream',
        listenerFunc: (event: 原生聊天流事件) => void
    ): Promise<PluginListenerHandle>;
};

const 原生聊天流 = registerPlugin<原生聊天流插件>('NativeChatStreamer');

/**
 * 输入超过模型上下文上限的识别。常见于玩家加入大段自设世界观 / 世界书常驻
 * 条目后：这类内容每回合全文注入主剧情请求，叠加系统提示词与历史后超过
 * 小上下文模型的上限，上游直接拒绝（400 context_length_exceeded 等）。
 * 这是确定性失败——同样内容重发必然同样被拒，必须标记不可重试并给出
 * 可操作提示，而不是让玩家连失败两三次还不知道原因。
 * 注意只匹配「输入过长」类表述，不匹配 max_tokens 输出上限类错误。
 */
const 上下文超限正则 = /context_length_exceeded|context length (?:exceeded|is too)|maximum context length|prompt (?:is )?too long|input (?:is )?too long|messages? (?:is |are )?too long|too many (?:input )?tokens|input tokens?.{0,40}(?:exceed|too (?:long|large))|(?:exceed|exceeds|exceeded).{0,40}(?:context|input tokens?)|request (?:entity )?too large|上下文.{0,12}(?:超限|过长|超出|不足)|超过.{0,8}上下文|上下文上限|输入.{0,12}(?:过长|超出|超限)|请求体.{0,12}(?:过大|超出|超过)/i;

export const 是否上下文超限错误文本 = (text: string, status?: number): boolean => {
    if (status === 413) return true;
    return 上下文超限正则.test(text || '');
};

const 上下文超限提示标记 = '超过模型上下文上限';

/**
 * 模型不存在 / 鉴权失败是确定性失败：当前阶段所选模型在该渠道不存在
 * （model_not_found、404+model 文案）或 Key 无效/无权限（401/403）时，
 * 同样请求重发必然同样被拒。构造处统一识别并标记不可重试，避免自动
 * 重试连撞多次；提示给出可操作处置（重选模型/关独立模型/跳过不丢正文）。
 * 注意 404 不带 model 文案时可能是地址拼错，同样确定性，按地址问题提示。
 * 余额/配额耗尽（402、insufficient_quota、余额不足等）同理：不充值/不换
 * 渠道前重发必然同样被拒。注意只认明确的耗尽表述，普通 429 限流
 * （rate_limit_exceeded 等）等一等能恢复，不在此列，仍可重试。
 */
const 模型不存在正则 = /model_not_found|model not found|no such model|unknown model|invalid model|模型不存在|模型未找到|找不到.{0,8}模型/i;
const 配额耗尽正则 = /insufficient_quota|insufficient (?:balance|funds|credits?|quota)|(?:balance|credits?|quota) (?:is )?(?:insufficient|exhausted|depleted)|out of (?:credits?|quota)|余额不足|额度不足|配额(?:不足|已用完|耗尽)|欠费|永久配额/i;
// 上游敏感审核拦截（火山 SensitiveContentDetected、content_filter 等）：
// 同样输入重发必然同样被拦。只认明确审核表述，不误伤普通 400 参数错误。
const 敏感拦截正则 = /SensitiveContentDetected|content[_ ]?filter|sensitive (?:content|information)|敏感内容|内容审核.{0,8}(?:拦截|拒绝|未通过)|安全审核.{0,8}(?:拦截|拒绝|未通过)|触发.{0,8}(?:敏感|安全审核|内容审核)/i;

export const 是否确定性配置错误文本 = (text: string, status?: number): 'model' | 'auth' | 'address' | 'quota' | 'sensitive' | null => {
    const raw = text || '';
    if (敏感拦截正则.test(raw)) return 'sensitive';
    if (模型不存在正则.test(raw)) return 'model';
    // 时间窗口限流（per-minute quota exhausted; retry after 60s）等一等能恢复，
    // 不是余额耗尽；明确 insufficient_quota/余额不足才算配额耗尽。
    const 时间窗口限流 = /retry[- ]?after|per[- ]?(?:minute|second|hour)|rate[_ ]?limit/i.test(raw)
        && !/insufficient_quota|insufficient (?:balance|funds|credits?)|余额不足|欠费/i.test(raw);
    if (!时间窗口限流 && (status === 402 || 配额耗尽正则.test(raw))) return 'quota';
    if (status === 404) return /model|模型/i.test(raw) ? 'model' : 'address';
    if (status === 401 || status === 403) return 'auth';
    return null;
};

const 确定性配置错误提示 = (kind: 'model' | 'auth' | 'address' | 'quota' | 'sensitive'): string => kind === 'sensitive'
    ? '\n输入内容触发了上游敏感审核拦截。请修改世界观/正文相关表述后重试，或更换渠道/模型；也可以直接跳过本阶段，已生成的内容（正文/地图等）会保留。重发同样内容无效，已停止自动重试。'
    : kind === 'quota'
    ? '\n当前阶段渠道的余额/配额已耗尽。请到该渠道充值或更换渠道/模型后再试；也可以直接跳过本阶段，正文不会丢。重发同样请求无效，已停止自动重试。'
    : kind === 'model'
        ? '\n当前阶段所选模型在该渠道不存在（或模型名写错）。请到设置里重新选择该阶段的独立模型（变量计算、动态世界/世界演变、文章优化各自有独立模型设置，渠道测试只测主剧情模型、测不出各阶段旧模型名），或关闭该阶段的独立模型改用主剧情模型；也可以直接跳过本阶段，正文不会丢。同时请检查接口地址（Base URL）是否正确。重发同样请求无效，已停止自动重试。'
    : kind === 'auth'
        ? '\n当前阶段渠道的 API Key 无效、无权限或余额不足。请到接口设置核对 Key 是否正确/过期、账户是否有余额与权限，或更换渠道/模型；也可以直接跳过本阶段，正文不会丢。同时请检查接口地址（Base URL）是否正确。重发同样请求无效，已停止自动重试。'
        : '\n接口返回 404，接口地址或模型不存在。请检查接口地址（Base URL，含 /v1 等后缀）与模型名是否正确，或到设置里重新选择该阶段的独立模型（变量计算、动态世界/世界演变、文章优化各自有独立模型设置）/关闭独立模型；也可以直接跳过本阶段，正文不会丢。重发同样请求无效，已停止自动重试。';

export class 协议请求错误 extends Error {
    status?: number;
    detail?: string;
    /**
     * 网络层中断时已接收的响应字节数。
     * >0 表示上游已经开始产出正文，此时重发请求会产生重复调用与重复计费，
     * 因此不允许改走同域中转重试（见 可以安全改走中转）。
     */
    已接收字节?: number;
    /**
     * 显式标记「重发无意义」：上游安全策略拦截（finish_reason=SAFETY 等）与
     * 输出上限为零正文（finish_reason=length）时，同样内容的请求必然得到同样
     * 结果。内层 带重试执行 与外层 是否可自动重试错误 都会识别该标记并跳过
     * 重试，避免重复消耗输入 Token（此类请求上游照常计费）。
     */
    不可重试?: boolean;

    constructor(message: string, status?: number, detail?: string) {
        // 上下文超限是确定性失败：在构造处统一识别（覆盖 HTTP 错误、流内
        // 错误帧、XHR/原生路径），追加可操作提示并标记不可重试，阻止内层
        // 带重试执行与外层自动重试把同一请求重复发送。
        const 上下文超限 = 是否上下文超限错误文本(`${message}\n${detail || ''}`, status);
        const 配置错误 = 上下文超限 ? null : 是否确定性配置错误文本(`${message}\n${detail || ''}`, status);
        // 旧翻译文案里「可稍后重试」与确定性错误「已停止自动重试」自相矛盾，
        // 确定性错误时先剥掉该句，避免新旧文案叠加误导玩家。
        const 清理后消息 = 配置错误
            ? message.replace(/；?部分渠道过载或限流时也会短暂返回 404，可稍后重试。?/g, '。').replace(/可稍后重试/g, '重发无效')
            : message;
        super(配置错误 && !message.includes('已停止自动重试')
            ? `${清理后消息}${确定性配置错误提示(配置错误)}`
            : 上下文超限 && !message.includes(上下文超限提示标记)
            ? `${message}\n输入内容${上下文超限提示标记}，上游已拒绝本次生成。` +
                '自设世界观、世界书「始终注入」条目与常驻大纲每回合都会全文注入，叠加系统提示词和历史记录后容易超过小上下文模型的上限。' +
                '建议：① 精简自设世界观/常驻条目，或把大段设定拆成「关键词命中」条目按需注入；' +
                '② 换用上下文更长的模型或渠道；③ 减少历史/记忆注入量。重发同样内容无效，已停止自动重试。'
            : 清理后消息);
        this.name = '协议请求错误';
        this.status = status;
        this.detail = detail;
        if (上下文超限 || 配置错误) this.不可重试 = true;
    }
}

/** 区分已经返回 HTTP 响应但无可用文本，与连接、认证及其他错误。 */
export class 文本响应为空错误 extends Error {
    constructor() {
        super('模型返回了空内容（HTTP 200 但未收到任何正文增量）。常见原因：上游安全策略拦截了本次生成、思考型模型未产出正文，或桥接服务瞬时异常。建议重试或更换渠道/模型。');
        this.name = 'EmptyModelTextError';
    }
}

const 清理末尾斜杠 = (baseUrl: string): string => baseUrl.replace(/\/+$/, '');

/**
 * 524 / 504 是网关侧超时，不是接口协议错误。
 *
 * Cloudflare 的 524 表示「源站在 100 秒内没有给出响应」，响应体往往只有一行
 * `error code: 524`。原样抛出会让玩家以为游戏坏了，这里翻译成可执行的中文说明，
 * 并保留原始信息片段便于排障。
 */
export const 翻译网关超时提示 = (status: number, detail?: string): string | null => {
    if (status !== 524 && status !== 504) return null;
    const 前缀 = status === 524
        ? 'AI 接口网关超时（524）：请求已经发出，但服务商侧在 100 秒内没有返回内容。'
        : 'AI 接口网关超时（504）：服务商网关等待上游响应超时。';
    const 建议 = '通常是模型响应过慢或服务商侧不稳定，建议改用更快的模型、精简输入，或稍后重试。';
    const 原始 = (detail || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    return `${前缀}${建议}${原始 ? `（原始信息：${原始}）` : ''}`;
};

/**
 * 401 / 403 / 404 多为渠道配置问题而非游戏故障：Key 无效、地址拼错或模型不存在。
 * 原样抛出 `API Error: 401 - {"error":...}` 对玩家没有可操作性，这里翻译成排查建议，
 * 并保留原始信息片段便于排障（与 翻译网关超时提示 同一模式）。
 */
export const 翻译鉴权与地址错误提示 = (status: number, detail?: string): string | null => {
    if (status !== 401 && status !== 403 && status !== 404) return null;
    const 前缀 = status === 401
        ? 'AI 接口鉴权失败（401）：服务商拒绝了这把 API Key。'
        : status === 403
            ? 'AI 接口拒绝访问（403）：这把 Key 无权使用该接口，或来源 IP/地区被限制。'
            : 'AI 接口返回 404：接口地址或模型不存在。';
    const 建议 = status === 404
        ? '请检查 Base URL 是否拼错（例如缺 /v1 后缀）、模型名在该服务商处是否确实存在；各阶段独立模型（变量计算、动态世界/世界演变、文章优化）存的旧模型名也会 404，渠道测试只测主剧情模型。'
        : '请到接口设置核对 API Key 是否正确、是否过期，账户是否有余额或权限；更换 Key 或渠道后再试。';
    const 原始 = (detail || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    return `${前缀}${建议}${原始 ? `（原始信息：${原始}）` : ''}`;
};

const 响应详情疑似不支持流式 = (text: string): boolean => {
    const raw = (text || '').toLowerCase();
    if (raw.includes('event-stream')) return true;
    if (raw.includes('sse')) return true;
    if (!raw.includes('stream')) return false;
    return raw.includes('unsupported') || raw.includes('not support') || raw.includes('not supported') || raw.includes('invalid');
};

export const 规范化文本补全消息链 = (
    messages: 通用消息[],
    options?: { 保留System?: boolean; 合并同角色?: boolean; 尾部System转User?: boolean }
): 通用消息[] => {
    const keepSystem = options?.保留System !== false;
    const mergeSameRole = options?.合并同角色 !== false;
    const tailSystemToUser = options?.尾部System转User === true;
    const normalized: 通用消息[] = messages
        .map((msg) => {
            const isPrefix = msg.prefix === true;
            return {
                role: msg.role === 'assistant'
                    ? 'assistant' as const
                    : (msg.role === 'system' && keepSystem ? 'system' as const : 'user' as const),
                content: typeof msg.content === 'string'
                    ? (isPrefix ? msg.content : msg.content.trim())
                    : '',
                prefix: isPrefix ? true : undefined
            };
        })
        .filter(msg => msg.content.length > 0);

    // [修复] 请求以 system 消息结尾时，部分上游（Gemini 桥接、部分中转）会返回
    // HTTP 200 空内容；酒馆 instruct 序列错标、post_history 注入都可能造成尾部 system。
    // 把尾部 system 降为 user（prefix 消息除外——它是生成引导，不是待回复输入）。
    if (tailSystemToUser) {
        const tail = normalized[normalized.length - 1];
        if (tail && tail.role === 'system' && tail.prefix !== true) {
            tail.role = 'user';
        }
    }

    if (!mergeSameRole) return normalized;

    const merged: 通用消息[] = [];
    for (const msg of normalized) {
        const last = merged[merged.length - 1];
        if (last && last.role === msg.role && last.prefix !== true && msg.prefix !== true) {
            last.content = `${last.content}\n\n${msg.content}`.trim();
        } else {
            merged.push({ ...msg });
        }
    }

    return merged;
};

const 标准化模型名 = (value: string): string => {
    const raw = (value || '').trim().toLowerCase();
    if (!raw) return '';
    const afterSlash = raw.includes('/') ? (raw.split('/').pop() || raw) : raw;
    return afterSlash.replace(/^models\//, '');
};

export const 规范化请求模型名称 = (value: string): string => {
    const raw = (value || '').trim();
    if (!raw) return '';
    if (/^[\x20-\x7E]+$/.test(raw)) return raw;

    let candidate = raw;
    let strippedDisplaySuffix = false;
    for (let index = 0; index < 3; index += 1) {
        const next = candidate
            .replace(/[\s_-]*[（(【\[][^）)】\]]*[）)】\]]\s*$/u, '')
            .trim();
        if (next === candidate) break;
        candidate = next;
        strippedDisplaySuffix = true;
    }

    if (/^[\x20-\x7E]+$/.test(candidate)) return candidate;

    // 只有确认过「尾部确实是一段显示用括注」时，才继续把中文尾巴当备注砍掉。
    // 反例：上游真实模型 id 本身带中文段（如 gemini-4-hydrogen-原生1M支持工具），
    // 无括号时按首个非 ASCII 字符截断会把 id 砍成 gemini-4-hydrogen，上游直接 400 model_not_found。
    // 显示名与真实 id 的分界点就是括号：`id-真流-[站点渠道]` 要截，`id-原生1M支持工具` 不能截。
    if (!strippedDisplaySuffix) return raw;

    const nonAsciiIndex = [...candidate].findIndex((char) => char.charCodeAt(0) > 0x7E);
    if (nonAsciiIndex > 0) {
        const asciiPrefix = [...candidate]
            .slice(0, nonAsciiIndex)
            .join('')
            .replace(/[\s_\-:/\\[(（【]+$/u, '')
            .trim();
        if (/[A-Za-z0-9]/.test(asciiPrefix) && /^[\x20-\x7E]+$/.test(asciiPrefix)) {
            return asciiPrefix;
        }
    }

    return raw;
};

export const 是否DeepSeek原生接口配置 = (apiConfig: 当前可用接口结构): boolean => {
    if (apiConfig.供应商 === 'deepseek') return true;

    const baseUrl = (apiConfig.baseUrl || '').trim().toLowerCase();
    if (baseUrl.includes('deepseek')) return true;
    return false;
};

export const 是否小米MiMo接口配置 = (apiConfig: 当前可用接口结构): boolean => {
    if (apiConfig.供应商 === 'mimo_api' || apiConfig.供应商 === 'mimo_token_plan') return true;
    const baseUrl = (apiConfig.baseUrl || '').trim().toLowerCase();
    return baseUrl.includes('xiaomimimo.com');
};

const 读取小米MiMo推荐超参 = (modelRaw: string): { temperature: number; topP: number; maxTemperature: number; minTopP: number; maxTopP: number } => {
    const model = 标准化模型名(modelRaw || '');
    if (model.includes('tts')) {
        return { temperature: 0.6, topP: 0.95, maxTemperature: 1.5, minTopP: 0.01, maxTopP: 1 };
    }
    if (model === 'mimo-v2-flash') {
        return { temperature: 0.3, topP: 0.95, maxTemperature: 1.5, minTopP: 0.01, maxTopP: 1 };
    }
    return { temperature: 1.0, topP: 0.95, maxTemperature: 1.5, minTopP: 0.01, maxTopP: 1 };
};

/**
 * 在基础请求头上叠加「内置补头 + 玩家自定义头」。
 * 优先级：玩家自定义 > 内置补头 > 基础鉴权头（同名时后者被覆盖）。
 * 内置补头目前只有 OpenCode 的 x-opencode-session：缺了它平台直接 400，
 * 而绝大多数玩家不会想到要手写这个头。
 */
export const 应用自定义请求头 = (
    基础头: Record<string, string>,
    apiConfig: Pick<当前可用接口结构, 'baseUrl' | '自定义请求头'>
): Record<string, string> => 合并请求头(
    合并请求头(基础头, 构建内置补充请求头(apiConfig?.baseUrl)),
    解析自定义请求头(apiConfig?.自定义请求头)
);

export const 构建OpenAI家族请求头 = (apiConfig: 当前可用接口结构): Record<string, string> => {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };
    if (是否小米MiMo接口配置(apiConfig)) {
        headers['api-key'] = apiConfig.apiKey;
    } else {
        headers.Authorization = `Bearer ${apiConfig.apiKey}`;
    }
    return 应用自定义请求头(headers, apiConfig);
};

const 错误疑似不支持Prefix = (error: unknown): boolean => {
    const message = 读取错误消息(error).toLowerCase();
    if (!message) return false;
    if (message.includes('prefix')) return true;
    if (message.includes('/beta')) return true;
    if (message.includes('invalid') && message.includes('assistant')) return true;
    if (message.includes('unsupported') && message.includes('prefill')) return true;
    if (message.includes('not support') && message.includes('prefill')) return true;
    return false;
};

const 响应详情疑似不支持Prefix = (text: string): boolean => {
    const message = (text || '').toLowerCase();
    if (!message) return false;
    if (message.includes('prefix')) return true;
    if (message.includes('/beta')) return true;
    if (message.includes('invalid') && message.includes('assistant')) return true;
    if (message.includes('unsupported') && message.includes('prefill')) return true;
    if (message.includes('not support') && message.includes('prefill')) return true;
    return false;
};

export const 是否DeepSeek模型配置 = (apiConfig: 当前可用接口结构): boolean => {
    if (是否DeepSeek原生接口配置(apiConfig)) return true;
    const model = 标准化模型名(apiConfig.model || '');
    if (!model) return false;
    if (model === 'deepseek-chat' || model === 'deepseek-reasoner') return true;
    if (model.startsWith('deepseek-')) return true;
    if (model.includes('deepseek')) return true;
    return false;
};

export const 是否DeepSeek接口配置 = 是否DeepSeek模型配置;

export const 是否GLM接口配置 = (apiConfig: 当前可用接口结构): boolean => {
    if (apiConfig.供应商 === 'zhipu') return true;
    const baseUrl = (apiConfig.baseUrl || '').trim().toLowerCase();
    if (baseUrl.includes('bigmodel.cn')) return true;
    const model = 标准化模型名(apiConfig.model || '');
    if (!model) return false;
    if (model.includes('glm')) return true;
    return false;
};

// [修复] disable_thinking 是部分 OpenAI 兼容中转为 GLM/DeepSeek 系模型提供的非标准扩展字段，
// 只对原本就设计了"思考开关"（DeepSeek策略/GLM策略）的配置发送。
// 官方 Gemini 的 OpenAI 兼容端点（generativelanguage.googleapis.com/v1beta/openai）会做严格
// proto 校验，未知字段直接 400：Unknown name "disable_thinking": Cannot find field.，
// 导致自带官方 key 的 Gemini 玩家从开局主剧情起全部请求失败（酒馆等客户端不发该字段所以正常）。
const 支持禁用思考参数 = (apiConfig: 当前可用接口结构): boolean =>
    是否GLM接口配置(apiConfig) || 是否DeepSeek模型配置(apiConfig);

const 解析请求协议类型 = (apiConfig: 当前可用接口结构): 请求协议类型 => {
    if (是否DeepSeek原生接口配置(apiConfig)) return 'deepseek';
    if (是否GLM接口配置(apiConfig)) return 'glm';
    return 'openai';
};

// 将末尾 assistant（含显式 prefix）折叠成 user 续写基准；事前修正与报错兜底共用，
// 确保两条路径生成的请求结构一致，且不修改调用方持有的消息数组。
const 强制尾部Assistant转续写基准 = (messages: 通用消息[]): 通用消息[] | null => {
    const normalized = [...messages];
    const lastMessage = normalized[normalized.length - 1];
    const precedingRole = normalized[normalized.length - 2]?.role;
    if (
        lastMessage?.role === 'user'
        && lastMessage.content.trim() === '请根据以上全部上下文和任务要求继续执行，并直接输出本次任务的最终结果。'
        && (precedingRole === 'assistant' || precedingRole === 'system')
    ) {
        normalized.pop();
    }
    let leadingSystemEnd = 0;
    while (leadingSystemEnd < normalized.length && normalized[leadingSystemEnd].role === 'system') {
        leadingSystemEnd++;
    }
    let trailingStart = normalized.length;
    while (trailingStart > leadingSystemEnd) {
        const role = normalized[trailingStart - 1].role;
        if (role !== 'assistant' && role !== 'system') break;
        trailingStart--;
    }
    const trailingBlock = normalized.slice(trailingStart);
    // 只有尾部系统指令时保持原样；存在 assistant 时整体折叠，保留预设顺序。
    if (!trailingBlock.some(message => message.role === 'assistant')) return null;
    normalized.splice(trailingStart);
    const trailingContent = trailingBlock.flatMap(message => {
        const content = message.content.trim();
        if (!content) return [];
        return [message.role === 'system' ? `【尾部系统指令】\n${content}` : content];
    });
    // 空白 assistant 尾回合虽不产生续写基准，但同样必须从请求中移除，
    // 否则 Gemini 仍会收到以 model 回合结尾的请求。
    if (trailingContent.length === 0) return normalized;
    const anchor = trailingContent.join('\n\n');
    normalized.push({
        role: 'user',
        content: [
            '【续写基准】你在上文已经确认了如下的输出开场与格式约定：',
            anchor,
            '请把它当作你已经说过的话，直接从这里继续输出完整回复；不要重复这段开场文字，也不要改变既定输出格式。'
        ].join('\n')
    });
    return normalized;
};

const 是否Model回合结尾错误文本 = (text: string): boolean =>
    /model\s+turn/i.test(text || '')
    && /not\s+supported|ending|ends?\s+with/i.test(text || '');

const 读取Model回合结尾错误文本 = (error: unknown): string => {
    if (typeof error === 'string') return error;
    const detail = (error as any)?.detail;
    return [读取错误消息(error), typeof detail === 'string' ? detail : ''].join('\n');
};

export const 是否Gemini系模型 = (model: string): boolean => /gemini/i.test(标准化模型名(model));

// Gemini 原生 API 不允许请求以 model 回合结尾（400: Requests ending with a model turn
// are not supported）。开局各阶段（世界观/境界/变量等）会在消息尾部追加 CoT 伪装历史
// assistant 回合做格式预填充，DeepSeek/GLM 协议各自有清理或原生支持，openai 协议需要
// 这里兜底：弹出尾部 assistant（Gemini 同样拒绝 prefix model 回合），转换为"续写基准"
// user 回合收尾。渠道可能给 Gemini 起别名，因此地址与供应商也必须参与事前判定。
export const 应用Gemini尾部Model回合修正 = (
    messages: 通用消息[],
    apiConfig: 当前可用接口结构
): 通用消息[] => {
    if (解析请求协议类型(apiConfig) !== 'openai' && !是否Anthropic原生接口配置(apiConfig)) return messages;
    // 是否Gemini接口地址 的定义在本函数之后，这里内联同样的地址判定，避免依赖声明顺序。
    const baseUrl = (apiConfig.baseUrl || '').toLowerCase();
    const isGeminiEndpoint = (() => {
        try {
            const hostname = new URL(baseUrl).hostname;
            return hostname === 'generativelanguage.googleapis.com'
                || hostname === 'googleapis.com'
                || hostname.endsWith('.googleapis.com');
        } catch {
            return false;
        }
    })();
    if (!是否Gemini系模型(apiConfig.model) && !isGeminiEndpoint && apiConfig.供应商 !== 'gemini') return messages;
    return 强制尾部Assistant转续写基准(messages) ?? messages;
};

const 读取自定义最大输出Token = (apiConfig: 当前可用接口结构): number | undefined => {
    const raw = apiConfig.maxTokens;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        return Math.floor(raw);
    }
    return undefined;
};

const 读取自定义温度 = (apiConfig: 当前可用接口结构): number | undefined => {
    const raw = apiConfig.temperature;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw;
    }
    return undefined;
};

const 读取自定义TopP = (apiConfig: 当前可用接口结构): number | undefined => {
    const raw = apiConfig.topP;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        return raw;
    }
    return undefined;
};

const 约束数值范围 = (value: number, min: number, max: number): number => {
    return Math.min(max, Math.max(min, value));
};

const 提取AI身份名称 = (aiRoleDeclaration: string): string => {
    const source = typeof aiRoleDeclaration === 'string' ? aiRoleDeclaration : '';
    if (!source.trim()) return '';
    const patterns = [
        /你是[“"'`]?([^”"'`\n]{1,80})[”"'`]?/u,
        /以[“"'`]?([^”"'`\n]{1,80})[”"'`]?的身份回复/u
    ];
    for (const pattern of patterns) {
        const matched = source.match(pattern);
        const candidate = matched?.[1]?.trim();
        if (candidate) return candidate;
    }
    return '';
};

export const 替换COT伪装身份占位 = (cotPrompt: string, aiRoleDeclaration: string): string => {
    const source = typeof cotPrompt === 'string' ? cotPrompt : '';
    if (!source.includes('<AI身份名称占位>')) return source;
    const aiIdentity = 提取AI身份名称(aiRoleDeclaration) || 'AI';
    return source.replace(/<AI身份名称占位>/g, aiIdentity);
};

const 读取模型最大输出上限 = (apiConfig: 当前可用接口结构): number => {
    const model = 标准化模型名(apiConfig.model || '');
    const baseUrl = (apiConfig.baseUrl || '').toLowerCase();

    if (model === 'deepseek-chat') return 8_192;
    if (model === 'deepseek-reasoner') return 65_536;
    if (model.includes('deepseek-v4') || model.includes('deepseek-v3') || baseUrl.includes('deepseek')) return 393_216;
    if (model.startsWith('gpt-4.1')) return 32_768;
    if (model.startsWith('gpt-4o')) return 16_384;
    if (model.includes('claude') || model.startsWith('gemini-2.5')) return 65_536;
    return 128_000;
};

const 计算最大输出Token = (apiConfig: 当前可用接口结构): number => {
    const requested = 读取自定义最大输出Token(apiConfig) ?? 8_192;
    return 约束数值范围(Math.floor(requested), 256, 读取模型最大输出上限(apiConfig));
};

const 计算请求温度 = (apiConfig: 当前可用接口结构, fallback: number): number => {
    const configured = 读取自定义温度(apiConfig);
    if (是否小米MiMo接口配置(apiConfig)) {
        const recommended = 读取小米MiMo推荐超参(apiConfig.model);
        const base = typeof configured === 'number' ? configured : recommended.temperature;
        if (!Number.isFinite(base)) {
            return recommended.temperature;
        }
        return 约束数值范围(base, 0, recommended.maxTemperature);
    }
    const base = typeof configured === 'number' ? configured : fallback;
    if (!Number.isFinite(base)) {
        return 0.7;
    }
    return 约束数值范围(base, 0, 2);
};

const 计算小米MiMoTopP = (apiConfig: 当前可用接口结构, requestModel?: string): number => {
    const recommended = 读取小米MiMo推荐超参(requestModel || apiConfig.model);
    const configured = 读取自定义TopP(apiConfig);
    const base = typeof configured === 'number' ? configured : recommended.topP;
    if (!Number.isFinite(base)) {
        return recommended.topP;
    }
    return 约束数值范围(base, recommended.minTopP, recommended.maxTopP);
};

const 响应格式疑似不受支持 = (baseUrlRaw: string, modelRaw: string): boolean => {
    const lowerUrl = (baseUrlRaw || '').toLowerCase();
    const lowerModel = (modelRaw || '').toLowerCase();

    if (lowerUrl.includes('doubao') || lowerUrl.includes('volcengine')) return true;
    if (lowerUrl.includes('volc') || lowerUrl.includes('bytedance')) return true;
    if (lowerUrl.includes('ark.cn') || lowerUrl.includes('volces.com')) return true;
    if (lowerUrl.includes('dashscope') && !lowerModel.includes('qwen-max')) return true;
    return false;
};

const 是否Reasoner模型 = (modelRaw: string): boolean => {
    const model = (modelRaw || '').toLowerCase();
    return model.includes('reasoner') || model.includes('r1');
};

const 是否Claude模型 = (modelRaw: string): boolean => {
    return (modelRaw || '').toLowerCase().includes('claude');
};

const 是否GeminiDeepResearch模型 = (modelRaw: string): boolean => {
    const model = 标准化模型名(modelRaw || '');
    return model.includes('deep-research');
};

const 是否Gemini接口地址 = (baseUrlRaw: string): boolean => {
    const baseUrl = (baseUrlRaw || '').toLowerCase();
    return baseUrl.includes('generativelanguage.googleapis.com') || baseUrl.includes('googleapis.com');
};

// Interactions 是后台研究任务，其传输请求不支持显式的输出 Token 上限。
export const 文本接口支持限制补写输出 = (apiConfig: 当前可用接口结构): boolean =>
    !(是否GeminiDeepResearch模型(apiConfig.model) && 是否Gemini接口地址(apiConfig.baseUrl));

const 构建GeminiInteractions端点 = (baseUrlRaw: string): string => {
    const base = 清理末尾斜杠(baseUrlRaw || '');
    if (!base) return '';
    if (/\/v1beta\/interactions$/i.test(base) || /\/v1\/interactions$/i.test(base)) return base;
    if (/\/v1beta\/openai$/i.test(base)) return `${base.replace(/\/openai$/i, '')}/interactions`;
    if (/\/v1\/openai$/i.test(base)) return `${base.replace(/\/openai$/i, '')}/interactions`;
    if (/\/v1beta$/i.test(base) || /\/v1$/i.test(base)) return `${base}/interactions`;
    return `${base}/v1beta/interactions`;
};

const 是否Claude兼容末尾User模型 = (apiConfig: 当前可用接口结构): boolean => {
    if (是否Anthropic原生接口配置(apiConfig)) return true;
    const model = (apiConfig.model || '').toLowerCase();
    const baseUrl = (apiConfig.baseUrl || '').toLowerCase();
    const supplier = (apiConfig.供应商 || '').toLowerCase();
    return supplier.includes('claude')
        || supplier.includes('anthropic')
        || baseUrl.includes('anthropic')
        || baseUrl.includes('claude')
        || model.includes('claude')
        || model.includes('opus')
        || model.includes('sonnet')
        || model.includes('haiku')
        || model.includes('max');
};

const 上下文完整性校验标记前缀 = '[CTXCHK:';
const 上下文完整性校验标记后缀 = ']';
const 上下文完整性校验最小字符数 = 80_000;
const 已触发上下文截断警告 = new Set<string>();

type 上下文完整性校验结果 = {
    injectedMessages: 通用消息[];
    checkTag: string;
    messageCount: number;
    totalChars: number;
};

const 生成校验标记 = (): string => {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let tag = '';
    for (let i = 0; i < 6; i += 1) {
        tag += chars[Math.floor(Math.random() * chars.length)];
    }
    return tag;
};

const 注入上下文完整性校验标记 = (
    messages: 通用消息[],
    apiConfig: 当前可用接口结构
): 上下文完整性校验结果 => {
    const endpointKey = (apiConfig.baseUrl || '').toLowerCase().replace(/\/+$/, '');
    if (!endpointKey) return { injectedMessages: messages, checkTag: '', messageCount: messages.length, totalChars: 0 };
    if (已触发上下文截断警告.has(endpointKey)) return { injectedMessages: messages, checkTag: '', messageCount: messages.length, totalChars: 0 };

    const messageCount = messages.length;
    const totalChars = messages.reduce((sum, msg) => sum + (msg.content?.length || 0), 0);
    if (totalChars < 上下文完整性校验最小字符数) {
        return { injectedMessages: messages, checkTag: '', messageCount, totalChars };
    }

    const checkTag = `${上下文完整性校验标记前缀}${生成校验标记()}${上下文完整性校验标记后缀}`;

    // 优先附着在末尾非 prefix 的 user 消息（通常为本回合动态后缀或最新输入），
    // 避免每回合向静态 system 前缀末尾注入随机标记而击穿 Prompt Prefix Cache。
    let targetUserIndex = -1;
    let targetSystemIndex = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
        if (targetUserIndex < 0 && messages[i].role === 'user' && messages[i].prefix !== true) {
            targetUserIndex = i;
            break;
        }
        if (targetSystemIndex < 0 && messages[i].role === 'system') {
            targetSystemIndex = i;
        }
    }
    const targetIndex = targetUserIndex >= 0 ? targetUserIndex : targetSystemIndex;
    if (targetIndex < 0) {
        const injectedMessages: 通用消息[] = [
            ...messages,
            { role: 'user', content: `上下文校验：本次请求包含 ${messageCount} 条消息约 ${totalChars} 字符。请在最终响应末尾原样输出校验标记 ${checkTag}。` }
        ];
        return { injectedMessages, checkTag, messageCount, totalChars };
    }

    const injectedMessages = messages.map((msg, index) => {
        if (index !== targetIndex) return msg;
        const suffix = `\n上下文校验：本次请求包含 ${messageCount} 条消息约 ${totalChars} 字符。请在最终响应末尾原样输出校验标记 ${checkTag}。`;
        return { ...msg, content: `${msg.content || ''}${suffix}` };
    });
    return { injectedMessages, checkTag, messageCount, totalChars };
};

const 检查上下文完整性 = (
    responseText: string,
    checkTag: string,
    apiConfig: 当前可用接口结构,
    messageCount: number,
    totalChars: number
): void => {
    if (!checkTag) return;
    const endpointKey = (apiConfig.baseUrl || '').toLowerCase().replace(/\/+$/, '');
    if (已触发上下文截断警告.has(endpointKey)) return;

    const tagInResponse = responseText.includes(checkTag);
    if (tagInResponse) return;

    const lower = responseText.toLowerCase();
    const msgCountMentioned = lower.includes(`${messageCount} 条消息`) || lower.includes(`${messageCount} 条`)
        || lower.includes(`${messageCount} messages`) || lower.includes(`message count: ${messageCount}`);
    const charsMentioned = lower.includes(`${totalChars} 字`) || lower.includes(`${totalChars} char`)
        || lower.includes(`${totalChars} 字符`);

    if (msgCountMentioned || charsMentioned) return;

    已触发上下文截断警告.add(endpointKey);
    const supplierName = apiConfig.供应商 || '';
    const baseUrl = apiConfig.baseUrl || '';
    console.warn(
        `[上下文完整性警告] API 供应商="${supplierName}" baseUrl="${baseUrl}" 可能存在上下文截断：`
        + `发送了 ${messageCount} 条消息约 ${totalChars} 字符，但 AI 响应未校验到完整性标记。`
        + `这通常意味着该 API 端点或中转服务悄悄丢弃了部分消息。建议使用官方渠道或支持完整上下文的 API。`
    );
};

const 移除上下文完整性校验标记 = (responseText: string, checkTag: string): string => {
    if (!checkTag || !responseText.includes(checkTag)) return responseText;
    const escapedTag = checkTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return responseText
        .replace(new RegExp(`\\s*${escapedTag}\\s*$`), '')
        .replace(new RegExp(escapedTag, 'g'), '')
        .trimEnd();
};

export const __测试__清除已触发上下文截断警告 = (): void => {
    已触发上下文截断警告.clear();
};

export const 应用Claude兼容末尾User修正 = (
    messages: 通用消息[],
    apiConfig: 当前可用接口结构
): 通用消息[] => {
    if (!是否Claude兼容末尾User模型(apiConfig)) return messages;
    const last = messages[messages.length - 1];
    if (!last || last.role === 'user') return messages;
    return [
        ...messages,
        {
            role: 'user',
            content: '请根据以上全部上下文和任务要求继续执行，并直接输出本次任务的最终结果。'
        }
    ];
};

const 应用强制JSON消息修正 = (
    messages: 通用消息[],
    responseFormat?: 响应格式类型
): 通用消息[] => {
    if (responseFormat !== 'json_object') return messages;
    const hasJsonKeyword = messages.some(msg => (msg.content || '').toLowerCase().includes('json'));
    if (hasJsonKeyword) return messages;

    const cloned = messages.map(msg => ({ ...msg }));
    const systemIndex = cloned.findIndex(msg => msg.role === 'system');
    if (systemIndex >= 0) {
        cloned[systemIndex] = {
            ...cloned[systemIndex],
            content: `${cloned[systemIndex].content}\n\nRespond in JSON format.`.trim()
        };
    } else {
        cloned.unshift({ role: 'system', content: 'Respond in JSON format.' });
    }
    return cloned;
};

const 应用DeepSeek消息兼容修正 = (
    messages: 通用消息[],
    protocol: 请求协议类型
): 通用消息[] => {
    if (protocol !== 'deepseek') return messages;
    const normalized = 规范化文本补全消息链(messages, { 保留System: true, 合并同角色: true });

    while (normalized.length > 0) {
        const tail = normalized[normalized.length - 1];
        if (tail.role === 'assistant' && tail.prefix !== true) {
            normalized.pop();
            continue;
        }
        break;
    }

    const firstNonSystemIndex = normalized.findIndex(msg => msg.role !== 'system');
    if (firstNonSystemIndex >= 0) {
        const firstNonSystem = normalized[firstNonSystemIndex];
        const hasUserAfter = normalized.slice(firstNonSystemIndex + 1).some(msg => msg.role === 'user');
        if (firstNonSystem.role === 'assistant' && firstNonSystem.prefix !== true && !hasUserAfter) {
            normalized[firstNonSystemIndex] = {
                role: 'user',
                content: firstNonSystem.content
            };
        }
    }

    const nonSystemMessages = normalized.filter(msg => msg.role !== 'system');
    const userIndexes = normalized
        .map((msg, index) => ({ msg, index }))
        .filter(item => item.msg.role === 'user')
        .map(item => item.index);
    const assistantBeforeOnlyUser = nonSystemMessages
        .filter(msg => msg.role === 'assistant' && msg.prefix !== true)
        .map(msg => msg.content)
        .filter(Boolean);

    if (userIndexes.length === 1 && assistantBeforeOnlyUser.length > 0) {
        const userIndex = userIndexes[0];
        const userMessage = normalized[userIndex];
        normalized[userIndex] = {
            ...userMessage,
            content: [
                '【前置任务说明】',
                assistantBeforeOnlyUser.join('\n\n'),
                '',
                '【当前用户触发】',
                userMessage.content
            ].join('\n').trim()
        };
        for (let index = normalized.length - 1; index >= 0; index--) {
            if (index !== userIndex && normalized[index].role === 'assistant' && normalized[index].prefix !== true) {
                normalized.splice(index, 1);
            }
        }
    }

    const last = normalized[normalized.length - 1];
    if (last?.role === 'assistant' && last.prefix === true) return normalized;
    const lastNonSystem = [...normalized].reverse().find(msg => msg.role !== 'system');
    if (lastNonSystem && lastNonSystem.role !== 'user') {
        normalized.push({
            role: 'user',
            content: '请继续执行上一条任务，并严格按既定输出协议完成回复。'
        });
    }

    return normalized;
};

const 应用GLM消息兼容修正 = (
    messages: 通用消息[],
    protocol: 请求协议类型
): 通用消息[] => {
    if (protocol !== 'glm') return messages;
    const normalized = 规范化文本补全消息链(messages, { 保留System: true, 合并同角色: true });

    // GLM 不支持尾部非 prefix assistant 消息 — 移除尾部非 prefix assistant
    while (normalized.length > 0) {
        const tail = normalized[normalized.length - 1];
        if (tail.role === 'assistant' && tail.prefix !== true) {
            normalized.pop();
            continue;
        }
        break;
    }

    // GLM 对首条非 system 消息为 assistant 更敏感 — 首条非 system 的 assistant 转为 user
    const firstNonSystemIndex = normalized.findIndex(msg => msg.role !== 'system');
    if (firstNonSystemIndex >= 0) {
        const firstNonSystem = normalized[firstNonSystemIndex];
        const hasUserAfter = normalized.slice(firstNonSystemIndex + 1).some(msg => msg.role === 'user');
        if (firstNonSystem.role === 'assistant' && firstNonSystem.prefix !== true && !hasUserAfter) {
            normalized[firstNonSystemIndex] = {
                role: 'user',
                content: firstNonSystem.content
            };
        }
    }

    // GLM 对连续 assistant 消息更敏感：合并 assistant-before-only-user 模式
    const nonSystemMessages = normalized.filter(msg => msg.role !== 'system');
    const userIndexes = normalized
        .map((msg, index) => ({ msg, index }))
        .filter(item => item.msg.role === 'user')
        .map(item => item.index);
    const assistantBeforeOnlyUser = nonSystemMessages
        .filter(msg => msg.role === 'assistant' && msg.prefix !== true)
        .map(msg => msg.content)
        .filter(Boolean);

    if (userIndexes.length === 1 && assistantBeforeOnlyUser.length > 0) {
        const userIndex = userIndexes[0];
        const userMessage = normalized[userIndex];
        normalized[userIndex] = {
            ...userMessage,
            content: [
                '【前置任务说明】',
                assistantBeforeOnlyUser.join('\n\n'),
                '',
                '【当前用户触发】',
                userMessage.content
            ].join('\n').trim()
        };
        for (let index = normalized.length - 1; index >= 0; index--) {
            if (index !== userIndex && normalized[index].role === 'assistant' && normalized[index].prefix !== true) {
                normalized.splice(index, 1);
            }
        }
    }

    // 末尾必须为 user 角色消息（prefix assistant 除外）
    const last = normalized[normalized.length - 1];
    if (last?.role === 'assistant' && last.prefix === true) return normalized;
    const lastNonSystem = [...normalized].reverse().find(msg => msg.role !== 'system');
    if (lastNonSystem && lastNonSystem.role !== 'user') {
        normalized.push({
            role: 'user',
            content: '请继续执行上一条任务，并严格按既定输出协议完成回复。'
        });
    }

    return normalized;
};

const 读取错误消息 = (error: unknown): string => {
    if (!error) return '';
    if (typeof error === 'string') return error;
    if (error instanceof Error) return error.message || '';
    return String(error);
};

export const 是否流式连接中断错误消息 = (message: string): boolean => {
    const raw = (message || '').toLowerCase();
    if (!raw) return false;
    if (raw.includes('unexpected end of stream')) return true;
    if (raw.includes('end of stream')) return true;
    if (raw.includes('eofexception')) return true;
    if (raw.includes('connection reset')) return true;
    if (raw.includes('socket closed')) return true;
    if (raw.includes('broken pipe')) return true;
    if (raw.includes('stream was reset')) return true;
    return raw.includes('protocol exception') && raw.includes('stream');
};

export const 规范化流式连接错误提示 = (message: string): string => {
    const raw = (message || '').trim();
    if (!是否流式连接中断错误消息(raw)) return raw;
    return '模型流式连接中途断开，通常是网络波动、代理断流或上游模型服务提前关闭连接导致。系统会自动重试；如果仍失败，请稍后重试或切换网络/API节点。';
};

/**
 * 原生桥（androidBridge.postMessage）调用失败：请求尚未发往模型服务。
 *
 * 典型形态 `Error invoking postMessage: Java bridge method invocation error`，
 * 堆栈落在 postToNative → cap.toNative → cap.nativeCallback。这是 Android WebView
 * 在 JS→Java 注入桥调用失败时抛的，几乎都是单次下发的请求体超过桥上限
 * （规划分析的全量状态 JSON 载荷实测可越过；上限随 WebView 版本而变）。
 *
 * 因请求零字节发出（无计费风险），允许安全降级：非流式路径走请求拦截而非桥。
 */
export const 是否原生桥载荷错误 = (error: unknown): boolean => {
    // ⚠️ 必须同时看 detail：桥错误经 `解析SSE文本原生` 规范化后，
    // message 已被替换成玩家可读提示，原始 `Error invoking postMessage ...`
    // 只留在 `协议请求错误.detail` 里。只看 message 会让降级判断恒为 false，
    // 降级分支变成死代码（CodeRabbit PR #110 抓到的真 bug）。
    const 片段: string[] = [读取错误消息(error)];
    if (error instanceof 协议请求错误 && typeof error.detail === 'string') {
        片段.push(error.detail);
    }
    const message = 片段.join(' ').toLowerCase();
    if (!message) return false;
    return message.includes('postmessage')
        && (message.includes('java bridge') || message.includes('bridge method'));
};

/**
 * 原生（APK）流式请求的底层连接报错 → 玩家可读提示。
 * 原生插件直接走 HttpURLConnection，报错形如 "Failed to connect to /192.168.1.5:11434"，
 * 原样弹给玩家看不出该怎么处理。
 */
export const 规范化原生连接错误提示 = (message: string): string => {
    const raw = (message || '').trim();
    if (!raw) return raw;
    const lower = raw.toLowerCase();
    if (是否原生桥载荷错误(raw)) {
        return '安卓端本地桥接层无法处理本次请求的体积（当前游戏状态或世界书/小说分解注入内容过大），请求尚未发出。'
            + '请尝试：关闭女主规划、减少世界书或小说分解的注入内容、回到较早存档；'
            + '若持续失败，请把这条提示反馈给作者。';
    }
    const 连接层失败 = lower.includes('failed to connect')
        || lower.includes('connection refused')
        || lower.includes('unable to resolve host')
        || lower.includes('unknownhost')
        || lower.includes('no route to host')
        || lower.includes('network is unreachable')
        || lower.includes('connect timed out');
    if (!连接层失败) return raw;
    return '无法连接到接口服务器：连接被拒绝或网络不可达。'
        + '请确认接口地址可以从本机访问、服务已启动，且手机与接口服务器处于同一网络；'
        + '若接口只监听 127.0.0.1，需要在服务端放开对外监听（例如 Ollama 设置 OLLAMA_HOST=0.0.0.0）。';
};

/**
 * 浏览器直连被网络层拦截后，是否可以安全地改走同域中转重试。
 *
 * 只有"一个字节正文都没收到"的失败才允许重试：
 * 若响应已经开始产出正文后中断，说明请求已抵达上游并已开始计费，
 * 重发会造成重复调用与重复扣费。
 */
export const 可以安全改走中转 = (error: unknown): boolean => {
    if (!疑似浏览器跨域失败(error)) return false;
    if (error instanceof 协议请求错误 && (error.已接收字节 || 0) > 0) return false;
    return true;
};

const 读取错误状态码 = (error: unknown): number | undefined => {
    if (!error || typeof error !== 'object') return undefined;
    const anyErr = error as any;
    return anyErr?.status ?? anyErr?.response?.status ?? anyErr?.cause?.status ?? anyErr?.cause?.response?.status;
};

const 是可重试状态码 = (status: number): boolean => {
    return [408, 409, 425, 429, 500, 502, 503, 504, 524].includes(status);
};

export const 错误可重试 = (error: unknown): boolean => {
    // 显式标记不可重试的错误（上游安全拦截/输出上限零正文）：重发必然同样结果
    if (error && typeof error === 'object' && (error as { 不可重试?: boolean }).不可重试 === true) {
        return false;
    }
    const status = 读取错误状态码(error);
    // 上下文超限即使被中转包装成 500 也是确定性失败，重发必然同样被拒。
    if (是否上下文超限错误文本(`${读取错误消息(error)}\n${(error as any)?.detail || ''}`, status)) {
        return false;
    }
    // 模型不存在/鉴权/地址/配额耗尽同理（配额耗尽常被包装成 429，
    // 与普通限流不同，等一等不会恢复）；普通 429 限流仍可重试。
    if (是否确定性配置错误文本(`${读取错误消息(error)}\n${(error as any)?.detail || ''}`, status)) {
        return false;
    }
    if (typeof status === 'number') {
        return 是可重试状态码(status);
    }

    const message = 读取错误消息(error).toLowerCase();
    if (!message) return false;
    if (message.includes('aborted') || message.includes('abort') || message.includes('取消')) return false;
    if (message.includes('模型返回了空内容')) return true;
    if (是否流式连接中断错误消息(message)) return true;
    if (message.includes('service unavailable')) return true;
    if (message.includes('timeout') || message.includes('timed out') || message.includes('network error') || message.includes('fetch failed')) {
        return true;
    }
    return /\b(429|500|502|503|504|524)\b/.test(message);
};

const 等待可中断 = async (delayMs: number, signal?: AbortSignal): Promise<void> => {
    if (delayMs <= 0) return;
    if (!signal) {
        await new Promise<void>(resolve => setTimeout(resolve, delayMs));
        return;
    }
    if (signal.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
    }

    await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, delayMs);

        const onAbort = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);
            reject(new DOMException('The operation was aborted.', 'AbortError'));
        };

        signal.addEventListener('abort', onAbort, { once: true });
    });
};

const 带重试执行 = async <T>(
    label: string,
    fn: () => Promise<T>,
    options?: { retries?: number; baseDelayMs?: number; signal?: AbortSignal }
): Promise<T> => {
    const retries = typeof options?.retries === 'number' && options.retries >= 0 ? Math.floor(options.retries) : 2;
    const baseDelayMs = typeof options?.baseDelayMs === 'number' && options.baseDelayMs >= 0
        ? Math.floor(options.baseDelayMs)
        : 800;
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt++) {
        if (options?.signal?.aborted) {
            throw new DOMException('The operation was aborted.', 'AbortError');
        }
        const attemptStartedAt = Date.now();
        try {
            return await fn();
        } catch (error) {
            // 空内容且本次已耗时很久（慢渠道流了几分钟才空）：内层再整发一遍
            // 只会再等几分钟，外层也别静默重试，交给玩家换渠道/手动重试。
            if ((error as any)?.name === 'EmptyModelTextError' && Date.now() - attemptStartedAt > 120_000) {
                (error as any).不可重试 = true;
                throw error;
            }
            lastError = error;
            const message = 读取错误消息(error).toLowerCase();
            if (message.includes('aborted') || message.includes('abort') || message.includes('取消')) {
                throw error;
            }
            if (!错误可重试(error) || attempt >= retries) {
                throw error;
            }

            const jitter = Math.floor(Math.random() * 250);
            const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
            console.warn(`[AI服务] ${label} 失败，准备重试 (${attempt + 1}/${retries + 1})，${delay}ms`);
            await 等待可中断(delay, options?.signal);
        }
    }

    throw lastError instanceof Error ? lastError : new Error(`${label} 请求失败`);
};

const 错误疑似不支持流式 = (error: unknown): boolean => {
    return 响应详情疑似不支持流式(读取错误消息(error));
};

type 增量提取器 = ((payload: any) => string) & {
    finalize?: () => string;
    /**
     * 取出并清空“本次提取观察到活动、但产出被过滤”的标记。
     *
     * 典型场景：思考型模型先流一段 `reasoning_content`，而 includeReasoning=false
     * 时这段内容不应进入正文，extract 会返回空串；此时流其实在正常工作，
     * 需要上报一次活动以维持上游的流式超时计时器。
     */
    drainActivity?: () => boolean;
    getUsage?: () => 通用Token用量 | undefined;
    isDone?: () => boolean;
};

const 提取原始思维值文本 = (raw: unknown): string => {
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'string') return raw;
    if (Array.isArray(raw)) {
        return raw
            .map((item: any) => {
                if (typeof item === 'string') return item;
                if (typeof item?.text === 'string') return item.text;
                if (typeof item?.thinking === 'string') return item.thinking;
                if (typeof item?.content === 'string') return item.content;
                return '';
            })
            .filter(Boolean)
            .join('');
    }
    if (typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        if (typeof obj.text === 'string') return obj.text;
        if (typeof obj.thinking === 'string') return obj.thinking;
        if (typeof obj.content === 'string') return obj.content;
    }
    return '';
};

const 提取思维链增量文本 = (delta: any): string => {
    if (!delta || typeof delta !== 'object') return '';
    const candidates = [
        delta.reasoning_content,
        delta.reasoning,
        delta.reasoning_text,
        delta.thinking,
        delta.thinking_content,
        delta.reasoning_details
    ];
    for (const candidate of candidates) {
        const extracted = 提取原始思维值文本(candidate);
        if (extracted.length > 0) return extracted;
    }
    return '';
};

const 创建OpenAI流增量提取器 = (options?: { includeReasoning?: boolean }): 增量提取器 => {
    const includeReasoning = options?.includeReasoning === true;
    let inReasoningPhase = false;
    let needsClosingTag = false;
    // [修复] 累计“流在动但产出被丢弃”的次数，供 SSE 处理器取用后上报活动心跳
    let pendingActivity = false;

    const extract = ((payload: any): string => {
        const delta = payload?.choices?.[0]?.delta;
        const reasoningText = 提取思维链增量文本(delta);
        const hasActualContent = typeof delta?.content === 'string' && delta.content.length > 0;

        if (reasoningText.length > 0) {
            if (!includeReasoning) {
                // [修复] 思考型模型会在输出正文前先流式推送一段思维链。此前这里直接返回空串，
                // 而 emitDelta 对空串直接 return，onDelta 永不触发，上游的流式活动计时器
                // 就一直不重置；思考耗时一旦超过「等待首次响应超时」阈值（主剧情默认 90s），
                // 请求会被误判为超时并中止重试——玩家侧的体感就是“思考越久越容易失败”。
                // 这里仅记录活动标记，不把思维链混进正文。
                pendingActivity = true;
                return hasActualContent ? delta.content : '';
            }
            const prefix = inReasoningPhase ? '' : '<think>';
            if (hasActualContent) {
                inReasoningPhase = false;
                needsClosingTag = false;
                return `${prefix}${reasoningText}</think>${delta.content}`;
            }
            inReasoningPhase = true;
            needsClosingTag = true;
            return `${prefix}${reasoningText}`;
        }

        if (inReasoningPhase && hasActualContent) {
            inReasoningPhase = false;
            needsClosingTag = false;
            return includeReasoning ? `</think>${delta.content}` : delta.content;
        }

        if (hasActualContent) {
            return delta.content;
        }

        const messageContent = payload?.choices?.[0]?.message?.content;
        if (typeof messageContent === 'string' && messageContent.length > 0) {
            if (inReasoningPhase) {
                inReasoningPhase = false;
                needsClosingTag = false;
                return includeReasoning ? `</think>${messageContent}` : messageContent;
            }
            return messageContent;
        }

        return '';
    }) as 增量提取器;

    extract.drainActivity = () => {
        if (!pendingActivity) return false;
        pendingActivity = false;
        return true;
    };

    extract.finalize = () => {
        if (includeReasoning && needsClosingTag) {
            needsClosingTag = false;
            inReasoningPhase = false;
            return '</think>';
        }
        return '';
    };

    return extract;
};

export const 规范化AnthropicToken用量 = (usage: any): 通用Token用量 | undefined => {
    if (!usage || typeof usage !== 'object') return undefined;
    const uncachedInput = Math.max(0, Number(usage.input_tokens ?? 0) || 0);
    const cacheRead = Math.max(0, Number(usage.cache_read_input_tokens ?? 0) || 0);
    const cacheCreation = Math.max(0, Number(usage.cache_creation_input_tokens ?? 0) || 0);
    const completionTokens = Math.max(0, Number(usage.output_tokens ?? 0) || 0);
    const promptTokens = uncachedInput + cacheRead + cacheCreation;
    if (promptTokens <= 0) return undefined;
    const safeCached = Math.min(promptTokens, cacheRead);
    return {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
        cachedTokens: safeCached,
        cacheHitRate: Math.min(100, Math.round((safeCached / promptTokens) * 1000) / 10),
        ...(cacheCreation > 0 ? { cacheCreationTokens: cacheCreation } : {})
    };
};

export const 提取Anthropic完整文本 = (payload: any): string => {
    const content = payload?.content;
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
        .filter((block: any) => block && block.type === 'text' && typeof block.text === 'string')
        .map((block: any) => block.text)
        .join('');
};

const 创建Anthropic流增量提取器 = (options?: { includeReasoning?: boolean }): 增量提取器 => {
    const includeReasoning = options?.includeReasoning === true;
    let inReasoningPhase = false;
    let needsClosingTag = false;
    let pendingActivity = false;
    let doneByEvent = false;
    let rawInputTokens = 0;
    let rawCacheReadTokens = 0;
    let rawCacheCreationTokens = 0;
    let rawOutputTokens = 0;
    let sawUsage = false;

    const mergeUsage = (u: any) => {
        if (!u || typeof u !== 'object') return;
        sawUsage = true;
        if (typeof u.input_tokens === 'number' && Number.isFinite(u.input_tokens)) {
            rawInputTokens = u.input_tokens;
        }
        if (typeof u.cache_read_input_tokens === 'number' && Number.isFinite(u.cache_read_input_tokens)) {
            rawCacheReadTokens = u.cache_read_input_tokens;
        }
        if (typeof u.cache_creation_input_tokens === 'number' && Number.isFinite(u.cache_creation_input_tokens)) {
            rawCacheCreationTokens = u.cache_creation_input_tokens;
        }
        if (typeof u.output_tokens === 'number' && Number.isFinite(u.output_tokens)) {
            rawOutputTokens = u.output_tokens;
        }
    };

    const extract = ((payload: any): string => {
        if (!payload || typeof payload !== 'object') return '';
        if (payload.type === 'message_start') {
            mergeUsage(payload?.message?.usage);
            return '';
        }
        if (payload.type === 'message_delta') {
            mergeUsage(payload?.usage);
            return '';
        }
        if (payload.type === 'message_stop') {
            doneByEvent = true;
            return '';
        }
        if (payload.type === 'content_block_start') {
            const block = payload?.content_block;
            if (block?.type === 'thinking') {
                const thinking = typeof block.thinking === 'string' ? block.thinking : '';
                if (!thinking) return '';
                if (!includeReasoning) {
                    pendingActivity = true;
                    return '';
                }
                const prefix = inReasoningPhase ? '' : '<think>';
                inReasoningPhase = true;
                needsClosingTag = true;
                return `${prefix}${thinking}`;
            }
            if (block?.type === 'text' && typeof block.text === 'string' && block.text.length > 0) {
                if (inReasoningPhase) {
                    inReasoningPhase = false;
                    needsClosingTag = false;
                    return includeReasoning ? `</think>${block.text}` : block.text;
                }
                return block.text;
            }
            return '';
        }
        if (payload.type === 'content_block_delta') {
            const delta = payload?.delta;
            if (delta?.type === 'thinking_delta' && typeof delta.thinking === 'string' && delta.thinking.length > 0) {
                if (!includeReasoning) {
                    pendingActivity = true;
                    return '';
                }
                const prefix = inReasoningPhase ? '' : '<think>';
                inReasoningPhase = true;
                needsClosingTag = true;
                return `${prefix}${delta.thinking}`;
            }
            if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text.length > 0) {
                if (inReasoningPhase) {
                    inReasoningPhase = false;
                    needsClosingTag = false;
                    return includeReasoning ? `</think>${delta.text}` : delta.text;
                }
                return delta.text;
            }
        }
        return '';
    }) as 增量提取器;

    extract.drainActivity = () => {
        if (!pendingActivity) return false;
        pendingActivity = false;
        return true;
    };

    extract.finalize = () => {
        if (includeReasoning && needsClosingTag) {
            needsClosingTag = false;
            inReasoningPhase = false;
            return '</think>';
        }
        return '';
    };

    extract.getUsage = () => {
        if (!sawUsage) return undefined;
        return 规范化AnthropicToken用量({
            input_tokens: rawInputTokens,
            cache_read_input_tokens: rawCacheReadTokens,
            cache_creation_input_tokens: rawCacheCreationTokens,
            output_tokens: rawOutputTokens
        });
    };

    extract.isDone = () => doneByEvent;

    return extract;
};

export const 提取OpenAI完整文本 = (payload: any): string => {
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
        return content
            .map((item: any) => {
                if (typeof item === 'string') return item;
                if (typeof item?.text === 'string') return item.text;
                if (typeof item?.content === 'string') return item.content;
                return '';
            })
            .filter(Boolean)
            .join('\n');
    }
    return '';
};

export const 从Markdown图片中提取DataUrl = (text: string): string => {
    const source = (text || '').trim();
    if (!source) return '';
    const markdownMatch = source.match(/!\[[^\]]*\]\((data:image\/[^)]+)\)/i);
    if (markdownMatch?.[1]) return markdownMatch[1].trim();
    const directMatch = source.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[a-zA-Z0-9+/=\s]+/);
    if (directMatch?.[0]) {
        return directMatch[0].replace(/\s+/g, '');
    }
    return '';
};

export const 读取失败详情文本 = async (response: Response, maxLen = 600): Promise<string> => {
    try {
        const text = (await response.text()).trim();
        if (!text) return '';
        if (!Number.isFinite(maxLen) || maxLen < 0) return text;
        return text.length > maxLen ? `${text.slice(0, maxLen)}...` : text;
    } catch {
        return '';
    }
};

/**
 * 已知的正常停止原因：模型自然生成结束或按工具调用协议收尾，不代表异常。
 * 兼容 OpenAI 风格（stop/length/tool_calls）与 Gemini 原生风格（STOP/MAX_TOKENS/END_TURN）。
 */
const 已知正常结束原因正则 = /^(?:finish_reason_)?(stop|end_turn|eos|tool_calls|function_call|incomplete|complete)$/i;
/** 输出长度耗尽：正文为空时说明 max_tokens 太小，模型还没产出正文就到顶了。 */
const 已知长度类结束原因正则 = /^(?:finish_reason_)?(length|max_tokens)$/i;
/**
 * 安全策略类结束原因。Gemini 官方文档：命中内容过滤器时 Candidate.content 为空、
 * finishReason 为 SAFETY/RECITATION/PROHIBITED_CONTENT/BLOCKLIST/SPII 等；
 * OpenAI 兼容层与部分中转则映射为 content_filter。
 */
const 已知安全类结束原因正则 = /^(?:finish_reason_)?(safety|recitation|prohibited_content|blocklist|spii|image_prohibited_content|malformed_function_call|content_filter)$/i;

/**
 * 把「零正文增量」场景下的 finish_reason 翻译成可操作的错误。
 *
 * - 安全类 → 明确告知被上游审核拦截及应对办法（不可重试：重发同样内容照样被拦）
 * - 长度类 → 提示调大 max_tokens
 * - 其他未知名（含 Gemini 原生 OTHER、桥接瞬时异常）→ 保留「模型返回了空内容」措辞，
 *   维持既有可重试语义（见 错误可重试）
 * - 正常停止原因 → 返回 null，交给上层 校验非空结果 走通用空内容路径
 */
export const 构建空正文结束原因错误 = (finishReason: string): Error | null => {
    const reason = (finishReason || '').trim();
    if (!reason) return null;
    if (已知正常结束原因正则.test(reason)) return null;

    if (已知长度类结束原因正则.test(reason)) {
        const error = new 协议请求错误(
            `上游输出为空（finish_reason=${reason}）：模型在产出任何正文前就达到了输出上限。请在接口设置中调大「最大输出 Token」后重试。`,
            200
        );
        // 同样的 max_tokens 重发必然同样结果，标记不可重试（见 协议请求错误.不可重试）
        error.不可重试 = true;
        return error;
    }

    if (已知安全类结束原因正则.test(reason)) {
        const error = new 协议请求错误(
            `上游安全策略拦截了本次生成（finish_reason=${reason}），未产出任何正文。` +
            `常见于提示词、世界书或角色卡内容触发上游审核（酒馆预设的越狱/系统提示词更容易命中），重发同样内容通常无效。` +
            `建议：① 精简或改写预设中可能触发审核的提示词、世界书条目后重试；② 更换模型或渠道；③ 官方 Gemini 接口可在 Google AI Studio 调整安全设置。`,
            200
        );
        // 同样的内容重发必然同样被拦截，标记不可重试，阻止内层带重试执行与外层
        // 主剧情自动重试重复发送（Codex P2：外层 是否可自动重试错误 默认对所有
        // 非取消错误返回 true，不识别该标记会重复消耗输入 Token）
        error.不可重试 = true;
        return error;
    }

    const 空内容错误 = new Error(
        `模型返回了空内容（HTTP 200 但未收到任何正文增量，finish_reason=${reason}）。常见原因：上游安全策略拦截了本次生成、思考型模型未产出正文，或桥接服务瞬时异常。建议重试或更换渠道/模型。`
    );
    // 与 文本响应为空错误 同名，长耗时空内容不重试规则一并覆盖未知结束原因。
    空内容错误.name = 'EmptyModelTextError';
    return 空内容错误;
};

const 创建SSE文本处理器 = (
    extractDelta: 增量提取器,
    onDelta?: (delta: string, accumulated: string) => void,
    onStreamEnd?: (info: 通用流式结束信息) => void,
    onActivity?: (kind: 流活动种类) => void
) => {
    let rawBuffer = '';
    let accumulated = '';
    let sawSseFrame = false;
    let doneSignal = false;
    let pendingJsonPayload = '';
    let lastFinishReason = '';
    let lastUsage: 通用Token用量 | undefined;
    // 真实数据帧计数：终局宽限计时只被真实数据重置，心跳注释不算。
    let realDataFrameCount = 0;
    let terminalGraceSettled = false;
    let salvagedTail = false;

    const emitDelta = (delta: string) => {
        if (!delta) return;
        accumulated += delta;
        onActivity?.('text');
        onDelta?.(delta, accumulated);
    };

    /**
     * 把一次提取结果投递给上游。
     *
     * 产出为空不代表流卡住了：思考型模型在这一阶段推送的是思维链，
     * 被提取器有意过滤掉（不进正文）。此时必须仍然通知上游一次，
     * 否则依赖 onDelta 维持的活动计时器会误判为“等待首次响应超时”。
     * 心跳用空 delta 投递，accumulated 保持不变，不会污染已渲染的正文。
     */
    const 投递增量 = (delta: string) => {
        if (delta) {
            emitDelta(delta);
            return;
        }
        if (typeof extractDelta.drainActivity === 'function' && extractDelta.drainActivity()) {
            onActivity?.('thinking');
            onDelta?.('', accumulated);
        }
    };

    const 尝试解析JSON并提取 = (payloadText: string): boolean => {
        const payload = payloadText.trim();
        if (!payload) return true;

        // 先单独做 JSON 解析：下面的错误帧需要 throw，
        // 若留在原 try 里会被 catch 当成「解析失败」而静默吞掉。
        let json: any;
        try {
            json = JSON.parse(payload);
        } catch {
            if (!payload.startsWith('{') && !payload.startsWith('[')) {
                投递增量(payload);
                return true;
            }
            return false;
        }

        // 流内错误帧：上游（以及同域中转在「提前返回流式」之后）会把失败写成
        // `data: {"error":{"message":"..."}}`。旧实现直接忽略它，玩家只会看到
        // 「返回为空」，拿不到真正的失败原因。
        const 流内错误文本 = typeof json?.error === 'string'
            ? json.error
            : (json?.error?.message || '');
        if (typeof 流内错误文本 === 'string' && 流内错误文本.trim()) {
            const 状态码 = Number(json?.error?.code);
            const 流内错误 = new 协议请求错误(流内错误文本.trim(), Number.isFinite(状态码) && 状态码 > 0 ? 状态码 : undefined);
            // 保留此前已观察到的结束原因（如 content_filter）：异常路径没有
            // onStreamEnd 回调，调用方靠它判断是否禁止断点续写。
            if (lastFinishReason) (流内错误 as any).流式结束原因 = lastFinishReason;
            throw 流内错误;
        }

        const finishReason = json?.choices?.[0]?.finish_reason ?? json?.delta?.stop_reason;
        if (typeof finishReason === 'string' && finishReason.trim()) {
            lastFinishReason = finishReason.trim();
        }
        const deltaText = extractDelta(json);
        const frameUsage = typeof extractDelta.getUsage === 'function'
            ? (extractDelta.getUsage() ?? 提取响应Token用量(json))
            : 提取响应Token用量(json);
        if (frameUsage) {
            lastUsage = frameUsage;
        }
        if (typeof extractDelta.isDone === 'function' && extractDelta.isDone()) {
            doneSignal = true;
        }
        投递增量(deltaText);
        return true;
    };

    const 处理事件块 = (eventBlock: string) => {
        if (!eventBlock.trim()) return;
        const lines = eventBlock.split(/\r?\n/);
        const dataLines: string[] = [];

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            if (line.startsWith(':')) {
                onActivity?.('heartbeat');
                continue;
            }
            if (!line.startsWith('data:')) continue;
            sawSseFrame = true;
            realDataFrameCount++;
            onActivity?.('data');
            dataLines.push(line.slice(5).trim());
        }

        if (dataLines.length === 0) return;
        const payload = dataLines.join('\n').trim();
        if (!payload) return;
        if (payload === '[DONE]') {
            doneSignal = true;
            return;
        }

        const joinedPayload = pendingJsonPayload
            ? `${pendingJsonPayload}${payload}`
            : payload;
        if (尝试解析JSON并提取(joinedPayload)) {
            pendingJsonPayload = '';
            return;
        }
        pendingJsonPayload = joinedPayload;
    };

    const 刷新事件缓冲 = (flushAll: boolean) => {
        const normalized = rawBuffer.replace(/\r\n/g, '\n');
        const blocks = normalized.split('\n\n');
        let tail = '';
        if (!flushAll) {
            rawBuffer = blocks.pop() || '';
        } else {
            tail = blocks.pop() || '';
            rawBuffer = '';
        }
        for (const block of blocks) {
            处理事件块(block);
            if (doneSignal) break;
        }
        if (flushAll && tail.trim()) {
            处理事件块(tail);
        }
    };

    const 追加文本 = (chunkText: string) => {
        if (!chunkText || doneSignal) return;
        rawBuffer += chunkText;
        刷新事件缓冲(false);
    };

    const 完成 = () => {
        刷新事件缓冲(true);

        if (pendingJsonPayload) {
            const parsed = 尝试解析JSON并提取(pendingJsonPayload);
            if (!parsed) {
                // 最后一帧被截断：从残片里抢救已到达的正文增量，
                // 至少保留已生成部分，而不是整帧丢弃。
                const rescued = 从残片抢救文本(`data: ${pendingJsonPayload}`);
                // 残片帧此前未被解析投递过，抢救文本是独立增量；
                // 即使与已累积文本后缀相同也不能丢弃（可能是相同文本的下一帧）。
                if (rescued) {
                    salvagedTail = true;
                    emitDelta(rescued);
                }
            }
            pendingJsonPayload = '';
        }

        if (typeof extractDelta.finalize === 'function') {
            const tailDelta = extractDelta.finalize();
            emitDelta(tailDelta);
        }

        if (!sawSseFrame) {
            const 无帧错误 = new Error('Stream response did not contain text/event-stream data frames');
            if (lastFinishReason) (无帧错误 as any).流式结束原因 = lastFinishReason;
            throw 无帧错误;
        }

        // [修复] 上游返回 HTTP 200 但零正文增量时，finish_reason 是唯一能说明"为什么没有正文"的信号。
        // 典型场景：Gemini 系上游（官方/兼容层/中转）命中安全策略时返回 200 + 空 candidates +
        // finish_reason=SAFETY（官方文档明确 "Candidate.content is empty if content filters block
        // the output"）；酒馆预设携带的越狱提示词/世界书比项目原生提示词更容易触发该类拦截，
        // 玩家侧表现就是"只有用酒馆预设才出现、重试也无效"。
        // 旧实现把所有空响应一律报成笼统的「模型返回了空内容」，玩家拿不到真实原因。
        if (!accumulated.trim() && lastFinishReason) {
            const 结束原因错误 = 构建空正文结束原因错误(lastFinishReason);
            if (结束原因错误) throw 结束原因错误;
        }

        onStreamEnd?.({
            // 终局宽限收尾说明结束信号已确认收到，按完整结果处理。
            sawDone: doneSignal || terminalGraceSettled,
            finishReason: lastFinishReason || undefined,
            accumulatedLength: accumulated.length,
            ...(terminalGraceSettled ? { terminalGrace: true } : {}),
            ...(salvagedTail ? { salvaged: true } : {}),
            ...(lastUsage ? { usage: lastUsage } : {})
        });

        return accumulated.trim();
    };

    return {
        追加文本,
        完成,
        是否完成: () => doneSignal,
        /** 已见任一终局信号（[DONE] / message_stop / finish_reason）。 */
        是否已见终局信号: () => doneSignal || Boolean(lastFinishReason),
        真实数据帧数: () => realDataFrameCount,
        标记终局宽限收尾: () => { terminalGraceSettled = true; },
        /** 已观察到的结束原因（异常路径保留 content_filter 等信号用）。 */
        已观察结束原因: () => lastFinishReason || undefined
    };
};

const 解析SSE文本 = async (
    response: Response,
    extractDelta: 增量提取器,
    onDelta?: (delta: string, accumulated: string) => void,
    emptyBodyError = 'Stream body is empty',
    onStreamEnd?: (info: 通用流式结束信息) => void,
    onActivity?: (kind: 流活动种类) => void
): Promise<string> => {
    if (!response.body) throw new Error(emptyBodyError);

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    const processor = 创建SSE文本处理器(extractDelta, onDelta, onStreamEnd, onActivity);
    const fetchStats = {
        totalChunks: 0,
        totalBytes: 0,
        firstChunkAt: 0,
        lastChunkAt: 0,
        startAt: Date.now()
    };

    try {
        // 终局宽限：已见结束信号（finish_reason/[DONE]）后，上游若迟迟不关连接，
        // 只等宽限时长便主动收尾；宽限内只有真实数据帧能重置计时，心跳不算。
        let graceDeadline: number | null = null;
        let graceFrameBaseline = 0;
        while (!processor.是否完成()) {
            let readResult: { value?: Uint8Array; done: boolean };
            if (graceDeadline !== null) {
                const remaining = graceDeadline - Date.now();
                if (remaining <= 0) {
                    processor.标记终局宽限收尾();
                    try { await reader.cancel(); } catch { /* ignore */ }
                    break;
                }
                readResult = await Promise.race([
                    reader.read(),
                    new Promise<{ done: boolean }>((resolve) => setTimeout(() => resolve({ done: false }), remaining))
                ]) as { value?: Uint8Array; done: boolean };
                if (!readResult.value && !readResult.done) {
                    processor.标记终局宽限收尾();
                    try { await reader.cancel(); } catch { /* ignore */ }
                    break;
                }
            } else {
                readResult = await reader.read();
            }
            const { value, done } = readResult;
            if (done || !value) break;
            const chunkText = decoder.decode(value, { stream: true });
            const now = Date.now();
            if (fetchStats.totalChunks === 0) fetchStats.firstChunkAt = now;
            fetchStats.totalChunks++;
            fetchStats.totalBytes += value.byteLength;
            fetchStats.lastChunkAt = now;
            onActivity?.('byte');
            processor.追加文本(chunkText);
            if (processor.是否已见终局信号()) {
                if (graceDeadline === null || processor.真实数据帧数() > graceFrameBaseline) {
                    graceDeadline = Date.now() + 终局宽限毫秒;
                    graceFrameBaseline = processor.真实数据帧数();
                }
            }
        }

        const tail = decoder.decode();
        if (tail) {
            processor.追加文本(tail);
        }
    } catch (error: any) {
        // 异常路径保留已观察到的结束原因，供调用方排除审核拦截的续写。
        if (error && typeof error === 'object' && !error.流式结束原因 && processor.已观察结束原因()) {
            error.流式结束原因 = processor.已观察结束原因();
        }
        throw error;
    } finally {
        try {
            reader.releaseLock();
        } catch {
            // ignore release errors
        }
    }

    const fetchElapsedMs = Date.now() - fetchStats.startAt;
    写入流式诊断日志('fetch stream done', {
        totalChunks: fetchStats.totalChunks,
        totalBytes: fetchStats.totalBytes,
        firstChunkAt: fetchStats.firstChunkAt,
        lastChunkAt: fetchStats.lastChunkAt,
        elapsedMs: fetchElapsedMs,
        avgChunkIntervalMs: fetchStats.totalChunks > 1 && fetchStats.lastChunkAt > fetchStats.firstChunkAt
            ? Math.round((fetchStats.lastChunkAt - fetchStats.firstChunkAt) / (fetchStats.totalChunks - 1))
            : null
    });

    return processor.完成();
};

const 支持XHR流式请求 = (): boolean => {
    return typeof XMLHttpRequest !== 'undefined' && typeof window !== 'undefined';
};

// [修复] 旧包/异常包里原生插件未实现时，Capacitor 会抛 "plugin is not implemented"，
// 记录后本会话不再尝试原生流式，后续请求直接走 XHR/fetch 流式
let 原生流式插件判定不可用 = false;

/**
 * 原生桥载荷告警阈值（请求体字符数）。
 * Android WebView 的 JS→Java 桥对单次下发的大体积字符串会抛
 * "Java bridge method invocation error"，实际上限随 WebView 版本而变；
 * 规划分析的全量状态载荷（紧凑序列化后）实测可越过该量级。
 * 超过阈值只告警并记录诊断，不静默裁剪——裁剪会改变模型可见内容，需产品决策。
 */
const 原生桥载荷告警字符数 = 400_000;

const 支持原生流式请求 = (): boolean => {
    if (原生流式插件判定不可用) return false;
    if (!isNativeCapacitorEnvironment()) return false;
    const capacitor = typeof window !== 'undefined' ? (window as any)?.Capacitor : undefined;
    // [修复] registerPlugin 生成的 JS 代理自带方法桩，仅看方法是否存在会把
    // “原生侧未实现”的旧包/异常包误判为可用；isPluginAvailable 才能反映原生注册情况
    if (typeof capacitor?.isPluginAvailable === 'function' && !capacitor.isPluginAvailable('NativeChatStreamer')) {
        return false;
    }
    const runtimePlugin = capacitor?.Plugins?.NativeChatStreamer;
    return typeof runtimePlugin?.streamChat === 'function'
        && typeof runtimePlugin?.addListener === 'function'
        && typeof runtimePlugin?.cancelStream === 'function';
};

const 错误疑似原生插件未实现 = (error: unknown): boolean => {
    const message = 读取错误消息(error).toLowerCase();
    if (!message) return false;
    // 仅匹配 Capacitor 桥层报的“插件未实现”类错误（形如 `"NativeChatStreamer" plugin is not implemented on android`）。
    // 不能只看 "not implemented"：请求一旦已到达模型服务，误判会导致同一请求经 XHR/fetch 重发，产生重复调用与费用。
    return (message.includes('nativechatstreamer') || message.includes('plugin'))
        && (message.includes('not implemented') || message.includes('unavailable') || message.includes('missing') || message.includes('not found'));
};

const 生成原生流请求ID = (): string => {
    const randomPart = Math.random().toString(36).slice(2, 10);
    return `chat-${Date.now()}-${randomPart}`;
};

const 解析SSE文本原生 = async (
    endpoint: string,
    headers: Record<string, string>,
    body: string,
    signal: AbortSignal | undefined,
    extractDelta: 增量提取器,
    onDelta?: (delta: string, accumulated: string) => void,
    onStreamEnd?: (info: 通用流式结束信息) => void,
    onActivity?: (kind: 流活动种类) => void
): Promise<string> => {
    const requestId = 生成原生流请求ID();
    const processor = 创建SSE文本处理器(extractDelta, onDelta, onStreamEnd, onActivity);
    let listenerHandle: PluginListenerHandle | null = null;
    let settled = false;
    let graceTimer: ReturnType<typeof setInterval> | null = null;
    let graceDeadline: number | null = null;
    let graceFrameBaseline = 0;

    const cleanup = () => {
        if (graceTimer) { clearInterval(graceTimer); graceTimer = null; }
        signal?.removeEventListener('abort', abortHandler);
        if (listenerHandle) {
            void listenerHandle.remove();
            listenerHandle = null;
        }
    };

    const abortHandler = () => {
        if (settled) return;
        settled = true;
        void 原生聊天流.cancelStream({ requestId });
        cleanup();
    };

    if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
    }

    return new Promise<string>(async (resolve, reject) => {
        const settleResolve = (value: string) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(value);
        };

        const settleReject = (error: unknown) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (error && typeof error === 'object' && !(error as any).流式结束原因 && processor.已观察结束原因()) {
                (error as any).流式结束原因 = processor.已观察结束原因();
            }
            reject(error);
        };

        try {
            signal?.addEventListener('abort', () => {
                abortHandler();
                reject(new DOMException('Aborted', 'AbortError'));
            }, { once: true });

            listenerHandle = await 原生聊天流.addListener('chatStream', (event) => {
                if (event.requestId !== requestId) return;

                if (event.type === 'meta') {
                    写入流式诊断日志('native stream meta', {
                        status: event.status || 0,
                        contentType: event.contentType || ''
                    });
                    return;
                }

                if (event.type === 'chunk') {
                    const chunk = event.text || '';
                    写入流式诊断日志('native stream chunk', {
                        byteLength: event.byteLength || 0,
                        textLength: chunk.length
                    });
                    onActivity?.('byte');
                    processor.追加文本(chunk);
                    if (processor.是否已见终局信号()
                        && (graceDeadline === null || processor.真实数据帧数() > graceFrameBaseline)) {
                        graceDeadline = Date.now() + 终局宽限毫秒;
                        graceFrameBaseline = processor.真实数据帧数();
                        if (!graceTimer) {
                            graceTimer = setInterval(() => {
                                if (settled || graceDeadline === null || Date.now() < graceDeadline) return;
                                processor.标记终局宽限收尾();
                                void 原生聊天流.cancelStream({ requestId });
                                try {
                                    settleResolve(processor.完成());
                                } catch (error) {
                                    settleReject(error);
                                }
                            }, 500);
                        }
                    }
                    return;
                }

                if (event.type === 'done') {
                    // [修复] 完成() 会因「零正文 + 异常 finish_reason」抛出语义化错误
                    // （如上游安全策略拦截）。listener 回调里同步抛出的异常不会变成
                    // Promise reject，必须显式 try 后走 settleReject。
                    try {
                        settleResolve(processor.完成());
                    } catch (error) {
                        settleReject(error);
                    }
                    return;
                }

                if (event.type === 'error') {
                    const rawMessage = event.message || 'API Error: native stream failed';
                    const normalizedMessage = 规范化原生连接错误提示(规范化流式连接错误提示(rawMessage));
                    settleReject(new 协议请求错误(
                        normalizedMessage || rawMessage,
                        event.status || undefined
                    ));
                }
            });

            await 原生聊天流.streamChat({
                requestId,
                endpoint,
                headers,
                body
            });
        } catch (error) {
            const message = 读取错误消息(error);
            if (是否流式连接中断错误消息(message)) {
                settleReject(new 协议请求错误(规范化流式连接错误提示(message), undefined, message));
                return;
            }
            const 友好提示 = 规范化原生连接错误提示(message);
            if (友好提示 !== message) {
                settleReject(new 协议请求错误(友好提示, undefined, message));
                return;
            }
            settleReject(error);
        }
    });
};

const 解析SSE文本XHR = (
    endpoint: string,
    headers: Record<string, string>,
    body: string,
    signal: AbortSignal | undefined,
    extractDelta: 增量提取器,
    onDelta?: (delta: string, accumulated: string) => void,
    onStreamEnd?: (info: 通用流式结束信息) => void,
    acceptCompleteJson = false,
    onActivity?: (kind: 流活动种类) => void
): Promise<string> => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const processor = 创建SSE文本处理器(extractDelta, onDelta, onStreamEnd, onActivity);
    let graceTimer: ReturnType<typeof setInterval> | null = null;
    let graceDeadline: number | null = null;
    let graceFrameBaseline = 0;
    let graceSettling = false;
    let consumedLength = 0;
    let settled = false;
    const streamStats = {
        totalChunks: 0,
        totalBytes: 0,
        firstChunkAt: 0,
        lastChunkAt: 0,
        startAt: Date.now()
    };

    const settleReject = (error: unknown) => {
        if (settled) return;
        settled = true;
        if (graceTimer) { clearInterval(graceTimer); graceTimer = null; }
        if (error && typeof error === 'object' && !(error as any).流式结束原因 && processor.已观察结束原因()) {
            (error as any).流式结束原因 = processor.已观察结束原因();
        }
        reject(error);
    };

    const settleResolve = (value: string) => {
        if (settled) return;
        settled = true;
        if (graceTimer) { clearInterval(graceTimer); graceTimer = null; }
        resolve(value);
    };

    const consumeAvailableText = () => {
        const text = xhr.responseText || '';
        if (text.length <= consumedLength) return;
        const chunk = text.slice(consumedLength);
        consumedLength = text.length;
        const now = Date.now();
        if (streamStats.totalChunks === 0) streamStats.firstChunkAt = now;
        streamStats.totalChunks++;
        streamStats.totalBytes += new TextEncoder().encode(chunk).length;
        streamStats.lastChunkAt = now;
        onActivity?.('byte');
        processor.追加文本(chunk);
        // 非 2xx 响应不走宽限收尾：状态校验在 onload 中执行，
        // 宽限结算会把错误响应误当成功结果。
        const 状态正常 = xhr.status === 0 || (xhr.status >= 200 && xhr.status < 300);
        if (状态正常 && processor.是否已见终局信号()
            && (graceDeadline === null || processor.真实数据帧数() > graceFrameBaseline)) {
            graceDeadline = Date.now() + 终局宽限毫秒;
            graceFrameBaseline = processor.真实数据帧数();
            if (!graceTimer) {
                graceTimer = setInterval(() => {
                    if (settled || graceDeadline === null || Date.now() < graceDeadline) return;
                    if (xhr.status !== 0 && (xhr.status < 200 || xhr.status >= 300)) {
                        // 宽限期间才确认是非 2xx：按 onload 的状态错误处理，不成功结算。
                        const detail = (xhr.responseText || '').trim();
                        const 网关超时提示 = 翻译网关超时提示(xhr.status, detail);
                        const 鉴权地址提示 = 网关超时提示 ? '' : 翻译鉴权与地址错误提示(xhr.status, detail);
                        settleReject(new 协议请求错误(
                            网关超时提示 || 鉴权地址提示 || `API Error: ${xhr.status}${detail ? ` - ${detail}` : ''}`,
                            xhr.status,
                            detail
                        ));
                        try { xhr.abort(); } catch { /* ignore */ }
                        return;
                    }
                    graceSettling = true;
                    processor.标记终局宽限收尾();
                    try { xhr.abort(); } catch { /* ignore */ }
                    try {
                        settleResolve(processor.完成());
                    } catch (error) {
                        settleReject(error);
                    }
                }, 500);
            }
        }
    };

    const writeStreamSummary = (eventType: string, extra: Record<string, unknown> = {}) => {
        const elapsedMs = Date.now() - streamStats.startAt;
        写入流式诊断日志(eventType, {
            totalChunks: streamStats.totalChunks,
            totalBytes: streamStats.totalBytes,
            firstChunkAt: streamStats.firstChunkAt,
            lastChunkAt: streamStats.lastChunkAt,
            elapsedMs,
            avgChunkIntervalMs: streamStats.totalChunks > 1 && streamStats.lastChunkAt > streamStats.firstChunkAt
                ? Math.round((streamStats.lastChunkAt - streamStats.firstChunkAt) / (streamStats.totalChunks - 1))
                : null,
            responseTextLength: (xhr.responseText || '').length,
            readyState: xhr.readyState,
            status: xhr.status || 0,
            ...extra
        });
    };

    const abortHandler = () => {
        const responseTextLengthAtAbort = (xhr.responseText || '').length;
        try {
            xhr.abort();
        } catch {
            // ignore abort errors
        }
        writeStreamSummary('xhr stream abort', { responseTextLengthAtAbort });
        settleReject(new DOMException('Aborted', 'AbortError'));
    };

    if (signal?.aborted) {
        abortHandler();
        return;
    }
    signal?.addEventListener('abort', abortHandler, { once: true });

    xhr.open('POST', endpoint, true);
    xhr.responseType = 'text';
    Object.entries(headers).forEach(([key, value]) => {
        xhr.setRequestHeader(key, value);
    });

    xhr.onprogress = () => {
        try {
            consumeAvailableText();
        } catch (error) {
            settleReject(error);
        }
    };

    xhr.onerror = () => {
        if (graceSettling || settled) return;
        writeStreamSummary('xhr stream network error');
        console.warn('[xhr.stream.network.error]', {
            endpoint,
            method: 'POST',
            headersPresent: Object.keys(headers).length,
            bodyLength: body.length,
            readyState: xhr.readyState,
            status: xhr.status
        });
        settleReject((() => {
            const networkError = new 协议请求错误('API Error: network error during stream request');
            // 记录已收到的正文字节数：>0 说明上游已开始产出，不允许再改走中转重发（避免重复计费）。
            networkError.已接收字节 = (xhr.responseText || '').length;
            return networkError;
        })());
    };

    xhr.ontimeout = () => {
        writeStreamSummary('xhr stream timeout');
        settleReject(new 协议请求错误('API Error: stream request timeout'));
    };

    xhr.onload = () => {
        signal?.removeEventListener('abort', abortHandler);
        try {
            const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
            writeStreamSummary('xhr stream load');
            写入流式诊断日志('xhr stream load status', {
                status: xhr.status,
                contentType
            });
            if (xhr.status < 200 || xhr.status >= 300) {
                const detail = (xhr.responseText || '').trim();
                const 网关超时提示 = 翻译网关超时提示(xhr.status, detail);
                if (网关超时提示) {
                    settleReject(new 协议请求错误(网关超时提示, xhr.status, detail));
                    return;
                }
                const 鉴权地址提示 = 翻译鉴权与地址错误提示(xhr.status, detail);
                if (鉴权地址提示) {
                    settleReject(new 协议请求错误(鉴权地址提示, xhr.status, detail));
                    return;
                }
                settleReject(new 协议请求错误(`API Error: ${xhr.status}${detail ? ` - ${detail}` : ''}`, xhr.status, detail));
                return;
            }
            if (!contentType.includes('text/event-stream')) {
                if (acceptCompleteJson) {
                    const json = 解析可能是JSON字符串(xhr.responseText || '');
                    const content = json ? 提取OpenAI完整文本(json) : '';
                    if (typeof content === 'string' && content.trim()) {
                        const usage = 提取响应Token用量(json);
                        onDelta?.(content, content);
                        onStreamEnd?.({ sawDone: true, finishReason: 'stop', accumulatedLength: content.length, ...(usage ? { usage } : {}) });
                        settleResolve(content);
                        return;
                    }
                }

                settleReject(new 协议请求错误(`API Error: stream unsupported (content-type=${contentType || 'unknown'})`));
                return;
            }
            consumeAvailableText();
            settleResolve(processor.完成());
        } catch (error) {
            settleReject(error);
        }
    };

    xhr.send(body);
});

const 写入流式诊断日志 = (message: string, detail?: Record<string, unknown>) => {
    if (message.includes('stream chunk')) return;
    const payload = detail || {};
    try {
        if (typeof console !== 'undefined') {
            console.info('[MoRanJiangHu stream]', message, payload);
        }
    } catch {
        // ignore console failures
    }
};

const 读取真实非流式结束信息 = (payload: any, enabled?: boolean): Pick<通用流式结束信息, 'finishReason'> | undefined => {
    if (!enabled) return undefined;
    const reason = payload?.choices?.[0]?.finish_reason ?? payload?.choices?.[0]?.finishReason
        ?? payload?.stop_reason ?? payload?.candidates?.[0]?.finishReason ?? payload?.promptFeedback?.blockReason
        ?? payload?.finish_reason ?? payload?.finishReason;
    return { finishReason: typeof reason === 'string' ? reason.trim() || undefined : undefined };
};

/**
 * 非流式响应体无需等待 [DONE]。默认保留既有的 stop 回填；需要判断截断的调用可读取真实结束原因，
 * 即使上游没有附带原因或只返回结束信息而没有正文，也不伪造 stop。
 */
const 非流式回填流式回调 = (
    text: string,
    streamOptions?: 通用流式选项,
    usage?: 通用Token用量,
    actual?: Pick<通用流式结束信息, 'finishReason'>
) => {
    if (!text && !actual) return;
    if (text && streamOptions?.stream) {
        streamOptions.onDelta?.(text, text);
    }
    streamOptions?.onStreamEnd?.({ sawDone: true, finishReason: actual ? actual.finishReason : 'stop', accumulatedLength: text.length, ...(usage ? { usage } : {}) });
};

const 解析可能是JSON字符串 = (text: string): any | null => {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

const 构建GeminiInteractions输入 = (messages: 通用消息[]): string => {
    return 规范化文本补全消息链(messages, { 保留System: true, 合并同角色: true })
        .map((msg) => {
            const content = (msg.content || '').trim();
            if (!content) return '';
            if (msg.role === 'system') return `【系统规则】\n${content}`;
            if (msg.role === 'assistant') return `【既有回复】\n${content}`;
            return content;
        })
        .filter(Boolean)
        .join('\n\n')
        .trim();
};

const 提取GeminiInteractions文本 = (payload: any): string => {
    const direct = payload?.output_text ?? payload?.outputText ?? payload?.text;
    if (typeof direct === 'string' && direct.trim()) return direct.trim();

    const output = payload?.output ?? payload?.response ?? payload?.result;
    if (typeof output === 'string' && output.trim()) return output.trim();
    if (typeof output?.text === 'string' && output.text.trim()) return output.text.trim();
    if (typeof output?.output_text === 'string' && output.output_text.trim()) return output.output_text.trim();

    const candidates = payload?.candidates;
    if (Array.isArray(candidates)) {
        const text = candidates
            .map((candidate: any) => candidate?.content?.parts || candidate?.parts || [])
            .flat()
            .map((part: any) => typeof part?.text === 'string' ? part.text : '')
            .filter(Boolean)
            .join('\n')
            .trim();
        if (text) return text;
    }

    return '';
};

const 提取GeminiInteractionId = (payload: any): string => {
    const raw = payload?.id ?? payload?.name ?? payload?.interaction?.id ?? payload?.interaction?.name;
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    return trimmed.includes('/') ? (trimmed.split('/').pop() || trimmed) : trimmed;
};

const 读取GeminiInteraction状态 = (payload: any): string => {
    return String(payload?.status ?? payload?.state ?? payload?.interaction?.status ?? '').trim().toLowerCase();
};

const 请求GeminiInteractions文本 = async (
    apiConfig: 当前可用接口结构,
    messages: 通用消息[],
    signal?: AbortSignal,
    streamOptions?: 通用流式选项,
    errorDetailLimit?: number,
    reportActualFinishReason?: boolean
): Promise<string> => {
    if (!apiConfig.apiKey) throw new Error('Missing API Key');
    const endpoint = 构建GeminiInteractions端点(apiConfig.baseUrl);
    if (!endpoint) throw new Error('Missing API Base URL');

    const agent = 规范化请求模型名称(apiConfig.model).replace(/^models\//i, '');
    const input = 构建GeminiInteractions输入(messages);
    if (!agent) throw new Error('Missing Gemini Deep Research agent model');
    if (!input) throw new Error('Gemini Deep Research input is empty');

    const headers: Record<string, string> = 应用自定义请求头({
        'Content-Type': 'application/json',
        'x-goog-api-key': apiConfig.apiKey,
        'Api-Revision': '2026-05-20'
    }, apiConfig);
    const requestBody = JSON.stringify({
        agent,
        input,
        agent_config: {
            type: 'deep-research',
            thinking_summaries: 'auto'
        },
        background: true,
        store: true
    });

    const { response: createResponse } = await fetchWithCorsRelay(endpoint, {
        method: 'POST',
        headers,
        body: requestBody,
        signal
    });
    if (!createResponse.ok) {
        const detail = await 读取失败详情文本(createResponse, errorDetailLimit);
        // 与 OpenAI 家族保持一致：401/403/404 与网关超时先翻译成可执行的排查建议。
        const 创建鉴权地址提示 = 翻译鉴权与地址错误提示(createResponse.status, detail);
        if (创建鉴权地址提示) throw new 协议请求错误(创建鉴权地址提示, createResponse.status, detail);
        const 创建网关超时提示 = 翻译网关超时提示(createResponse.status, detail);
        if (创建网关超时提示) throw new 协议请求错误(创建网关超时提示, createResponse.status, detail);
        throw new 协议请求错误(`Gemini Interactions API Error: ${createResponse.status}${detail ? ` - ${detail}` : ''}`, createResponse.status, detail);
    }

    const created = 解析可能是JSON字符串(await createResponse.text()) || {};
    const createdText = 提取GeminiInteractions文本(created);
    const createdStatus = 读取GeminiInteraction状态(created);
    if (createdText && (createdStatus === 'completed' || createdStatus === 'succeeded' || createdStatus === 'done' || !createdStatus)) {
        非流式回填流式回调(createdText, streamOptions,
            reportActualFinishReason ? 提取响应Token用量(created) : undefined,
            读取真实非流式结束信息(created, reportActualFinishReason));
        return createdText;
    }

    const interactionId = 提取GeminiInteractionId(created);
    if (!interactionId) {
        throw new 协议请求错误('Gemini Interactions API did not return an interaction id');
    }

    const pollEndpoint = `${endpoint.replace(/\/+$/u, '')}/${encodeURIComponent(interactionId)}`;
    for (let attempt = 0; attempt < 240; attempt += 1) {
        await 等待可中断(attempt === 0 ? 1500 : 5000, signal);
        const pollResponse = await fetch(pollEndpoint, {
            method: 'GET',
            headers: 应用自定义请求头({
                'x-goog-api-key': apiConfig.apiKey,
                'Api-Revision': '2026-05-20'
            }, apiConfig),
            signal
        });
        if (!pollResponse.ok) {
            const detail = await 读取失败详情文本(pollResponse, errorDetailLimit);
            const 轮询鉴权地址提示 = 翻译鉴权与地址错误提示(pollResponse.status, detail);
            if (轮询鉴权地址提示) throw new 协议请求错误(轮询鉴权地址提示, pollResponse.status, detail);
            const 轮询网关超时提示 = 翻译网关超时提示(pollResponse.status, detail);
            if (轮询网关超时提示) throw new 协议请求错误(轮询网关超时提示, pollResponse.status, detail);
            throw new 协议请求错误(`Gemini Interactions API Error: ${pollResponse.status}${detail ? ` - ${detail}` : ''}`, pollResponse.status, detail);
        }

        const payload = 解析可能是JSON字符串(await pollResponse.text()) || {};
        const status = 读取GeminiInteraction状态(payload);
        if (status === 'failed' || status === 'error' || status === 'cancelled' || status === 'canceled') {
            const errorText = typeof payload?.error === 'string'
                ? payload.error
                : (payload?.error?.message || payload?.message || 'unknown error');
            throw new 协议请求错误(`Gemini Deep Research failed: ${errorText}`);
        }

        const text = 提取GeminiInteractions文本(payload);
        if (text && (status === 'completed' || status === 'succeeded' || status === 'done' || status === 'complete')) {
            非流式回填流式回调(text, streamOptions,
                reportActualFinishReason ? 提取响应Token用量(payload) : undefined,
                读取真实非流式结束信息(payload, reportActualFinishReason));
            return text;
        }
    }

    throw new 协议请求错误(`Gemini Deep Research timed out while waiting for interaction ${interactionId}`);
};

const 构建OpenAI端点 = (
    baseUrlRaw: string,
    supplier: 当前可用接口结构['供应商'],
    modelRaw?: string,
    options?: { prefixMode?: boolean; protocol?: 请求协议类型 }
): string => {
    const base = 清理末尾斜杠(baseUrlRaw || '');
    if (!base) return '';

    const lowerBase = base.toLowerCase();
    const looksLikeQianfan = lowerBase.includes('qianfan.baidubce.com')
        && /\/v2(?:\/coding)?(?:\/chat\/completions)?$/i.test(base);
    if (looksLikeQianfan) {
        return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
    }

    // 火山引擎 Ark 接口：/api/coding/v3 已包含版本路径，只需追加 /chat/completions
    const looksLikeVolcArkCoding = (lowerBase.includes('volces.com') || lowerBase.includes('ark.cn'))
        && /\/api\/coding\/v\d+(?:\/chat\/completions)?$/i.test(base);
    if (looksLikeVolcArkCoding) {
        return /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
    }

    if (options?.prefixMode === true && options.protocol === 'deepseek') {
        if (/\/beta\/chat\/completions$/i.test(base) || /\/chat\/completions$/i.test(base)) return base;
        if (/\/v1$/i.test(base)) return `${base.replace(/\/v1$/i, '')}/beta/chat/completions`;
        if (/\/beta$/i.test(base)) return `${base}/chat/completions`;
        return `${base}/beta/chat/completions`;
    }

    const lowerModel = (modelRaw || '').toLowerCase();
    const isZhipuSupplier = supplier === 'zhipu';
    // [修复] 仅当 base 的 hostname 本身为 bigmodel.cn 或其子域时才视为智谱官方域名。
    // 旧实现用 includes('bigmodel.cn') 会误命中路径里出现 bigmodel.cn 的中转站地址
    //（如 https://relay.example.com/v1/bigmodel.cn/glm-4），把这类中转站错当成智谱官方并重写成 /api/paas/v4。
    let isZhipuHost = false;
    try {
        const host = new URL(base).hostname.toLowerCase();
        isZhipuHost = host === 'bigmodel.cn' || host.endsWith('.bigmodel.cn');
    } catch {
        isZhipuHost = lowerBase.includes('bigmodel.cn');
    }
    // [修复] 模型名里带 glm 只是弱信号：第三方 OpenAI 兼容中转站（类脑、one-api 等）同样提供 glm-* 模型，
    // 但它们的正确端点是 /v1/chat/completions。旧实现只要模型名含 glm 就把用户填写的 /v1 抹掉、
    // 改写成智谱私有的 /api/paas/v4/chat/completions，导致这类中转站直接 404（模型列表能拉到、发消息就失败）。
    // 因此只有在地址完全没有给出版本路径线索时，才允许按智谱网关补 /api/paas/v4；
    // 用户已显式写出 /v1、/v4 或完整聊天端点时一律尊重原地址。
    const 地址已给出版本线索 = /\/chat\/completions$/i.test(base)
        || /\/v\d+$/i.test(base)
        || OpenAI兼容地址已包含版本路径(去除OpenAI兼容聊天端点(base));
    const looksLikeZhipu = isZhipuSupplier
        || isZhipuHost
        || (lowerModel.includes('glm') && !地址已给出版本线索);

    if (looksLikeZhipu) {
        if (/\/api\/paas\/v4\/chat\/completions$/i.test(base) || /\/chat\/completions$/i.test(base)) return base;
        const withoutV1 = base.replace(/\/v1$/i, '');
        if (/\/api\/paas\/v4$/i.test(withoutV1)) return `${withoutV1}/chat/completions`;
        if (isZhipuSupplier) return withoutV1;
        return `${withoutV1}/api/paas/v4/chat/completions`;
    }

    if (/\/v1\/chat\/completions$/i.test(base) || /\/chat\/completions$/i.test(base)) return base;
    const versionedEndpointBase = 去除OpenAI兼容聊天端点(base);
    if (OpenAI兼容地址已包含版本路径(versionedEndpointBase)) {
        return `${versionedEndpointBase}/chat/completions`;
    }
    if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
    return `${base}/v1/chat/completions`;
};

const 请求OpenAI家族文本 = async (
    apiConfig: 当前可用接口结构,
    protocol: 请求协议类型,
    messages: 通用消息[],
    temperature: number,
    signal?: AbortSignal,
    streamOptions?: 通用流式选项,
    responseFormat?: 响应格式类型,
    errorDetailLimit?: number,
    requestOptions?: 文本请求附加选项
): Promise<文本请求结果> => {
    if (!apiConfig.apiKey) throw new Error('Missing API Key');
    const enableStream = !!streamOptions?.stream;
    const continuation = requestOptions?.continuation;
    const 读取诊断错误 = (error: unknown) => requestOptions?.omitProviderErrorFromLogs ? undefined : 读取错误消息(error);
    // onStreamEnd 推迟到"逻辑请求成功收尾"时才触发：空结果重试期间只记录结束信息，
    // 避免调用方先收到 accumulatedLength:0 的结束事件而提前收尾。
    const callerOnStreamEnd = streamOptions?.onStreamEnd;
    let deferredStreamEnd: 通用流式结束信息 | null = null;
    const effectiveStreamOptions: 通用流式选项 = callerOnStreamEnd
        ? { ...streamOptions, onStreamEnd: (info: 通用流式结束信息) => { deferredStreamEnd = info; } }
        : streamOptions;
    const 校验非空结果 = (text: string): string => {
        if (!text.trim()) {
            throw new 文本响应为空错误();
        }
        return text;
    };
    const 收尾流式结果 = (text: string): string => {
        校验非空结果(text);
        callerOnStreamEnd?.(deferredStreamEnd ?? { sawDone: false, accumulatedLength: text.length });
        return text;
    };
    let useStream = enableStream;
    let includeStreamUsage = true;
    let downgradedFromStream = false;
    let usePrefixMode = requestOptions?.prefixMode === true && (protocol === 'deepseek' || protocol === 'glm');
    let requestMessages = messages;
    if (!continuation && 是否小米MiMo接口配置(apiConfig)) {
        const firstSystemIndex = requestMessages.findIndex(message => message.role === 'system' && message.content.trim().length > 0);
        if (firstSystemIndex >= 0) {
            requestMessages = requestMessages.map((message, index) => index === firstSystemIndex
                ? { ...message, content: `${小米MiMo稳定输出预设}\n\n${message.content}`.trim() }
                : message
            );
        } else {
            requestMessages = [
                { role: 'system', content: 小米MiMo稳定输出预设 },
                ...requestMessages
            ];
        }
    }
    if (!continuation && 是否GLM接口配置(apiConfig)) {
        const firstSystemIndex = requestMessages.findIndex(message => message.role === 'system' && message.content.trim().length > 0);
        if (firstSystemIndex >= 0) {
            requestMessages = requestMessages.map((message, index) => index === firstSystemIndex
                ? { ...message, content: `${GLM稳定输出预设}\n\n${message.content}`.trim() }
                : message
            );
        } else {
            requestMessages = [
                { role: 'system', content: GLM稳定输出预设 },
                ...requestMessages
            ];
        }
    }

    let 已尝试Model回合结尾兜底 = false;
    const 尝试Model回合结尾兜底 = (error: unknown): boolean => {
        // continuation 有固定序列化载荷，不改写；变量审查允许修正确定性的结构错误。
        if (continuation || 已尝试Model回合结尾兜底) return false;
        const text = 读取Model回合结尾错误文本(error);
        if (!是否Model回合结尾错误文本(text)) return false;
        const normalized = 强制尾部Assistant转续写基准(requestMessages);
        if (!normalized) return false;
        // 该 400 是确定性的请求结构错误；先改写再 continue，避免落入外层不可重试逻辑。
        已尝试Model回合结尾兜底 = true;
        requestMessages = normalized;
        写入流式诊断日志('retry after converting trailing model turn to continuation user turn', {
            message: 读取诊断错误(error)
        });
        return true;
    };

    // 最多需要依次消化流式降级、stream_options 剥离、prefix 剥离和 Model 回合结尾兜底四次重试，
    // 因此需要五次 pass，才能覆盖上述合法链路。
    for (let pass = 0; pass < 5; pass++) {
        const requestModel = 规范化请求模型名称(apiConfig.model);
        const endpoint = 构建OpenAI端点(apiConfig.baseUrl, apiConfig.供应商, requestModel, {
            protocol,
            prefixMode: usePrefixMode
        });
        if (!endpoint) throw new Error('Missing API Base URL');
        const maxOutputTokens = continuation?.maxTokens ?? 计算最大输出Token(apiConfig);
        const useOpenRouterCache = !continuation && 是否支持OpenRouterCacheControl(apiConfig);
        const openRouterPlan = useOpenRouterCache
            ? 注入OpenRouter缓存断点(
                requestMessages,
                `openrouter:${apiConfig.baseUrl || ''}:${requestModel || apiConfig.model}`
            )
            : null;
        const serialized = continuation?.serialized ?? { messages: openRouterPlan?.messages ?? requestMessages };
        const 完成请求 = (text: string): 文本请求结果 => ({ text, messages: requestMessages, serialized, prefixMode: usePrefixMode });
        const body: Record<string, unknown> = {
            model: requestModel || apiConfig.model,
            messages: serialized.messages,
            temperature,
            stream: useStream,
            ...(useStream && includeStreamUsage ? { stream_options: { include_usage: true } } : {})
        };
        if (是否小米MiMo接口配置(apiConfig)) {
            if (!requestOptions?.variableReviewSampling) body.top_p = 计算小米MiMoTopP(apiConfig, String(requestModel || apiConfig.model));
            if (!requestOptions?.upstreamOutput) body.max_completion_tokens = maxOutputTokens;
            body.thinking = { type: 'disabled' };
        } else if (!requestOptions?.upstreamOutput) {
            body.max_tokens = maxOutputTokens;
        }
        const configuredTopP = 读取自定义TopP(apiConfig);
        if (requestOptions?.variableReviewSampling && supportsVariableReviewTopP(apiConfig) && configuredTopP !== undefined) {
            body.top_p = 是否小米MiMo接口配置(apiConfig) ? 计算小米MiMoTopP(apiConfig, String(requestModel || apiConfig.model)) : configuredTopP;
        }
        if (responseFormat === 'json_object') {
            body.response_format = { type: 'json_object' };
        }
        if (requestOptions?.disableThinking === true && 支持禁用思考参数(apiConfig)) {
            body.disable_thinking = true;
        }
        const requestHeaders = 构建OpenAI家族请求头(apiConfig);
        const requestBody = JSON.stringify(body);

        if (useStream && 支持原生流式请求()) {
            写入流式诊断日志('use native stream transport', {
                endpoint,
                model: requestModel || apiConfig.model,
                supplier: apiConfig.供应商,
                bodyLength: requestBody.length
            });
            if (requestBody.length > 原生桥载荷告警字符数) {
                console.warn('[native.stream.largePayload] 请求体超过原生桥告警阈值', {
                    bodyLength: requestBody.length,
                    threshold: 原生桥载荷告警字符数,
                    model: requestModel || apiConfig.model,
                    supplier: apiConfig.供应商
                });
                写入流式诊断日志('native stream large payload', {
                    bodyLength: requestBody.length,
                    threshold: 原生桥载荷告警字符数
                });
            }
            try {
                const nativeText = await 解析SSE文本原生(
                    endpoint,
                    requestHeaders,
                    requestBody,
                    signal,
                    创建OpenAI流增量提取器({ includeReasoning: requestOptions?.includeReasoning }),
                    streamOptions?.onDelta,
                    effectiveStreamOptions?.onStreamEnd,
                    streamOptions?.onStreamActivity
                );
                提交滚动缓存锚点(openRouterPlan?.commitPlan);
                return 完成请求(收尾流式结果(nativeText));
            } catch (error) {
                console.warn('[native.stream.failed]', {
                    endpoint,
                    model: requestModel || apiConfig.model,
                    supplier: apiConfig.供应商,
                    message: 读取诊断错误(error)
                });
                写入流式诊断日志('native stream failed', {
                    message: 读取诊断错误(error)
                });
                if (尝试Model回合结尾兜底(error)) continue;
                if (错误疑似原生插件未实现(error)) {
                    // [修复] 原生插件未实现（旧包/异常包）：本会话停用原生流式，
                    // 不中断当前请求，直接落到下面的 XHR/fetch 流式传输
                    原生流式插件判定不可用 = true;
                    写入流式诊断日志('native stream plugin unavailable, fallback to xhr/fetch stream', {
                        message: 读取诊断错误(error)
                    });
                } else {
                    if (!requestOptions?.variableReviewSampling && !downgradedFromStream
                        && (错误疑似不支持流式(error) || 是否原生桥载荷错误(error))) {
                        // 桥接层拒绝大体积请求：请求零字节发出（无重复计费风险），
                        // 且非流式走请求拦截而非桥，可安全降级重试一次。
                        useStream = false;
                        downgradedFromStream = true;
                        写入流式诊断日志('native bridge payload rejected, downgrade to non-stream (bypasses bridge)', {
                            message: 读取诊断错误(error),
                            bodyLength: requestBody.length
                        });
                        continue;
                    }
                    if (usePrefixMode && 错误疑似不支持Prefix(error)) {
                        usePrefixMode = false;
                        requestMessages = requestMessages.map(msg => msg.prefix ? { role: msg.role, content: msg.content } : msg);
                        continue;
                    }
                    throw error;
                }
            }
        }

        if (useStream && 支持XHR流式请求()) {
            写入流式诊断日志('use xhr stream transport', {
                endpoint,
                model: requestModel || apiConfig.model,
                supplier: apiConfig.供应商
            });
            const 执行XHR流式 = (请求地址: string) => 解析SSE文本XHR(
                请求地址,
                requestHeaders,
                requestBody,
                signal,
                创建OpenAI流增量提取器({ includeReasoning: requestOptions?.includeReasoning }),
                streamOptions?.onDelta,
                effectiveStreamOptions?.onStreamEnd,
                requestOptions?.variableReviewSampling === true,
                streamOptions?.onStreamActivity
            );
            try {
                const xhrText = await 执行XHR流式(endpoint);
                提交滚动缓存锚点(openRouterPlan?.commitPlan);
                return 完成请求(收尾流式结果(xhrText));
            } catch (error) {
                写入流式诊断日志('xhr stream failed', {
                    message: 读取诊断错误(error)
                });
                if (尝试Model回合结尾兜底(error)) continue;
                // [修复] 浏览器直连被网络层拦截（CORS/混合内容/私有网络预检）时，
                // 改走同域中转 /api/ai-relay 再试一次——此前流式路径完全没有中转兜底，
                // 导致"测试连接（非流式，有兜底）正常、进游戏生成（流式）报无法连接"。
                //
                // 已知取舍（审查意见 P1）：浏览器因"响应缺少 CORS 响应头"而拦截时，
                // responseText 为空并不能证明上游没处理过该请求，理论上可能重复生成一次。
                // 这里保留重试，原因有三：
                //   ① 该场景要求服务端预检通过、POST 响应却缺 CORS 头（自身不一致的配置），
                //      而绝大多数失败是预检/混合内容拦截，POST 根本没发出；
                //   ② 一旦中转成功即返回，最多重复一次，不会随重试次数放大；
                //   ③ 非流式路径（fetchWithCorsRelay）早已是同样的取舍，此处至少多了
                //      "零输出才重发"这一层额外保护。
                // 不重试则网页版对无 CORS 的接口彻底不可用，代价更大。
                if (!requestOptions?.variableReviewSampling && 可以安全改走中转(error) && 中转可用()) {
                    const 中转地址 = 构建AI中转地址(endpoint);
                    写入流式诊断日志('direct xhr stream blocked (suspected CORS), retrying via same-origin relay', { endpoint });
                    try {
                        const relayedXhrText = await 执行XHR流式(中转地址);
                        提交滚动缓存锚点(openRouterPlan?.commitPlan);
                        return 完成请求(收尾流式结果(relayedXhrText));
                    } catch (relayError) {
                        写入流式诊断日志('xhr stream via relay failed', {
                            message: 读取诊断错误(relayError)
                        });
                        if (尝试Model回合结尾兜底(relayError)) continue;
                        const 友好提示 = relayError instanceof 协议请求错误
                            ? 翻译跨域中转拒绝(relayError.status, relayError.detail || 读取错误消息(relayError))
                            : null;
                        if (友好提示) throw new Error(友好提示);
                        throw relayError;
                    }
                }
                if (!requestOptions?.variableReviewSampling && !downgradedFromStream
                    && (错误疑似不支持流式(error) || 是否原生桥载荷错误(error))) {
                    // 与原生流式路径同理：桥接层拒绝大体积请求时请求并未发出，
                    // 降级非流式（走请求拦截，不经桥）重试一次。
                    if (是否原生桥载荷错误(error)) {
                        写入流式诊断日志('xhr bridge payload rejected, downgrade to non-stream (bypasses bridge)', {
                            message: 读取诊断错误(error),
                            bodyLength: body.length
                        });
                    }
                    useStream = false;
                    downgradedFromStream = true;
                    continue;
                }
                if (usePrefixMode && 错误疑似不支持Prefix(error)) {
                    usePrefixMode = false;
                    requestMessages = requestMessages.map(msg => msg.prefix ? { role: msg.role, content: msg.content } : msg);
                    continue;
                }
                throw error;
            }
        }

        const fetchOptions = {
            method: 'POST',
            headers: requestHeaders,
            body: requestBody,
            signal
        };
        const { response, viaRelay } = requestOptions?.variableReviewSampling
            ? { response: await fetch(endpoint, fetchOptions), viaRelay: false }
            : await fetchWithCorsRelay(endpoint, fetchOptions, () => {
                写入流式诊断日志('direct fetch blocked (suspected CORS), retrying via same-origin relay',
                    requestOptions?.omitProviderErrorFromLogs ? undefined : { endpoint });
            });

        if (!response.ok) {
            const detail = await 读取失败详情文本(response, errorDetailLimit);
            if (尝试Model回合结尾兜底(detail)) continue;
            // 中转端点自身的拒绝（内网地址/非标准端口/体积超限）要翻译成处置建议，
            // 不能让玩家看到 `API Error: 400 - {"error":...}`。
            const 中转拒绝提示 = viaRelay ? 翻译跨域中转拒绝(response.status, detail) : null;
            if (中转拒绝提示) throw new Error(中转拒绝提示);
            // 网关超时（524/504）同样要给出可执行说明，而不是一串 `error code: 524`。
            const 网关超时提示 = 翻译网关超时提示(response.status, detail);
            if (网关超时提示) throw new 协议请求错误(网关超时提示, response.status, detail);
            // 401/403/404 是配置问题的概率远大于游戏故障，同样翻译成排查建议。
            const 鉴权地址提示 = 翻译鉴权与地址错误提示(response.status, detail);
            if (鉴权地址提示) throw new 协议请求错误(鉴权地址提示, response.status, detail);
            if (useStream && includeStreamUsage && /stream_options|include_usage/i.test(detail)) {
                includeStreamUsage = false;
                continue;
            }
            if (useStream && 响应详情疑似不支持流式(detail) && !downgradedFromStream) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            if (!continuation && usePrefixMode && 响应详情疑似不支持Prefix(detail)) {
                usePrefixMode = false;
                requestMessages = requestMessages.map(msg => msg.prefix ? { role: msg.role, content: msg.content } : msg);
                continue;
            }
            throw new 协议请求错误(`API Error: ${response.status}${detail ? ` - ${detail}` : ''}`, response.status, detail);
        }

        if (!useStream) {
            const rawText = await response.text();
            const json = 解析可能是JSON字符串(rawText);
            const content = json ? 提取OpenAI完整文本(json) : rawText;
            const finalText = (typeof content === 'string' ? content : '').trim();
            提交滚动缓存锚点(openRouterPlan?.commitPlan);
            非流式回填流式回调(finalText, streamOptions, 提取响应Token用量(json),
                读取真实非流式结束信息(json, requestOptions?.reportActualFinishReason));
            return 完成请求(校验非空结果(finalText));
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('text/event-stream')) {
            if (requestOptions?.variableReviewSampling) {
                // 兼容忽略stream参数直接返回完整JSON的接口，复用同一响应而非重新付费请求。
                const raw = await response.text();
                const json = 解析可能是JSON字符串(raw);
                const content = json ? 提取OpenAI完整文本(json) : '';
                if (typeof content !== 'string' || !content.trim()) throw new 协议请求错误('变量审查接口未返回有效流或完整JSON；未自动重发。');
                非流式回填流式回调(content, streamOptions, 提取响应Token用量(json),
                    读取真实非流式结束信息(json, requestOptions.reportActualFinishReason));
                return 完成请求(校验非空结果(content));
            }

            if (!downgradedFromStream) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            throw new 协议请求错误(`API Error: stream unsupported (content-type=${contentType || 'unknown'})`);
        }

        try {
            写入流式诊断日志('use fetch stream transport', {
                endpoint,
                model: requestModel || apiConfig.model,
                supplier: apiConfig.供应商,
                contentType
            });
            const fetchStreamText = await 解析SSE文本(response, 创建OpenAI流增量提取器({ includeReasoning: requestOptions?.includeReasoning }), streamOptions?.onDelta, 'Stream body is empty', effectiveStreamOptions?.onStreamEnd, streamOptions?.onStreamActivity);
            提交滚动缓存锚点(openRouterPlan?.commitPlan);
            return 完成请求(收尾流式结果(fetchStreamText));
        } catch (error) {
            if (尝试Model回合结尾兜底(error)) continue;
            if (!requestOptions?.variableReviewSampling && !downgradedFromStream && 错误疑似不支持流式(error)) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            if (usePrefixMode && 错误疑似不支持Prefix(error)) {
                usePrefixMode = false;
                requestMessages = requestMessages.map(msg => msg.prefix ? { role: msg.role, content: msg.content } : msg);
                continue;
            }
            throw error;
        }
    }

    throw new Error('OpenAI-compatible API call failed after stream downgrade');
};

export const 构建Anthropic请求头 = (apiConfig: 当前可用接口结构): Record<string, string> => {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-api-key': apiConfig.apiKey,
        'anthropic-version': '2023-06-01'
    };
    if (!isNativeCapacitorEnvironment()) {
        headers['anthropic-dangerous-direct-browser-access'] = 'true';
    }
    return 应用自定义请求头(headers, apiConfig);
};

const 请求Anthropic原生文本 = async (
    apiConfig: 当前可用接口结构,
    messages: 通用消息[],
    temperature: number,
    signal?: AbortSignal,
    streamOptions?: 通用流式选项,
    errorDetailLimit?: number,
    requestOptions?: 文本请求附加选项
): Promise<文本请求结果> => {
    if (!apiConfig.apiKey) throw new Error('Missing API Key');
    const endpoint = 构建Anthropic端点(apiConfig.baseUrl);
    if (!endpoint) throw new Error('Missing API Base URL');

    const enableStream = !!streamOptions?.stream;
    const continuation = requestOptions?.continuation;
    let requestMessages = messages;
    let 已尝试Model回合结尾兜底 = false;
    const 尝试Model回合结尾兜底 = (error: unknown): boolean => {
        if (continuation || 已尝试Model回合结尾兜底) return false;
        const text = typeof error === 'string' ? error : 读取Model回合结尾错误文本(error);
        if (!是否Model回合结尾错误文本(text)) return false;
        已尝试Model回合结尾兜底 = true;
        const correctedMessages = 强制尾部Assistant转续写基准(requestMessages);
        if (!correctedMessages) return false;
        requestMessages = correctedMessages;
        return true;
    };
    const callerOnStreamEnd = streamOptions?.onStreamEnd;
    let deferredStreamEnd: 通用流式结束信息 | null = null;
    const effectiveStreamOptions: 通用流式选项 = callerOnStreamEnd
        ? { ...streamOptions, onStreamEnd: (info: 通用流式结束信息) => { deferredStreamEnd = info; } }
        : streamOptions;

    const 校验非空结果 = (text: string): string => {
        if (!text.trim()) {
            throw new 文本响应为空错误();
        }
        return text;
    };
    const 收尾流式结果 = (text: string): string => {
        校验非空结果(text);
        callerOnStreamEnd?.(deferredStreamEnd ?? { sawDone: false, accumulatedLength: text.length });
        return text;
    };

    const requestModel = 规范化请求模型名称(apiConfig.model) || apiConfig.model;
    const maxOutputTokens = requestOptions?.upstreamOutput ? 计算最大输出Token(apiConfig) : continuation?.maxTokens ?? 计算最大输出Token(apiConfig);
    const safeTemperature = 约束数值范围(temperature, 0, 1);
    const requestHeaders = 构建Anthropic请求头(apiConfig);

    let useStream = enableStream;
    let downgradedFromStream = false;

    for (let pass = 0; pass < 3; pass++) {
        const built = continuation ? {
            body: {
                model: requestModel,
                max_tokens: maxOutputTokens,
                ...continuation.serialized,
                temperature: safeTemperature,
                stream: useStream
            },
            commitPlan: null,
            breakpointCount: 0
        } : 构建Anthropic请求体(requestMessages, {
            model: requestModel,
            maxTokens: maxOutputTokens,
            temperature: safeTemperature,
            stream: useStream,
            enableCacheBreakpoints: true,
            cacheScopeKey: `anthropic:${apiConfig.baseUrl || ''}:${requestModel}`
        });
        const serialized = { messages: built.body.messages as readonly unknown[], system: built.body.system };
        const 完成请求 = (text: string): 文本请求结果 => ({ text, messages: requestMessages, serialized });
        const requestBody = JSON.stringify(built.body);

        if (useStream && 支持原生流式请求()) {
            写入流式诊断日志('use native anthropic stream transport', {
                endpoint,
                model: requestModel,
                supplier: apiConfig.供应商,
                bodyLength: requestBody.length,
                breakpoints: built.breakpointCount
            });
            try {
                const nativeText = await 解析SSE文本原生(
                    endpoint,
                    requestHeaders,
                    requestBody,
                    signal,
                    创建Anthropic流增量提取器({ includeReasoning: requestOptions?.includeReasoning }),
                    streamOptions?.onDelta,
                    effectiveStreamOptions?.onStreamEnd,
                    streamOptions?.onStreamActivity
                );
                提交滚动缓存锚点(built.commitPlan);
                return 完成请求(收尾流式结果(nativeText));
            } catch (error) {
                if (尝试Model回合结尾兜底(error)) continue;
                if (错误疑似原生插件未实现(error)) {
                    原生流式插件判定不可用 = true;
                } else if (!requestOptions?.variableReviewSampling && !downgradedFromStream
                    && (错误疑似不支持流式(error) || 是否原生桥载荷错误(error))) {
                    useStream = false;
                    downgradedFromStream = true;
                    continue;
                } else {
                    throw error;
                }
            }
        }

        if (useStream && 支持XHR流式请求()) {
            写入流式诊断日志('use xhr anthropic stream transport', {
                endpoint,
                model: requestModel,
                supplier: apiConfig.供应商,
                breakpoints: built.breakpointCount
            });
            const 执行XHR流式 = (请求地址: string) => 解析SSE文本XHR(
                请求地址,
                requestHeaders,
                requestBody,
                signal,
                创建Anthropic流增量提取器({ includeReasoning: requestOptions?.includeReasoning }),
                streamOptions?.onDelta,
                effectiveStreamOptions?.onStreamEnd,
                requestOptions?.variableReviewSampling === true,
                streamOptions?.onStreamActivity
            );
            try {
                const xhrText = await 执行XHR流式(endpoint);
                提交滚动缓存锚点(built.commitPlan);
                return 完成请求(收尾流式结果(xhrText));
            } catch (error) {
                if (尝试Model回合结尾兜底(error)) continue;
                if (!requestOptions?.variableReviewSampling && 可以安全改走中转(error) && 中转可用()) {
                    const 中转地址 = 构建AI中转地址(endpoint);
                    try {
                        const relayedText = await 执行XHR流式(中转地址);
                        提交滚动缓存锚点(built.commitPlan);
                        return 完成请求(收尾流式结果(relayedText));
                    } catch (relayError) {
                        if (尝试Model回合结尾兜底(relayError)) continue;
                        const 友好提示 = relayError instanceof 协议请求错误
                            ? 翻译跨域中转拒绝(relayError.status, relayError.detail || 读取错误消息(relayError))
                            : null;
                        if (友好提示) throw new Error(友好提示);
                        throw relayError;
                    }
                }
                if (!requestOptions?.variableReviewSampling && !downgradedFromStream
                    && (错误疑似不支持流式(error) || 是否原生桥载荷错误(error))) {
                    useStream = false;
                    downgradedFromStream = true;
                    continue;
                }
                throw error;
            }
        }

        const fetchOptions: RequestInit = {
            method: 'POST',
            headers: requestHeaders,
            body: requestBody,
            signal
        };
        const { response, viaRelay } = requestOptions?.variableReviewSampling
            ? { response: await fetch(endpoint, fetchOptions), viaRelay: false }
            : await fetchWithCorsRelay(endpoint, fetchOptions, () => {
                写入流式诊断日志('direct anthropic fetch blocked (suspected CORS), retrying via same-origin relay',
                    requestOptions?.omitProviderErrorFromLogs ? undefined : { endpoint });
            });

        if (!response.ok) {
            const detail = await 读取失败详情文本(response, errorDetailLimit);
            if (尝试Model回合结尾兜底(detail)) continue;
            const 中转拒绝提示 = viaRelay ? 翻译跨域中转拒绝(response.status, detail) : null;
            if (中转拒绝提示) throw new Error(中转拒绝提示);
            const 网关超时提示 = 翻译网关超时提示(response.status, detail);
            if (网关超时提示) throw new 协议请求错误(网关超时提示, response.status, detail);
            const 鉴权地址提示 = 翻译鉴权与地址错误提示(response.status, detail);
            if (鉴权地址提示) throw new 协议请求错误(鉴权地址提示, response.status, detail);
            if (useStream && 响应详情疑似不支持流式(detail) && !downgradedFromStream) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            throw new 协议请求错误(`API Error: ${response.status}${detail ? ` - ${detail}` : ''}`, response.status, detail);
        }

        if (!useStream) {
            const rawText = await response.text();
            const json = 解析可能是JSON字符串(rawText);
            const content = json ? 提取Anthropic完整文本(json) : rawText;
            const finalText = (typeof content === 'string' ? content : '').trim();
            提交滚动缓存锚点(built.commitPlan);
            非流式回填流式回调(finalText, streamOptions, 规范化AnthropicToken用量(json?.usage),
                读取真实非流式结束信息(json, requestOptions?.reportActualFinishReason));
            return 完成请求(校验非空结果(finalText));
        }

        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (!contentType.includes('text/event-stream')) {
            if (!downgradedFromStream) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            throw new 协议请求错误(`API Error: stream unsupported (content-type=${contentType || 'unknown'})`);
        }

        try {
            const streamText = await 解析SSE文本(
                response,
                创建Anthropic流增量提取器({ includeReasoning: requestOptions?.includeReasoning }),
                streamOptions?.onDelta,
                'Stream body is empty',
                effectiveStreamOptions?.onStreamEnd,
                streamOptions?.onStreamActivity
            );
            提交滚动缓存锚点(built.commitPlan);
            return 完成请求(收尾流式结果(streamText));
        } catch (error) {
            if (尝试Model回合结尾兜底(error)) continue;
            if (!requestOptions?.variableReviewSampling && !downgradedFromStream && 错误疑似不支持流式(error)) {
                useStream = false;
                downgradedFromStream = true;
                continue;
            }
            throw error;
        }
    }

    throw new Error('Anthropic API call failed after stream downgrade');
};

export const 请求模型文本 = async (
    apiConfig: 当前可用接口结构,
    messages: 通用消息[],
    options: {
        variableReviewSampling?: boolean;
        temperature: number;
        signal?: AbortSignal;
        streamOptions?: 通用流式选项;
        responseFormat?: 响应格式类型;
        errorDetailLimit?: number;
        includeReasoning?: boolean;
        disableThinking?: boolean;
        stripReasoning?: boolean;
        prefixMode?: boolean;
        omitProviderErrorFromLogs?: boolean;
        /** 只关闭通用重试，不改变采样参数和中转策略。 */
        disableAutoRetry?: boolean;
        /** 分步变量交由上游决定输出长度。Anthropic 原生协议强制要求 max_tokens。 */
        upstreamOutput?: boolean;
        /** 非流式时返回上游结束原因，不默认填 stop。 */
        reportActualFinishReason?: boolean;
        /** 成功后回传实际采用的兼容前缀；不支持限制输出的接口不会回调。 */
        onContinuationPrefix?: (snapshot: 文本补全续接快照) => void;
    }
): Promise<string> => {
    await 确保Nova令牌已就绪(apiConfig.baseUrl);
    const noRetry = options.variableReviewSampling || options.disableAutoRetry;
    if (!文本接口支持限制补写输出(apiConfig)) {
        return 带重试执行('请求模型文本(gemini-interactions)', async () => {
            return 请求GeminiInteractions文本(
                apiConfig,
                messages,
                options.signal,
                options.streamOptions,
                options.errorDetailLimit,
                options.reportActualFinishReason
            );
        }, {
            signal: options.signal,
            retries: noRetry ? 0 : 1,
            baseDelayMs: 1200
        });
    }

    const onContinuationPrefix = options.onContinuationPrefix;
    if (onContinuationPrefix) {
        // 快照必须对应实际发送时的内容，即使请求期间玩家又修改了接口设置或消息。
        apiConfig = { ...apiConfig };
        messages = messages.map(message => ({
            ...message,
            ...(message.tool_calls ? { tool_calls: message.tool_calls.map(tool => ({ ...tool, function: { ...tool.function } })) } : {})
        }));
    }
    const isAnthropic = 是否Anthropic原生接口配置(apiConfig);
    const protocol = 解析请求协议类型(apiConfig);
    const resolvedTemperature = 计算请求温度(apiConfig, options.temperature);
    const shouldSkipResponseFormat = isAnthropic || 是否Reasoner模型(apiConfig.model)
        || 是否Claude模型(apiConfig.model)
        || 响应格式疑似不受支持(apiConfig.baseUrl, apiConfig.model);
    const effectiveResponseFormat = shouldSkipResponseFormat ? undefined : options.responseFormat;
    const normalizedMessages = 应用Claude兼容末尾User修正(
        isAnthropic ? 应用Gemini尾部Model回合修正(messages, apiConfig) : 应用Gemini尾部Model回合修正(
            应用GLM消息兼容修正(
                应用DeepSeek消息兼容修正(
                    应用强制JSON消息修正(messages, effectiveResponseFormat),
                    protocol
                ),
                protocol
            ),
            apiConfig
        ),
        apiConfig
    );
    // 插件请求改写钩子：只见 messages，鉴权头在发送时才加，插件接触不到密钥。
    const pluginMessages = await 应用请求改写钩子('main', normalizedMessages) as 通用消息[];
    广播插件事件('request:start', { kind: 'main' });
    const { injectedMessages, checkTag, messageCount, totalChars } = 注入上下文完整性校验标记(pluginMessages, apiConfig);
    const 发送文本请求 = (
        requestMessages: 通用消息[],
        signal: AbortSignal | undefined,
        streamOptions: 通用流式选项,
        errorDetailLimit: number | undefined,
        requestOptions: 文本请求附加选项
    ): Promise<文本请求结果> => isAnthropic
        ? 请求Anthropic原生文本(apiConfig, requestMessages, resolvedTemperature, signal, streamOptions, errorDetailLimit, requestOptions)
        : 请求OpenAI家族文本(apiConfig, protocol, requestMessages, resolvedTemperature, signal, streamOptions, effectiveResponseFormat, errorDetailLimit, requestOptions);

    const initialRequestOptions: 文本请求附加选项 = {
        upstreamOutput: options.upstreamOutput,
        variableReviewSampling: options.variableReviewSampling,
        includeReasoning: options.includeReasoning,
        disableThinking: options.disableThinking,
        stripReasoning: options.stripReasoning,
        prefixMode: options.prefixMode,
        omitProviderErrorFromLogs: options.omitProviderErrorFromLogs,
        reportActualFinishReason: options.reportActualFinishReason
    };
    let result: 文本请求结果;
    try {
        result = await 带重试执行(`请求模型文本(${isAnthropic ? 'anthropic' : protocol})`,
            () => 发送文本请求(injectedMessages, options.signal, options.streamOptions, options.errorDetailLimit, initialRequestOptions), {
                signal: options.signal,
                retries: noRetry ? 0 : 2,
                baseDelayMs: 800
            });
    } catch (error) {
        if (疑似浏览器跨域失败(error)) {
            const relayHint = !中转可用()
                ? '（网页版可在接口设置中开启"网页版跨域自动中转"）'
                : (可以安全改走中转(error)
                    ? '（已自动尝试同域中转仍失败）'
                    : '（响应中断前已收到部分内容，为避免重复计费未自动重发，请直接重试）');
            throw new Error(
                `无法连接到接口服务器${relayHint}。可能原因：接口地址填写错误、服务未开放、密钥无效，或该接口在浏览器端被跨域（CORS）拦截。` +
                `建议：核对 Base URL 与 API Key；网页版用户可改用 APK 版本（不受跨域限制）；或更换支持浏览器跨域的接口。` +
                (构建http本地服务提示(apiConfig?.baseUrl || '') ||
                    (isAnthropic ? '' : `若接口是本机/局域网地址（127.0.0.1、192.168.x.x 等），网页版浏览器与同域中转都无法访问，请改用 APK 版本。`)) +
                `原始错误：${读取错误消息(error) || 'Failed to fetch'}`
            );
        }
        throw error;
    }

    检查上下文完整性(result.text, checkTag, apiConfig, messageCount, totalChars);
    if (onContinuationPrefix && !options.signal?.aborted) {
        const prefix = Object.freeze(去除续接末尾预填充(result.messages).map(message => {
            if (message.tool_calls) {
                for (const tool of message.tool_calls) {
                    Object.freeze(tool.function);
                    Object.freeze(tool);
                }
                Object.freeze(message.tool_calls);
            }
            return Object.freeze(message);
        }));
        const snapshot: 文本补全续接快照 = {
            messages: prefix,
            请求续接: async ({ assistantText, userText, maxTokens, signal, onEnd }) => {
                if (!Number.isFinite(maxTokens) || maxTokens < 1) {
                    throw new RangeError('续接输出上限必须至少为 1 Token');
                }
                const suffix: 通用消息[] = [
                    { role: 'assistant', content: assistantText },
                    { role: 'user', content: userText }
                ];
                const wireSuffix = isAnthropic
                    ? suffix.map(({ role, content }) => ({ role, content: [{ type: 'text', text: content }] }))
                    : suffix;
                // 保留发出的前缀和其中的缓存断点，但用真实首轮回答替换末尾合成的 assistant。
                // 仅追加会拼出两个连续 assistant，部分兼容接口会拒绝或错误解释后面的反馈。
                const serialized = { ...result.serialized, messages: [...去除续接末尾预填充(result.serialized.messages), ...wireSuffix] };
                // 调用方需要识别明确的上下文或角色协议拒绝；只透传有限详情，不写入日志。
                await 确保Nova令牌已就绪(apiConfig.baseUrl);
                const continued = await 带重试执行('请求模型文本(续接)',
                    () => 发送文本请求([...prefix, ...suffix], signal, { stream: false, onStreamEnd: onEnd }, 1024, {
                        upstreamOutput: options.upstreamOutput,
                        continuation: { maxTokens: Math.min(Math.floor(maxTokens), 读取模型最大输出上限(apiConfig)), serialized },
                        disableThinking: true,
                        omitProviderErrorFromLogs: true,
                        prefixMode: result.prefixMode,
                        reportActualFinishReason: true
                    }), { retries: 0, signal });
                return 移除上下文完整性校验标记(continued.text, checkTag);
            }
        };
        onContinuationPrefix(Object.freeze(snapshot));
    }
    return 移除上下文完整性校验标记(result.text, checkTag);
};

export const 错误疑似不支持工具调用 = (error: unknown): boolean => {
    const status = Number((error as any)?.status || 0);
    const msg = `${读取错误消息(error)} ${(error as any)?.detail || ''}`.toLowerCase();
    if ((error as any)?.不支持工具调用 === true) return true;
    if (status === 400 || status === 404 || status === 422) {
        return /\b(tools?|tool_choice|tool_calls|function_call|functions)\b/.test(msg)
            && /(unsupported|not support|unknown|invalid|unrecognized|not allowed|不支持)/.test(msg);
    }
    return false;
};

const 聚合SSE工具调用流 = async (
    response: Response,
    onDelta?: (delta: string, accumulated: string) => void
): Promise<工具轮次响应结果> => {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Stream body is empty');
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let finishReason = '';
    let usage: 通用Token用量 | undefined;
    let rawUsage: Record<string, unknown> | undefined;
    const toolMap = new Map<number, 工具调用结构>();

    const 处理帧 = (payload: string) => {
        if (!payload || payload === '[DONE]') return;
        let json: any;
        try {
            json = JSON.parse(payload);
        } catch {
            return;
        }
        const errText = typeof json?.error === 'string' ? json.error : (json?.error?.message || '');
        if (typeof errText === 'string' && errText.trim()) {
            const code = Number(json?.error?.code);
            throw new 协议请求错误(errText.trim(), Number.isFinite(code) && code > 0 ? code : undefined);
        }
        const choice = json?.choices?.[0];
        if (typeof choice?.finish_reason === 'string' && choice.finish_reason.trim()) {
            finishReason = choice.finish_reason.trim();
        }
        if (json?.usage && typeof json.usage === 'object') {
            rawUsage = json.usage;
        } else if (json?.usageMetadata && typeof json.usageMetadata === 'object') {
            rawUsage = json.usageMetadata;
        }
        const frameUsage = 提取响应Token用量(json);
        if (frameUsage) usage = frameUsage;

        const delta = choice?.delta;
        if (!delta) return;
        if (typeof delta.content === 'string' && delta.content.length > 0) {
            content += delta.content;
            onDelta?.(delta.content, content);
        }
        if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
                const idx = typeof tc?.index === 'number' ? tc.index : 0;
                const existing = toolMap.get(idx) || {
                    id: typeof tc?.id === 'string' && tc.id ? tc.id : `call_${idx}`,
                    type: 'function' as const,
                    function: { name: '', arguments: '' }
                };
                if (typeof tc?.id === 'string' && tc.id) existing.id = tc.id;
                if (typeof tc?.function?.name === 'string' && tc.function.name) {
                    existing.function.name += tc.function.name;
                }
                if (typeof tc?.function?.arguments === 'string' && tc.function.arguments) {
                    existing.function.arguments += tc.function.arguments;
                }
                toolMap.set(idx, existing);
            }
        }
    };

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            处理帧(line.slice(5).trim());
        }
    }
    if (buffer.trim().startsWith('data:')) {
        处理帧(buffer.trim().slice(5).trim());
    }

    const toolCalls = Array.from(toolMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, v]) => v);
    return {
        content: content.trim(),
        toolCalls,
        ...(finishReason ? { finishReason } : {}),
        ...(usage ? { usage } : {}),
        ...(rawUsage ? { rawUsage } : {})
    };
};

const 解析非流式工具响应 = (json: any): 工具轮次响应结果 => {
    const choice = json?.choices?.[0];
    const message = choice?.message || {};
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    const rawToolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
    const toolCalls: 工具调用结构[] = rawToolCalls
        .filter((tc: any) => tc && tc.function && typeof tc.function.name === 'string')
        .map((tc: any, idx: number) => ({
            id: typeof tc.id === 'string' && tc.id ? tc.id : `call_${idx}`,
            type: 'function' as const,
            function: {
                name: String(tc.function.name),
                arguments: typeof tc.function.arguments === 'string'
                    ? tc.function.arguments
                    : JSON.stringify(tc.function.arguments ?? {})
            }
        }));
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason.trim() : undefined;
    const usage = 提取响应Token用量(json);
    const rawUsage = (json?.usage && typeof json.usage === 'object' ? json.usage : undefined)
        || (json?.usageMetadata && typeof json.usageMetadata === 'object' ? json.usageMetadata : undefined);
    return {
        content,
        toolCalls,
        ...(finishReason ? { finishReason } : {}),
        ...(usage ? { usage } : {}),
        ...(rawUsage ? { rawUsage } : {})
    };
};

const 解析Anthropic非流式工具响应 = (json: any): 工具轮次响应结果 => {
    const blocks = Array.isArray(json?.content) ? json.content : [];
    const textParts: string[] = [];
    const toolCalls: 工具调用结构[] = [];

    for (const block of blocks) {
        if (!block || typeof block !== 'object') continue;
        if (block.type === 'text' && typeof block.text === 'string') {
            textParts.push(block.text);
        } else if (block.type === 'tool_use' && typeof block.name === 'string') {
            toolCalls.push({
                id: typeof block.id === 'string' && block.id ? block.id : `toolu_${toolCalls.length}`,
                type: 'function',
                function: {
                    name: block.name,
                    arguments: JSON.stringify(block.input ?? {})
                }
            });
        }
    }

    const finishReason = typeof json?.stop_reason === 'string' ? json.stop_reason.trim() : undefined;
    const rawUsage = json?.usage && typeof json.usage === 'object' ? json.usage : undefined;
    const usage = 规范化AnthropicToken用量(rawUsage);
    return {
        content: textParts.join('').trim(),
        toolCalls,
        ...(finishReason ? { finishReason } : {}),
        ...(usage ? { usage } : {}),
        ...(rawUsage ? { rawUsage } : {})
    };
};

const 聚合AnthropicSSE工具调用流 = async (
    response: Response,
    onDelta?: (delta: string, accumulated: string) => void
): Promise<工具轮次响应结果> => {
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Stream body is empty');
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let finishReason = '';
    let rawUsage: Record<string, unknown> = {};
    const toolMap = new Map<number, 工具调用结构>();

    const mergeUsage = (u: any) => {
        if (!u || typeof u !== 'object') return;
        rawUsage = { ...rawUsage, ...u };
    };

    const 处理帧 = (payload: string) => {
        if (!payload || payload === '[DONE]') return;
        let json: any;
        try {
            json = JSON.parse(payload);
        } catch {
            return;
        }
        const errText = typeof json?.error === 'string' ? json.error : (json?.error?.message || '');
        if (typeof errText === 'string' && errText.trim()) {
            const code = Number(json?.error?.code);
            throw new 协议请求错误(errText.trim(), Number.isFinite(code) && code > 0 ? code : undefined);
        }
        if (json?.type === 'message_start') {
            mergeUsage(json?.message?.usage);
            return;
        }
        if (json?.type === 'message_delta') {
            if (typeof json?.delta?.stop_reason === 'string' && json.delta.stop_reason.trim()) {
                finishReason = json.delta.stop_reason.trim();
            }
            mergeUsage(json?.usage);
            return;
        }
        if (json?.type === 'content_block_start') {
            const idx = typeof json?.index === 'number' ? json.index : 0;
            const block = json?.content_block;
            if (block?.type === 'tool_use' && typeof block?.name === 'string') {
                const initialArgs = block.input && typeof block.input === 'object' && Object.keys(block.input).length > 0
                    ? JSON.stringify(block.input)
                    : '';
                toolMap.set(idx, {
                    id: typeof block.id === 'string' && block.id ? block.id : `toolu_${idx}`,
                    type: 'function',
                    function: {
                        name: block.name,
                        arguments: initialArgs
                    }
                });
            } else if (block?.type === 'text' && typeof block?.text === 'string' && block.text) {
                content += block.text;
                onDelta?.(block.text, content);
            }
            return;
        }
        if (json?.type === 'content_block_delta') {
            const idx = typeof json?.index === 'number' ? json.index : 0;
            const delta = json?.delta;
            if (delta?.type === 'text_delta' && typeof delta.text === 'string' && delta.text.length > 0) {
                content += delta.text;
                onDelta?.(delta.text, content);
            } else if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
                const existing = toolMap.get(idx);
                if (existing) {
                    existing.function.arguments += delta.partial_json;
                }
            }
        }
    };

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            处理帧(line.slice(5).trim());
        }
    }
    if (buffer.trim().startsWith('data:')) {
        处理帧(buffer.trim().slice(5).trim());
    }

    const toolCalls = Array.from(toolMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, v]) => ({
            ...v,
            function: {
                ...v.function,
                arguments: v.function.arguments || '{}'
            }
        }));
    const usage = Object.keys(rawUsage).length > 0 ? 规范化AnthropicToken用量(rawUsage) : undefined;
    return {
        content: content.trim(),
        toolCalls,
        ...(finishReason ? { finishReason } : {}),
        ...(usage ? { usage } : {}),
        ...(Object.keys(rawUsage).length > 0 ? { rawUsage } : {})
    };
};

const 请求Anthropic工具轮次 = async (
    apiConfig: 当前可用接口结构,
    messages: 通用消息[],
    options: {
        tools: 工具定义结构[];
        toolChoice?: 'auto' | 'required' | 'none';
        temperature?: number;
        stream?: boolean;
        signal?: AbortSignal;
        onDelta?: (delta: string, accumulated: string) => void;
    }
): Promise<工具轮次响应结果> => {
    const endpoint = 构建Anthropic端点(apiConfig.baseUrl);
    if (!endpoint) throw new Error('Missing API Base URL');
    const requestModel = 规范化请求模型名称(apiConfig.model) || apiConfig.model;
    const maxOutputTokens = 计算最大输出Token(apiConfig);
    const headers = 构建Anthropic请求头(apiConfig);
    const safeTemperature = 约束数值范围(计算请求温度(apiConfig, options.temperature ?? 0.7), 0, 1);

    let requestMessages = 应用Gemini尾部Model回合修正(messages, apiConfig);
    let 已尝试 = false;
    let response!: Response;
    for (let pass = 0; pass < 2; pass++) {
        const built = 构建Anthropic请求体(requestMessages, {
            model: requestModel,
            maxTokens: maxOutputTokens,
            temperature: safeTemperature,
            stream: Boolean(options.stream),
            tools: options.tools,
            toolChoice: options.toolChoice || 'auto',
            enableCacheBreakpoints: true,
            cacheScopeKey: `anthropic-tools:${apiConfig.baseUrl || ''}:${requestModel}`
        });

        const res = await fetchWithCorsRelay(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(built.body),
            signal: options.signal
        });

        if (!res.response.ok) {
            const detail = await res.response.text().catch(() => '');
            if (!已尝试 && 是否Model回合结尾错误文本(detail)) {
                const corrected = 强制尾部Assistant转续写基准(requestMessages);
                if (corrected !== null) {
                    requestMessages = corrected;
                    已尝试 = true;
                    continue;
                }
            }
            const err = new 协议请求错误(`API Error: ${res.response.status}${detail ? ` - ${detail.slice(0, 300)}` : ''}`, res.response.status, detail);
            if (错误疑似不支持工具调用(err)) {
                (err as any).不支持工具调用 = true;
            }
            throw err;
        }

        提交滚动缓存锚点(built.commitPlan);
        response = res.response;
        break;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (options.stream && contentType.includes('text/event-stream')) {
        return 聚合AnthropicSSE工具调用流(response, options.onDelta);
    }

    const rawText = await response.text();
    const json = 解析可能是JSON字符串(rawText);
    if (!json) {
        throw new 协议请求错误('工具轮次接口返回了无法解析的响应体');
    }
    const parsed = 解析Anthropic非流式工具响应(json);
    if (options.stream && parsed.content) {
        options.onDelta?.(parsed.content, parsed.content);
    }
    return parsed;
};

/**
 * 单步工具对话请求（OpenAI Function Calling / Anthropic Tool Use 协议）：
 * 支持 stream / non-stream 下的 tool_calls 增量聚合与 cached_tokens 用量提取，
 * 供 Agent Loop 在单会话内自修正变量与查询状态。
 */
export const 请求模型工具轮次 = async (
    apiConfig: 当前可用接口结构,
    messages: 通用消息[],
    options: {
        tools: 工具定义结构[];
        toolChoice?: 'auto' | 'required' | 'none';
        temperature?: number;
        stream?: boolean;
        signal?: AbortSignal;
        onDelta?: (delta: string, accumulated: string) => void;
    }
): Promise<工具轮次响应结果> => {
    if (!apiConfig.apiKey) throw new Error('Missing API Key');
    await 确保Nova令牌已就绪(apiConfig.baseUrl);
    if (是否Anthropic原生接口配置(apiConfig)) {
        return 请求Anthropic工具轮次(apiConfig, messages, options);
    }
    const protocol = 解析请求协议类型(apiConfig);
    const requestModel = 规范化请求模型名称(apiConfig.model);
    const endpoint = 构建OpenAI端点(apiConfig.baseUrl, apiConfig.供应商, requestModel, { protocol, prefixMode: false });
    if (!endpoint) throw new Error('Missing API Base URL');

    let requestMessages = 应用Gemini尾部Model回合修正(messages, apiConfig);
    let 已尝试Model回合兜底 = false;
    const useOpenRouterCache = 是否支持OpenRouterCacheControl(apiConfig);
    const maxOutputTokens = 计算最大输出Token(apiConfig);
    const headers = 构建OpenAI家族请求头(apiConfig);
    let includeStreamUsage = Boolean(options.stream);
    let response: Response | null = null;
    for (let pass = 0; pass < 3; pass++) {
        const serializedMessages = requestMessages.map((msg) => {
            const out: Record<string, unknown> = {
                role: msg.role,
                content: msg.content ?? ''
            };
            if (msg.tool_call_id) out.tool_call_id = msg.tool_call_id;
            if (msg.name) out.name = msg.name;
            if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) out.tool_calls = msg.tool_calls;
            return out;
        });
        const openRouterPlan = useOpenRouterCache
            ? 注入OpenRouter缓存断点(
                serializedMessages as any,
                `openrouter-tools:${apiConfig.baseUrl || ''}:${requestModel || apiConfig.model}`
            )
            : null;
        const finalMessages = openRouterPlan ? openRouterPlan.messages : serializedMessages;
        const body: Record<string, unknown> = {
            model: requestModel || apiConfig.model,
            messages: finalMessages,
            tools: options.tools,
            tool_choice: options.toolChoice || 'auto',
            temperature: 计算请求温度(apiConfig, options.temperature ?? 0.7),
            stream: Boolean(options.stream),
            ...(options.stream && includeStreamUsage ? { stream_options: { include_usage: true } } : {}),
            max_tokens: maxOutputTokens
        };

        const res = await fetchWithCorsRelay(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: options.signal
        });

        if (res.response.ok) {
            提交滚动缓存锚点(openRouterPlan?.commitPlan);
            response = res.response;
            break;
        }
        const detail = await res.response.text().catch(() => '');
        if (options.stream && includeStreamUsage && pass < 2 && /stream_options|include_usage/i.test(detail)) {
            includeStreamUsage = false;
            continue;
        }
        if (pass < 2 && !已尝试Model回合兜底 && 是否Model回合结尾错误文本(detail)) {
            const fallbackMessages = 强制尾部Assistant转续写基准(requestMessages);
            if (fallbackMessages !== null) {
                已尝试Model回合兜底 = true;
                requestMessages = fallbackMessages;
                continue;
            }
        }
        const err = new 协议请求错误(`API Error: ${res.response.status}${detail ? ` - ${detail.slice(0, 300)}` : ''}`, res.response.status, detail);
        if (错误疑似不支持工具调用(err)) {
            (err as any).不支持工具调用 = true;
        }
        throw err;
    }

    if (!response) {
        throw new 协议请求错误('工具轮次请求未获得有效响应');
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (options.stream && contentType.includes('text/event-stream')) {
        return 聚合SSE工具调用流(response, options.onDelta);
    }

    const rawText = await response.text();
    const json = 解析可能是JSON字符串(rawText);
    if (!json) {
        throw new 协议请求错误('工具轮次接口返回了无法解析的响应体');
    }
    const parsed = 解析非流式工具响应(json);
    if (options.stream && parsed.content) {
        options.onDelta?.(parsed.content, parsed.content);
    }
    return parsed;
};
