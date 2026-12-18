/**
* 流式生成韧性工具：终局宽限、静默状态、残片抢救与主剧情断点续写判定。
*
* 背景：部分接口/中转在模型已给出结束信号后仍长时间不关闭连接，玩家侧表现为
* 「明明生成完了却一直转圈」；另一些则在正文写到一半时直接断流，整轮重发既贵
* 又会把已生成内容全部作废。这里集中放置与具体协议无关的纯逻辑，供流式客户端
* 与主剧情流程共用，并便于单测覆盖。
*/

/** 已见结束信号后，等待上游关连接的宽限时长；期间只有真实数据帧能重置计时。 */
export const 终局宽限毫秒 = 4000;

/** 静默超过该时长才向玩家展示状态提示，避免正常思考间隙频繁闪烁。 */
export const 静默提示阈值毫秒 = 5000;

/** 静默超过该时长追加强提示：可取消/换渠道，避免玩家对着计时干等。 */
export const 长静默强提示阈值毫秒 = 180000;

export type 流活动种类 = 'byte' | 'data' | 'text' | 'heartbeat' | 'thinking';

export type 流活动快照 = {
startedAt: number;
lastByteAt: number | null;
lastDataAt: number | null;
lastTextAt: number | null;
lastHeartbeatAt: number | null;
lastThinkingAt: number | null;
};

export const 创建流活动快照 = (now = Date.now()): 流活动快照 => ({
startedAt: now,
lastByteAt: null,
lastDataAt: null,
lastTextAt: null,
lastHeartbeatAt: null,
lastThinkingAt: null
});

export const 记录流活动 = (snapshot: 流活动快照, kind: 流活动种类, now = Date.now()): 流活动快照 => {
const next = {...snapshot, lastByteAt: now};
if (kind === 'data') next.lastDataAt = now;
if (kind === 'text') { next.lastDataAt = now; next.lastTextAt = now;}
if (kind === 'heartbeat') next.lastHeartbeatAt = now;
if (kind === 'thinking') { next.lastDataAt = now; next.lastThinkingAt = now;}
return next;
};

/**
* 生成静默状态文案。区分三种等待：模型思考中（有思考增量但无正文）、
* 只有心跳（连接活着但上游没产出）、完全静默（连字节都没有）。
* 未达阈值或正文正在流入时返回 null。
*/
export const 构建静默状态文案 = (snapshot: 流活动快照, now = Date.now()): string | null => {
const lastText = snapshot.lastTextAt?? snapshot.startedAt;
const silentMs = now - lastText;
if (silentMs < 静默提示阈值毫秒) return null;
const seconds = Math.floor(silentMs / 1000);
const thinkingRecent = snapshot.lastThinkingAt!== null
&& now - snapshot.lastThinkingAt < 静默提示阈值毫秒
&& (snapshot.lastTextAt === null || snapshot.lastThinkingAt > snapshot.lastTextAt);
const 长静默后缀 = silentMs >= 长静默强提示阈值毫秒
? `。已 ${Math.floor(silentMs / 60000)} 分钟无新内容，可点「停止」取消，或换渠道/模型重试`
: '';
if (thinkingRecent) return `模型思考中，已等待 ${seconds} 秒，正文尚未开始输出${长静默后缀}`;
const heartbeatRecent = snapshot.lastHeartbeatAt!== null
&& now - snapshot.lastHeartbeatAt < 静默提示阈值毫秒
&& (snapshot.lastDataAt === null || now - snapshot.lastDataAt >= 静默提示阈值毫秒);
if (heartbeatRecent) return `连接保持中，但上游暂无新内容，已等待 ${seconds} 秒${长静默后缀}`;
if (snapshot.lastByteAt === null) return `正在等待上游响应，已等待 ${seconds} 秒${长静默后缀}`;
return `上游暂无新内容，已静默 ${seconds} 秒，仍在等待${长静默后缀}`;
};

