// 比较键只用于匹配，不写回显示姓名。
export const normalizeNpcNameKey = (value: unknown): string => typeof value === 'string'
    ? value.normalize('NFC').trim().replace(/\s+/gu, ' ').replace(/’/g, "'").toLowerCase()
    : '';

export const hasNpcNamePollution = (value: string): boolean => /[\p{Cc}\p{Cf}<>＝=\[\]{}]/u.test(value);

/** 同名得到稳定 ID，供变量写入与旧档补录共用。 */
export const 生成NPC稳定ID = (name: string, social: { id?: string; ID?: string; 姓名?: string }[] = [], preferred?: string): string => {
    let hash = 0;
    for (let index = 0; index < name.length; index += 1) {
        hash = (Math.imul(hash, 31) + name.charCodeAt(index)) | 0;
    }
    const key = normalizeNpcNameKey(name);
    const same = social.find(npc => normalizeNpcNameKey(npc?.姓名) === key);
    const base = preferred || same?.id || same?.ID || `npc_auto_${(hash >>> 0).toString(36)}`;
    const occupied = new Set(social.filter(npc => normalizeNpcNameKey(npc?.姓名) !== key).flatMap(npc => [npc?.id, npc?.ID]));
    let id = base;
    for (let number = 2; occupied.has(id); number += 1) id = `${base}_${number}`;
    return id;
};

