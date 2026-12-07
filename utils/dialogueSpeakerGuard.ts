import { isMultilingualNpcName, isNpcNameFormatValid, hasNpcNamePollution, normalizeNpcNameKey } from './npcName';
import { 是否判定日志文本 } from './judgmentFormat';
import { 姓名含已知中文姓氏 } from './chineseName';

const 转义正则文本 = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const 泛称或非角色标签正则 = /^(?:旁白|奖励|系统|玩家|他|她|它|我们|你们|他们|她们|它们|有人|无人|众人|众弟子|众门人|众侍从|众士卒|众人齐声|所有人|全场|人群|群声|齐声|对方|那人|这人|此人|旁人|来人|某人|台词|独白|内心|心理|画外音|旁白音|声音|语气|目光|视线|眼神|空气|雨声|风声|脚步声|脚步|灯光|夜色|晨光|门规|戒律|门规戒律|家规|宗规|规则|条例|告示|碑文|信件|摘要)$/;
const 裸泛称角色词正则 = /^(?:男子|女子|少年|少女|老人|老者|汉子|侍女|侍从|弟子|门人|店小二)$/;
const 明显叙事连接词前缀正则 = /^(?:而是|但是|可是|不过|于是|因此|所以|因为|并非|却是|反而)/;
const 叙事连接词后续成分正则 = /^(?:他|她|它|我|你|其|这|那|便|就|又|才|也|还|仍|再|却|我们|你们|他们|她们|它们|自己|这个|那个|这些|那些|此人|这人|那人|有人|众人|大家|对方)$/;
const 明显叙事短语起始正则 = /^(?:随着|伴随|当他|当她|当你|当我|如果|若是|只是|这是|那是|这个|那个|这种|那种|此时|这时|随后|然后|接着|同时|终于|突然|忽然|仍然|已经|开始|继续|至于|关于|听起来|看起来|说起来|带来|带来的|传来|传来的|映入|落在|压在|来自|所有|全场|一切|空气|雨声|风声|灯光|夜色|晨光|脚步|声音|带来的|林间|山间|窗外|门外|屋内|水上|檐下)/;
const 叙事动作词正则 = /(?:摇头|点头|皱眉|叹息|沉默|冷笑|苦笑|轻笑|发笑|开口|说道|说着|问道|答道|喝道|喊道|提醒|解释|望向|看向|盯着|看着|望着|瞥向|注视|抬头|低头|回头|转身|上前|退后|伸手|抬手|握住|按住|放下|拿起|推开|打开|走到|走进|走出|来到|回到|站在|坐在|停下|落在|映在|传来|带来|听起来|看起来|低声说|轻声说)/;
const 自然景物与语气词黑名单正则 = /(?:细雨|暴雨|冷雨|秋雨|春雨|雨水|风雪|霜雪|雾气|黑雾|冷雾|晨雾|月色|天色|水声|马蹄声|风声|雨声)$|^(?:轻声|低声|沉声|冷声|温声|柔声|厉声|朗声|小声|淡淡|缓缓|忽然|忽地|笑着|苦笑着|死死|默默|悄悄|静静|轻轻|渐渐|慢慢|匆匆|急忙|连忙)$/u;
const 未命名占位符正则 = /^(?:未命名NPC|未命名|未知|无名|角色|NPC|说话人|旁白|系统|台词|独白|内心|心理|画外音|旁白音)\d*$/iu;
const 英文叙事短语正则 = /^(?:he|she|it|they|we|you|i)\s+(?:is|are|am|was|were|has|have|had|will|would|can|could|did|does|do|walks?|walked|walking|looks?|looked|looking|turns?|turned|turning|says?|said|asks?|asked|replied|whispered|nods?|nodded|smiles?|smiled)\b|\b(?:walks?|walked|walking|looks?|looked|looking|turns?|turned|turning)\s+(?:away|at|toward|towards|around|back|into|out)\b/i;
const 栏目标签正则 = /^(?:社交|队伍|背包|装备|战斗|世界|地图|门派|任务|约定|剧情|规划|记忆|人物|关系)(?:数据|信息|列表|面板|状态|更新)?$|^(?:npc|system|narrator|assistant|user|disclaimer|summary|character list)$/i;
const 结构或句子符号正则 = /[，,。！？!?；;：:\n\r\t<>]|[“”"「」『』]/;
const 明显正文片段正则 = /(?:的|了|着|地|得|将|把|被|让|向|对|朝|从|在|与|和|及|或|于|至于|已经|正在|仍然|没有|不是|可以|应该)/;
const 身体部位或物件标签正则 = /^(?:双手|两手|左手|右手|手掌|掌心|掌背|手背|手指|指尖|指节|手腕|拳头|双拳|左拳|右拳|双臂|手臂|胳膊|肩膀|双肩|胸口|心口|腹部|腰间|腰身|后背|脊背|背脊|双腿|左腿|右腿|膝盖|脚尖|脚踝|双脚|左脚|右脚|眼睛|双眼|左眼|右眼|眉眼|眼眸|眸子|瞳孔|嘴角|唇角|嘴唇|喉咙|嗓子|发丝|衣袖|袖口|衣摆|裙摆|长剑|短刀|剑光|刀光|灵气|气息|香气|茶盏|烛火)$|(?:短刃|随身短刃|匕首|佩剑|飞剑|短剑|长枪|木匣|木盒|铁盒|药瓶|瓷瓶|玉瓶|玉简|玉佩|令牌|腰牌|钥匙|铜镜|罗盘|丹炉|茶杯|酒壶|智能手机|手机|笔记本电脑|电脑|手电筒|手电|储物袋|储物戒|秘籍|残卷|私账|账本|书信|信封|纸条)$/u;
const 额外常见姓氏 = new Set(['楚']);
const 常见复姓列表 = [
    '欧阳', '太史', '端木', '上官', '司马', '东方', '独孤', '南宫', '闻人',
    '夏侯', '诸葛', '尉迟', '公孙', '慕容', '长孙', '宇文', '司徒', '司空',
    '轩辕', '令狐'
];
const 四字非复姓名词正则 = /(?:灵气|剑光|刀光|晨雾|夜色|灯光|雨声|风声|脚步|眼力|感觉|气息|玄铁|精石|矿材|屋内|门外|窗外|林间|山间|水面|火光|人群|全场|众人)/;
const 角色称谓核心词正则 = /(?:首领|头目|随从|护卫|侍卫|管事|掌柜|长老|执事|供奉|客卿|堂主|舵主|寨主|帮主|门主|宗主|峰主|坛主|香主|队长|统领|弟子|师兄|师姐|师弟|师妹|修士|散修|剑修|刀修|魔修|妖修|刀客|剑客|镖师|捕快|侍女|丫鬟)$/u;
const 角色称谓限定词正则 = /^(?:[一二三四五六七八九十老小大小高矮胖瘦黑白青灰红蓝紫黄绿金银铁铜玉木火水土风雷冰血毒邪魔妖鬼玄灵云山林河湖海江荒野外内前后左右东西南北上中下][\u4e00-\u9fa5]*|[\u4e00-\u9fa5]*(?:宗|门|派|帮|寨|堂|峰|谷|楼|阁|府|寺|观|城|镇|村|族|家|军|卫|院|坊|市|铺|营|队|宫|岛|山|岭|林|江|湖|海|河|原|荒|野|散修|魔修|妖修|剑修|刀修))/u;
const 是否像临场角色称谓 = (value: string): boolean => (
    /^[\u4e00-\u9fa5]{3,8}$/u.test(value)
    && 角色称谓核心词正则.test(value)
    && 角色称谓限定词正则.test(value)
);
const 允许的说话人标签字符正则 = /^(?:[\u4e00-\u9fa5·]{2,12}(?:[0-9]{1,2}号?)?)$/u;
const 说话人尾字叙事黑名单正则 = /[的了着地得正呢吗吧]$/u;
const 无标签称谓后缀正则 = /(?:小二|伙计|掌柜|老板|店家|大夫|先生|公子|小姐|夫人|姑娘|少侠|道友|前辈|晚辈|兄台|壮士|侠士|大侠|少爷|老爷|太太|大人|将军|公公|管家|管事|执事|长老|供奉|护法|堂主|舵主|寨主|帮主|门主|宗主|峰主|香主|统领|队长|头目|头领|首领|弟子|门人|帮众|门徒|教众|喽啰|恶徒|歹徒|匪徒|劫匪|山贼|强盗|家丁|护院|死士|密探|杂役|女修|男修|修士|散修|剑修|刀修|魔修|刀客|剑客|镖师|捕快|捕头|衙役|侍女|侍卫|护卫|随从|打手|大汉|壮汉|汉子|男子|女子|少年|少女|老者|老人|小子|丫头|丫鬟|小厮|车夫|船夫|马夫|更夫|书童|道人|和尚|道士|真人|仙子|魔头|妖女|刺客|杀手|探子|药师|铁匠|账房|货郎|乞丐|村民|镇民|路人|行者|香客|旅客|住客|镖头|大娘|大叔|婶子|嫂子|师太|施主|(?:路人|壮汉|大汉|汉子|帮众|门徒|弟子|修士|散修|护卫|侍卫|士兵|家丁|随从|匪徒|山贼|黑衣人|青衣人|白衣人|灰衣人)[甲乙丙丁一二三四])$/u;
// 黑名单制：只要 AI 在对白标签中给出了角色名/临场身份称呼（含任意随机龙套称谓、编号如「路人甲」「壮汉1」等），
// 除明确非人名黑名单（泛称代词、群声、系统栏位、自然景物、身体部位、叙事短语/动作）外一律放行。
export const 是否临场身份称呼 = (value: string): boolean => {
    const name = 规范化正文发送者名(value);
    if (!name || 是否特殊正文发送者(name)) return false;
    if (未命名占位符正则.test(name)) return false;
    if (是否疑似叙事短语标签(name)) return false;
    if (说话人尾字叙事黑名单正则.test(name)) return false;
    return 允许的说话人标签字符正则.test(name) || isMultilingualNpcName(name);
};
// 仅用于未写【说话人】标签的纯旁白引导句扫描，避免把普通动词/分词短语误猜成说话人。
export const 是否可推断无标签身份称谓 = (value: string): boolean => {
    const name = 规范化正文发送者名(value);
    return /^[\u4e00-\u9fa5]{2,8}$/u.test(name)
        && 无标签称谓后缀正则.test(name)
        && 是否临场身份称呼(name);
};
const 是否像中文姓名 = (value: string): boolean => (
    /^[\u4e00-\u9fa5]{2,4}$/u.test(value)
    && (value.length < 4 || 常见复姓列表.some(surname => value.startsWith(surname)) || 额外常见姓氏.has(value[0]))
    && !四字非复姓名词正则.test(value)
    && (姓名含已知中文姓氏(value) || 额外常见姓氏.has(value[0]))
);

// 从未标注的自然叙事中推断主语，需要姓名、称谓或已登记角色作依据。
export const 是否可推断人物主语 = (name: string, declaredNames?: Set<string>): boolean => (
    (declaredNames?.has(name) || 是否像中文姓名(name) || 是否像临场角色称谓(name) || /^阿[\u4e00-\u9fff]{1,2}$/u.test(name))
    && !是否疑似叙事说话人提取候选(name, { declaredNames })
    && 是否可信角色发送者(name, { declaredNames })
);

const 是否黑名单中文角色名 = (value: string): boolean => (
    !允许的说话人标签字符正则.test(value)
    || 四字非复姓名词正则.test(value)
    || 说话人尾字叙事黑名单正则.test(value)
);

export const 规范化正文发送者名 = (senderRaw: string): string => {
    const sender = (senderRaw || '')
        .replace(/[【】\[\]「」『』“”"]/g, '')
        .replace(/^角色名\s*[：:]\s*/u, '')
        .trim();
    if (!sender) return '旁白';
    if (sender === '判定') return '【判定】';
    if (sender === 'NSFW判定') return '【NSFW判定】';
    // 中文标签沿用去空白行为，外文姓名保留原始词间空格。
    return isMultilingualNpcName(sender) ? sender : sender.replace(/\s+/g, '');
};

export const 是否特殊正文发送者 = (senderRaw: string): boolean => {
    const sender = 规范化正文发送者名(senderRaw);
    return sender === '旁白'
        || sender === '奖励'
        || sender === '【判定】'
        || sender === '【NSFW判定】'
        || 是否判定日志文本(senderRaw)
        || 是否判定日志文本(sender);
};

// 不以姓名长度或字符脚本判断语义，供 sender 和社交最终写入共用。
export const 是否含姓名叙事污染 = (senderRaw: string): boolean => {
    const sender = 规范化正文发送者名(senderRaw);
    if (!sender || sender === '旁白') return false;
    if (结构或句子符号正则.test(sender)) return true;
    if (hasNpcNamePollution(senderRaw)) return true;
    if (英文叙事短语正则.test(sender) || 栏目标签正则.test(sender)) return true;
    if (泛称或非角色标签正则.test(sender)) return true;
    if (身体部位或物件标签正则.test(sender)) return true;
    if (自然景物与语气词黑名单正则.test(sender)) return true;
    if (sender.match(明显叙事连接词前缀正则)?.[0] === sender) return true;
    if (明显叙事短语起始正则.test(sender)) return true;
    if (叙事动作词正则.test(sender)) return true;
    if (/^(?:自己|自身|本人|主角|玩家|他|她|它|你|我|他们|她们|对方|那人|此人|有人|众人)(?:已经|没有|只能|只好|仍旧|还是|刚刚|继续|再|又|便|就|不再|无法|不能|低声|轻声)/u.test(sender)) return true;
    if (/^(?:只能|只好|只得|不得不|勉强|连忙|赶紧|急忙)(?:强辩|辩解|回答|答话|应声)/u.test(sender)) return true;
    return false;
};

export const 是否疑似叙事短语标签 = (senderRaw: string): boolean => {
    const sender = 规范化正文发送者名(senderRaw);
    return 是否含姓名叙事污染(senderRaw)
        || (!isMultilingualNpcName(sender) && (sender.length > 12
            || (sender.length >= 3 && 明显正文片段正则.test(sender) && !是否像中文姓名(sender))));
};

export const 是否疑似叙事说话人提取候选 = (
    senderRaw: string,
    options?: { declaredNames?: Set<string> }
): boolean => {
    const sender = 规范化正文发送者名(senderRaw);
    if (是否疑似叙事短语标签(sender)) return true;

    const connective = sender.match(明显叙事连接词前缀正则)?.[0] || '';
    if (!connective) return false;
    if (options?.declaredNames?.has(sender)) return false;

    const suffix = sender.slice(connective.length);
    if (叙事连接词后续成分正则.test(suffix)) return true;
    return !是否像中文姓名(sender);
};

export const 是否可信角色发送者 = (
    senderRaw: string,
    options?: { knownSpeakers?: string[]; allowUnknownName?: boolean; declaredNames?: Set<string>; allowRoleTitle?: boolean }
): boolean => {
    if (/[\p{Cc}\p{Cf}<>＝=]/u.test(senderRaw)) return false;
    const sender = 规范化正文发送者名(senderRaw);
    if (!sender || 是否特殊正文发送者(sender)) return false;

    // 玩家主角标签（【你】/【我】）应识别为说话人，正文生成阶段即可渲染主角对话框。
    if (sender === '你' || sender === '我') return true;
    if (options?.allowRoleTitle && 是否临场身份称呼(sender)) return true;

    if (未命名占位符正则.test(sender)) return false;
    if (是否含姓名叙事污染(senderRaw)) return false;
    if (!isNpcNameFormatValid(sender) && !允许的说话人标签字符正则.test(sender)) return false;

    const knownSpeakers = (options?.knownSpeakers || [])
        .map(item => 规范化正文发送者名(item))
        .filter(Boolean);
    if (knownSpeakers.some(item => normalizeNpcNameKey(item) === normalizeNpcNameKey(sender))) return true;

    if (options?.declaredNames?.has(sender)) return true;
    if (options?.allowUnknownName === false) return false;
    // 纯泛称单称谓（如【店小二】【弟子】）在无引号动作描写时不视为独立说话人，需配合引号台词或名单使用。
    if (裸泛称角色词正则.test(sender)) return false;
    if (是否疑似叙事短语标签(sender)) return false;

    if (isMultilingualNpcName(sender)) return true;
    return !是否黑名单中文角色名(sender);
};

export const 是否可信正文标签发送者 = (
    senderRaw: string,
    options?: { knownSpeakers?: string[]; allowUnknownName?: boolean; declaredNames?: Set<string>; allowRoleTitle?: boolean }
): boolean => {
    const sender = 规范化正文发送者名(senderRaw);
    return 是否特殊正文发送者(sender) || 是否可信角色发送者(sender, options);
};

export const 构建已知说话人正则 = (knownSpeakers: string[]): RegExp | null => {
    const names = knownSpeakers
        .map(item => 规范化正文发送者名(item))
        .filter(item => item && 是否可信角色发送者(item, { allowUnknownName: true }))
        .sort((a, b) => b.length - a.length)
        .map(转义正则文本);
    return names.length > 0 ? new RegExp(`^(?:${names.join('|')})$`) : null;
};
