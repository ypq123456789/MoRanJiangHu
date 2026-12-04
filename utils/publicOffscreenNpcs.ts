import type { DirectorWorldBible } from '../models/directorBible';
import { 姓名含已知中文姓氏, 取已知中文姓氏 } from './chineseName';
import { 是否含姓名叙事污染, 是否特殊正文发送者 } from './dialogueSpeakerGuard';
import { 生成NPC稳定ID, isNpcNameFormatValid, normalizeNpcNameKey, textMentionsNpcName, 是代称式NPC称呼, 是否疑似组织名称, NPC代称身份词列表 } from './npcName';

type PublicLog = { sender?: string; text?: string };
type Mention = { 姓名?: string; 依据?: string; 身份?: string };

const 传闻或设想 = /听说|听闻|据说|传言|传闻|据传|传说|谣传|谣言|猜测|可能|或许|也许|疑似|如果|假如|倘若|rumou?r|allegedly|maybe/iu;
const 持续牵涉 = /追[查捕踪杀债]|通缉|逼债|讨债|催债|收账|受雇|雇佣|下令|指使|指派|授命|派[人兵]|受命|威胁|交易|利益|想借|勒索|种下|劫持|绑架|庇护|掌控|谋划|封锁|勒令|担保|背叛|合谋|追缴|仇人|同谋|债主|掌事|首领|头目|堂兄|堂姐|胞兄|胞妹/u;
const 匿名群体 = /^(?:[数几若干众群全两俩\d]|[一二三四五六七八九十百]+[位名个])|(?:众人|人群|一行人|等人|弟子们|帮众们)$/u;
const 纯历史线索 = /(?:生前|遗物|遗愿|遗像|遗嘱|遗书|遗产|故去|已故|亡故|留下的(?:东西|遗物|遗产))/u;
const 主语行动 = /(?:^|[，,：:“「『、])\s*(?:那位|这位|那|这)?([\p{Script=Han}]{2,5}?)(?=(?:已经|正在|一直|已|正)?(?:想借|受雇|下令|指使|指派|授命|派人|逼债|追查|追缴|通缉|勒索|绑架|庇护))/gu;
const 遗留作用施加者 = /(?:^|[，,：:“「『]|被|由)\s*([\p{Script=Han}]{2,5}?)(?=(?:先前|早前|此前|当初|曾经|曾)?(?:留在|留下|种下|施下|施加|埋下))/gu;
const 作用仍存 = /仍|依旧|不断|还在|至今|未愈|尚未消退/u;
const 有形后果 = /气息|真气|劲力|禁制|咒印|旧伤|伤势|毒素|蛊毒|诅咒|封印/u;
const 在场动作 = /^(?:正|正在|忽然|缓缓|随即|抬手|亲手|上前)?(?:当面|就在眼前|在场|站在|坐在|走进|走到|走上前|伸手|推开|开口|端着|捧着|递给|递过|接过|扶住|拦住)/u;
const 否定牵涉 = /(?:没(?:有)?|未(?:曾)?|并非|不(?:曾|会|再|是|肯|愿)?|拒绝|否认)(?:曾经|已经|亲自|直接|继续|再|打算|参与)*(?=派|追|通缉|逼债|讨债|催债|收账|下令|指使|交易|雇佣|想借|种下|留下|勒索|绑架|庇护|债主|仇人|同谋)/u;

export const 旁白有现场行动 = (line: string, name: string): boolean =>
    line.split(name).slice(1).some(tail => 在场动作.test(tail));

const 拆分行动分句 = (text: string): string[] => {
    const clauses: string[] = [];
    for (const clause of text.split(/[，,]/u)) {
        let start = 0;
        for (const link of clause.matchAll(/然而|但是|可是|而|但/gu)) {
            const previous = clause.slice(start, link.index);
            if (!持续牵涉.test(previous)) continue;
            clauses.push(previous);
            start = link.index + link[0].length;
        }
        clauses.push(clause.slice(start));
    }
    return clauses;
};

const 有公开证据 = (line: string, name: string, quote?: string): boolean => {
    if (quote && (quote.length <= name.length + 2 || !line.includes(quote) || !textMentionsNpcName(quote, name))) return false;
    const fragments = quote ? 拆分行动分句(quote).filter(fragment => textMentionsNpcName(fragment, name)) : undefined;
    const key = normalizeNpcNameKey(name);
    return 拆分行动分句(line).some(clause => {
        if (!textMentionsNpcName(clause, name)) return false;
        if (fragments && !fragments.some(fragment => clause.includes(fragment))) return false;
        const normalized = normalizeNpcNameKey(clause);
        const at = normalized.indexOf(key);
        if (at < 0 || /(?:已故|亡故|过世|已逝|已死|先父|先母)(?:的)?$/u.test(normalized.slice(0, at).trimEnd())
            || 纯历史线索.test(normalized.slice(at, at + key.length + 12)) || 否定牵涉.test(normalized)) return false;
        return !!quote || 持续牵涉.test(clause);
    });
};

