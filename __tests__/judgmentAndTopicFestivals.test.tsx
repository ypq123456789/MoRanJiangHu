// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { 规范化可渲染对白日志, 规范化对白日志 } from '../utils/dialogueLogNormalizer';
import { parseStoryRawText } from '../services/ai/storyResponseParser';
import { 解析正文日志文本 } from '../hooks/useGame/bodyPolish';
import { parseJudgmentText, JudgmentRenderer } from '../components/features/Chat/MessageRenderers';
import TurnItem from '../components/features/Chat/TurnItem';
import WorldSettings from '../components/features/Settings/WorldSettings';
import { 获取题材默认节日列表, 是否系统内置默认节日列表, 题材节日列表映射 } from '../data/world';
import { 创建空记忆系统 } from '../hooks/useGame/storyState';
import { 构建系统提示词 } from '../hooks/useGame/systemPromptBuilder';
import type { OpeningConfig } from '../types';

afterEach(() => {
    cleanup();
});

const SAMPLE_SCREENSHOT_LOG = [
    '只借缝隙里漏进来的风声与气机波动去辨识巷外之人的底细与去向。',
    '【判定】[洞察]辨识巷外之人修为与去向｜触发对象 玩家:杨培强｜判定值 7/难度 6｜基础 B(+6,灵觉敏锐与散修经验)｜环境 E(-1,深夜浓雾与木门阻隔)｜状态 S(+1,敛息凝神运功增感)｜幸运 L(+1,巷外之人驻足低语暴露破绽)｜结果=成功\\n【判定】[消耗]云岫引灵诀敛息感知｜触发对象 玩家:杨培强｜消耗 内力-5｜剩余 89｜判定值 7/难度 6｜结果=成功',
    '借着木缝漏出的微光与凝练后的灵觉，雾气笼罩的窄巷景象很快在杨培强感知里清晰起来。'
].join('\n');

