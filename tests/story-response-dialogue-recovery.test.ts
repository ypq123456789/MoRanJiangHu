import { describe, expect, it } from 'vitest';
import { parseStoryRawText } from '../services/ai/storyResponseParser';
import { 规范化可渲染对白日志 } from '../utils/dialogueLogNormalizer';

const 续说旁白 = '宁中则说着，眼波流转着落回你脸上，微微侧身让出一条通往山门石阶的道来，语气平静坦然得就像再寻常不过的待客之道，';
const 续说对白 = '“至于这外头的货车，留着小苑和苏姑娘一道清点搬进前院库房便成。”';
const 开场对白 = '“请进。”';
const 正文响应 = (...lines: string[]) => ['<正文>', ...lines, '</正文>', '<短期记忆>入山。</短期记忆>'].join('\n');
const 正确日志 = [
    { sender: '宁中则', text: 开场对白 },
    { sender: '旁白', text: 续说旁白 },
    { sender: '宁中则', text: 续说对白 }
];

describe('旁白中有明确归属的续说', () => {
    it.each(['【旁白】', ''])('普通解析和严格重解析均恢复已出场人物的原话，保留动作与原标点 (%s)', (tag) => {
        const raw = 正文响应('【宁中则】' + 开场对白, tag + 续说旁白 + 续说对白 + '<!-- 依据Prism_Deep要求：隐藏生成注记 -->');
        for (const validateDialogueFormat of [false, true]) {
            expect(parseStoryRawText(raw, { validateDialogueFormat }).logs).toEqual(正确日志);
        }
    });

    it('旧存档再次显示时执行相同的保守拆分', () => {
        expect(规范化可渲染对白日志([正确日志[0], { sender: '旁白', text: 续说旁白 + 续说对白 }])).toEqual(正确日志);
        expect(规范化可渲染对白日志(正确日志)).toEqual(正确日志);
    });

    it('未确认的续说只提示句首有依据的宁中则', () => {
        expect(() => parseStoryRawText(正文响应('【旁白】' + 续说旁白 + 续说对白), { validateDialogueFormat: true }))
            .toThrow('疑似角色「宁中则」');
    });

    it.each(['“请进。”', '「请进。」', '"请进。"'])('普通叙述中引用的字词保留原文，不把道或微微认成说话证据 (%s)', (quote) => {
        const text = '她微微侧身，看向门上刻着的待客之道，' + quote;
        expect(parseStoryRawText(正文响应('【旁白】' + text), { validateDialogueFormat: true }).logs)
            .toEqual([{ sender: '旁白', text }]);
    });

    it('续说中另一个人接话时，严格校验指出真正接话的人', () => {
        const text = '宁中则说着，岳不群走上前，沉声道：“且慢。”';
        expect(() => parseStoryRawText(正文响应('【宁中则】' + 开场对白, '【旁白】' + text), { validateDialogueFormat: true }))
            .toThrow('疑似角色「岳不群」');
    });

    it('仍接受已经声明的同名昵称和清晰发言标签', () => {
        const raw = 正文响应('【微微】“天色不早了。”', '【旁白】微微说着，转身让开了路，“快走吧。”');
        expect(parseStoryRawText(raw, { knownSpeakers: ['微微'], validateDialogueFormat: true }).logs).toEqual([
            { sender: '微微', text: '“天色不早了。”' },
            { sender: '旁白', text: '微微说着，转身让开了路，' },
            { sender: '微微', text: '“快走吧。”' }
        ]);
    });

    it.each(['指向写着“正气堂”的匾额。', '目光落在匾额上写着的三个字，“正气堂”。'])('同一人说着话时提到的题字仍完整保留在旁白 (%s)', (inscription) => {
        const text = '宁中则说着，' + inscription;
        expect(parseStoryRawText(正文响应('【宁中则】' + 开场对白, '【旁白】' + text), { validateDialogueFormat: true }).logs)
            .toEqual([正确日志[0], { sender: '旁白', text }]);
    });

    it.each([
        '目光落在门外，眼神里映着“山河无恙”四个字。',
        '目光落在门外，眼神里映着，“山河无恙”四个字。',
        '目光一顿，“山河无恙”四个字跃入眼帘。',
        '目光一顿，“山河无恙”的字样依然清晰。',
        '目光一顿，“山河无恙！”这四个字跃入眼帘。'
    ])('续说动作中的引文仍与解释它的余文同属旁白（%s）', (description) => {
        const text = '宁中则说着，' + description;
        const expected = [正确日志[0], { sender: '旁白', text }];
        expect(parseStoryRawText(正文响应('【宁中则】' + 开场对白, '【旁白】' + text), { validateDialogueFormat: true }).logs).toEqual(expected);
        expect(规范化可渲染对白日志(expected)).toEqual(expected);
    });

    it.each(['“请进。”', '“请进”'])('续说原话结束后另接独立动作仍由严格校验指出混写（%s）', (speech) => {
        const text = '宁中则说着，目光一顿，' + speech + '她转身推开山门。';
        expect(() => parseStoryRawText(正文响应('【宁中则】' + 开场对白, '【旁白】' + text), { validateDialogueFormat: true }))
            .toThrow('疑似角色「宁中则」');
    });

    it('连续两人发言时不把下一句的署名倒算到上一句', () => {
        const text = '宁中则说道：“请进。”岳不群说道：“慢着。”';
        expect(() => parseStoryRawText(正文响应('【旁白】' + text), { validateDialogueFormat: true }))
            .toThrow('疑似角色「宁中则」');
        expect(规范化可渲染对白日志([{ sender: '旁白', text }])).toEqual([{ sender: '旁白', text }]);
    });

    it.each(['门上刻着“正气堂”，', '门上刻着「正气堂」，桌上写着“入内请静”，'])('扫描题字后的直接引语，全部题字与标点都留在旁白 (%s)', (inscription) => {
        const before = inscription + '宁中则说道：';
        const text = before + '“请进。”';
        const raw = 正文响应('【旁白】' + text);
        expect(() => parseStoryRawText(raw, { validateDialogueFormat: true })).toThrow('疑似角色「宁中则」');
        const expected = [{ sender: '旁白', text: before }, { sender: '宁中则', text: '“请进。”' }];
        expect(parseStoryRawText(raw).logs).toEqual(expected);
        expect(规范化可渲染对白日志([{ sender: '旁白', text }])).toEqual(expected);
    });

    it('跳过整个题字及其内层引号，不从题字中找说话人', () => {
        const before = '门上刻着「待客须记宁中则说道：“坐。”」，岳不群接道：';
        const text = before + '“且慢。”';
        expect(parseStoryRawText(正文响应('【旁白】' + text)).logs)
            .toEqual([{ sender: '旁白', text: before }, { sender: '岳不群', text: '“且慢。”' }]);
    });

    it.each(['转身时岳不群忽然喊道', '抬手之际岳不群突然问道'])('动作期间另有具名人物发声，严格校验指出接话人 (%s)', (interruption) => {
        const text = '宁中则说着，' + interruption + '：“且慢！”';
        const raw = 正文响应('【宁中则】' + 开场对白, '【旁白】' + text);
        expect(() => parseStoryRawText(raw, { validateDialogueFormat: true })).toThrow('疑似角色「岳不群」');
        expect(parseStoryRawText(raw).logs.filter(log => log.sender === '宁中则')).toEqual([正确日志[0]]);
    });

    it('动作中有人插话但无法确定身份时，保留原叙述', () => {
        const text = '宁中则说着，回头时有人忽然喊道：“且慢！”';
        const raw = 正文响应('【宁中则】' + 开场对白, '【旁白】' + text);
        expect(parseStoryRawText(raw, { validateDialogueFormat: true }).logs).toEqual([正确日志[0], { sender: '旁白', text }]);
    });

    it('人物只作为被看向的对象时，续说的台词仍归原说话人', () => {
        const before = '宁中则说着，回头望向岳不群，语气依旧平静，';
        const raw = 正文响应('【宁中则】' + 开场对白, '【旁白】' + before + '“请坐。”');
        expect(parseStoryRawText(raw, { validateDialogueFormat: true }).logs)
            .toEqual([正确日志[0], { sender: '旁白', text: before }, { sender: '宁中则', text: '“请坐。”' }]);
    });

    it('无主语动作与下一行口语相邻时不凭动作修饰词造人', () => {
        const text = '微微转身，望向山门。\n“请进。”';
        expect(parseStoryRawText(正文响应(text), { validateDialogueFormat: true }).logs).toEqual([{ sender: '旁白', text }]);
    });

    it('上一行台词没有引号时，后续独立的续说叙述仍可拆分', () => {
        expect(parseStoryRawText(正文响应('【宁中则】请进。', 续说旁白 + 续说对白), { validateDialogueFormat: true }).logs)
            .toEqual([{ sender: '宁中则', text: '请进。' }, ...正确日志.slice(1)]);
    });

    it('真名后置时，保留原对白和交代说话人的原句', () => {
        const text = '「请进。」宁中则说道，转身让开山门。';
        expect(规范化可渲染对白日志([{ sender: '旁白', text }])).toEqual([
            { sender: '宁中则', text: '「请进。」' },
            { sender: '旁白', text: '宁中则说道，转身让开山门。' }
        ]);
    });

    it.each(['唤道', '骂道', '应道', '接道'])('保留明确的既有言说谓语及其前置、后置署名（%s）', (verb) => {
        expect(() => parseStoryRawText(正文响应('【旁白】宁中则' + verb + '：‘小心。’'), { validateDialogueFormat: true }))
            .toThrow('疑似角色「宁中则」');
        expect(规范化可渲染对白日志([{ sender: '旁白', text: '「小心。」宁中则' + verb + '。' }])).toEqual([
            { sender: '宁中则', text: '「小心。」' }, { sender: '旁白', text: '宁中则' + verb + '。' }
        ]);
    });

    it.each([['散修首领', '喝道'], ['阿紫', '问道'], ['叶青', '压低声音说道']])('直接引语仍提示有依据的未标注人物 %s', (name, predicate) => {
        expect(() => parseStoryRawText(正文响应('【旁白】' + name + predicate + '：“小心。”'), { validateDialogueFormat: true }))
            .toThrow('疑似角色「' + name + '」');
    });

    it('仅以角色名单确认时，XML 与 JSON 的同一段旁白都能归属', () => {
        const text = 续说旁白 + 续说对白;
        const options = { knownSpeakers: ['宁中则'], enableTagRepair: false };
        expect(parseStoryRawText(正文响应('【旁白】' + text), options).logs).toEqual(正确日志.slice(1));
        expect(parseStoryRawText(JSON.stringify({ logs: [{ sender: '旁白', text }] }), options).logs).toEqual(正确日志.slice(1));
    });
});