const 是具名施动者 = (name: string): boolean => {
    if (/(?:并非|并未|并不|没有|不曾|从未|似乎|好像|不|没|未|又|也|才)$/u.test(name)) return false;
    const surname = 取已知中文姓氏(name);
    if (!surname) return false;
    if (name.length <= surname.length + 2 && 姓名含已知中文姓氏(name)) return true;
    return NPC代称身份词列表.includes(name.slice(surname.length));
};

const 人物称呼 = (npc: any): string[] => [npc?.姓名, npc?.叙事名称, ...(Array.isArray(npc?.曾用名) ? npc.曾用名 : [])]
    .map(normalizeNpcNameKey).filter(Boolean);

// 局外人物简介必须指向「这个人是谁/做了什么」，不能把整段正文照抄进社交档案。
// 证据行是旁白时，只取真正提到该 NPC 的分句（按逗号/顿号切），并剔除纯场景铺垫
// （如「黑暗中，俞月荷冰凉的手指紧扣在你的手腕上」）与主角动作分句；
// 若整句只有一处提到该人物，仍保留该分句本身，避免简介变成无信息量的「已知人物」。
const 场景铺垫分句 = /^(?:黑暗中|夜色中|昏暗中|此时|此刻|紧接着|与此同时|随后|忽然|突然|屋内|门外|窗外|走廊里|街口|远处|身旁|周围|四周)/u;
const 主角动作分句 = /(?:紧扣在(?:你|主角)|攥住(?:你|主角)|拉住(?:你|主角)|推向(?:你|主角)|看向(?:你|主角))/u;
const 生成局外人物简介 = (name: string, line: string, sender: string): string => {
    const 原文 = sender === '旁白' ? line : `${sender}提到：${line.replace(/^[“「『]+|[”」』]+$/gu, '')}`;
    if (sender !== '旁白') return 原文;
    const 分句 = line.split(/[，,、]/u).map(part => part.trim()).filter(Boolean);
    if (分句.length <= 1) return 原文;
    const 命中 = 分句.filter(part => textMentionsNpcName(part, name) && !场景铺垫分句.test(part) && !主角动作分句.test(part));
    if (!命中.length) return 原文;
    const 摘要 = 命中.join('，').trim();
    return 摘要.length >= 4 && 摘要.length <= 原文.length ? 摘要 : 原文;
};

/** 世界演变/后台行动里已经明确建档的活跃 NPC，正文提到时也要能悬浮、点开档案。 */
export function 补录活跃NPC档案(params: {
    social: any[];
    活跃NPC列表?: any[];
    playerName?: string;
}): any[] {
    const { social, 活跃NPC列表, playerName } = params;
    if (!Array.isArray(活跃NPC列表) || !活跃NPC列表.length) return social;
    const existing = new Set(social.flatMap(人物称呼));
    const playerKey = normalizeNpcNameKey(playerName || '');
    let result = social;
    for (const npc of 活跃NPC列表) {
        if (!npc || typeof npc !== 'object') continue;
        const name = typeof npc.姓名 === 'string' ? npc.姓名.trim() : '';
        const key = normalizeNpcNameKey(name);
        if (!key || (playerKey && key === playerKey) || existing.has(key)) continue;
        if (!isNpcNameFormatValid(name) || 是否含姓名叙事污染(name) || 是代称式NPC称呼(name) || 匿名群体.test(name)) continue;
        // 世界演变里的活跃 NPC 条目不可能是组织；名字等于自己「所属势力」的条目是势力误入。
        if (是否疑似组织名称(name)) continue;
        if (typeof npc.所属势力 === 'string' && normalizeNpcNameKey(npc.所属势力) === key) continue;
        existing.add(key);
        const 行动 = typeof npc.当前行动 === 'string' ? npc.当前行动.trim() : '';
        const 状态 = typeof npc.当前状态 === 'string' ? npc.当前状态.trim() : '';
        const 势力 = typeof npc.所属势力 === 'string' ? npc.所属势力.trim() : '';
        if (result === social) result = [...social];
        result.push({
            id: 生成NPC稳定ID(name, result), 姓名: name, 来源: '正文提及', 是否在场: false, 是否队友: false,
            身份: 势力 || '已知人物', 关系: '已闻其名', 关系状态: '已闻其名', 好感度: 0, 性别: '未知',
            简介: [行动, 状态].filter(Boolean).join('；') || '世界后台行动中已登记的人物。'
        });
    }
    return result;
}