describe('判定渲染与拆行兜底', () => {
    it('规范化可渲染对白日志与规范化对白日志会把嵌入旁白与字面\\n的判定拆成独立条目且不合并连续判定', () => {
        const renderable = 规范化可渲染对白日志([{ sender: '旁白', text: SAMPLE_SCREENSHOT_LOG }]);
        expect(renderable).toHaveLength(4);
        expect(renderable[0].sender).toBe('旁白');
        expect(renderable[0].text).toContain('只借缝隙里漏进来的风声');
        expect(renderable[1].sender).toBe('【判定】');
        expect(renderable[1].text).toContain('[洞察]辨识巷外之人修为与去向');
        expect(renderable[2].sender).toBe('【判定】');
        expect(renderable[2].text).toBe('【判定】[消耗]云岫引灵诀敛息感知｜触发对象 玩家:杨培强｜消耗 内力-5｜剩余 89｜判定值 7/难度 6｜结果=成功');
        expect(renderable[3].sender).toBe('旁白');
        expect(renderable[3].text).toContain('借着木缝漏出的微光');
        expect(renderable.some(item => item.text.includes('\\n'))).toBe(false);

        const parsedLogs = 规范化对白日志([{ sender: '旁白', text: SAMPLE_SCREENSHOT_LOG }]);
        expect(parsedLogs).toHaveLength(4);
        expect(parsedLogs[1].sender).toBe('【判定】');
        expect(parsedLogs[2].sender).toBe('【判定】');
    });

    it('parseStoryRawText 与 解析正文日志文本 对字面\\n粘连判定同样拆分为独立判定块', () => {
        const raw = [
            '<thinking>ok</thinking>',
            '<剧情规划>观察巷外</剧情规划>',
            '<变量规划>无</变量规划>',
            '<正文>',
            '【旁白】只借缝隙里漏进来的风声去辨识巷外之人。\\n【判定】[洞察]辨识巷外之人｜触发对象 玩家:杨培强｜判定值 7/难度 6｜结果=成功\\n【判定】[消耗]云岫引灵诀｜触发对象 玩家:杨培强｜消耗 灵力-5｜剩余 89｜判定值 7/难度 6｜结果=成功',
            '【旁白】雾气里的轮廓逐渐清晰。',
            '</正文>',
            '<短期记忆>观察巷外两人动向。</短期记忆>',
            '<命令>[]</命令>',
            '<行动选项>A. 继续观察\nB. 后退避险</行动选项>',
            '<动态世界>无</动态世界>'
        ].join('\n');

        const parsed = parseStoryRawText(raw);
        expect(parsed.logs).toHaveLength(4);
        expect(parsed.logs[1].sender).toBe('【判定】');
        expect(parsed.logs[2].sender).toBe('【判定】');
        expect(parsed.logs[2].text).toContain('消耗 灵力-5｜剩余 89');

        const polished = 解析正文日志文本('【旁白】前文。\n【判定】[洞察]查探｜判定值 7/难度 6｜结果=成功\\n【判定】[消耗]法诀｜消耗 灵力-5｜剩余 89｜判定值 7/难度 6｜结果=成功');
        expect(polished).toHaveLength(3);
        expect(polished[1].sender).toBe('【判定】');
        expect(polished[2].sender).toBe('【判定】');
    });

    it('parseJudgmentText 兼容空格分隔的 消耗/剩余 字段并在 TurnItem 中渲染两张独立判定卡片', () => {
        const parsedCost = parseJudgmentText('【判定】[消耗]云岫引灵诀敛息感知｜触发对象 玩家:杨培强｜消耗 内力-5｜剩余 89｜判定值 7/难度 6｜结果=成功');
        expect(parsedCost.cost).toBe('内力-5');
        expect(parsedCost.remaining).toBe('89');
        expect(parsedCost.narrative).toEqual([]);

        const { container } = render(
            <TurnItem
                turnNumber={1}
                response={{
                    logs: [{ sender: '旁白', text: SAMPLE_SCREENSHOT_LOG }]
                }}
            />
        );

        const cards = container.querySelectorAll('[data-judgment-card="true"]');
        expect(cards).toHaveLength(2);
        expect(screen.getByText('辨识巷外之人修为与去向')).toBeTruthy();
        expect(screen.getByText('云岫引灵诀敛息感知')).toBeTruthy();
        expect(screen.getByText('内力-5')).toBeTruthy();
        expect(screen.getByText('89')).toBeTruthy();

        const narratorBlocks = Array.from(container.querySelectorAll('.narrator-renderer')).map(el => el.textContent || '');
        expect(narratorBlocks.join('\n')).not.toContain('【判定】');
        expect(narratorBlocks.join('\n')).not.toContain('\\n');
    });

    it('JudgmentRenderer 默认收起判定思考，点击后才展开，并在仙侠模式下把旧存档判定内力文案归一化为灵力', () => {
        render(
            <TurnItem
                turnNumber={2}
                openingConfig={{ 题材模式: '仙侠' }}
                response={{
                    logs: [{ sender: '旁白', text: SAMPLE_SCREENSHOT_LOG }],
                    judge_blocks: [{
                        text: '判定目标：敛息探查\n消耗内力5点，防止内力见底。',
                        raw: '判定目标：敛息探查\n消耗内力5点，防止内力见底。'
                    }]
                }}
            />
        );

        // 判定思考默认收起，思考正文初始不可见
        expect(screen.queryByText(/防止灵力见底/)).toBeNull();
        expect(screen.getByText('灵力-5')).toBeTruthy();
        expect(screen.queryByText('内力-5')).toBeNull();

        // 点击「判定思考」后展开并同样完成旧文案归一化
        fireEvent.click(screen.getAllByRole('button', { name: /判定思考/ })[0]);
        expect(screen.getByText(/消耗灵力5点，防止灵力见底/)).toBeTruthy();
    });

    it('仙侠系统提示词向模型注入灵力/神识并兼容旧存档内力兜底，不暴露当前内力', () => {
        const result = 构建系统提示词({
            promptPool: [],
            memoryData: 创建空记忆系统(),
            socialData: [],
            statePayload: {
                角色: {
                    姓名: '林清羽',
                    境界: '炼气三层',
                    境界层级: 3,
                    灵根: '水木双灵根',
                    当前精力: 90,
                    最大精力: 100,
                    当前内力: 89,
                    最大内力: 120,
                    当前灵力: 0,
                    最大灵力: 0
                },
                环境: {},
                世界: {}
            },
            gameConfig: {} as any,
            memoryConfig: {} as any,
            options: {
                openingConfig: { 题材模式: '仙侠' } as OpeningConfig
            },
            worldbooks: [],
            worldEvolutionEnabled: false
        });

        expect(result.systemPrompt).toContain('当前灵力: 89');
        expect(result.systemPrompt).toContain('最大灵力: 120');
        expect(result.systemPrompt).toContain('灵根: 水木双灵根');
        expect(result.systemPrompt).not.toContain('当前内力:');
        expect(result.systemPrompt).not.toContain('最大内力:');
    });

    it('TurnItem 将旧版拆分成两条的同任务【任务完成】与【奖励到账】日志合并渲染为单张奖励卡片', () => {
        const { container } = render(
            <TurnItem
                turnNumber={3}
                response={{
                    logs: [
                        { sender: '奖励', text: '【任务完成】「残卷异动与门外暗窥」已由杨培强确认完成。' },
                        { sender: '奖励', text: '【奖励到账】「残卷异动与门外暗窥」由杨培强发放：下品灵石 +5、阵法熟练度 +15。' }
                    ]
                }}
            />
        );

        const rewardCards = container.querySelectorAll('[data-reward-card="true"]');
        expect(rewardCards).toHaveLength(1);
        expect(screen.getByText('残卷异动与门外暗窥')).toBeTruthy();
        expect(screen.getByText('下品灵石 +5')).toBeTruthy();
        expect(screen.getByText('阵法熟练度 +15')).toBeTruthy();
    });
});