describe('开局正文对白兜底恢复', () => {
    it('主剧情严格模式检测到无标签台词时触发重试错误', () => {
        const raw = `
<正文>
俞月荷将长剑归鞘，发出“咔”的一声轻响。
我们昨天打听到的消息，万宝商会的飞舟后天就会途经苍龙岭。如果我们想搭乘飞舟去中州，今天必须凑齐足够的下品灵石。
</正文>
<短期记忆>开局。</短期记忆>
`;

        expect(() => parseStoryRawText(raw, { validateDialogueFormat: true })).toThrow('对白没有使用【角色名】标签');
    });

    it('把无角色标签但紧邻人物动作的口语段保留为旁白，等待局部修复器处理', () => {
        const raw = `
<正文>
俞月荷将长剑归鞘，发出“咔”的一声轻响。
我们昨天打听到的消息，万宝商会的飞舟后天就会途经苍龙岭。如果我们想搭乘飞舟去中州，今天必须凑齐足够的下品灵石。
杨培强走到桌旁，给自己倒了一杯昨夜剩下的冷茶。
昨天在黑市，我看到有人悬赏一株蛇涎草，价格刚好是三十块下品灵石。地点就在苍龙岭外围的瘴气林。
</正文>
<短期记忆>开局。</短期记忆>
`;

        const parsed = parseStoryRawText(raw);
        expect(parsed.logs).toEqual([{
            sender: '旁白',
            text: '俞月荷将长剑归鞘，发出“咔”的一声轻响。\n我们昨天打听到的消息，万宝商会的飞舟后天就会途经苍龙岭。如果我们想搭乘飞舟去中州，今天必须凑齐足够的下品灵石。\n杨培强走到桌旁，给自己倒了一杯昨夜剩下的冷茶。\n昨天在黑市，我看到有人悬赏一株蛇涎草，价格刚好是三十块下品灵石。地点就在苍龙岭外围的瘴气林。'
        }]);
    });

    it('保留明确叙事段，不把普通旁白误拆成角色对白', () => {
        const raw = `
<正文>
山风穿过苍龙岭，薄雾从树梢间缓缓落下。
远处的商队灯火明灭，像一串被夜色压低的星。
</正文>
<短期记忆>无。</短期记忆>
`;

        const parsed = parseStoryRawText(raw);
        expect(parsed.logs).toHaveLength(1);
        expect(parsed.logs[0].sender).toBe('旁白');
        expect(parsed.logs[0].text).toContain('山风穿过苍龙岭');
    });
});