/** 把 JSON 字符串片段（可能未闭合、尾部带半个转义）宽容解码为原文。 */
const 解码JSON字符串片段 = (fragment: string): string => {
let body = fragment;
// 尾部孤立的反斜杠是半个转义序列，丢弃后再补闭合引号。
let trailingBackslashes = 0;
for (let i = body.length - 1; i >= 0 && body[i] === '\\'; i--) trailingBackslashes++;
if (trailingBackslashes % 2 === 1) body = body.slice(0, -1);
// 尾部不完整的 \uXXXX 同样丢弃。
body = body.replace(/\\u[0-9a-fA-F]{0,3}$/, '');
try {
return JSON.parse(`"${body}"`);
} catch {
return body
.replace(/\\n/g, '\n')
.replace(/\\r/g, '\r')
.replace(/\\t/g, '\t')
.replace(/\\"/g, '"')
.replace(/\\\\/g, '\\');
}
};

const 从完整JSON帧提取文本 = (json: any): string => {
const deltaContent = json?.choices?.[0]?.delta?.content;
if (typeof deltaContent === 'string') return deltaContent;
const messageContent = json?.choices?.[0]?.message?.content;
if (typeof messageContent === 'string') return messageContent;
if (json?.type === 'content_block_delta' && typeof json?.delta?.text === 'string') return json.delta.text;
if (json?.type === 'content_block_start' && typeof json?.content_block?.text === 'string') return json.content_block.text;
const candidateText = json?.candidates?.[0]?.content?.parts
?.map((part: any) => (typeof part?.text === 'string'? part.text: ''))
.join('');
if (candidateText) return candidateText;
return '';
};

/**
* 从断流残片中抢救已到达的正文增量。
*
* 正常路径下每帧都会被完整解析，这里只处理「最后一帧被截断」的尾巴：
* 逐个扫描 `data:` 载荷，能完整 JSON 解析的按协议提取；解析不了的半截帧，
* 用正则捞出 `"content":"...` / `"text":"...` 的已到达部分并宽容解码。
* 思考通道字段（reasoning/thinking）不抢救，避免把思维链混进正文。
*/
export const 从残片抢救文本 = (raw: string): string => {
if (!raw) return '';
const payloads: string[] = [];
for (const line of raw.split(/\r?\n/)) {
const trimmed = line.trim();
if (trimmed.startsWith('data:')) {
const payload = trimmed.slice(5).trim();
if (payload && payload!== '[DONE]') payloads.push(payload);
}
}
// 没有 SSE 框架时，整段残片本身可能就是半截 JSON。
if (payloads.length === 0 && /^\s*[[{]/.test(raw)) payloads.push(raw.trim());

let salvaged = '';
for (const payload of payloads) {
try {
salvaged += 从完整JSON帧提取文本(JSON.parse(payload));
continue;
} catch {
// 半截帧走宽容提取
}
// 只抢救正文路径上的字段：OpenAI 的 delta/message.content、Anthropic 的
// text_delta/content_block.text、Google 的 parts[].text。任意嵌套的 text
// （如 reasoning_details 里的思考文本）不抢救，避免思维链混进正文。
// 捕获允许以单个尾反斜杠结束（半个转义），由解码器清理。
const matches = payload.matchAll(/"(content|text)"\s*:\s*"((?:\\.|[^"\\])*\\?)(?:"|$)/g);
for (const match of matches) {
const before = payload.slice(0, match.index);
// 思考容器之后出现的字段视为思考内容，不抢救（截断帧无法确认容器已闭合）。
const lastReasoning = before.lastIndexOf('"reasoning_details"');
if (match[1] === 'content') {
// reasoning_content/thinking 是字符串字段，其后的 content 仍是正文；
// 只有仍处在未闭合的 reasoning_details 容器内时才跳过。
if (lastReasoning >= 0 && !before.slice(lastReasoning).includes(']')) continue;
} else {
const isTextDelta = /"type"\s*:\s*"text_delta"/.test(before);
const isContentBlockText = /"content_block"\s*:\s*\{[^}]*"type"\s*:\s*"text"/.test(before);
const isPartsText = before.lastIndexOf('"parts"') > lastReasoning && before.includes('"candidates"');
if (!isTextDelta && !isContentBlockText && !isPartsText) continue;
if (lastReasoning > before.lastIndexOf('"parts"') && !isTextDelta && !isContentBlockText) continue;
}
salvaged += 解码JSON字符串片段(match[2]);
}
}
return salvaged;
};

const 安全类结束原因 = /content_filter|safety|recitation|prohibited|blocklist|spii/i;

/** 主剧情草稿是否已完整闭合核心标签（完整则无需续写）。 */
export const 主剧情草稿已完整 = (draft: string): boolean => (
/<正文>[\s\S]*<\/正文>/.test(draft)
&& /<短期记忆>[\s\S]*<\/短期记忆>/.test(draft)
&& /<命令>[\s\S]*<\/命令>/.test(draft)
);

/**
* 判断被掐断的主剧情草稿是否值得断点续写：
* 已收正文足够长（重发浪费明显）、断点落在可定位的标签结构内、
* 且不是内容审核拦截（续写同样会被拦，应走整轮非流式降级）。
*/
export const 判定主剧情可断点续写 = (params: {
draft: string;
finishReason?: string;
minLength?: number;
}): boolean => {
const draft = params.draft || '';
if (draft.length < (params.minLength?? 600)) return false;
if (params.finishReason && 安全类结束原因.test(params.finishReason)) return false;
if (!draft.includes('<正文>')) return false;
if (主剧情草稿已完整(draft)) return false;
return true;
};

export const 构建主剧情续写提示 = (draft: string): string => [
'上一条回复在传输中被中断，下面是你已经写出的部分结尾。',
'请从断点处直接继续写完本回合：不要重复已写内容，不要解释，不要重新输出已闭合的标签。',
'若断点在 <正文> 内，先写完正文并闭合 </正文>，随后补齐 <短期记忆>...</短期记忆> 与 <命令>...</命令>（以及本回合原本要求的其他顶层标签），所有标签必须完整闭合。',
'若断点已在正文之后，只补齐缺失的后续标签，不要改写正文。',
'已写出的结尾片段：',
draft.slice(-800)
].join('\n');

/**
* 拼接断点续写结果并做严格校验：
* - 去掉续写开头与草稿结尾的重叠重复（模型常把最后一句重写一遍）；
* - 续写若擅自从 <正文> 重新开始且草稿正文未闭合，剥掉重复的开标签；
* - 拼接后核心标签必须全部闭合，否则返回 null，调用方回退整轮重发。
*/
export const 拼接主剧情断点续写 = (draft: string, continuation: string): string | null => {
let tail = (continuation || '').trim();
if (!tail) return null;
if (!/<\/正文>/.test(draft) && tail.startsWith('<正文>')) {
tail = tail.slice('<正文>'.length).trimStart();
}
// 最长重叠去重：续写开头若与草稿结尾重合（>=6 字），只保留一份。
const maxOverlap = Math.min(draft.length, tail.length, 400);
for (let len = maxOverlap; len >= 6; len--) {
if (draft.endsWith(tail.slice(0, len))) {
tail = tail.slice(len);
break;
}
}
const merged = draft + tail;
if (!主剧情草稿已完整(merged)) return null;
// 核心标签必须全部完整配对且顺序有效：任一标签未闭合、错序或嵌套错位
// 都拒绝拼接（例如续写末尾多出一个未闭合的 <命令>）。
const stack: string[] = [];
for (const tag of merged.matchAll(/<(\/?)(正文|短期记忆|命令)>/g)) {
if (!tag[1]) {
stack.push(tag[2]);
} else if (stack.pop() !== tag[2]) {
return null;
}
}
if (stack.length > 0) return null;
return merged;
};