describe('按题材适配的世界节日体系', () => {
    it('7大题材均具备独立节日列表，且非仙侠/非西幻亡灵题材不包含孤魂野鬼与灵异鬼魅描述', () => {
        const groups = Object.keys(题材节日列表映射) as Array<keyof typeof 题材节日列表映射>;
        expect(groups).toEqual(['wuxia', 'xianxia', 'western_fantasy', 'urban_xianxia', 'modern', 'apocalypse', 'infinite']);

        for (const group of ['wuxia', 'modern', 'apocalypse'] as const) {
            const joined = 题材节日列表映射[group].map(item => `${item.名称} ${item.描述} ${item.效果}`).join('\n');
            expect(joined).not.toMatch(/孤魂野鬼|灵异事件|阴祟|鬼门|宗门闭关/);
        }

        const modernJoined = 题材节日列表映射.modern.map(item => `${item.名称} ${item.描述} ${item.效果}`).join('\n');
        expect(modernJoined).toContain('清明小长假');
        expect(modernJoined).toContain('跨年夜');
        expect(modernJoined).not.toMatch(/修行|灵气|内力|大侠/);

        const xianxiaJoined = 题材节日列表映射.xianxia.map(item => `${item.名称} ${item.描述} ${item.效果}`).join('\n');
        expect(xianxiaJoined).toContain('中元鬼门潮');
        expect(xianxiaJoined).toContain('太阴灵华');

        const wfJoined = 题材节日列表映射.western_fantasy.map(item => `${item.名称} ${item.描述} ${item.效果}`).join('\n');
        expect(wfJoined).toContain('圣辉冬幕节');
        expect(wfJoined).toContain('万灵安魂夜');
        expect(wfJoined).not.toMatch(/端午|腊八|春节|花朝节/);
    });

    it('旧版静态15节日预设与系统内置各题材预设均可自动识别，自定义后支持一键恢复题材默认', () => {
        const legacyDefaultFestivals = [
            { id: 'new_year', 名称: '春节', 月: 1, 日: 1, 描述: 'old', 效果: 'old' },
            { id: 'human_day', 名称: '人日', 月: 1, 日: 7, 描述: 'old', 效果: 'old' },
            { id: 'lantern_fest', 名称: '上元节', 月: 1, 日: 15, 描述: 'old', 效果: 'old' },
            { id: 'flower_festival', 名称: '花朝节', 月: 2, 日: 2, 描述: 'old', 效果: 'old' },
            { id: 'qingming', 名称: '清明节', 月: 3, 日: 5, 描述: 'old', 效果: '阴气略重，野外可能遭遇孤魂野鬼。' },
            { id: 'dragon_boat', 名称: '端午节', 月: 5, 日: 5, 描述: 'old', 效果: 'old' },
            { id: 'qixi', 名称: '七夕', 月: 7, 日: 7, 描述: 'old', 效果: 'old' },
            { id: 'ghost_festival', 名称: '中元节', 月: 7, 日: 15, 描述: 'old', 效果: '夜间野外遭遇灵异事件概率提升，胆识判定难度上调。' },
            { id: 'mid_autumn', 名称: '中秋节', 月: 8, 日: 15, 描述: 'old', 效果: 'old' },
            { id: 'double_ninth', 名称: '重阳节', 月: 9, 日: 9, 描述: 'old', 效果: 'old' },
            { id: 'cold_clothes', 名称: '寒衣节', 月: 10, 日: 1, 描述: 'old', 效果: 'old' },
            { id: 'winter_solstice', 名称: '冬至', 月: 11, 日: 22, 描述: 'old', 效果: 'old' },
            { id: 'laba', 名称: '腊八节', 月: 12, 日: 8, 描述: 'old', 效果: 'old' },
            { id: 'little_new_year', 名称: '小年', 月: 12, 日: 23, 描述: 'old', 效果: 'old' },
            { id: 'new_year_eve', 名称: '除夕', 月: 12, 日: 30, 描述: 'old', 效果: 'old' }
        ];
        expect(是否系统内置默认节日列表(legacyDefaultFestivals)).toBe(true);
        expect(是否系统内置默认节日列表(获取题材默认节日列表({ 题材模式: '现代都市' } as OpeningConfig))).toBe(true);

        const customList = [
            { id: 'custom_1', 名称: '玩家自设节', 月: 10, 日: 31, 描述: '自定义测试', 效果: '无' }
        ];
        expect(是否系统内置默认节日列表(customList)).toBe(false);

        const onUpdate = vi.fn();
        render(
            <WorldSettings
                festivals={customList}
                openingConfig={{ 题材模式: '现代都市' } as OpeningConfig}
                onUpdate={onUpdate}
            />
        );
        expect(screen.getByText(/当前题材：现代都市（已自定义）/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '恢复题材默认' }));
        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(是否系统内置默认节日列表(onUpdate.mock.calls[0][0])).toBe(true);
        expect(onUpdate.mock.calls[0][0].some((f: any) => f.名称 === '跨年夜')).toBe(true);
    });

    it('NarratorRenderer 将连续单行旁白按换行自动拆成带段间距的独立段落', () => {
        const multiLineText = [
            '她嘴上虽不服软，身子却挪到了门槛边上。',
            '她从腰间抽出一截削得溜光的窄竹片，顺着靴子边缘狠命刮了两下。',
            '干透的黄泥块啪嗒啪嗒掉在门槛外的石阶缝里。'
        ].join('\n');

        const { container } = render(
            <TurnItem
                turnNumber={3}
                response={{
                    logs: [{ sender: '旁白', text: multiLineText }]
                }}
            />
        );

        const narrator = container.querySelector('.narrator-renderer');
        expect(narrator).toBeTruthy();
        const paragraphs = Array.from(narrator!.querySelectorAll('[data-narrator-paragraph="true"]'));
        expect(paragraphs).toHaveLength(3);
        expect(paragraphs.map(p => p.textContent)).toEqual([
            '她嘴上虽不服软，身子却挪到了门槛边上。',
            '她从腰间抽出一截削得溜光的窄竹片，顺着靴子边缘狠命刮了两下。',
            '干透的黄泥块啪嗒啪嗒掉在门槛外的石阶缝里。'
        ]);
    });
});
