import { 是否可推断人物主语 } from './dialogueSpeakerGuard';

const 明确言说动词 = /[说问答回喊喝笑叹唤骂应接]道|回答|反问|接话|补充道?|解释道?|提醒道?|吩咐道?|开口|说|问|答|喊|喝|唤|骂/u;
const 言说谓语 = new RegExp('^(?:又|却|忽然|突然|接着|继续|抬眼|笑着|压低声音|放低声音|[轻低沉冷温朗厉柔高小大]声|淡淡地|缓缓地|开口)*(?:' + 明确言说动词.source + '|道)$', 'u');
const 言说动词收尾 = new RegExp('(?:' + 明确言说动词.source + ')$', 'u');
const 人物动作 = /^(?:正(?:在)?|又)?(?:负手|收剑|抬眼|抬头|转身|回身|侧身|点头|摇头|皱眉|站在|走上前|走到|放下|拿起|看向|望向|伸手|握住|扶住|拱手|垂眼|低头|压低声音)/u;
const 续说谓语 = /^(?:说着|接着说|接着说道|继续说|继续说道)$/u;
// 只越过能承接同一人物的动作或神态。新主语、题字等来源不明的引文都留给上层处理。
const 延续动作 = /^(?:(?:又|微微|轻轻|缓缓|略微)?(?:侧身|转身|抬手|抬眼|垂眼|回头|点头|摇头|伸手|望向|看向|让开)|眼波|目光|眼神|神色|眉眼|语气|声音|话音|嗓音)/u;
const 引号配对: Record<string, string> = { '“': '”', '‘': '’', '"': '"', '「': '」', '『': '』' };
const 开引号 = /[“‘"「『]/u;
const 引用字词 = /(?:刻着|写着|题着|写的是|名为|题为)/u;
const 引文后的名词成分 = /^(?:的|(?:这|那)?[一二两三四五六七八九十百千\d几]+(?:个?字|个?词|句话?|行字)|[这那](?:些字|句话|个词))/u;

const 提取谓语主语 = (clause: string, predicate: RegExp, confirmed: Set<string>): string => {
    // 仅考虑紧邻谓语的分句主语；标签可使用昵称或外文名，散文中的未知姓名需要额外的姓氏依据。
    for (let end = 1; end < clause.length && end <= 64; end++) {
        if (!predicate.test(clause.slice(end).trimStart())) continue;
        const name = clause.slice(0, end).trimEnd();
        if (是否可推断人物主语(name, confirmed)) return name;
    }
    return '';
};

const 动作时间后的主句 = (clause: string): string | undefined => {
    const action = clause.match(延续动作);
    return action && clause.slice(action[0].length).match(/^(?:的时候|的同时|之时|之际|时|后)(.+)$/u)?.[1] || undefined;
};

const 识别本段引号归属 = (line: string, start: number, end: number, previousEnd: number, confirmed: Set<string>) => {
    const before = line.slice(0, start);
    const after = line.slice(end + 1);
    const quote = line.slice(start, end + 1);
    // 句号和换行结束语法联系，不从另一句话借用主语。
    const sentence = line.slice(previousEnd, start).split(/[。！？!?；;\n]/u).pop()?.trim() || '';
    const clauses = sentence.replace(/[：:,，]\s*$/u, '').split(/[，,]/u).map(part => part.trim());
    const last = clauses[clauses.length - 1];
    const previous = clauses[clauses.length - 2] || '';
    const followingClause = after.trimStart().split(/[。！？!?；;，,：:\n]/u)[0].trim();
    // 后面还有一段直接引语时，第二个角色署名可能引出下一句。
    const following = !开引号.test(after) && !言说谓语.test(followingClause) && (!before.trim() || /[。！？!?：:，,]\s*$/u.test(before))
        ? 提取谓语主语(followingClause, 言说谓语, confirmed) : '';

    const continuing = 提取谓语主语(clauses[0], 续说谓语, confirmed);
    if (continuing && /[，,：:]\s*$/u.test(before) && !引用字词.test(last) && clauses.slice(1).every(part =>
        延续动作.test(part) && !言说动词收尾.test(part) && !(动作时间后的主句(part) && part.endsWith('道'))
    )) {
        if (following && following !== continuing) return null;
        const tail = after.trimStart();
        if (tail && !following) {
            // “山河无恙”四个字是同一个名词短语。独立对白有自己的句末标点，或由后面的主谓动作开出新句。
            if (引文后的名词成分.test(tail)) return null;
            if (!/[。！？!?…]$/u.test(quote.slice(1, -1).trimEnd())) {
                const startsAction = /^[他她你我]/u.test(tail) && 人物动作.test(tail.slice(1));
                if (!startsAction && !提取谓语主语(tail, 人物动作, confirmed)) return null;
            }
        }
        // 单一闭合引文必须位于行尾。引号内再次引用、行尾另有角色或出现题字时不自动归属。
        const recover = confirmed.has(continuing) && !after.trim() && !开引号.test(quote.slice(1, -1));
        return { speaker: continuing, before, quote, after, recover, display: recover };
    }

    // “待客之道”的“道”不构成言说谓语；裸谓语分句只承接紧邻的人物动作。
    const mainClause = 动作时间后的主句(last) || last;
    const direct = /之道$/u.test(mainClause) ? '' : 提取谓语主语(mainClause, 言说谓语, confirmed);
    const speaker = 言说谓语.test(last) ? 提取谓语主语(previous, 人物动作, confirmed) : direct;
    if (speaker && following && speaker !== following) return null;
    if (following) return { speaker: following, before, quote, after, recover: false, display: true };
    const display = Boolean(direct && previousEnd > 0 && /[：:]\s*$/u.test(before));
    return speaker ? { speaker, before, quote, after, recover: false, display } : null;
};

export const 识别旁白引号归属 = (line: string, confirmed: Set<string>) => {
    const closers: string[] = [];
    let start = -1;
    let previousEnd = 0;
    // 逐一检查完整的外层引号，题字和嵌套引文的内容不能充当下一段引语的署名。
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && line[i - 1] === '\\') continue;
        if (ch === closers[closers.length - 1]) {
            closers.pop();
            if (closers.length) continue;
            if (i > start + 1) {
                const attribution = 识别本段引号归属(line, start, i, previousEnd, confirmed);
                if (attribution) return attribution;
            }
            previousEnd = i + 1;
        } else if (引号配对[ch]) {
            if (!closers.length) start = i;
            closers.push(引号配对[ch]);
        }
    }
    return null;
};
