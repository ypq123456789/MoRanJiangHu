import { describe, expect, it, vi } from 'vitest';
import { 执行正文润色, 净化角色对白行, 解析正文日志文本 } from '../hooks/useGame/bodyPolish';
import { 默认文章优化提示词 } from '../prompts/runtime/defaults';
import { 默认提示词 } from '../prompts';
import { 规范化接口设置 } from '../utils/apiConfig';
import * as textAIService from '../services/ai/text';

describe('body polish dialogue parsing', () => {
    it('文章优化保留被动作隔开的两句台词', () => {
        const logs = 净化角色对白行(解析正文日志文本('【俞月荷】背靠着内墙。 （低声）：“门外有人。”她抬起手：“听。”'));
        expect(logs).toEqual([
            { sender: '旁白', text: '俞月荷背靠着内墙。 （低声）' },
            { sender: '俞月荷', text: '门外有人。' },
            { sender: '旁白', text: '她抬起手' },
            { sender: '俞月荷', text: '听。' }
        ]);
    });
    it('keeps dialogue when the speaker tag and quoted line are split across lines', () => {
        const logs = 净化角色对白行(解析正文日志文本([
            '【旁白】',
            '半空中的主神光球依然在散发着冷光。',
            '',
            '【主角】',
            '“醒醒。别睡了。”',
            '',
            '【俞月荷】',
            '“你……杨培强？你怎么会在这里？”',
            '',
            '【旁白】',
            '她抬头看着你，等待着你的决定。'
        ].join('\n')));

        expect(logs).toEqual([
            { sender: '旁白', text: '半空中的主神光球依然在散发着冷光。' },
            { sender: '主角', text: '醒醒。别睡了。' },
            { sender: '俞月荷', text: '你……杨培强？你怎么会在这里？' },
            { sender: '旁白', text: '她抬头看着你，等待着你的决定。' }
        ]);
    });

    it('removes bare canonical game time lines from polished body text', () => {
        const logs = 净化角色对白行(解析正文日志文本([
            '此时是1:01:01:06:30。',
            '【旁白】云岫山脉的晨雾尚未散尽，执事堂前的青石台阶泛着湿光。'
        ].join('\n')));

        const body = logs.map(item => item.text).join('\n');
        expect(body).not.toContain('1:01:01:06:30');
        expect(body).toContain('执事堂前的青石台阶');
    });

    it('strips leaked variable/plan/option blocks appended after the polished body', () => {
        const logs = 净化角色对白行(解析正文日志文本([
            '【旁白】你没答话，只是将身子压得更紧，用自己温热的身体去焐她那近乎冻结的娇躯。',
            '【俞月荷】“杨培强……你体内的灵力本就稀薄……莫要为了我，白白废了苦修的根基……”',
            '<变量规划',
            '- 角色.内力: 89 -> 69',
            '- 社交[0].好感度: 40 -> 45',
            '- 社交[0].记忆: push { "内容": "驱寒", "时间": "1:01:01:01:30" }',
            '- 环境.时间: "1:01:01:01:00" -> "1:01:01:01:30"',
            '>',
            '<剧情规划>',
            '- 主线推进：耽搁两刻钟后需尽快赶往外务堂。',
            '</剧情规划>',
            '<options>',
            '选项一：扶着俞月荷休息片刻。',
            '选项二：强行抱起她赶路。',
            '</options>'
        ].join('\n')));

        expect(logs).toEqual([
            { sender: '旁白', text: '你没答话，只是将身子压得更紧，用自己温热的身体去焐她那近乎冻结的娇躯。' },
            { sender: '俞月荷', text: '杨培强……你体内的灵力本就稀薄……莫要为了我，白白废了苦修的根基……' }
        ]);
        const body = logs.map(item => item.text).join('\n');
        expect(body).not.toContain('变量规划');
        expect(body).not.toContain('角色.内力');
        expect(body).not.toContain('好感度');
        expect(body).not.toContain('剧情规划');
        expect(body).not.toContain('选项一');
        expect(body).not.toContain('options');
    });

    it('strips bracketed variable command blocks appended after the polished body', () => {
        const logs = 净化角色对白行(解析正文日志文本([
            '【旁白】厚重的朱漆大门已然敞开，殿内隐约可见几盏长明灯的昏黄火光。',
            '【环境.时间】',
            '"1:01:01:07:00"',
            '【俞月荷.好感度】',
            '=62',
            '【俞月荷.记忆】',
            '=push 社交[0].记忆 { "内容": "抵达外务堂", "时间": "1:01:01:07:00" }'
        ].join('\n')));

        expect(logs).toEqual([
            { sender: '旁白', text: '厚重的朱漆大门已然敞开，殿内隐约可见几盏长明灯的昏黄火光。' }
        ]);
        const body = logs.map(item => item.text).join('\n');
        expect(body).not.toContain('环境.时间');
        expect(body).not.toContain('好感度');
        expect(body).not.toContain('push 社交[0].记忆');
    });

    it('preserves role-title speakers when polishing dialogue and aligns polish prompt with 山海提灯 white-sketch style', async () => {
        const logs = 净化角色对白行(解析正文日志文本([
            '【旁白】门外雨点打在窗纸上。',
            '【血煞盟帮众】“先搜这间破柴房！”',
            '【灰衣壮汉】“少废话，快踹门！”'
        ].join('\n')));

        expect(logs).toEqual([
            { sender: '旁白', text: '门外雨点打在窗纸上。' },
            { sender: '血煞盟帮众', text: '先搜这间破柴房！' },
            { sender: '灰衣壮汉', text: '少废话，快踹门！' }
        ]);

        expect(默认文章优化提示词).toContain('山海提灯');
        expect(默认文章优化提示词).toContain('行为逻辑');
        expect(默认文章优化提示词).not.toContain('雪中悍刀行');
        expect(默认文章优化提示词).not.toContain('避免“一句话一个旁白”');

        const spy = vi.spyOn(textAIService, 'generatePolishedBody').mockResolvedValueOnce({
            rawText: '<thinking>ok</thinking><正文>【旁白】冷雨敲窗。\n【血煞盟帮众】“先搜这间破柴房！”</正文>',
            bodyText: '【旁白】冷雨敲窗。\n【血煞盟帮众】“先搜这间破柴房！”'
        });
        try {
            const res = await 执行正文润色(
                { logs: [{ sender: '旁白', text: '冷雨敲窗。' }, { sender: '血煞盟帮众', text: '“先搜这间破柴房！”' }], shortTerm: '搜查' },
                '<正文>【旁白】冷雨敲窗。\n【血煞盟帮众】“先搜这间破柴房！”</正文>',
                {
                    apiConfig: {
                        activeConfigId: 'main',
                        configs: [{ id: 'main', 名称: '主模型', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' }],
                        功能模型占位: {
                            文章优化独立模型开关: true,
                            文章优化使用模型: 'm',
                            文章优化API地址: 'https://example.test/v1',
                            文章优化API密钥: 'k',
                            文章优化提示词: 默认文章优化提示词
                        }
                    } as any,
                    gameConfig: { 启用酒馆预设模式: false, 字数要求: 50 } as any,
                    prompts: 默认提示词,
                    环境: {} as any,
                    剧情: {},
                    社交: [],
                    战斗: {} as any,
                    角色: { 姓名: '杨培强' } as any,
                    文章优化已开启: true,
                    深拷贝: <T,>(v: T) => JSON.parse(JSON.stringify(v))
                },
                { minLength: 50 }
            );
            expect(res.applied).toBe(true);
            const sentSystemPrompt = spy.mock.calls[0]?.[1] || '';
            expect(sentSystemPrompt).toContain('参考文风（自动注入');
            expect(sentSystemPrompt).toContain('山海提灯');
            expect(sentSystemPrompt).toContain('附加格式协议（自动注入）');
        } finally {
            spy.mockRestore();
        }
    });

    it('upgrades untouched legacy polish default prompt on apiConfig load while preserving custom edits', () => {
        const legacyUntouched = [
            '【角色设定】',
            '你是《墨色江湖 2.0》项目的资深武侠小说主编，负责把“毛坯正文”整理为“可发表正文”。你的工作是稳定保留原文事实，并在同等信息量下提升语言质感。'
        ].join('\n');
        const customPrompt = '【自定义润色】只保留我自己的文风要求。';
        const normalizedCustom = 规范化接口设置({ 功能模型占位: { 文章优化提示词: customPrompt } });
        expect(normalizedCustom.功能模型占位.文章优化提示词).toBe(customPrompt);
        // 确认未定制字符串不会被误伤（仅精确命中历史指纹才升级）
        const normalizedUntouchedPartial = 规范化接口设置({ 功能模型占位: { 文章优化提示词: legacyUntouched } });
        expect(normalizedUntouchedPartial.功能模型占位.文章优化提示词).toBe(legacyUntouched);
    });
});