export function 补录公开局外人物(params: {
    social: any[]; logs: PublicLog[]; playerName?: string; directorBible?: DirectorWorldBible;
    tasks?: Array<{ 类型?: string; 描述?: string; 标题?: string; 发布人?: string; 目标列表?: { 描述?: string }[] }>;
    updates?: Mention[];
    previousSocial?: any[];
}): any[] {
    const { social, logs, playerName, directorBible, tasks = [], updates = [] } = params;
    if (!Array.isArray(logs) || !logs.length) return social;
    const participants = new Set([playerName, ...logs.map(log => log?.sender)].map(normalizeNpcNameKey));
    const existing = new Set(social.flatMap(人物称呼));
    const newProfiles = new Map<string, number>();
    if (params.previousSocial) {
        const previous = new Set(params.previousSocial.flatMap(人物称呼));
        const previousIds = new Set(params.previousSocial.map(npc => npc?.id).filter(Boolean));
        social.forEach((npc, index) => {
            const names = 人物称呼(npc);
            if (previousIds.has(npc?.id) || names.some(name => previous.has(name) || participants.has(name))) return;
            names.forEach(name => newProfiles.set(name, index));
        });
    }
    const sources = logs.flatMap(log => {
        if (!log || typeof log.text !== 'string' || (log.sender && log.sender !== '旁白' && 是否特殊正文发送者(log.sender))) return [];
        return (log.text.match(/[^。！？!?；;\n]+[。！？!?；;]?/gu) || [])
            .filter(line => !传闻或设想.test(line)).map(line => ({ line: line.trim(), sender: log.sender || '旁白' }));
    });
    if (!sources.length) return social;

    const cast = new Map((directorBible?.核心卡司 || []).map(person => [person.姓名, person.id]));
    // 势力暗账里的组织名：正文里提到它们时不能当人物补录（玩家反馈：四海金行被解析成人物）。
    const 已知势力名 = new Set(
        (directorBible?.势力暗账 || []).map(faction => normalizeNpcNameKey(faction?.名称)).filter(Boolean)
    );
    const candidates = new Map<string, Mention>();
    const add = (name?: string) => { if (typeof name === 'string' && !candidates.has(name)) candidates.set(name, { 姓名: name }); };
    cast.forEach((_id, name) => add(name));
    for (const faction of directorBible?.势力暗账 || []) { add(faction.领袖); faction.核心人物?.forEach(add); }
    for (const npc of social) if (Array.isArray(npc?.关系网变量)) npc.关系网变量.forEach((edge: any) => add(edge?.对象姓名));
    const taskFacts = (Array.isArray(tasks) ? tasks : []).filter(task => task?.类型 !== '传闻').flatMap(task => {
        add(task?.发布人);
        return [task?.描述, task?.标题, ...(Array.isArray(task?.目标列表) ? task.目标列表.map(goal => goal?.描述) : [])].filter(Boolean);
    }).join('\n');
    // 没有任务、卡司和旧人际关系的首回合也可能提供完整证据。第三人的陈述及旁白坐实的持续后果可独立成立。
    for (const { line, sender } of sources) {
        for (const match of line.matchAll(主语行动)) {
            const name = match[1];
            if (是具名施动者(name) && (sender !== '旁白' || textMentionsNpcName(taskFacts, name))) candidates.set(name, { 姓名: name, 依据: line });
        }
        if (作用仍存.test(line) && 有形后果.test(line)) for (const match of line.matchAll(遗留作用施加者)) {
            if (是具名施动者(match[1])) candidates.set(match[1], { 姓名: match[1], 依据: line });
        }
    }
    for (const update of updates) {
        if (typeof update?.姓名 !== 'string') continue;
        const name = update.姓名.trim();
        const quote = typeof update.依据 === 'string' ? update.依据.trim() : '';
        if (quote) {
            if (sources.some(({ line }) => 有公开证据(line, name, quote))) candidates.set(name, update);
        } else add(name);
    }
    let result = social;
    for (const [name, update] of candidates) {
        const key = normalizeNpcNameKey(name);
        const newIndex = newProfiles.get(key);
        if (!key || participants.has(key) || (existing.has(key) && newIndex === undefined) || !isNpcNameFormatValid(name) || 是否含姓名叙事污染(name) || 是代称式NPC称呼(name) || 匿名群体.test(name)) continue;
        // 组织不是人物：已知势力名（暗账）与明显的组织后缀名都不补录成「已闻其名」占位。
        if (已知势力名.has(key) || 是否疑似组织名称(name)) continue;
        if (sources.some(({ line, sender }) => sender === '旁白' && 旁白有现场行动(line, name))) continue;
        const proof = sources.find(({ line }) => 有公开证据(line, name, update.依据?.trim()));
        if (!proof) continue;
        existing.add(key);
        const identity = typeof update.身份 === 'string' && proof.line.includes(update.身份)
            ? update.身份.trim() : NPC代称身份词列表.find(title => name.endsWith(title));
        const profile = {
            id: 生成NPC稳定ID(name, result, (newIndex === undefined ? undefined : social[newIndex]?.id) || cast.get(name)), 姓名: name, 来源: '正文提及', 是否在场: false, 是否队友: false,
            身份: identity || '已知人物', 关系: '已闻其名', 关系状态: '已闻其名', 好感度: 0, 性别: '未知',
            简介: 生成局外人物简介(name, proof.line, proof.sender)
        };
        if (result === social) result = [...social];
        if (newIndex === undefined) result.push(profile);
        else result[newIndex] = profile;
    }
    return result;
}