// 只检查字符格式，不证明文本是人物姓名；调用方仍须检查叙事语义和栏目/占位标签。
export const isNpcNameFormatValid = (value: unknown): boolean => {
    if (typeof value !== 'string') return false;
    const name = value.trim();
    if (hasNpcNamePollution(value) || Array.from(name).length < 2 || Array.from(name).length > 64) return false;
    return /\p{L}/u.test(name) && /^[\p{L}\p{M}]+(?:(?: +|[’'\-])[\p{L}\p{M}]+)*$/u.test(name.normalize('NFC'));
};

export const isMultilingualNpcName = (value: string): boolean => (
    isNpcNameFormatValid(value) && !/^[\p{Script=Han}\p{M}]+$/u.test(value.trim())
);

/**
 * 代称身份词 / 外观词：正文里用来临时指代某人的说法。
 * 单一事实源——`hooks/useGame/stateTransforms.ts` 的姓名占位判定也复用这两张表。
 */
export const NPC代称身份词列表 = [
    '掌事太监', '教引姑姑', '贴身侍卫', '带队侍卫', '随行护卫', '值守护卫', '掌事宫女',
    '女人', '女子', '姑娘', '少女', '男子', '男人', '少年', '老者', '老人', '孩童',
    '蒙面人', '黑衣人', '神秘人', '陌生人', '来人', '那人', '此人', '某人',
    '太监', '内侍', '宫女', '侍卫', '守卫', '护卫', '姑姑', '嬷嬷', '管事',
    '掌柜', '老板', '摊主', '店小二', '伙计', '车夫', '丫鬟', '仆妇', '小厮',
    '僧人', '和尚', '道士', '道姑', '杀手', '刺客', '捕快', '官差',
    '弟子', '门人', '同门', '师兄', '师姐', '师弟', '师妹', '随行者', '队友', '路人'
];
export const NPC代称外观词列表 = [
    '黑衣', '白衣', '青衣', '红衣', '灰衣', '紫衣', '锦衣', '素衣', '蓝衣',
    '蒙面', '遮面', '覆面', '戴斗笠', '斗笠', '面纱', '年轻', '年老', '中年',
    '高瘦', '矮胖', '清瘦', '魁梧', '冷面', '带刀', '执剑', '持伞', '红裙',
    '青衫', '白发', '陌生', '神秘', '无名'
];
/** 单字年龄修饰：必须单独构成前缀（「老掌柜」），「老王掌柜」「小李师兄」属姓氏称谓不算代称。 */
const NPC代称单字修饰列表 = ['老', '小', '大'];

/**
 * 是否为「纯代称式 NPC 称呼」（青衣女子 / 白衣少女 / 老掌柜 / 蒙面人 / 掌事太监）。
 *
 * 这类称呼可以入库（有档案就保留，见 `是否应丢弃NPC条目`），但它不是真名：
 * 后续正文揭示真名时必须允许原地 `set 社交[i].姓名 = "真名"`，否则角色会长期显示代称，
 * 或模型另 `push 社交` 建出重复档案。
 *
 * ⚠️ 判定必须排除「姓氏/姓名 + 身份词」的真名式称谓（王掌柜 / 李师兄 / 赵姑娘）——
 * 它们自带个人姓名成分，一旦被当成代称，改名通道就会绕过证据校验覆盖既有 NPC。
 * 因此只认「身份词前缀为空」或「前缀是外观/年龄修饰词」两种形态。
 */
export const 是代称式NPC称呼 = (value: unknown): boolean => {
    if (typeof value !== 'string') return false;
    const name = value.trim().replace(/\s+/gu, '');
    if (!name || Array.from(name).length > 12) return false;
    const 命中身份词 = NPC代称身份词列表
        .filter((token) => name.includes(token))
        .filter((token) => !NPC代称身份词列表.some((other) => other !== token && other.includes(token)));
    // 取最长的结尾身份词，避免「掌事太监」被「太监」截短前缀。
    const 结尾身份词 = 命中身份词
        .filter((token) => name.endsWith(token))
        .sort((left, right) => right.length - left.length)[0];
    if (!结尾身份词) return false;
    const 前缀 = name.slice(0, name.length - 结尾身份词.length);
    if (!前缀) return true;
    if (NPC代称外观词列表.includes(前缀)) return true;
    // 只接受「完整」的单字/多字修饰词本身，不能用前缀匹配：
    // 「老王掌柜」「小李师兄」是姓氏称谓，一旦被当成代称就能绕过改名证据保护。
    return NPC代称单字修饰列表.includes(前缀);
};


/**
 * 势力 / 门派 / 商号 / 家族等「组织名」的线索后缀。
 *
 * 玩家反馈（v2.0.13 真实局）：「四海金行」明明是势力，却被解析成人物进了道友录。
 * 旧逻辑只按「2-4 字中文 + 无噪声」放行，组织名完全能通过。
 *
 * 判定采用后缀分级，真名的误伤面控制到最小：
 *   - 双字组织后缀（3 字起拦）：金行 / 镖局 / 商会 / 皇室 / 世家 / 宗门 …… 真名几乎不会这样结尾；
 *   - 三字强后缀（3 字也拦）：派 / 宗 / 教 / 阁 / 殿 / 寺 / 观 / 庵 / 庙 / 祠 / 陵 / 堡 / 寨 / 宫 / 帮 / 盟 / 门；
 *   - 单字弱后缀（4 字起拦）：行 / 号 / 堂 / 楼 / 会 / 族 / 氏 / 府 / 院 …… 「苏景行」「苏慕堂」这类
 *     3 字真名不会被误判，而「四海金行」「白沙俞氏」「中衍皇室」都能拦下。
 *
 * 误判代价不对称：漏一个组织 = 道友录多一条假 NPC（本次问题）；
 * 误拦一个 3 字真名 = 该占位不补录（正式档案、有对白 / 主要角色 / 队友标记的条目都不受影响）。
 */
const 组织名双字后缀正则 = /(?:金行|银号|商行|商号|钱庄|镖局|镖号|商会|药铺|当铺|酒楼|茶楼|客栈|书院|学宫|世家|皇室|王庭|仙门|宗门|门派|帮派|家族|武馆|马队|船帮|水寨|分舵|总舵|堂口|山庄|钱铺)$/u;
// 强组织后缀：任何前字都按组织处理（云剑宗 / 玄阴阁 / 青竹帮 / 唐门）
const 组织名三字后缀正则 = /(?:派|宗|教|阁|殿|寺|观|庵|庙|祠|陵|堡|寨|宫|帮|盟|门)$/u;
// 弱组织后缀：楼/堂/会既可能是组织（听雨楼 / 聚贤堂 / 同福会）也可能是人名（苏慕堂）。
// 只有首字是常见组织意象字时才判组织，避免把三字姓名整条删掉（CodeRabbit major）。
const 弱组织后缀正则 = /(?:楼|堂|会)$/u;
const 组织意象首字 = new Set('听望醉聚清风雅云月天青翠锦玉宝万德福兴隆盛泰和春明远长乐吉庆祥瑞山海江湖烟雨松竹梅兰'.split(''));
// 复姓：四字名（欧阳明轩 / 上官婉儿）是人物，不能因弱后缀或末字判组织（CodeRabbit major）。
const 常见复姓 = ['欧阳', '司马', '上官', '诸葛', '东方', '南宫', '西门', '独孤', '慕容', '皇甫', '尉迟', '长孙', '宇文', '夏侯', '公孙', '令狐', '端木', '轩辕', '司徒', '申屠'];
const 组织名单字后缀正则 = /(?:行|号|族|氏|府|院|园|斋|轩|局|司|社|团|营|署|衙|栈|驿|塔|岭|洞|窟|城|镇|村|庄|谷|岛|山)$/u;

export const 是否疑似组织名称 = (value: unknown): boolean => {
    if (typeof value !== 'string') return false;
    const name = value.trim().replace(/\s+/gu, '');
    const 长度 = Array.from(name).length;
    if (长度 < 3 || 长度 > 16) return false;
    if (/^(?:他们|她们|我们|你们|众人|对方|此人|那人)/u.test(name)) return false;
    // 「慕容氏守卫」「四海金行掌柜」这类是「组织/家族 + 身份词」的人物称谓，不是组织本体。
    if (NPC代称身份词列表.some((token) => name.endsWith(token))) return false;
    if (组织名双字后缀正则.test(name)) return true;
    if (组织名三字后缀正则.test(name)) return true;
    if (弱组织后缀正则.test(name) && 组织意象首字.has(Array.from(name)[0])) return true;
    if (长度 === 4 && 常见复姓.some((姓) => name.startsWith(姓))) return false;
    return 长度 >= 4 && 组织名单字后缀正则.test(name);
};

// 外文名需要字母边界，避免 Alex 命中 Alexander；中文保留正文连续书写的匹配方式。
export const textMentionsNpcName = (text: string, name: string): boolean => {    const key = normalizeNpcNameKey(name);
    if (!key) return false;
    const source = normalizeNpcNameKey(text);
    if (!isMultilingualNpcName(name)) return source.includes(key);
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\p{Script=Han}|[^\\p{L}\\p{M}\\p{N}'’-])${escaped}(?=$|\\p{Script=Han}|[^\\p{L}\\p{M}\\p{N}'’-])`, 'u').test(source);
};
