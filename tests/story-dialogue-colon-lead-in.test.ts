import { describe, expect, it } from 'vitest';
import { parseStoryRawText } from '../services/ai/storyResponseParser';
import { 规范化可渲染对白日志, 无名说话人占位 } from '../utils/dialogueLogNormalizer';

// 取自玩家上报的真实回合：模型没给说话人标签，而是写成“【旁白】某人赔笑着传上：”加下一行裸引号台词。
const 店小二引导 = '那是一张沉重的榆木八仙桌被外力硬生生掀翻倒地的声音，伴随着粗瓷大碗碎裂的脆响与几声惊慌失措的呼喊，在寂静的雨夜中显得格外刺耳。紧接着，店小二那带着颤抖与哭腔的赔笑声透过楼板微弱传上：';
const 店小二台词 = '“哎哟……几位仙爷，几位仙爷息怒！小店规规矩矩做买卖，每月例钱都按时交到分号账上，这天字号房住的可都是登过名册的贵客……”';
const 冷笑引导 = '大堂内随之响起一声冷厉低沉的冷笑，打断了小二的告饶：';
const 冷笑台词 = '“少废话！赵总管有令，搜查私通魔宗的潜逃要犯。今夜客栈里所有住客，一律扣在房内验身验储物袋。胆敢藏匿阻拦者，按同谋论处，当场废去修为！”';
const 正文响应 = (...lines: string[]) => ['<正文>', ...lines, '</正文>', '<短期记忆>搜查。</短期记忆>'].join('\n');
const 真实回合正文 = () => 正文响应('【旁白】' + 店小二引导, '【旁白】' + 店小二台词, '【旁白】' + 冷笑引导, '【旁白】' + 冷笑台词);

describe('冒号引导句后的裸引号台词', () => {
    it('旧存档显示时把台词从旁白里拆出来：叫得出身份的用身份称呼，叫不出的用占位标签', () => {
        const merged = { sender: '旁白', text: [店小二引导, 店小二台词, '', 冷笑引导, 冷笑台词].join('\n') };
        expect(规范化可渲染对白日志([merged])).toEqual([
            { sender: '旁白', text: 店小二引导 },
            { sender: '店小二', text: 店小二台词 },
            { sender: '旁白', text: 冷笑引导 },
            { sender: 无名说话人占位, text: 冷笑台词 }
        ]);
    });

    it('新回合解析时只接回叫得出身份的说话人，不往存档里写占位标签', () => {
        expect(parseStoryRawText(真实回合正文()).logs).toEqual([
            { sender: '旁白', text: 店小二引导 },
            { sender: '店小二', text: 店小二台词 },
            { sender: '旁白', text: `${冷笑引导}\n${冷笑台词}` }
        ]);
    });

    it('严格对白校验指出没标说话人的整行引号台词', () => {
        expect(() => parseStoryRawText(真实回合正文(), { validateDialogueFormat: true }))
            .toThrow('正文第2行的引号台词写在【旁白】行内，没有标明说话人');
    });

    it('已出场人物由引导句接回名字，多人出现时取最靠近冒号的那位', () => {
        const raw = 正文响应(
            '【俞月荷】“云中镇今晚的气息不对。”',
            '【旁白】俞月荷刚要开口，赵三金在楼梯口冷笑道：',
            '【旁白】“都别动，挨个验身。”'
        );
        expect(parseStoryRawText(raw).logs.slice(1)).toEqual([
            { sender: '旁白', text: '俞月荷刚要开口，赵三金在楼梯口冷笑道：' },
            { sender: '赵三金', text: '“都别动，挨个验身。”' }
        ]);
    });

    it('被打断的人不是冒号后那句台词的说话人', () => {
        const raw = 正文响应('【旁白】赵三金打断了俞月荷的争辩：', '【旁白】“少废话，交出储物袋。”');
        expect(parseStoryRawText(raw).logs).toEqual([
            { sender: '旁白', text: '赵三金打断了俞月荷的争辩：\n“少废话，交出储物袋。”' }
        ]);
    });

    it.each([
        ['【旁白】石碑上刻着一行字：', '【旁白】“云中镇往南三十里。”'],
        ['【旁白】你想起师父临别的话：', '【旁白】“天机不可泄露。”'],
        ['【旁白】门被一脚踹开。', '【旁白】“砰”的一声，门板撞在墙上。'],
        ['【旁白】俞月荷看了一眼匾额。', '【旁白】“四海客栈”四个字已经褪了色。'],
        ['【旁白】俞月荷按着剑诀低声念出：', '【旁白】“风来。”'],
        ['【旁白】衙役展开告示高声宣读：', '【旁白】“今夜全城宵禁，闲杂人等不得出门。”']
    ])('题字、回忆转述、念诀宣读、拟声与引用字词不当作对白 (%s)', (...lines: string[]) => {
        for (const validateDialogueFormat of [false, true]) {
            const logs = parseStoryRawText(正文响应(...lines), { validateDialogueFormat }).logs;
            expect(logs.every(log => log.sender === '旁白')).toBe(true);
            expect(规范化可渲染对白日志(logs).every(log => log.sender === '旁白')).toBe(true);
        }
    });
});

