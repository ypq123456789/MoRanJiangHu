import { isMultilingualNpcName, hasNpcNamePollution } from './npcName';
import type { GameLog } from '../types';

import { 是否可信角色发送者, 是否含姓名叙事污染, 规范化正文发送者名, 是否临场身份称呼, 是否可推断无标签身份称谓, 是否可推断人物主语 } from './dialogueSpeakerGuard';
import { 提取并清理Judge区块 } from './judgeBlockExtractor';
import { 拆分正文内嵌入判定日志, 是否判定日志文本 } from './judgmentFormat';
import { 识别旁白引号归属 } from './narratedDialogue';

type NormalizeOptions = {
    knownSpeakers?: string[];
};

// 引导句叫不出说话人时，界面用这个占位标签把台词从旁白里单独显示出来。
export const 无名说话人占位 = '？？？';

const 开头引号正则 = /^[“"「『]/;
const 结尾引号正则 = /[”"」』]$/;
const 引号前编号残片正则 = /^\d{1,4}(?:\s|[.、]\s*)?(?=[“「『"])/;

/**
 * 清理模型在【角色名】与开引号之间偶发吐出的孤立编号或 token 残片（如 `26“哈啊……”`）。
 * 仅当数字紧接对话引号、且英文直双引号至少存在对应闭合引号时生效，避免误伤 `26岁“……”` 或 `26"显示器`。
 */
export const 清理角色对白引号前编号残片 = (text: string): string => (
    (text || '').replace(/\r\n/g, '\n').split('\n').map((rawLine) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return rawLine;
        const match = trimmed.match(引号前编号残片正则);
        if (!match) return rawLine;
        const quotedRest = trimmed.slice(match[0].length);
        if (!quotedRest) return rawLine;
        if (quotedRest[0] === '"' && 查找首段闭合引号位置(quotedRest) <= 1) return rawLine;
        return quotedRest;
    }).join('\n')
);
const 说话尾迹正则 = /(?:说|说道|道|问|问道|喊|喊道|喝|喝道|答|答道|回|回道|唤|唤道|骂|骂道|笑|笑道|叹|叹道|吩咐|提醒|解释|应|应道|接|接道|开口|继续|补充|又道)\s*[：:]?\s*$/;
const 语气修饰尾迹正则 = /(?:轻声|低声|沉声|冷声|温声|柔声|厉声|朗声|小声|淡淡|缓缓|忽然|忽地|笑着|苦笑着|皱眉|抬眼|侧首|回头|点头|摇头|叹息|压低声音)\s*$/;
const 动作修饰尾迹正则 = /(?:点点头|摇摇头|点点|摇摇|皱了皱眉|皱了皱|皱眉|抬头|低头|回头|转头|转身|侧首|抬眼|垂眼|看着|望着|盯着|瞥向|注视|沉默片刻|轻咳一声|冷笑一声|苦笑一声|笑了笑|叹了口气|压低声音|放低声音)\s*$/;
const 泛称说话人正则 = /^(?:他|她|它|这人|那人|有人|无人|众人|众弟子|众门人|众侍从|众士卒|众人齐声|众弟子齐声|众门人齐声|众侍从齐声|众士卒齐声|对方|旁人|来人|某人|台词|旁白|独白|内心|心理|画外音|旁白音)$/;
const 非单一说话人正则 = /^(?:旁白|判定|NSFW判定|系统|众人|众弟子|众门人|众侍从|众士卒|众人齐声|众弟子齐声|众门人齐声|众侍从齐声|众士卒齐声|所有人|全场|人群|群声|齐声|同门|弟子们|门人们)$/;
const 语气词说话人正则 = /^(?:轻声|低声|沉声|冷声|温声|柔声|厉声|朗声|小声|淡淡|缓缓|忽然|忽地|笑着|苦笑着)$/;
const 非人名短语说话人正则 = /^(?:随着|伴随|当他|当她|当你|当我|如果|若是|只是|这是|那是|这个|那个|这种|那种|此时|这时|随后|然后|接着|同时|终于|突然|忽然|仍然|已经|开始|继续|所有|全场|一切|空气|雨声|风声|灯光|夜色|晨光|脚步|声音)/;
const 拟声词正则 = /^(?:啊+|呀+|唔+|嗯+|呃+|哼+|哈+|呵+|嘿+|咳+|轰+|砰+|啪+|咚+|铛+|嗡+|哗+|唰+|嗖+|吱+|喀+|咔+|沙+|呼+|呜+|嗷+|嘶+|噗+|扑通+|哗啦+|咔嚓+|轰隆+|咳咳+|哈哈+|呵呵+|嘿嘿+|呜呜+)[。！？!?…~～—-]*$/;
const 角色发声拟声词正则 = /^(?:啊+|呀+|唔+|嗯+|呃+|哼+|哈+|呵+|嘿+|咳+|呼+|呜+|嗷+|嘶+|咳咳+|哈哈+|呵呵+|嘿嘿+|呜呜+)[。！？!?…~～—-]*$/;
const Judge标签残留正则 = /(?:<|&lt;)\s*\/?\s*judge\s*(?:>|&gt;)/i;
const Judge数值残留正则 = /^判定值\s*[+\-]?\d+(?:\.\d+)?\s*\/\s*难度\s*[+\-]?\d+(?:\.\d+)?/m;
const 完整判定文本特征正则 = /判定值|结果\s*[=:：]|[｜|]/;

const 读取日志原始片段 = (log?: Partial<GameLog> | null): string => (
    typeof log?.rawText === 'string' ? log.rawText.trim() : ''
);

const 附加原始片段 = (log: GameLog, rawText?: string): GameLog => {
    const source = (rawText || '').trim();
    return source ? { ...log, rawText: source } : log;
};

const 合并原始片段 = (left?: string, right?: string): string => {
    const parts = [left, right]
        .map(item => (item || '').trim())
        .filter(Boolean);
    if (parts.length === 0) return '';
    return Array.from(new Set(parts)).join('\n');
};

// 协议允许无名角色用身份称呼当说话人（如【店小二】“……”），只在标签后紧跟引号台词时放行。
const 是身份称呼对白标签 = (name: string, body: string): boolean => (
    开头引号正则.test((body || '').trim()) && 是否临场身份称呼(name) && !非单一说话人正则.test(规范化正文发送者名(name))
);

const 清理说话人 = (value: string, confirmedSpeakers?: Set<string>, speechBody?: string): string => {
    if (/[\p{Cc}\p{Cf}<>＝=]/u.test(value)) return '';
    let text = (value || '')
        .replace(/[（(][^）)]{1,16}[）)]/g, '')
        .replace(/[【】\[\]「」『』””]/g, '')
        .trim();
    const special = 规范化正文发送者名(text);
    if (special === '奖励') return special;
    if (special === '你' || special === '我') return special;
    const cleanedSpeechBody = 清理角色对白引号前编号残片(speechBody || '');
    if (是身份称呼对白标签(text, cleanedSpeechBody)) return special;
    if (是否含姓名叙事污染(text)) return '';

    // [修复] 如果原始 sender 已在确认名单中，直接通过，避免引号剥离后二次验证误杀
    const normalizedOriginal = 规范化正文发送者名(text);
    if (!hasNpcNamePollution(value)
        && !非单一说话人正则.test(normalizedOriginal)
        && confirmedSpeakers?.has(normalizedOriginal)
        && 是否可信角色发送者(normalizedOriginal, { declaredNames: confirmedSpeakers, allowRoleTitle: true })) return normalizedOriginal;
    if (isMultilingualNpcName(text)) return 是否可信角色发送者(text) ? text : '';

    text = text.split(/[，,、；;。！？!?\s]/).filter(Boolean).pop() || text;
    for (let i = 0; i < 3; i += 1) {
        text = text
            .replace(说话尾迹正则, '')
            .replace(语气修饰尾迹正则, '')
            .replace(动作修饰尾迹正则, '')
            .trim();
    }
    text = text
        .replace(/^(?:那|这)(?=[\u4e00-\u9fff]{2,})/, '')
        .replace(/正$/, '')
        .replace(/[的盯看望瞥注点摇]$/, '')
        .trim();
    if (!text || text.length > 12) return '';
    if (/[：:，,。！？!?；;\n]/.test(text)) return '';
    if (非单一说话人正则.test(text) || 泛称说话人正则.test(text) || 语气词说话人正则.test(text) || 非人名短语说话人正则.test(text)) return '';
    if (!是否可信角色发送者(text, { allowUnknownName: true })) return '';
    return text;
};

const 清理正文套话 = (value: string): string => (
    (value || '')
        .replace(/([。！？!?；;])\1+/g, '$1')
        .replace(/([。！？!?；;])([”」』])/g, '$1$2')
        .replace(/([”」』])([。！？!?；;])\2+/g, '$1$2')
);

const 拆分过长旁白段落 = (sender: string, value: string): string => {
    const text = 清理正文套话(value).trim();
    return text;
};

const 合并相邻同发送者 = (logs: GameLog[]): GameLog[] => {
    const merged: GameLog[] = [];
    logs.forEach((item) => {
        const sender = (item?.sender || '旁白').trim() || '旁白';
        const text = 拆分过长旁白段落(sender, item?.text || '');
        const rawText = 读取日志原始片段(item);
        if (!text) return;
        const previous = merged[merged.length - 1];
        const canMergeSameSender = !是否判定日志文本(sender) && sender !== '奖励';
        if (canMergeSameSender && previous && previous.sender === sender) {
            previous.text = `${previous.text}\n${text}`.trim();
            const mergedRaw = 合并原始片段(previous.rawText, rawText);
            if (mergedRaw) previous.rawText = mergedRaw;
            return;
        }
        merged.push(附加原始片段({ sender, text }, rawText));
    });
    return merged;
};

const 查找首段闭合引号位置 = (source: string, start = 0): number => {
    const open = source[start];
    const close = 取引号闭合符(open);
    if (!close) return -1;
    let depth = 1;
    for (let index = start + 1; index < source.length; index++) {
        if (source[index] === '"' && source[index - 1] === '\\') continue;
        if (source[index] === close) {
            if (--depth === 0) return index;
        } else if (source[index] === open) {
            depth++;
        }
    }
    return -1;
};

const 是完整引号对白 = (text: string): boolean => {
    const source = (text || '').trim();
    return Boolean(source && 开头引号正则.test(source) && 结尾引号正则.test(source) && 查找首段闭合引号位置(source) === source.length - 1);
};

export const 剥离外层引号 = (text: string): string => {
    const source = (text || '').trim();
    if (!是完整引号对白(source)) return source;
    return source.slice(1, -1).trim();
};

const 是否无效角色对白 = (sender: string, text: string, confirmedSpeakers?: Set<string>): boolean => {
    const normalizedSender = 清理说话人(sender, confirmedSpeakers, text);
    if (!normalizedSender || 非单一说话人正则.test(normalizedSender)) return true;
    const speech = 剥离外层引号(text);
    if (!speech || (拟声词正则.test(speech) && !角色发声拟声词正则.test(speech))) return true;
    if (/^(?:众人|众弟子|众门人|众侍从|众士卒|所有人|全场|人群).{0,8}(?:齐声|一起|同时)/.test(speech)) return true;
    return false;
};

const 含有引号对白 = (text: string): boolean => {
    const source = (text || '').trim();
    if (!source) return false;
    return /[“"「『][^”"」』\n]{1,500}[”"」』]/.test(source);
};

const 是否Judge残留文本 = (text: string): boolean => {
    const source = (text || '').trim();
    if (!source) return false;
    return Judge标签残留正则.test(source) || Judge数值残留正则.test(source);
};

const 人物动作动词正则 = /^(?:将|把|给|向|对|朝|走|站|坐|停|回|转|看|望|抬|低|点|摇|皱|叹|笑|冷笑|苦笑|轻笑|沉|伸|握|按|收|拔|举|放|推|扶|拂|敛|挑|倒|取|递|开口|提醒|解释|说道|说|道|问|答)/;
const 无标签言语引导正则 = /^(.{1,32}?)(?:说|说道|道|问|问道|喊|喊道|喝|喝道|答|答道|回|回道|唤|唤道|骂|骂道|笑|笑道|叹|叹道|吩咐|提醒|解释|应|应道|接|接道|开口|继续|补充|又道)\s*[：:，,]\s*(.{2,500})$/;
const 方括号说话人行正则 = /^【\s*([\p{L}\p{M}0-9_· ’'\-]{1,64})\s*】\s*(.{1,800})$/u;
const 方括号说话人片段正则 = /【\s*([\p{L}\p{M}0-9_· ’'\-]{1,64})\s*】\s*/gu;
const 裸冒号说话人行正则 = /^([\p{L}][\p{L}\p{M}· ’'\-]{1,63}|[\u4e00-\u9fff]{2,4})(?:[（(][^）)\n]{1,16}[）)])?\s*[:：]\s*(.{1,800})$/u;
const 裸冒号非对白标签集合 = new Set([
    '地点', '时间', '天气', '任务', '命令', '短期记忆', '中期记忆', '长期记忆', '即时记忆',
    '剧情规划', '变量规划', '正文', '行动选项', '动态世界', '触发对象', '对象', '判定值',
    '难度', '胜方', '败方', '差值', '伤害值', '消耗', '剩余', '后果', '发现度',
    '基础', '环境', '状态', '幸运', '装备', '结果', '奖励', '获得', '失去'
]);
const XML对白标签名黑名单 = new Set([
    '正文', 'thinking', 'think', 'judge', '变量规划', '剧情规划', '行动选项', '动态世界',
    't_input', 't_var_plan', 't_plan', 't_state', 't_branch', 't_precheck', 't_logcheck',
    't_var', 't_npc', 't_cmd', 't_audit', 't_fix', 't_mem', 't_opts'
]);
const XML对白标签正则 = /(?:<|&lt;)\s*([A-Za-z0-9_\u4e00-\u9fff·]{1,16})\s*(?:>|&gt;)([\s\S]{1,1800}?)(?:<|&lt;)\s*\/\s*\1\s*(?:>|&gt;)/g;
const 可疑方括号无引号旁白标签正则 = /(?:的|了|着|过|他|她|它|你|我|这|那|带来|摇|低头|抬头|转身|眼力|细雨|雨声|风声|灯光|夜色|青石|空气)/;
const 口语起始正则 = /^(?:我|我们|咱|咱们|你|你们|这事|那就|既然|今天|明天|昨天|前天|刚才|之前|现在|眼下|先|别|不要|必须|可以|应该|不是|恐怕|看来|听我|放心|等等|走|快|慢着|且慢|好|嗯|不行|没错|自然|当然|只要)/;
const 叙事动作特征正则 = /(?:走到|来到|回到|站在|坐在|望向|看向|拿起|放下|推开|打开|穿过|掠过|落在|映在|吹过|响起|传来|升起|落下|归鞘|倒了|喝了|吃了|伸手|抬手|皱眉|点头|摇头|叹息|沉默|停下|转身)/;
const 口语证据正则 = /[我你咱]|[？?！!]|(?:吧|吗|呢|啊|呀|嘛|呗|啦|喂|哼|嗯|唔|哦|行|好|滚|停|走|快|慢着|且慢)[。！？!?…~～]*$/;

const 提取动作行说话人 = (line: string): string => {
    const text = (line || '').trim();
    for (let length = 4; length >= 2; length -= 1) {
        const name = text.slice(0, length);
        const rest = text.slice(length);
        if (!/^[\u4e00-\u9fff]{2,4}$/.test(name)) continue;
        if (/[冷苦轻]$/.test(name) && /^笑/.test(rest)) continue;
        if (人物动作动词正则.test(rest)) {
            const cleaned = 清理说话人(name);
            if (cleaned) return cleaned;
        }
    }
    return '';
};

const 是否像无标签口语 = (line: string): boolean => {
    const text = (line || '').trim();
    if (text.length < 6 || text.length > 220) return false;
    if (含有引号对白(text) || 是否Judge残留文本(text)) return false;
    if (拟声词正则.test(text)) return false;
    if (!口语证据正则.test(text)) return false;
    if (叙事动作特征正则.test(text) && !/[我你咱]/.test(text)) return false;
    return 口语起始正则.test(text) || /[？?！!]$/.test(text) || /(?:吧|吗|呢|啊|罢|了)$/.test(text);
};

const 取首段引号对白与余文 = (text: string): { speech: string; rest: string } | null => {
    const source = (text || '').trim();
    if (!开头引号正则.test(source)) return null;
    const closingIndex = 查找首段闭合引号位置(source);
    if (closingIndex <= 0) return null;
    return {
        speech: source.slice(1, closingIndex).trim(),
        rest: source.slice(closingIndex + 1).trim()
    };
};

const 是否可抽取方括号对白 = (speakerName: string, body: string): { speaker: string; speech: string; rest: string } | null => {
    const bodyText = 清理角色对白引号前编号残片((body || '').trim());
    const speaker = 清理说话人(speakerName)
        || (是身份称呼对白标签(speakerName, bodyText) ? 规范化正文发送者名(speakerName) : '');
    if (!speaker || 非单一说话人正则.test(speaker) || (泛称说话人正则.test(speaker) && !是否临场身份称呼(speaker))) return null;
    const text = bodyText;
    if (!text || 是否Judge残留文本(text)) return null;

    const quoted = 取首段引号对白与余文(text);
    if (quoted) {
        if (!quoted.speech || 拟声词正则.test(quoted.speech)) return null;
        return { speaker, speech: quoted.speech, rest: quoted.rest };
    }

    const firstLine = text.split('\n')[0].trim();
    if (
        firstLine
        && firstLine.length <= 260
        && !可疑方括号无引号旁白标签正则.test(speakerName)
        && !拟声词正则.test(firstLine)
        && (口语证据正则.test(firstLine) || 口语起始正则.test(firstLine))
    ) {
        return { speaker, speech: firstLine, rest: text.slice(firstLine.length).trim() };
    }

    return null;
};

const 拆分旁白中的显式方括号对白 = (log: GameLog): GameLog[] => {
    const source = typeof log?.text === 'string' ? log.text.replace(/\r\n/g, '\n') : '';
    if (!source || !/【\s*[\p{L}\p{M}0-9_· ’'\-]{1,64}\s*】/u.test(source)) return [log];
    const rawSource = 读取日志原始片段(log);

    const result: GameLog[] = [];
    let cursor = 0;
    let matched = false;
    let match: RegExpExecArray | null = null;
    方括号说话人片段正则.lastIndex = 0;

    while ((match = 方括号说话人片段正则.exec(source)) !== null) {
        const speakerName = (match[1] || '').trim();
        const bodyStart = 方括号说话人片段正则.lastIndex;
        const nextMatch = source.slice(bodyStart).match(/【\s*[\p{L}\p{M}0-9_· ’'\-]{1,64}\s*】\s*/u);
        const bodyEnd = nextMatch?.index !== undefined && nextMatch.index >= 0
            ? bodyStart + nextMatch.index
            : source.length;
        const body = source.slice(bodyStart, bodyEnd);
        const extracted = 是否可抽取方括号对白(speakerName, body);
        if (!extracted) continue;

        const before = source.slice(cursor, match.index).trim();
        if (before) result.push(附加原始片段({ sender: '旁白', text: before }, rawSource));
        result.push(附加原始片段({ sender: extracted.speaker, text: extracted.speech }, rawSource));
        if (extracted.rest) result.push(附加原始片段({ sender: '旁白', text: extracted.rest }, rawSource));
        cursor = bodyEnd;
        方括号说话人片段正则.lastIndex = bodyEnd;
        matched = true;
    }

    if (!matched) return [log];
    const after = source.slice(cursor).trim();
    if (after) result.push(附加原始片段({ sender: '旁白', text: after }, rawSource));
    return 合并相邻同发送者(result);
};

const 取引号闭合符 = (char: string): string => {
    if (char === '“') return '”';
    if (char === '「') return '」';
    if (char === '『') return '』';
    if (char === '"') return '"';
    return '';
};

// 裸台词可以没有引号。只把有明确叙事证据的动作移出角色行，保留祈使句与普通陈述。
const 角色动作起句 = /^(?:正|又|轻轻|缓缓|微微)?(?:坐在|站在|靠在|背靠|倚着|撑着|坐下|起身|转身|侧身|俯身|回过头|抬起|低下|抬头|低头|抬手|伸手|皱眉|点头|摇头|放下|拿起|攥紧|望向|看向|看着|推开|盯着|垂下|收回|走到|走近|摩挲|沉默|[把将][^。！？，,]{1,18}(?:摊开|铺开|放下|收起|推开|塞回))/u;
const 描写标记 = /[，,。；;]\s*(?:[他她](?:没|能|将|把|却|仍|正|已)|(?:[他她]的)?(?:指尖|目光|视线|眼神|眼底|眼中|呼吸|脚步|眉头|脸色)(?!\s*(?:也|都|千万)?(?:别|不要|不许|切勿|莫要|务必|一定要))|只见|露出|里面|只有)/u;
const 是角色动作段 = (sender: string, text: string): boolean => {
    if (/[！？?!]|(?:吧|吗|呢|啊|呀|罢)[。…]*$/.test(text) || /^(?:我|你|咱|请|别|快)/.test(text)) return false;
    if (/^(?:风声|雨声|晨雾|夜风|脚步声).{0,8}(?:穿过|掠过|响起|传来|落在)/u.test(text)) return true;
    const subject = text.startsWith(sender) ? sender : text.match(/^[他她]/)?.[0];
    return 角色动作起句.test(text.slice(subject?.length || 0)) && (Boolean(subject) || 描写标记.test(text));
};

const 括号动作特征 = /^(?:[他她]|随即|微微|缓缓|轻轻)?(?:低声|轻声|沉声|小声|冷声|(?:压低|放低)(?:了)?声音|轻笑|苦笑|冷笑|叹息|叹了?口气|笑着|挥手|摇[了摇]*头|点[了点]*头|皱(?:了皱)?眉|抬(?:头|眼|手)|垂(?:头|眼|眸)|转身|转过身|推开|攥紧|握紧|沉默|停顿|伸手|摆手|望向|看向|咳嗽|撑着.+(?:站起|起身|站稳)|[把将].+(?:放|收|递|握|推|摊))/u;
const 括号释义特征 = /(?:而非|而不是|也就是|亦即|指的是|意为)/u;

const 拆分角色行 = (log: GameLog): GameLog[] => {
    const result: GameLog[] = [];
    let paragraphBreak = false;
    // 角色标签本身可以充当动作句的主语，转为旁白时保留这个人名。
    const narration = (text: string) => 角色动作起句.test(text) ? log.sender + text : text;
    const append = (sender: string, text: string) => {
        if (!text.trim()) return;
        const previous = result[result.length - 1];
        if (paragraphBreak && previous?.sender === sender) {
            previous.text += '\n\n' + text.trim();
        } else {
            result.push(附加原始片段({ sender, text: text.trim() }, log.rawText));
        }
        paragraphBreak = false;
    };
    const appendSpeech = (value: string, open = '', close = '') => {
        // 台词内的普通解释、术语与嵌套引文仍属于说话内容。
        let cursor = 0;
        const appendWords = (words: string) => {
            if (words.trim()) append(log.sender, open + words.trim() + close);
        };
        for (const match of value.matchAll(/（([^（）]+)）|\(([^()]+)\)/gu)) {
            const content = (match[1] || match[2]).trim();
            const before = value.slice(cursor, match.index);
            const startsClause = !before.trim() || /[。！？!?…]\s*$/u.test(before);
            if (括号释义特征.test(content)) {
                // “摇头，意为拒绝”先给出独立动作；嵌在一句话中则是对词义的补充。
                const [lead] = content.split(/[，,；;]/u, 1);
                if (!startsClause || lead === content || !括号动作特征.test(lead) || 括号释义特征.test(lead)) continue;
            }
            if (!(括号动作特征.test(content) || 是角色动作段(log.sender, content) || (startsClause && 角色动作起句.test(content)))) continue;
            appendWords(before);
            append('旁白', match[0]);
            cursor = match.index + match[0].length;
            const separator = value.slice(cursor).match(/^\s*[：:]\s*/);
            if (separator) cursor += separator[0].length;
        }
        appendWords(value.slice(cursor));
    };

    for (const line of log.text.split('\n')) {
        if (!line.trim()) {
            paragraphBreak = true;
            continue;
        }
        let cursor = 0;
        const quotes = /[“「『"]/gu;
        let match: RegExpExecArray | null;
        while ((match = quotes.exec(line)) !== null) {
            const open = match[0];
            const close = 取引号闭合符(open);
            const closing = 查找首段闭合引号位置(line, match.index);
            if (closing < 0) break;
            quotes.lastIndex = closing + 1;
            const before = line.slice(cursor, match.index).trim();
            // “钥匙”一类嵌在句子中的引用不是一段新的对白。
            if (before && !/[。！？!?…：:）)*]$/.test(before) && !说话尾迹正则.test(before)
                && !(/[，,]$/.test(before) && 是角色动作段(log.sender, before))) continue;
            append('旁白', narration(before.replace(/[：:]\s*$/, '').trimEnd()));
            appendSpeech(line.slice(match.index + 1, closing), open, close);
            cursor = quotes.lastIndex;
        }
        const rest = line.slice(cursor).trim();
        if (cursor || 是角色动作段(log.sender, rest) || (paragraphBreak && !是否像无标签口语(rest))) {
            append('旁白', narration(rest));
        } else {
            appendSpeech(rest);
        }
    }
    return result;
};

const 是否英文数字 = (char: string): boolean => /[A-Za-z0-9]/.test(char);

const 上一个非空字符 = (text: string): string => {
    for (let index = text.length - 1; index >= 0; index -= 1) {
        const char = text[index];
        if (!/\s/.test(char)) return char;
    }
    return '';
};

const 下一个非空字符 = (text: string, startIndex: number): string => {
    for (let index = startIndex; index < text.length; index += 1) {
        const char = text[index];
        if (!/\s/.test(char)) return char;
    }
    return '';
};

const 引号未闭合 = (text: string): boolean => {
    const stack: string[] = [];
    const source = text || '';
    for (let index = 0; index < source.length; index += 1) {
        const char = source[index];
        const expectedClose = stack[stack.length - 1];
        if (expectedClose && char === expectedClose) {
            stack.pop();
            continue;
        }
        if (char === '"' && source[index - 1] === '\\') continue;
        const close = 取引号闭合符(char);
        if (close) {
            if (char === '"' && expectedClose === '"') stack.pop();
            else stack.push(close);
        }
    }
    return stack.length > 0;
};

const 压平引号内换行 = (text: string): string => {
    const source = (text || '').replace(/\r\n/g, '\n');
    const stack: string[] = [];
    let output = '';
    for (let index = 0; index < source.length; index += 1) {
        const char = source[index];
        const expectedClose = stack[stack.length - 1];
        if (expectedClose && char === expectedClose) {
            stack.pop();
            output += char;
            continue;
        }
        if (char === '"' && source[index - 1] === '\\') {
            output += char;
            continue;
        }
        const close = 取引号闭合符(char);
        if (close) {
            if (char === '"' && expectedClose === '"') stack.pop();
            else stack.push(close);
            output += char;
            continue;
        }
        if (stack.length > 0 && char === '\n') {
            const previous = 上一个非空字符(output);
            const next = 下一个非空字符(source, index + 1);
            if (是否英文数字(previous) && 是否英文数字(next) && !/\s$/.test(output)) output += ' ';
            continue;
        }
        output += char;
    }
    return output;
};

const 保护引号换行日志 = (logs: GameLog[] | undefined): GameLog[] => {
    const sourceLogs = Array.isArray(logs) ? logs : [];
    const result: GameLog[] = [];
    let pending: GameLog | null = null;

    sourceLogs.forEach((item) => {
        const rawSender = (item?.sender || '旁白').trim() || '旁白';
        const rawText = typeof item?.text === 'string' ? item.text : String(item?.text ?? '');
        const rawSource = 读取日志原始片段(item);
        const text = 压平引号内换行(rawText);
        if (!text.trim()) return;

        if (pending) {
            const joiner = pending.text && text ? '' : '';
            pending.text = 压平引号内换行(`${pending.text}${joiner}${text}`);
            const mergedRaw = 合并原始片段(pending.rawText, rawSource);
            if (mergedRaw) pending.rawText = mergedRaw;
            if (!引号未闭合(pending.text)) {
                result.push(pending);
                pending = null;
            }
            return;
        }

        if (引号未闭合(text)) {
            pending = 附加原始片段({ sender: rawSender, text }, rawSource);
            return;
        }

        result.push(附加原始片段({ sender: rawSender, text }, rawSource));
    });

    if (pending) result.push(pending);
    return result;
};

const 拆分旁白夹杂无标签对白 = (log: GameLog): GameLog[] => {
    const source = typeof log?.text === 'string' ? log.text.replace(/\r\n/g, '\n') : '';
    if (!source || !source.includes('\n')) return [log];
    const rawSource = 读取日志原始片段(log);

    const result: GameLog[] = [];
    for (const rawLine of source.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;

        const bracketSpeaker = line.match(方括号说话人行正则);
        const bracketSpeakerName = (bracketSpeaker?.[1] || '').trim();
        if (bracketSpeaker && bracketSpeakerName) {
            const rawSpeech = (bracketSpeaker[2] || '').trim();
            const hasQuotedSpeech = 开头引号正则.test(rawSpeech);
            const speech = 剥离外层引号(rawSpeech);
            if (
                speech
                && bracketSpeakerName.length <= (hasQuotedSpeech ? 12 : 8)
                && (hasQuotedSpeech || !可疑方括号无引号旁白标签正则.test(bracketSpeakerName))
                && !非单一说话人正则.test(bracketSpeakerName)
                && (!泛称说话人正则.test(bracketSpeakerName) || (hasQuotedSpeech && 是否临场身份称呼(bracketSpeakerName)))
                && !拟声词正则.test(speech)
            ) {
                result.push(附加原始片段({ sender: bracketSpeakerName, text: speech }, rawSource));
                continue;
            }
        }

        result.push(附加原始片段({ sender: '旁白', text: line }, rawSource));
    }

    return result.length > 1 ? 合并相邻同发送者(result) : [log];
};

const 裸名引号对白行正则 = /^([\u4e00-\u9fff·]{2,8})\s*([""「『].{1,800}[」』""])$/;

const 拆分旁白中的裸名引号对白 = (log: GameLog): GameLog[] => {
    const source = typeof log?.text === 'string' ? log.text.replace(/\r\n/g, '\n') : '';
    if (!source) return [log];
    const rawSource = 读取日志原始片段(log);

    const lines = source.includes('\n') ? source.split('\n') : [source];
    const result: GameLog[] = [];
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        const bracketSpeaker = line.match(方括号说话人行正则);
        const bracketSpeakerName = (bracketSpeaker?.[1] || '').trim();
        if (bracketSpeaker && bracketSpeakerName) {
            const rawSpeech = (bracketSpeaker[2] || '').trim();
            const hasQuotedSpeech = 开头引号正则.test(rawSpeech);
            const speech = 剥离外层引号(rawSpeech);
            if (
                speech
                && bracketSpeakerName.length <= (hasQuotedSpeech ? 12 : 8)
                && (hasQuotedSpeech || !可疑方括号无引号旁白标签正则.test(bracketSpeakerName))
                && !非单一说话人正则.test(bracketSpeakerName)
                && (!泛称说话人正则.test(bracketSpeakerName) || (hasQuotedSpeech && 是否临场身份称呼(bracketSpeakerName)))
                && !拟声词正则.test(speech)
            ) {
                result.push(附加原始片段({ sender: bracketSpeakerName, text: speech }, rawSource));
                continue;
            }
        }

        const bareMatch = line.match(裸名引号对白行正则);
        if (bareMatch) {
            const rawName = (bareMatch[1] || '').trim();
            const rawSpeech = (bareMatch[2] || '').trim();
            const speaker = 清理说话人(rawName, undefined, rawSpeech);
            if (
                speaker
                && !非单一说话人正则.test(speaker)
                && (!泛称说话人正则.test(speaker) || 是否临场身份称呼(speaker))
                && !拟声词正则.test(rawSpeech)
            ) {
                result.push(附加原始片段({ sender: speaker, text: rawSpeech }, rawSource));
                continue;
            }
        }

        result.push(附加原始片段({ sender: '旁白', text: line }, rawSource));
    }

    return result.length > 1 ? 合并相邻同发送者(result) : [log];
};

const 拆分旁白行中引号对白 = (log: GameLog, confirmed: Set<string>): GameLog[] => {
    const rawSource = 读取日志原始片段(log);
    const parts: GameLog[] = [];
    let recovered = false;
    for (const line of log.text.split('\n')) {
        const attribution = 识别旁白引号归属(line, confirmed);
        if (!attribution?.display || 拟声词正则.test(剥离外层引号(attribution.quote))) {
            parts.push(附加原始片段({ sender: '旁白', text: line }, rawSource));
            continue;
        }
        recovered = true;
        const { speaker, before, quote, after } = attribution;
        if (before.trim()) parts.push(附加原始片段({ sender: '旁白', text: before }, rawSource));
        parts.push(...拆分角色行(附加原始片段({ sender: speaker, text: quote }, rawSource)));
        if (after.trim()) parts.push(附加原始片段({ sender: '旁白', text: after }, rawSource));
    }
    return recovered ? 合并相邻同发送者(parts) : [log];
};

// 模型偶尔不给说话人标签，而是写成“【旁白】某人赔笑着传上：”加下一行裸引号台词。
// 行尾冒号是明确的引导关系；只有引导句带说话证据、且不是题字或转述时，才把引号行接回说话人。
const 冒号收尾正则 = /[：:]\s*$/u;
const 说话引导证据正则 = /说|道|问|喊|嚷|叫|吼|骂|答|劝|吩咐|提醒|开口|接话|插话|插嘴|嘟囔|嘀咕|呵斥|喝斥|怒喝|低喝|笑|哭|叹|声|音|腔|语气|口吻|告饶|求饶|讨饶|回话|应声|唱|吟|念叨|数落|训斥|斥责|质问|反问|追问|申辩|辩解|吱声|吭声|作声|搭腔|回嘴|顶嘴/u;
const 引文来源正则 = /刻着|刻的|写着|写的是|写道|题着|题为|题字|落款|纸条|信纸|书信|信上|告示|榜文|匾额|石碑|碑上|碑文|墓志|诏书|圣旨|文书|卷轴|书页|书上|书中|经文|口诀|心法|符箓|符纸|招牌|楹联|对联|字条|留言|笔记|日记|账本|账册|契约|公文|想起|记得|回忆|浮现|脑海|脑中|记忆里|梦中|传闻|听说|据说|据传|谣言|流言|转述|复述|朗读|念出|念了|背诵|读出|读到|看到|看见|瞥见|注意到/u;
// “打断了小二的告饶：”里的小二是被打断的人，冒号后的台词属于别人。
const 打断他人发言正则 = /(?:打断|截断|止住|拦住|截住|掐断|压过|盖过|盖住|淹没|堵回|逼退|斥退|喝退|拦回|驳回)\s*了?\s*$/u;
const 说话线索词源 = '声音|嗓音|话音|语气|口吻|腔调|笑声|赔笑|冷笑|苦笑|轻笑|低笑|闷笑|奸笑|干笑|嘲笑|讥笑|嗤笑|失笑|哭腔|哭喊|哭声|喊声|呼喊|叫喊|吼声|吼叫|骂声|怒喝|低喝|呵斥|喝斥|告饶|求饶|讨饶|嘟囔|嘀咕|开口|接话|插话|插嘴|吩咐|劝|说道|问道|喊道|答道|喝道|骂道|吼道|叹道|笑道|说了句|回了句|补了句|嚷道|叫道|应道|怒道|低声道|沉声道|冷声道|柔声道|轻声道';
const 说话线索紧邻正则 = new RegExp(`^(?:那|为|的)?[^，。！？；：\\n]{0,14}?(?:${说话线索词源})`, 'u');
// 说话人只可能出现在分句开头，或“传来/响起”这类引出声响的动词之后。
const 分句起始锚点正则 = /(?:^|[，。！？；：\n])\s*(?:紧接着|随即|接着|随后|然后|忽然|突然|这时|此时|只听|只闻|但闻|耳畔|耳边)*/gu;
const 声源动词锚点正则 = /(?:传来|响起|传出|冒出|迸出|飘来|飘上|飘过|透出|落下|炸开|钻出|挤进|插进|摸出)(?:了|一声|一句|一阵|一个|一串|几声)*/gu;
const 名字禁用字符正则 = /[的了着地得很太极更最也都又还便就才正]/u;
const 台词特征正则 = /[。！？…，]|[我你咱他她]|[吧吗呢啊呀嘛呗喂]|住手|站住|救命/u;

const 是否引号台词起句 = (line: string): boolean => {
    const source = (line || '').trim();
    if (!开头引号正则.test(source)) return false;
    const closingIndex = 查找首段闭合引号位置(source);
    if (closingIndex <= 0) return false;
    const speech = source.slice(1, closingIndex).trim();
    if (!speech || 拟声词正则.test(speech)) return false;
    return speech.length >= 6 || 台词特征正则.test(speech);
};

const 是否说话引导句 = (leadIn: string): boolean => (
    Boolean(leadIn) && 冒号收尾正则.test(leadIn) && 说话引导证据正则.test(leadIn) && !引文来源正则.test(leadIn)
);

// 整行只有一段带句末语气的引号台词：这是没标说话人的对白，不是引用字词或拟声。
export const 是否整行引号台词 = (line: string): boolean => (
    是完整引号对白((line || '').trim())
    && 台词特征正则.test(剥离外层引号(line))
    && !拟声词正则.test(剥离外层引号(line))
);

// 题字、书信、回忆和转述后面的引号是引文，不算当场对白。
export const 是否引文来源引导句 = (line: string): boolean => 引文来源正则.test(line || '');

const 是可署名说话人 = (name: string, confirmed: Set<string>): boolean => (
    /^[\u4e00-\u9fa5]{2,6}$/u.test(name)
    && !名字禁用字符正则.test(name)
    && (confirmed.has(name) || 是否可推断人物主语(name, confirmed) || 是否可推断无标签身份称谓(name))
);

// 从 start 起取名字，要求它后面（同一分句内、最多隔 14 个字）紧跟嗓音或言说线索。
const 取锚点处说话人 = (source: string, start: number, confirmed: Set<string>, 需领属: boolean): string => {
    const rest = source.slice(start);
    const lead = rest.match(/^[\u4e00-\u9fa5]{2,6}/u)?.[0] || '';
    for (let length = lead.length; length >= 2; length -= 1) {
        const name = lead.slice(0, length);
        if (!是可署名说话人(name, confirmed)) continue;
        const tail = rest.slice(length);
        if (需领属 && !/^(?:那|为|的)/u.test(tail)) continue;
        if (!说话线索紧邻正则.test(tail)) continue;
        return name;
    }
    return '';
};

const 推断引导句说话人 = (leadIn: string, quoteLine: string, confirmed: Set<string>): string => {
    const source = leadIn.replace(/[：:]\s*$/u, '');
    // 已出场角色沿用同一行内的归属规则。
    const direct = 识别旁白引号归属(`${source}${quoteLine.trim()}`, confirmed);
    if (direct?.speaker) return direct.speaker;
    // 其余情况在“嗓音/笑语/言说”所在分句里找紧挨着它的人名；多人出现时以最靠近冒号的那位为准。
    const anchors: Array<{ start: number; 需领属: boolean }> = [];
    for (const pattern of [分句起始锚点正则, 声源动词锚点正则]) {
        pattern.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = pattern.exec(source)) !== null) {
            if (match[0].length === 0) { pattern.lastIndex += 1; continue; }
            anchors.push({ start: pattern.lastIndex, 需领属: pattern === 声源动词锚点正则 });
        }
    }
    let speaker = '';
    anchors.sort((a, b) => a.start - b.start);
    anchors.forEach((anchor) => {
        if (打断他人发言正则.test(source.slice(0, anchor.start))) return;
        const name = 取锚点处说话人(source, anchor.start, confirmed, anchor.需领属);
        if (name) speaker = name;
    });
    return speaker;
};

const 恢复冒号引导的跨行对白 = (
    logs: GameLog[],
    confirmed: Set<string>,
    options: { 允许无名占位: boolean }
): GameLog[] => {
    const hasQuoteLine = logs.some((item) => (item?.sender || '旁白') === '旁白'
        && String(item?.text || '').replace(/\r\n/g, '\n').split('\n').some((line) => 开头引号正则.test(line.trim())));
    if (!hasQuoteLine) return logs;
    const result: GameLog[] = [];
    let leadIn = '';
    logs.forEach((item) => {
        const rawSender = (item?.sender || '旁白').trim() || '旁白';
        const text = typeof item?.text === 'string' ? item.text : String(item?.text ?? '');
        if (rawSender !== '旁白' || 是否判定日志文本(text)) {
            result.push(item);
            leadIn = '';
            return;
        }
        const rawSource = 读取日志原始片段(item);
        const buffer: string[] = [];
        let recovered = false;
        text.replace(/\r\n/g, '\n').split('\n').forEach((rawLine) => {
            const line = rawLine.trim();
            const canRecover = Boolean(line) && Boolean(leadIn) && 是否说话引导句(leadIn) && 是否引号台词起句(line);
            const speaker = canRecover ? 推断引导句说话人(leadIn, line, confirmed) : '';
            if (canRecover && (speaker || options.允许无名占位)) {
                const narration = buffer.join('\n').trim();
                buffer.length = 0;
                if (narration) result.push(附加原始片段({ sender: '旁白', text: narration }, rawSource));
                result.push(...拆分角色行(附加原始片段({ sender: speaker || 无名说话人占位, text: line }, rawSource)).map((part) => (
                    part.sender === '旁白' && part.text.startsWith(无名说话人占位)
                        ? { ...part, text: part.text.slice(无名说话人占位.length) }
                        : part
                )));
                recovered = true;
                leadIn = '';
                return;
            }
            buffer.push(rawLine);
            if (line) leadIn = line;
        });
        const rest = buffer.join('\n');
        if (!recovered) result.push(item);
        else if (rest.trim()) result.push(附加原始片段({ sender: '旁白', text: rest.trim() }, rawSource));
    });
    return result;
};

const 解码轻量HTML实体 = (value: string): string => (
    (value || '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
);

const 是否可渲染XML对白标签 = (rawName: string, speech: string): string => {
    const name = (rawName || '').trim();
    if (!name || XML对白标签名黑名单.has(name) || 裸冒号非对白标签集合.has(name)) return '';
    const speaker = 清理说话人(name);
    if (!speaker || 非单一说话人正则.test(speaker) || 泛称说话人正则.test(speaker)) return '';
    const text = 解码轻量HTML实体(speech).trim();
    if (!text || 是否Judge残留文本(text) || 拟声词正则.test(text)) return '';
    return speaker;
};

const 拆分XML标签对白 = (log: GameLog): GameLog[] => {
    const source = typeof log?.text === 'string' ? log.text : '';
    if (!source || !/(?:<|&lt;)\s*[A-Za-z0-9_\u4e00-\u9fff·]{1,16}\s*(?:>|&gt;)/.test(source)) return [log];
    const rawSource = 读取日志原始片段(log);

    const parts: GameLog[] = [];
    let cursor = 0;
    let matched = false;
    let match: RegExpExecArray | null = null;
    XML对白标签正则.lastIndex = 0;

    while ((match = XML对白标签正则.exec(source)) !== null) {
        const rawName = match[1] || '';
        const rawSpeech = match[2] || '';
        const speaker = 是否可渲染XML对白标签(rawName, rawSpeech);
        if (!speaker) continue;

        const before = source.slice(cursor, match.index).trim();
        if (before) parts.push(附加原始片段({ sender: '旁白', text: 解码轻量HTML实体(before) }, rawSource));
        parts.push(附加原始片段({ sender: speaker, text: 解码轻量HTML实体(rawSpeech).trim() }, rawSource));
        cursor = XML对白标签正则.lastIndex;
        matched = true;
    }

    if (!matched) return [log];
    const after = source.slice(cursor).trim();
    if (after) parts.push(附加原始片段({ sender: '旁白', text: 解码轻量HTML实体(after) }, rawSource));
    return 合并相邻同发送者(parts);
};

export const 规范化可渲染对白日志 = (logs: GameLog[] | undefined): GameLog[] => {
    // [修复] 先扫描所有日志，提取已确认的说话人名字作为白名单，
    // 避免清理说话人二次验证时误杀已通过初次解析的角色名
    const confirmedSpeakers = new Set<string>();
    for (const log of logs || []) {
        const s = 规范化正文发送者名(log?.sender || '');
        if (s && s !== '旁白' && s !== '奖励' && !是否判定日志文本(s)) {
            confirmedSpeakers.add(s);
        }
    }
    const normalized = 保护引号换行日志(logs)
        .flatMap(item => 拆分正文内嵌入判定日志(item))
        .flatMap((item) => {
        const rawSender = (item?.sender || '旁白').trim() || '旁白';
        const sourceText = typeof item?.text === 'string' ? item.text.trim() : String(item?.text ?? '').trim();
        const rawTextCleaned = 提取并清理Judge区块(sourceText).cleanText;
        const isMetaOrNarrator = rawSender === '旁白' || rawSender === '奖励' || 是否判定日志文本(rawSender);
        const rawText = isMetaOrNarrator ? rawTextCleaned : 清理角色对白引号前编号残片(rawTextCleaned);
        const rawSource = 读取日志原始片段(item);
        const resolvedRenderSender = rawSender === '旁白' ? '旁白' : (清理说话人(rawSender, confirmedSpeakers, rawText) || '旁白');
        const text = 拆分过长旁白段落(resolvedRenderSender, rawText);
        if (是否Judge残留文本(text)) return [];
        if (是否判定日志文本(rawSender) || 是否判定日志文本(text)) {
            if (是否判定日志文本(rawSender) && !完整判定文本特征正则.test(text)) return [];
            return [附加原始片段({ sender: rawSender, text }, rawSource)];
        }
        const sender = 清理说话人(rawSender, confirmedSpeakers, text) || '旁白';
        if (!text) return [];
        if (sender === '旁白') {
            return 拆分旁白中的显式方括号对白(附加原始片段({ sender, text }, rawSource))
                .flatMap(item => item.sender === '旁白' ? 拆分旁白夹杂无标签对白(item) : [item])
                .flatMap(item => item.sender === '旁白' ? 拆分旁白行中引号对白(item, confirmedSpeakers) : [item]);
        }
        if (sender === '奖励') return [附加原始片段({ sender, text }, rawSource)];
        if (/^(【)?(?:判定|NSFW判定|先机|瞄准|接战|对撞|对抗|防御|化解|伤害|态势|反击|反馈|消耗|洞察|衰退)(】)?$/.test(sender)) {
            return [附加原始片段({ sender, text }, rawSource)];
        }
        return 拆分角色行(附加原始片段({ sender, text }, rawSource)).map(part =>
            part.sender !== '旁白' && 是否无效角色对白(sender, part.text, confirmedSpeakers)
                ? { ...part, sender: '旁白' }
                : part
        );
    });
    return 合并相邻同发送者(恢复冒号引导的跨行对白(normalized, confirmedSpeakers, { 允许无名占位: true }));
};

export const 规范化对白日志 = (
    logs: GameLog[] | undefined,
    options?: NormalizeOptions
): GameLog[] => {
    const knownSpeakers = Array.from(new Set((options?.knownSpeakers || []).map(item => (item || '').trim()).filter(Boolean)));
    // [修复] 构建已确认说话人白名单
    const confirmedSpeakers = new Set<string>(knownSpeakers);
    for (const log of logs || []) {
        const s = 规范化正文发送者名(log?.sender || '');
        if (s && s !== '旁白' && s !== '奖励') confirmedSpeakers.add(s);
    }
    const normalized = 保护引号换行日志(logs)
        .flatMap(item => 拆分正文内嵌入判定日志(item))
        .flatMap((item) => {
            const rawSender = (item?.sender || '旁白').trim() || '旁白';
            const rawSource = 读取日志原始片段(item);
            const rawBodyText = typeof item?.text === 'string' ? item.text : String(item?.text ?? '');
            const isMetaOrNarrator = rawSender === '旁白' || rawSender === '奖励' || 是否判定日志文本(rawSender);
            const cleanedRawBodyText = isMetaOrNarrator ? rawBodyText : 清理角色对白引号前编号残片(rawBodyText);
            const text = 拆分过长旁白段落(rawSender, cleanedRawBodyText);
            if (是否判定日志文本(rawSender) || 是否判定日志文本(text)) return [附加原始片段({ sender: rawSender, text }, rawSource)];
            if (rawSender === '奖励') return [附加原始片段({ sender: rawSender, text }, rawSource)];
            const sender = rawSender === '旁白' ? '旁白' : (清理说话人(rawSender, confirmedSpeakers, cleanedRawBodyText) || '旁白');
            const log = 附加原始片段({ sender, text }, rawSource);
            if (sender !== '旁白') return 拆分角色行(log);
            return 拆分旁白中的显式方括号对白(log)
                .flatMap(item => item.sender === '旁白' ? 拆分旁白夹杂无标签对白(item) : [item])
                .flatMap(item => item.sender === '旁白' ? 拆分旁白行中引号对白(item, confirmedSpeakers) : [item]);
        });
    return 合并相邻同发送者(恢复冒号引导的跨行对白(normalized, confirmedSpeakers, { 允许无名占位: false }));
};