describe('无名角色用身份称呼署名', () => {
    it.each(['店小二', '灰衣壮汉', '领头修士', '黑衣修士'])('【%s】后紧跟引号台词时识别为说话人', (name) => {
        const logs = [{ sender: name, text: '“把灵石交出来！”' }];
        expect(parseStoryRawText(正文响应(`【${name}】“把灵石交出来！”`)).logs).toEqual(logs);
        expect(规范化可渲染对白日志(logs)).toEqual(logs);
    });

    it.each(['带来的感觉', '他摇头', '声音', '门规戒律', '窗外灯火'])('不是人物称呼的【%s】仍留在旁白里', (label) => {
        expect(parseStoryRawText(正文响应(`【${label}】“把灵石交出来！”`)).logs)
            .toEqual([{ sender: '旁白', text: `【${label}】“把灵石交出来！”` }]);
    });

    it('身份称呼后不是引号台词时不放行', () => {
        expect(parseStoryRawText(正文响应('【店小二】端着托盘从楼梯口探出头来。')).logs)
            .toEqual([{ sender: '旁白', text: '【店小二】端着托盘从楼梯口探出头来。' }]);
    });

    it('存档重新渲染时身份称呼说话人保持为角色，集体称呼仍留在旁白', () => {
        const stored = [
            { sender: '店小二', text: '“客官恕罪！”' },
            { sender: '众人', text: '“让开让开！”' }
        ];
        expect(规范化可渲染对白日志(stored)).toEqual([
            { sender: '店小二', text: '“客官恕罪！”' },
            { sender: '旁白', text: '“让开让开！”' }
        ]);
    });

    it('文章优化剥离引号后重新渲染，无名龙套说话人（如灰衣壮汉、血煞盟帮众）不退回旁白', () => {
        const afterPolish = [
            { sender: '旁白', text: '隔着湿冷的柴门，两道唾骂声穿透进来。' },
            { sender: '血煞盟帮众', text: '呸！这破烂西街全是穷酸等死的叫花子！' },
            { sender: '灰衣壮汉', text: '少废话，先搜这间破柴房！' }
        ];
        expect(规范化可渲染对白日志(afterPolish)).toEqual(afterPolish);
    });

    it('严格对白校验拦截混在【旁白】里的裸口语台词，同时不误伤第二人称心里盘算', () => {
        const unquotedSpeechInNarrator = 正文响应(
            '【旁白】隔着湿冷的柴门，两道肆无忌惮的唾骂声压着雨点穿透进来。',
            '【旁白】呸！这破烂西街全是穷酸等死的叫花子，哪来二两油水？'
        );
        expect(() => parseStoryRawText(unquotedSpeechInNarrator, { validateDialogueFormat: true }))
            .toThrow('口语台词写在【旁白】行内');

        const innerMonologue = 正文响应(
            '【旁白】冷风顺着门缝往裤脚里钻，冻得人直缩脖子。',
            '【旁白】这茶钱都敢多算我两文，真当外乡人好糊弄。'
        );
        expect(parseStoryRawText(innerMonologue, { validateDialogueFormat: true }).logs).toHaveLength(1);
    });
});
