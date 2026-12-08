import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { 净化2_0酒馆预设, 过滤非场景世界书, 构建2_0写作规则池 } from '../engine/storyV2/promptFiltering';
import { 过滤并精简V2行动选项, 渲染开局回合V2, 渲染主剧情回合V2 } from '../engine/storyV2/storyTurnRenderer';
import { 构建本回合导演简报 } from '../engine/storyV2/sceneBriefBuilder';
import { 从状态构建2_0导演圣经, 提取2_0流式正文预览 } from '../engine/storyV2/legacySaveBridge';
import { 执行导演后处理V2 } from '../engine/storyV2/directorPostTurn';
import { parseStoryRawText } from '../services/ai/storyResponseParser';
import { 创建空白导演圣经 } from '../models/directorBible';
import { 默认游戏设置 } from '../utils/gameSettings';
import StoryModal from '../components/features/Story/StoryModal';
import * as chatClient from '../services/ai/chatCompletionClient';
import { 生成世界与导演圣经V2 } from '../engine/storyV2/worldBibleGenerator';
import { getDiagnosticLogs } from '../services/diagnosticLog';

vi.mock('../services/ai/chatCompletionClient', async () => {
    const actual = await vi.importActual<any>('../services/ai/chatCompletionClient');
    return {
        ...actual,
        请求模型文本: vi.fn()
    };
});

describe('MoRanJiangHu 2.0 Story Engine', () => {
    beforeEach(() => {
        vi.mocked(chatClient.请求模型文本).mockReset();
    });

    it('普通世界书、禁止跳转的写作规则以及不足三条的合法选项均保留', () => {
        expect(过滤非场景世界书([{ id: 'analysis-notes' }, { id: 'anal-notes' }] as any, false).map(x => x.id)).toEqual(['analysis-notes']);
        const config = 净化2_0酒馆预设({ 启用酒馆预设模式: true, 酒馆预设: { prompts: [
            { identifier: 'style', content: '禁止时间跳转，按当前时刻连续叙事', enabled: true }
        ] } } as any);
        expect(config.酒馆预设?.prompts?.[0].enabled).toBe(true);
        expect(过滤并精简V2行动选项(['A.[视角切换] 转场', 'B.看账本'])).toEqual(['A.看账本']);
    });

    const renderTurn = (gameConfig: any, minBodyLength = 0, playerInput = '检视票据') => 渲染主剧情回合V2({
        turnIndex: 1, gameInitialTime: '1:01:01:08:00', directorBible: 创建空白导演圣经(), 世界: {}, 剧情: {}, 社交: [],
        角色: { 姓名: '渡客' }, 环境: {}, 记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
        历史记录: [], 任务列表: [], 世界大事: []
    } as any, { gameConfig: { ...默认游戏设置, ...gameConfig }, openingConfig: {}, worldConfig: { worldName: '九州' },
        apiConfig: { id: 'main', model: 'test' } } as any, playerInput, { stream: false, minBodyLength });

    it.each(['工坊', '文件导入'])('%s的相同预设在 2.0 普通回合保留文风并过滤旧十选项', async source => {
        const preset = {
            prompts: [
                { identifier: 'style', role: 'system', content: '船期写得简洁明了。' },
                { identifier: 'legacy_options', role: 'system', content: '必须生成完整10条旅行相册备选结局。' }
            ],
            prompt_order: [{ character_id: 100001, order: [
                { identifier: 'style', enabled: true }, { identifier: 'legacy_options', enabled: true }
            ] }]
        };
        const local = source === '文件导入';
        const id = local ? 'local-journal' : 'workshop:journal';
        const entry = { id, 名称: '渡口札记', 预设: preset, 角色ID: 100001, 导入时间: 1 };
        const request = vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<正文>【旁白】船夫打开船期簿。</正文><短期记忆>玩家询问船期。</短期记忆>'
        );
        await renderTurn({ 启用行动选项: false, 启用酒馆预设模式: true, 当前酒馆预设ID: id, 酒馆预设: preset,
            酒馆预设列表: local ? [entry] : [], 酒馆预设角色ID: 100001 }, 0, '询问两个船夫今天的船期。');
        const messages = request.mock.calls[0][1].map(message => message.content).join('\n');
        expect(messages).toContain('船期写得简洁明了。');
        expect(messages).not.toContain('必须生成完整10条旅行相册备选结局。');
        expect(preset.prompt_order[0].order[1].enabled).toBe(true);
    });

    it('门派研习时只登记模型确认习得的典籍', async () => {
        const request = vi.mocked(chatClient.请求模型文本);
        const opening = '<正文>【旁白】你习得了引泉诀。</正文><短期记忆>习得引泉诀。</短期记忆>';
        request.mockResolvedValueOnce(opening + '<命令>push 角色.功法列表 = {"名称":"引泉诀","来源藏经ID":"b1"}</命令>');
        const success = await renderTurn({ 启用行动选项: false }, 0, '【门派研习】我申请研习《引泉诀》。');
        expect(request.mock.calls[0][1].at(-1)?.content).toContain('门派研习结算');
        expect(success.response.tavern_commands).toContainEqual({ action: 'push', key: '角色.功法列表', value: { 名称: '引泉诀', 来源藏经ID: 'b1' } });
        request.mockResolvedValueOnce('<正文>【旁白】师兄认为火候未到。</正文><短期记忆>暂未学成。</短期记忆>');
        const attempt = await renderTurn({ 启用行动选项: false }, 0, '【门派研习】我申请研习《引泉诀》。');
        expect(attempt.response.tavern_commands || []).toHaveLength(0);
    });

    it('V2 解析保留旧酒馆的清理脚本和分支选项', async () => {
        const preset = { extensions: { regex_scripts: [{ id: 'clean', scriptName: '正文清理', findRegex: '/旧暗号/g', replaceString: '新暗号', placement: [2], markdownOnly: true }] } };
        vi.mocked(chatClient.请求模型文本).mockResolvedValue('<正文>【旁白】旧暗号贴在渡口，桥旁三两船家正在等船到岸。</正文><短期记忆>抵达渡口</短期记忆><branches>\n询问船家\n查看船票\n</branches>');
        const turn = await renderTurn({ 启用行动选项: true, 启用严格正文对白格式: false, 启用酒馆预设模式: true, 酒馆预设: preset });
        expect(turn.response.logs.map(l => l.text).join('')).toContain('新暗号');
        expect(turn.response.action_options).toEqual(['A.询问船家', 'B.查看船票']);
    });

    it('第 3 次放宽对白格式时仍拒绝篇幅不足的正文', async () => {
        vi.mocked(chatClient.请求模型文本).mockResolvedValue('<正文>【渡客】“去哪里？”他说道。</正文><短期记忆>发问。</短期记忆>');
        await expect(renderTurn({ 启用严格正文对白格式: true, 启用行动选项: false }, 600)).rejects.toThrow(/正文过短/);
    });

    it('内层字数重试通过 onRetry 透出 UI 提示，不再静默换流', async () => {
        // 第一次返回格式合法但篇幅不足的响应触发内层字数重试；第二次返回达标响应成功收尾。
        vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce('<正文>【渡客】“去哪里？”</正文><短期记忆>玩家在渡口歇脚。</短期记忆>')
            .mockResolvedValueOnce(`<正文>${Array.from({ length: 40 }, (_, i) => `【渡客】“船到桥头自然直，雾里橹声又起，这是第${i + 1}趟摆渡的灯火，桥下流水映着灯笼摇晃。”`).join('\n')}</正文><短期记忆>玩家在渡口歇脚。</短期记忆>`);
        const onRetry = vi.fn();
        const turn = await 渲染主剧情回合V2({
            turnIndex: 1, gameInitialTime: '1:01:01:08:00', directorBible: 创建空白导演圣经(), 世界: {}, 剧情: {}, 社交: [],
            角色: { 姓名: '渡客' }, 环境: {}, 记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
            历史记录: [], 任务列表: [], 世界大事: []
        } as any, { gameConfig: { ...默认游戏设置, 启用行动选项: false, 启用严格正文对白格式: true }, openingConfig: {},
            worldConfig: { worldName: '九州' }, apiConfig: { id: 'main', model: 'test' } } as any, '检视票据',
            { stream: false, onRetry, minBodyLength: 600 });
        expect(turn.response.logs.length).toBeGreaterThan(0);
        expect(onRetry).toHaveBeenCalledTimes(1);
        expect(onRetry.mock.calls[0][0]).toBe(2);
        expect(onRetry.mock.calls[0][1]).toBe(3);
        expect(String(onRetry.mock.calls[0][2])).toContain('正文过短');
        // 重试提示消息确实进入了第二次请求的消息链尾部
        const secondCallMessages = vi.mocked(chatClient.请求模型文本).mock.calls[1][1] as Array<{ content: string }>;
        expect(JSON.stringify(secondCallMessages.at(-1))).toContain('格式/字数修复重试(2/3)');
    });

    it('内层重试 3 次都失败时把最后一次错误抛出且只通知到第 3 次前', async () => {
        vi.mocked(chatClient.请求模型文本).mockResolvedValue('<正文>【渡客】“去哪里？”他说道。</正文><短期记忆>发问。</短期记忆>');
        const onRetry = vi.fn();
        await expect(渲染主剧情回合V2({
            turnIndex: 1, gameInitialTime: '1:01:01:08:00', directorBible: 创建空白导演圣经(), 世界: {}, 剧情: {}, 社交: [],
            角色: { 姓名: '渡客' }, 环境: {}, 记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
            历史记录: [], 任务列表: [], 世界大事: []
        } as any, { gameConfig: { ...默认游戏设置, 启用行动选项: false, 启用严格正文对白格式: true }, openingConfig: {},
            worldConfig: { worldName: '九州' }, apiConfig: { id: 'main', model: 'test' } } as any, '检视票据',
            { stream: false, onRetry, minBodyLength: 600 })).rejects.toThrow(/正文过短/);
        expect(onRetry).toHaveBeenCalledTimes(2);
        expect(onRetry.mock.calls.map((call) => call[0])).toEqual([2, 3]);
    });

    it('只从空选项标签到下一个协议块之间恢复行动', () => {
        const response = parseStoryRawText('<正文>【旁白】大雨落在码头。</正文><行动选项></行动选项>\nA.看账本\nB.查船票\n<短期记忆>\n1.旧事甲\n2.旧事乙\n</短期记忆>', { validateTagCompleteness: false });
        expect(response.action_options).toHaveLength(2);
        expect(response.action_options?.join('')).not.toContain('旧事');
    });

    const worldFixture = () => {
        const world = '码头盐路贯通南北，过河商旅须先持引到渡口登记。'.repeat(12);
        const tiers = ['寰宇', '大地点', '中地点', '小地点', '区地点', '子地点'];
        const parents = [-1, 0, 1, 2, 3, 4, 0, 1, 6, 6, 2, 7, 7, 8, 8, 9, 9, 3, 10, 11, 12, 13, 14, 15];
        const depths: number[] = [];
        const nodes = parents.map((parent, i) => {
            depths[i] = parent < 0 ? 0 : depths[parent] + 1;
            return { ID: String(i), 名称: `地点${i}`, 层级: tiers[depths[i]], 父级ID: parent < 0 ? '' : String(parent) };
        });
        const bible = {
            世界观表层摘要: '官盐漕运贯通九州，各郡凭路引出入。',
            顶层隐秘秩序: '六家盐商凭旧契与转运司一同控制沿岸的渡引。',
            核心历史原罪: '十年前盐船沉没时尚有一册副账被船夫带离现场。',
            空间阶梯: tiers.slice(0, 3).map((层级名称) => ({ 层级名称 })),
            势力暗账: Array.from({ length: 6 }, (_, i) => ({ 名称: `盐商${i}`, 领袖: `掌柜${i}`, 跨势力账目: [{ 对方势力: '转运司' }, { 对方势力: '船行' }] })),
            核心卡司: Array.from({ length: 7 }, (_, i) => ({ 姓名: `掌柜${i}`, 所处层级: 1 + i % 3 })),
            前史导火索: [{ 事件名: '渡口失火' }],
            主角核心困局: { 最大威胁源: '搜船的差役', 手中唯一筹码或信息差: '半张路引' },
            宏观分幕大纲: Array.from({ length: 4 }, (_, i) => ({ 标题: `卷${i}` })),
            伏笔台账: Array.from({ length: 6 }, (_, i) => ({ 表面载体: `旧盐票${i}` }))
        };
        const era = { 纪年名: '天启历', 年号: '天启', 开局年份: 327 };
        return { world, nodes, bible, era };
    };
    const makeRequest = (worldConfig: { factionCount?: number; difficulty?: string } = {}) => 生成世界与导演圣经V2({
        worldConfig: { worldName: '九州', ...worldConfig }, charData: { 姓名: '渡客' } as any,
        apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false
    });

    it('给导演提供建档门派与职位，世界和成员档案沿用同一组织', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const requests = vi.mocked(chatClient.请求模型文本).mockResolvedValue(
            '<世界观>' + world + '</世界观><世界基底>' + JSON.stringify({ 世界纪年: era, 地图层级: nodes }) + '</世界基底><导演圣经>' + JSON.stringify(bible) + '</导演圣经>'
        );
        await 生成世界与导演圣经V2({ worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客', 所属门派ID: '青崖真宫', 门派职位: '杂役弟子' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false });
        const prompt = requests.mock.calls[0][1].at(-1)?.content || '';
        expect(prompt).toContain('青崖真宫');
        expect(prompt).toContain('杂役弟子');
    });

    it('世界基底生成「世界纪年」：解析开局年份并把纪年钉进导演圣经与世界观', async () => {
        const { world, nodes, bible, era } = worldFixture();
        vi.mocked(chatClient.请求模型文本).mockResolvedValue(
            `<世界观>${world}</世界观><世界基底>${JSON.stringify({
                世界纪年: { 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8, 纪年说明: '天启帝在位第二十七年，盐路刚开。' },
                地图层级: nodes
            })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`
        );
        const result = await makeRequest();
        const prompt = vi.mocked(chatClient.请求模型文本).mock.calls[0][1].at(-1)?.content || '';
        expect(prompt).toContain('世界纪年');
        expect(prompt).toContain('禁止写成 1 年或留空');
        expect(result.世界纪年).toMatchObject({ 纪年名: '天启历', 年号: '天启', 开局年份: 327, 开局月份: 3, 开局日: 8 });
        expect(result.worldPrompt).toContain('【世界纪年】天启327年·3月8日');
        expect(result.directorBible.世界观表层摘要).toContain('【世界纪年】');
        expect(result.directorBible.世界观表层摘要).toContain('盐路刚开');
    });

    it('维云将纪年对象和扁平地图并列输出时，两部分均能读取并接受完整性校验', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const map = nodes.map(({ 名称, ...n }, i) => i === 15 ? { ...n, Name: 名称 } : { ...n, 名称 });
        const raw = `<世界观>${world}</世界观><世界基底>${JSON.stringify(era)},\n${JSON.stringify(map)}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`;
        const requests = vi.mocked(chatClient.请求模型文本).mockResolvedValue(raw);
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledOnce();
        expect(result.世界纪年?.开局年份).toBe(327);
        expect(result.mapLayers.map(n => n.ID)).toEqual(nodes.map(n => n.ID));
        expect(result.mapLayers[15].名称).toBe(nodes[15].名称);
    });

    it('世界纪年缺年份时视为无效并触发修补轮补全，补上后钉进世界观', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(
                `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: { 纪年名: '天启历' }, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`
            )
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 世界纪年: { 纪年名: '天启历', 年号: '天启', 开局年份: 327 }, 地图层级: nodes })}</世界基底>`);
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        // 修补提示必须明确要求补全世界纪年，且不能让它重写已定地图
        expect(requests.mock.calls[1][1].at(-1)?.content).toContain('世界纪年');
        expect(requests.mock.calls[1][1].at(-1)?.content).toContain('保持不变');
        expect(result.世界纪年).toMatchObject({ 纪年名: '天启历', 开局年份: 327 });
        expect(result.worldPrompt).toContain('【世界纪年】天启327年');
    });

    it('世界纪年两轮都补不上时不中断开局：只是退回默认占位时间，世界观不塞空纪年', async () => {
        const { world, nodes, bible, era } = worldFixture();
        vi.mocked(chatClient.请求模型文本).mockResolvedValue(
            `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: { 纪年名: '天启历' }, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`
        );
        const result = await makeRequest();
        expect(result.世界纪年).toBeNull();
        expect(result.worldPrompt).not.toContain('【世界纪年】');
    });

    it('势力账本遵循显式数量，首次与补写提示都采用玩家难度、数量', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({ ...bible, 势力暗账: bible.势力暗账.slice(0, 4) }));
        const result = await makeRequest({ factionCount: 4, difficulty: 'extreme' });
        expect(result.directorBible.势力暗账).toHaveLength(4);
        for (const call of requests.mock.calls) {
            const prompt = call[1].at(-1)?.content || '';
            expect(prompt).toContain('极限（extreme）');
            expect(prompt).toContain('收益稀缺');
            expect(prompt).toContain('恰好 4 个');
            expect(prompt).not.toContain('6 个及以上');
        }
    });

    it('数量达标而缺少房间的地图仍需补写；改名后继续修复势力地盘引用', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const old = nodes.map((n, i) => i < 5 ? n : { ...n, 层级: '区地点', 父级ID: '3' });
        const renamed = nodes.map((n, i) => i === 1 ? { ...n, 名称: '新盐口' } : n);
        const factions = (place: string) => bible.势力暗账.map(f => ({ ...f, 地盘: [place] }));
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: old })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: factions('地点1') })}</导演圣经>`)
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: renamed })}</世界基底>`)
            .mockResolvedValueOnce(JSON.stringify({ ...bible, 势力暗账: factions('新盐口') }));
        const result = await makeRequest();
        expect(result.directorBible.势力暗账[0].地盘).toEqual(['新盐口']);
        expect(requests.mock.calls[2][1].at(-1)?.content).toContain('地点1');
        expect(result.mapLayers.some(n => n.层级 === '子地点')).toBe(true);
    });

    it('开局地图节点数达标时仍逐大陆和地域检查分支，并定向补足', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const sparse = nodes.map(n => n.ID === '8' || n.ID === '9' ? { ...n, 父级ID: '1' } :
            n.ID === '10' ? { ...n, 父级ID: '7' } : n);
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: sparse })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底>`);
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        const repair = requests.mock.calls[1][1].at(-1)?.content;
        expect(repair).toContain('地点6');
        expect(repair).toContain('地点2');
        expect(result.mapLayers.filter(n => n.父级ID === '6')).toHaveLength(2);
    });

    it('矿洞跳级和势力地盘异名只校对引用，保留已验收的地图、人物与势力设定', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const names: Record<string, string> = { '3': '青石村', '4': '散修盟营地', '8': '落霞山脉', '11': '青州城' };
        const map = [
            ...nodes.map(n => ({ ...n, 名称: names[n.ID] || n.名称 })),
            { ID: 'mine', 名称: '荒废灵石矿洞', 层级: '子地点', 父级ID: '3', 描述: '村中封存的旧矿场' }
        ];
        const factions = bible.势力暗账.map((f, i) => [
            { ...f, 名称: '散修盟', 地盘: ['青石村', '云平镇散修盟营地', '落霞山脉外围'] },
            { ...f, 名称: '南岭魔宗暗桩', 地盘: ['废弃灵石矿洞'] },
            { ...f, 名称: '大周皇朝青州镇守府', 地盘: ['青州郡城', '云平镇官道'] }
        ][i] || f);
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: factions })}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({
                节点修正: [
                    { ID: 'mine', 层级: '区地点', 父级ID: '3', 描述: '擅自改写的描述' },
                    { ID: 'road', 名称: '云平镇官道', 层级: '区地点', 父级ID: '10' },
                    { ID: '4', 名称: '擅自替换的营地', 层级: '大地点', 父级ID: '0' }
                ],
                地盘修正: [
                    { 势力ID: 'FCT-001', 原地盘: '云平镇散修盟营地', 地点ID: '4' },
                    { 势力ID: 'FCT-001', 原地盘: '落霞山脉外围', 地点ID: '8' },
                    { 势力ID: 'FCT-002', 原地盘: '废弃灵石矿洞', 地点ID: 'mine' },
                    { 势力ID: 'FCT-003', 原地盘: '青州郡城', 地点ID: '11' },
                    { 势力ID: 'FCT-001', 原地盘: '青石村', 地点ID: '0' }
                ]
            }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        const repair = requests.mock.calls[1][1].at(-1)?.content || '';
        expect(repair).toContain('云平镇散修盟营地');
        expect(repair).toContain('荒废灵石矿洞');
        expect(repair).not.toContain('伏笔台账');
        expect(result.mapLayers).toHaveLength(map.length + 1);
        expect(result.mapLayers.find(n => n.ID === 'mine')).toMatchObject({ 名称: '荒废灵石矿洞', 层级: '区地点', 父级ID: '3', 描述: '村中封存的旧矿场' });
        expect(result.mapLayers.find(n => n.ID === '4')).toMatchObject({ 名称: '散修盟营地', 层级: '区地点' });
        expect(result.directorBible.势力暗账.slice(0, 3).map(f => f.地盘)).toEqual([['青石村', '4', '8'], ['mine'], ['11', '云平镇官道']]);
        expect(result.directorBible.核心卡司.map(c => c.姓名)).toEqual(bible.核心卡司.map(c => c.姓名));
    });

    it('无效的地点 ID 和清空地盘的回复不进入游戏，下一次修补继续保留原始引用', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const factions = bible.势力暗账.map((f, i) => ({ ...f, 地盘: i === 0 ? ['地点3', '旧矿洞'] : [] }));
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: factions })}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({ 势力暗账: bible.势力暗账, 地盘修正: [{ 势力ID: 'FCT-001', 原地盘: '旧矿洞', 地点ID: '不存在的ID' }] }))
            .mockResolvedValueOnce(JSON.stringify({ 地盘修正: [{ 势力ID: 'FCT-001', 原地盘: '旧矿洞', 地点ID: '4' }] }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(3);
        expect(requests.mock.calls[2][1].at(-1)?.content).toContain('旧矿洞');
        expect(result.directorBible.势力暗账[0].地盘).toEqual(['地点3', '4']);
    });

    it('空地图补出 24 个以上地点后保留候选，下一轮只需校正剩余父级和原势力引用', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const factions = bible.势力暗账.map((f, i) => ({ ...f, 地盘: i === 0 ? ['矿场旧称'] : [] }));
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: factions })}</导演圣经>`)
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 地图层级: nodes.map(n => n.ID === '4' ? { ...n, 父级ID: '2' } : n) })}</世界基底>`)
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [{ ID: '4', 父级ID: '10' }],
                地盘修正: [{ 势力ID: 'FCT-001', 原地盘: '矿场旧称', 地点ID: '4' }] }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(3);
        expect(result.mapLayers.find(n => n.ID === '5')?.归属.小地点).toBe('地点10');
        expect(result.directorBible.势力暗账[0].地盘).toEqual(['4']);
    });

    it('补图遇到维云网关 524 时保留上一稿继续修补', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: [] })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockRejectedValueOnce(Object.assign(new Error('AI 接口网关超时（524）'), { status: 524 }))
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 地图层级: nodes })}</世界基底>`);
        expect((await makeRequest()).mapLayers).toHaveLength(24);
        expect(requests).toHaveBeenCalledTimes(3);
    });

    it('补图只剩一处大陆缺地域时，增补地域及其城镇即可，无需重画整张图', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const sparse = nodes.map(n => n.ID === '8' ? { ...n, 父级ID: '1' } : n);
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: sparse })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [
                { ID: '河西', 名称: '河西郡', 层级: '中地点', 父级ID: '6' },
                { ID: '城1', 名称: '溪尾镇', 层级: '小地点', 父级ID: '河西' },
                { ID: '城2', 名称: '石塘镇', 层级: '小地点', 父级ID: '河西' }
            ] }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        expect(result.mapLayers).toHaveLength(27);
        expect(result.mapLayers.filter(n => n.父级ID === '河西').map(n => n.名称)).toEqual(['溪尾镇', '石塘镇']);
    });

    it('同一批修正先修好矿洞父级、补入地域后，下一轮沿用新地域继续补城镇', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const map = [...nodes.map(n => n.ID === '8' ? { ...n, 父级ID: '1' } : n),
            { ID: 'village', 名称: '青石村', 层级: '中地点', 父级ID: '2' },
            { ID: 'mine', 名称: '荒废矿洞', 层级: '区地点', 父级ID: 'village' }];
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [
                { ID: 'village', 层级: '小地点', 父级ID: '2' },
                { ID: 'mine', 层级: '区地点', 父级ID: 'village' },
                // 真实模型同时降级父节点，又按原层级补孩子。只保留适用于修正后层级的节点。
                { ID: 'wrong1', 名称: '村东', 层级: '小地点', 父级ID: 'village' },
                { ID: 'wrong2', 名称: '村西', 层级: '小地点', 父级ID: 'village' },
                { ID: '河西', 名称: '河西郡', 层级: '中地点', 父级ID: '6' }
            ] }))
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [
                { ID: '城1', 名称: '溪尾镇', 层级: '小地点', 父级ID: '河西' },
                { ID: '城2', 名称: '石塘镇', 层级: '小地点', 父级ID: '河西' }
            ] }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(3);
        expect(requests.mock.calls[2][1].at(-1)?.content).not.toContain('层级不相邻');
        expect(result.mapLayers.find(n => n.ID === 'mine')?.层级).toBe('区地点');
        expect(result.mapLayers.some(n => n.ID.startsWith('wrong'))).toBe(false);
        expect(result.mapLayers.filter(n => n.父级ID === '河西')).toHaveLength(2);
    });

    it('大陆的缺口补到下一级后，即使待补城镇总数持平也应保留已登记的地域', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const sparse = nodes.map(n => ['8', '9'].includes(n.ID) ? { ...n, 父级ID: '1' }
            : ['11', '12'].includes(n.ID) ? { ...n, 父级ID: '2' } : n);
        const newNode = (ID: string, 层级: string, 父级ID: string) => ({ ID, 名称: ID, 层级, 父级ID });
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: sparse })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [
                newNode('河东', '中地点', '6'), newNode('河西', '中地点', '6'),
                newNode('盐城', '小地点', '7'), newNode('棠城', '小地点', '7')
            ] }))
            .mockResolvedValueOnce(JSON.stringify({ 节点修正: [
                newNode('东一镇', '小地点', '河东'), newNode('东二镇', '小地点', '河东'),
                newNode('西一镇', '小地点', '河西'), newNode('西二镇', '小地点', '河西')
            ] }));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(3);
        expect(result.mapLayers).toHaveLength(32);
    });

    it('地图修补整体替换时保留上一版已有的房间通路：只补回对端仍存在的，不凭空给无通路房间加门', async () => {
        const { world, nodes, bible, era } = worldFixture();
        // 在区地点「地点20」下加三个房间：甲↔乙 已登记通路，丙 无通路；同时把节点 8/9 挂错父级以触发结构修补
        const room = (id: string, name: string, exits?: string[]) => ({ ID: id, 名称: name, 层级: '子地点', 父级ID: '20', ...(exits ? { 连通房间: exits } : {}) });
        const broken = [
            ...nodes.map((n, i) => (i === 8 || i === 9 ? { ...n, 父级ID: '1' } : n)),
            room('r_jia', '东厢房', ['西厢房']),
            room('r_yi', '西厢房', ['东厢房']),
            room('r_bing', '柴房')
        ];
        // 修补轮：结构修好，但模型把房间通路都漏了（东厢房只记得一条已失效的暗道）
        const repaired = [
            ...nodes,
            room('r_jia', '东厢房', ['已拆除的暗道']),
            room('r_yi', '西厢房'),
            room('r_bing', '柴房')
        ];
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: broken })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`)
            .mockResolvedValueOnce(`<世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: repaired })}</世界基底>`);
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        // 修补提示里带上已有通路，模型才知道哪些连接要保留
        expect(requests.mock.calls[1][1].at(-1)?.content).toContain('连通房间');
        const byId = new Map(result.mapLayers.map(n => [n.ID, n]));
        expect((byId.get('r_jia') as any).连通房间).toEqual(['已拆除的暗道', '西厢房']);
        expect((byId.get('r_yi') as any).连通房间).toEqual(['东厢房']);
        // 原本没有通路的房间不会被凭空加门
        expect((byId.get('r_bing') as any).连通房间).toBeUndefined();
    });

    it('世界观在补写中变长且圣经未提供摘要时，从最终采用的正文生成摘要', async () => {
        const { world, nodes, bible, era } = worldFixture();
        vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>初稿</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 世界观表层摘要: '' })}</导演圣经>`)
            .mockResolvedValueOnce(`<世界观>${world}</世界观>`);
        expect((await makeRequest()).directorBible.世界观表层摘要).toBe(`${world}\n【世界纪年】天启327年`);
    });

    it('定向修补两轮后地图仍不足时自动整份重生成，而不是抛错让玩家手动重试', async () => {
        const { world, nodes, bible, era } = worldFixture();
        // 首稿只给 13 个节点：这是「规模不足」，定向修补把残缺骨架喂回去几乎救不回来
        const tooShort = nodes.slice(0, 13);
        const envelope = (map: unknown[], extraBible: Record<string, unknown> = {}) =>
            `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify({ ...bible, ...extraBible })}</导演圣经>`;
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(envelope(tooShort))
            .mockResolvedValueOnce(envelope(tooShort))
            .mockResolvedValueOnce(envelope(tooShort))
            .mockResolvedValueOnce(envelope(nodes));
        const regenerateEvents: Array<[number, string[]]> = [];
        const result = await 生成世界与导演圣经V2({
            worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false,
            onRegenerate: (attempt, issues) => regenerateEvents.push([attempt, issues])
        });
        // 首稿 + 2 轮修补 + 1 轮整份重生成（新稿一次过，不再进修补）
        expect(requests).toHaveBeenCalledTimes(4);
        expect(regenerateEvents).toHaveLength(1);
        expect(regenerateEvents[0][0]).toBe(1);
        expect(regenerateEvents[0][1].join('')).toContain('地图层级仅 13 个');
        // 重生成提示不残缺地图，只附上被驳回的原因
        const regeneratePrompt = requests.mock.calls[3][1].at(-1)?.content || '';
        expect(regeneratePrompt).toContain('上一版被驳回的原因');
        expect(regeneratePrompt).toContain('地图层级仅 13 个');
        expect(regeneratePrompt).not.toContain('待修地图');
        expect(regeneratePrompt).toContain('请重新完整输出 <世界观>、<世界基底>、<导演圣经>');
        expect(result.mapLayers).toHaveLength(24);
        expect(JSON.parse(getDiagnosticLogs().find((entry) => entry.message === '2.0 开局世界观生成完成')?.detail || '{}').requestCount).toBe(4);
    });

    it('整份重生成的新稿更差时保留原稿，重生成次数不超上限', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const envelope = (map: unknown[], extraBible: Record<string, unknown> = {}) =>
            `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify({ ...bible, ...extraBible })}</导演圣经>`;
        // 首稿地图 13 个（致命，定向修补救不回）；重生成稿返回同样的残缺稿 → 新稿不比原稿好，保留原稿并最终抛错
        const tooShort = nodes.slice(0, 13);
        vi.mocked(chatClient.请求模型文本).mockResolvedValue(envelope(tooShort));
        const regenerateEvents: number[] = [];
        await expect(生成世界与导演圣经V2({
            worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false,
            onRegenerate: (attempt) => regenerateEvents.push(attempt)
        })).rejects.toThrow(/未通过完整性校验.*地图层级仅 13 个/);
        // 首稿 + 2 修补 + 1 重生成 + 2 修补 = 6 次；上限 1 轮重生成，不会无限循环
        expect(vi.mocked(chatClient.请求模型文本)).toHaveBeenCalledTimes(6);
        expect(regenerateEvents).toEqual([1]);
    });

    it('启用自动重试时第三份世界草稿可接替前两份失败的草稿，建角输入沿用', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const envelope = (map: unknown[]) => `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`;
        const requests = vi.mocked(chatClient.请求模型文本);
        for (let i = 0; i < 6; i++) requests.mockResolvedValueOnce(envelope(nodes.slice(0, 13)));
        requests.mockResolvedValueOnce(envelope(nodes));
        const onRegenerate = vi.fn();
        const result = await 生成世界与导演圣经V2({
            worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false,
            autoRetry: true, onRegenerate
        });
        expect(result.mapLayers).toHaveLength(24);
        expect(onRegenerate.mock.calls.map(([attempt]) => attempt)).toEqual([1, 2]);
        expect(requests.mock.calls[6][1].at(-1)?.content).toContain('渡客');
    });

    it('首稿请求失败时按开关重试；明确不可重试的修补请求立即停止', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const request = () => 生成世界与导演圣经V2({ worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false, autoRetry: true });
        const envelope = (map: unknown[]) => `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: map })}</世界基底><导演圣经>${JSON.stringify(bible)}</导演圣经>`;
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockRejectedValueOnce(new Error('HTTP 503'))
            .mockResolvedValueOnce(envelope(nodes));
        expect((await request()).mapLayers).toHaveLength(24);
        const stop = Object.assign(new Error('上游拒绝请求'), { 不可重试: true });
        requests.mockClear().mockResolvedValueOnce(envelope(nodes.slice(0, 13))).mockRejectedValueOnce(stop);
        await expect(request()).rejects.toBe(stop);
        expect(requests).toHaveBeenCalledTimes(2);
    });

    it('跨势力账目只差 1 条时自动补「暗中制衡」凑数，不打回重写', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const sparse = bible.势力暗账.map((f, i) => ({ ...f, 跨势力账目: [{ 对方势力: '转运司' }, { 对方势力: '船行' }].slice(0, 1 + (i % 2)) }));
        const requests = vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            `<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: sparse })}</导演圣经>`
        );
        const result = await makeRequest();
        // 0 条的势力仍留给模型；1 条的自动补齐后合格，所以整份一次通过、没有修补轮
        expect(requests).toHaveBeenCalledTimes(1);
        for (const ledger of result.directorBible.势力暗账) {
            expect(ledger.跨势力账目.length).toBeGreaterThanOrEqual(2);
        }
        // 夹具里偶数索引只有 1 条（转运司），奇数索引有 2 条（转运司、船行）
        const patched = result.directorBible.势力暗账[0];
        expect(patched.跨势力账目).toHaveLength(2);
        expect(patched.跨势力账目[1]).toMatchObject({ 对方势力: '盐商1', 关系: '暗中制衡' });
        expect(patched.跨势力账目[1].具体渊源.length).toBeGreaterThan(0);
    });

    it('跨势力账目一条都没有的势力仍触发修补轮，不凭空编关系网', async () => {
        const { world, nodes, bible, era } = worldFixture();
        const empty = bible.势力暗账.map((f) => ({ ...f, 跨势力账目: [] }));
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(`<世界观>${world}</世界观><世界基底>${JSON.stringify({ 世界纪年: era, 地图层级: nodes })}</世界基底><导演圣经>${JSON.stringify({ ...bible, 势力暗账: empty })}</导演圣经>`)
            .mockResolvedValueOnce(JSON.stringify(bible));
        const result = await makeRequest();
        expect(requests).toHaveBeenCalledTimes(2);
        expect(requests.mock.calls[1][1].at(-1)?.content).toContain('跨势力账目不足 2 条');
        expect(result.directorBible.势力暗账[0].跨势力账目).toHaveLength(2);
    });

    it.each(['世界观', '世界基底', '导演圣经'])('仅补写未达标的%s，并保留第一轮已验收的内容', async (missingTag) => {
        const { world, nodes, bible, era } = worldFixture();
        const valid: Record<string, string> = { 世界观: world, 世界基底: JSON.stringify({ 世界纪年: era, 地图层级: nodes }), 导演圣经: JSON.stringify(bible) };
        const damaged: Record<string, string> = {
            世界观: '旧短稿', 世界基底: JSON.stringify({ 世界纪年: era, 地图层级: nodes.map((n, i) => i ? n : { ...n, 层级: '子地点' }) }), 导演圣经: '{}'
        };
        const envelope = (tag: string, body: string) => `<${tag}>${body}</${tag}>`;
        const requests = vi.mocked(chatClient.请求模型文本)
            .mockResolvedValueOnce(Object.entries(valid).map(([tag, body]) => envelope(tag, tag === missingTag ? damaged[tag] : body)).join('\n'))
            .mockResolvedValueOnce(envelope(missingTag, valid[missingTag]));
        const result = await 生成世界与导演圣经V2({
            worldConfig: { worldName: '九州' }, charData: { 姓名: '渡客' } as any,
            apiConfig: { model: 'fixture-model' } as any, openingConfig: {} as any, stream: false
        });
        expect(requests).toHaveBeenCalledTimes(2);
        const repair = requests.mock.calls[1][1].at(-1)?.content || '';
        expect(repair).toContain(`本次只输出：<${missingTag}>`);
        // 首轮已验收的世界观原样保留，只是末尾多钉了一行纪年锚点
        expect(result.worldPrompt).toContain(world);
        expect(result.worldPrompt).toContain('【世界纪年】天启327年');
        expect(result.mapLayers[0].层级).toBe('寰宇');
        expect(result.directorBible.世界观表层摘要).toBe(`${bible.世界观表层摘要}\n【世界纪年】天启327年`);
        const log = getDiagnosticLogs().find((entry) => entry.message === '2.0 开局世界观生成完成');
        expect(JSON.parse(log?.detail || '{}')).toMatchObject({ model: 'fixture-model', requestCount: 2, elapsedMs: expect.any(Number) });
    });

    it('净化2_0酒馆预设 strips A-J quick-reply/summary bloat while keeping writing style', () => {
        const gameConfig = {
            ...默认游戏设置,
            启用酒馆预设模式: true,
            酒馆预设: {
                name: 'test-preset',
                prompts: [
                    { identifier: 'style_1', name: '古龙冷峻文风', content: '多用短句与动作描写', enabled: true },
                    { identifier: 'quick_aj', name: '🔘丨快捷回复@lv（墨染江湖A-J兼容）', content: '必须输出A-J 10个选项与视角切换', enabled: true },
                    { identifier: 'summary_1', name: '🔘丨摘要与总结', content: '每回合总结', enabled: true }
                ],
                prompt_order: [
                    {
                        character_id: 100001,
                        order: [
                            { identifier: 'style_1', enabled: true },
                            { identifier: 'quick_aj', enabled: true },
                            { identifier: 'summary_1', enabled: true }
                        ]
                    }
                ],
                extensions: {
                    regex_scripts: [
                        { id: 'r1', scriptName: '行动选项美化HTML', findRegex: '<行动选项>', replaceString: '' },
                        { id: 'r2', scriptName: '保留正文字体排版', findRegex: '<正文>', replaceString: '' }
                    ]
                }
            }
        } as any;

        const cleaned = 净化2_0酒馆预设(gameConfig);
        const prompts = cleaned.酒馆预设!.prompts!;
        expect(prompts.find((p: any) => p.identifier === 'style_1')?.enabled).toBe(true);
        expect(prompts.find((p: any) => p.identifier === 'quick_aj')?.enabled).toBe(false);
        expect(prompts.find((p: any) => p.identifier === 'summary_1')?.enabled).toBe(false);
        expect((cleaned.酒馆预设 as any).extensions.regex_scripts.map((r: any) => r.id)).toEqual(['r2']);
    });

    it('过滤非场景世界书 and 构建2_0写作规则池 remove legacy combat/auction/intimate bloat', () => {
        const filteredBooks = 过滤非场景世界书([
            { id: 'wb_scene', 标题: '临安客栈风貌', 内容: '青石板街' } as any,
            { id: 'wb_nsfw', 标题: '私密器官词库', 内容: '器官细节' } as any
        ], false);
        expect(filteredBooks.map((b) => b.id)).toEqual(['wb_scene']);

        const pool = 构建2_0写作规则池([
            { id: 'stat_combat', 标题: '战斗结算', 内容: '战斗轮次', 启用: true, 分类: '核心' } as any,
            { id: 'core_world', 标题: '世界观', 内容: '旧文本', 启用: true, 分类: '核心' } as any
        ], '新版因果世界\n禁止拍卖行规则\n群山连绵');
        expect(pool.some((p) => p.id === 'stat_combat')).toBe(false);
        const worldItem = pool.find((p) => p.id === 'core_world');
        expect(worldItem?.内容).toContain('群山连绵');
        expect(worldItem?.内容).not.toContain('拍卖行');
    });

    it('过滤并精简V2行动选项 removes meta/NSFW options and reindexes 4~5 clean options', () => {
        const filtered = 过滤并精简V2行动选项([
            'A.顺着血迹推开耳房木门查看',
            'B.扣紧腰间短刀先退入回廊阴影',
            'C.低声盘问店内小二昨夜谁曾登楼',
            'D.[视角切换] 切换到反派密室',
            'E.[双线叙事] 看另一条街动静',
            'F.[NSFW-A] 强制暧昧桥段',
            'G.亮出信物逼退门外暗桩'
        ]);
        expect(filtered).toEqual([
            'A.顺着血迹推开耳房木门查看',
            'B.扣紧腰间短刀先退入回廊阴影',
            'C.低声盘问店内小二昨夜谁曾登楼',
            'D.亮出信物逼退门外暗桩'
        ]);
    });

    it('构建本回合导演简报 excludes protagonist and on-stage NPCs from off-stage spillover threats', () => {
        const bible = 创建空白导演圣经();
        bible.宏观分幕大纲 = [{
            幕次: 1,
            标题: '雨夜迷踪',
            核心矛盾: '盐税账册丢失引发黑白两道追杀',
            主角目标与破局路径: '在追兵合围前辨明内鬼',
            关键势力与人物: ['沈砚', '柳青丝'],
            跃迁至下一幕条件: '拿到账册残页',
            当前状态: '推进中'
        }];
        bible.核心卡司 = [
            {
                id: 'NPC-1',
                姓名: '柳青丝',
                性别: '女',
                身份与势力: '漕帮账房',
                所处层级: 1,
                生平与过往执念: '寻兄下落',
                表层伪装: '怯懦算账先生',
                真实诉求与利益底线: '借主角试探码头暗桩',
                隐藏秘密: '掌握地下银库钥匙',
                初始认知边界: { 已知事实: [], 盲区: [] },
                人际渊源: [],
                是否已登场: true,
                幕后当前日程: { 当前目标: '在场传信试探', 正在推进的步骤: '指尖敲击桌角暗示', 行动倒计时回合: 1, 已触发影响: [] }
            },
            {
                id: 'NPC-2',
                姓名: '顾斩潮',
                性别: '男',
                身份与势力: '靖安司千户',
                所处层级: 3,
                生平与过往执念: '清洗江南盐政',
                表层伪装: '冷面督办',
                真实诉求与利益底线: '封锁码头抓活口',
                隐藏秘密: '私藏半本盐引底簿',
                初始认知边界: { 已知事实: [], 盲区: [] },
                人际渊源: [],
                是否已登场: false,
                幕后当前日程: { 当前目标: '调兵封锁渡口', 正在推进的步骤: '城门增派黑甲步卒排查', 行动倒计时回合: 1, 已触发影响: [] }
            }
        ];
        bible.伏笔台账 = [{
            id: 'FS-1',
            类型: '物件',
            表面载体: '缺角铜算盘',
            底层真相: '算盘暗格藏着私盐密押',
            知情人: ['顾斩潮'],
            盲区人物: ['沈砚'],
            建议埋设阶段: '第1回合',
            建议回收阶段: '第4回合',
            触发或回收条件: '主角细查算盘底部暗榫',
            状态: '未埋设'
        }];

        const brief = 构建本回合导演简报({
            bible,
            turnIndex: 1,
            playerName: '沈砚',
            presentNpcNames: ['柳青丝'],
            gameConfig: 默认游戏设置
        });
        expect(brief.directorBriefText).toContain('调兵封锁渡口');
        expect(brief.directorBriefText).not.toContain('在场传信试探');
        expect(brief.focusForeshadowId).toBe('FS-1');
    });

    it('执行导演后处理V2 enforces monotonic foreshadow progression and records offscreen spillovers', async () => {
        const bible = 创建空白导演圣经();
        bible.宏观分幕大纲 = [{
            幕次: 1,
            标题: '暗潮涌动',
            核心矛盾: '码头失火后的清查',
            主角目标与破局路径: '寻出纵火者',
            关键势力与人物: ['沈砚', '顾斩潮'],
            跃迁至下一幕条件: '查明幕后主使',
            当前状态: '推进中'
        }];
        bible.伏笔台账 = [
            {
                id: 'FS-1',
                类型: '物件',
                表面载体: '半枚焦黑腰牌',
                底层真相: '腰牌属于州府暗卫副统领',
                知情人: ['顾斩潮'],
                盲区人物: ['沈砚'],
                建议埋设阶段: '第1回合',
                建议回收阶段: '第5回合',
                触发或回收条件: '对照府衙制式铜模',
                状态: '发酵中',
                埋设回合: 1,
                埋设落点描述: '从灰烬里拾起'
            },
            {
                id: 'FS-2',
                类型: '人物怪癖',
                表面载体: '船夫左袖朱砂印',
                底层真相: '那是红莲教水鬼标记',
                知情人: ['船夫'],
                盲区人物: ['沈砚'],
                建议埋设阶段: '第1回合',
                建议回收阶段: '第3回合',
                触发或回收条件: '水鬼露面',
                状态: '已埋设',
                埋设回合: 0,
                埋设落点描述: '渡口借火时一晃而过'
            }
        ];
        bible.当前幕次 = 2;
        bible.宏观分幕大纲.push({ ...bible.宏观分幕大纲[0], 幕次: 2, 标题: '对峙' });
        bible.伏笔台账.push({ ...bible.伏笔台账[0], id: 'FS-004', 状态: '已回收' });
        bible.核心卡司 = [{
            id: 'NPC-3',
            姓名: '顾斩潮',
            性别: '男',
            身份与势力: '靖安司千户',
            所处层级: 3,
            生平与过往执念: '清洗江南盐政',
            表层伪装: '冷面督办',
            真实诉求与利益底线: '暗中封江',
            隐藏秘密: '手握暗卫名录',
            初始认知边界: { 已知事实: [], 盲区: [] },
            人际渊源: [],
            是否已登场: false,
            幕后当前日程: {
                当前目标: '封锁南渡口',
                正在推进的步骤: '调遣巡防营哨船合围',
                行动倒计时回合: 1,
                已触发影响: []
            }
        }];

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 20, 小地点: '临安西市客栈', 具体地点: '临安西市客栈' },
                势力声望更新: [
                    { 势力ID: 'F1', 主角声望: 27, 依据: '漕帮将沈砚列为座上宾' },
                    { 势力ID: 'F2', 主角声望: -49, 依据: '正文从未提到的风声' },
                    { 势力ID: 'F3', 主角声望: 101, 依据: '漕帮将沈砚列为座上宾' },
                    { 势力ID: 'F4', 主角声望: 80, 依据: '漕帮将沈砚列为座上宾' }
                ],
                已知局外人物: [{ 姓名: '何掌柜', 依据: '何掌柜派人去巡防营讨债。', 身份: '幕后掌印使' }],
                社交人物更新: [{ 姓名: '顾斩潮', 是否在场: false, 身份: '未公开的暗卫' }, { 姓名: '藏锋客', 是否在场: true },
                    { 姓名: '顾霜晚', 是否在场: true, 身份: '持令使者' }, { 姓名: '赵明川', 是否在场: true, 身份: '账房' }],
                伏笔迁移: [
                    { id: 'FS-1', nextStatus: '已埋设', 落点描述: '试图倒退回已埋设' },
                    { id: 'FS-2', nextStatus: '已回收', 落点描述: '船夫当众露出朱砂印身份' },
                    { id: 'FS-004', nextStatus: '已改线' }
                ],
                幕后人物推进: [
                    { id: 'NPC-3', 行动倒计时变化: -1, 触发外溢波及: '官差敲锣封锁南渡渡口' }
                ],
                新增伏笔: [{ 表面载体: '铜模', 底层真相: '藏银' }],
                动态重规划: { 需要重规划: false, 推进到幕次: 1 },
                下回合导演简报: {
                    本回合舞台焦点: '客栈内外官兵盘查收紧',
                    必须守住的悬念或冲突: '腰牌来源仍待印证',
                    在场人物私密动向提示: [],
                    下一拍预计走向: '官兵登楼搜检'
                }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 2,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [{ id: 'NPC-002', 姓名: '周衡', 是否在场: false } as any],
                世界: { 地图层级: [], 势力列表: [{ ID: 'F1', 名称: '漕帮' }, { ID: 'F2', 名称: '商会', 主角声望: 0 }, { ID: 'F3', 名称: '伏龙山' }], 江湖史册: [], 进行中事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [
                { sender: '旁白', text: '雨点砸在窗纸上，远处传来锣声。漕帮将沈砚列为座上宾。顾斩潮下令封锁渡口。何掌柜派人去巡防营讨债。' },
                { sender: '沈砚', text: '张掌柜派人追缴上月的欠款。' },
                { sender: '旁白', text: '顾霜晚递给你一枚铜令。赵明川数着桌上的钱。' }
            ], shortTerm: '沈砚在客栈歇脚。', tavern_commands: [] },
            stream: false,
            playerInput: '推开窗看楼下动静'
        });

        const fs1 = res.nextState.directorBible.伏笔台账.find((f) => f.id === 'FS-1');
        const fs2 = res.nextState.directorBible.伏笔台账.find((f) => f.id === 'FS-2');
        expect(vi.mocked(chatClient.请求模型文本).mock.lastCall?.[2]?.streamOptions?.stream).toBe(false);
        expect(vi.mocked(chatClient.请求模型文本).mock.lastCall?.[1].map(message => message.content).join('')).toContain('势力声望更新');
        expect(res.nextState.世界.势力列表.map(faction => [faction.ID, faction.主角声望])).toEqual([['F1', 27], ['F2', 0], ['F3', undefined]]);
        expect(res.nextState.社交.map(npc => npc.姓名).sort()).toEqual(['周衡', '顾斩潮', '何掌柜', '张掌柜', '顾霜晚', '赵明川'].sort());
        expect(res.nextState.社交.find(npc => npc.姓名 === '周衡')?.id).toBe('NPC-002');
        expect(new Set(res.nextState.社交.map(npc => npc.id)).size).toBe(res.nextState.社交.length);
        expect(res.nextState.社交.find(npc => npc.姓名 === '张掌柜')?.简介).toContain('沈砚提到');
        expect(res.nextState.社交.filter(npc => npc.是否在场).map(npc => npc.姓名).sort()).toEqual(['顾霜晚', '赵明川'].sort());
        expect(res.nextState.社交.every(npc => !npc.是否队友)).toBe(true);
        expect(JSON.stringify(res.nextState.社交)).not.toMatch(/未公开的暗卫|幕后掌印使/);
        expect(res.nextState.directorBible.核心卡司.find(c => c.姓名 === '顾斩潮')?.是否已登场).toBe(false);
        expect(res.nextState.directorBible.当前幕次).toBe(2);
        expect(res.nextState.directorBible.伏笔台账.find(f => f.id === 'FS-004')?.状态).toBe('已回收');
        expect(res.nextState.directorBible.伏笔台账.find(f => f.表面载体 === '铜模')?.id).toBe('FS-005');
        expect(fs1?.状态).toBe('发酵中');
        expect(fs2?.状态).toBe('已回收');
        expect(res.offscreenSpillovers.some((s) => s.includes('封锁南渡渡口'))).toBe(true);
        expect(res.nextState.世界大事.some((s) => s.includes('封锁南渡渡口'))).toBe(true);
    });

    it('执行导演后处理V2 applies 新世界事件 and 女主规划更新 into next state', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 20 },
                幕后人物推进: [],
                新世界事件: [
                    { 事件名: '漕帮截银案发酵', 类型: '势力博弈', 事件说明: '漕帮与商会围绕截银对峙升级。', 发生时机: '进行中', 当前进展或执行后影响: '商会封锁了三处码头', 关联人物: ['何掌柜'], 关联势力: ['漕帮'], 关联地点: ['南渡口'], 主角参与度: 0.2 },
                    { 事件名: '红莲教水鬼夜袭传闻', 类型: '秘闻传闻', 事件说明: '传闻红莲教水鬼将在中元节夜袭渡口。', 发生时机: '待执行', 关联势力: ['红莲教'] }
                ],
                女主规划更新: {
                    阶段推进: [{ 阶段名: '初识试探', 阶段目标: ['与顾霜晚建立信任'], 主推女主: ['顾霜晚'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: ['好感度达到40'], 切换条件: ['完成渡口护送'] }],
                    女主条目: [{ 女主姓名: '顾霜晚', 类型: '红颜', 当前关系状态: '初识', 当前阶段: '试探', 已成立事实: ['客栈有一面之缘'], 阶段目标: ['摸清彼此来历'], 推进方式: ['并肩退敌'], 阻断因素: ['身份存疑'], 允许突破条件: ['救其一次性命'], 失败后回退: ['退回点头之交'] }],
                    女主互动事件: [{ 女主姓名: '顾霜晚', 事件名: '雨夜同行', 事件说明: '暴雨夜共同护送铜模。', 计划触发时间: '1:01:02:20:00', 前置条件: [], 触发条件: ['次日仍在客栈'], 阻断条件: [], 成功结果: ['获得信任'], 失败结果: [], 关联剧情任务: [], 当前状态: '待触发' }],
                    女主镜头规划: []
                },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '客栈盘查' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 1,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [{ id: 'NPC-002', 姓名: '顾霜晚', 是否在场: true } as any],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [
                { sender: '旁白', text: '顾霜晚在客栈大堂擦拭长剑，目光不时扫向楼梯口。' }
            ], shortTerm: '沈砚与顾霜晚同处客栈。', tavern_commands: [] },
            stream: false,
            playerInput: '下楼查看'
        });

        // 新世界事件：进行中 1 条 + 待执行 1 条
        expect(res.directorWorldEventCount).toBe(2);
        const ongoing = res.nextState.世界.进行中事件;
        expect(Array.isArray(ongoing) && ongoing.length).toBe(1);
        expect(ongoing?.[0]?.事件名).toBe('漕帮截银案发酵');
        expect(ongoing?.[0]?.当前进展).toBe('商会封锁了三处码头');
        const pending = res.nextState.世界.待执行事件;
        expect(Array.isArray(pending) && pending.length).toBe(1);
        expect(pending?.[0]?.事件名).toBe('红莲教水鬼夜袭传闻');
        expect(pending?.[0]?.当前状态).toBe('待执行');
        // 女主规划全量刷新
        expect(res.heroinePlanUpdated).toBe(true);
        const plan = res.nextState.女主剧情规划;
        expect(plan?.阶段推进).toHaveLength(1);
        expect(plan?.阶段推进[0]?.主推女主).toEqual(['顾霜晚']);
        expect(plan?.女主条目[0]?.女主姓名).toBe('顾霜晚');
        expect(plan?.女主互动事件[0]?.事件名).toBe('雨夜同行');
        expect(plan?.女主互动事件[0]?.计划触发时间).toBe('1:01:02:20:00');
    });

    it('执行导演后处理V2 keeps empty 新世界事件/女主规划更新 non-destructive', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];
        const existingPlan = {
            阶段推进: [{ 阶段名: '旧阶段', 阶段目标: ['旧目标'], 主推女主: ['旧女主'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: [], 切换条件: [] }],
            女主条目: [],
            女主互动事件: [],
            女主镜头规划: []
        };

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 15 },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '维持现状' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 3,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [{ 事件名: '旧事件', 类型: '势力博弈', 事件说明: '旧', 开始时间: '1:01:01:08:00', 预计结束时间: '1:01:01:20:00', 当前进展: '旧进展', 已产生影响: [], 关联人物: [], 关联势力: [], 关联地点: [], 关联分解组: [], 关联分歧线: [], 主角参与度: 0.1 }], 待执行事件: [{ 事件名: '旧待执行', 类型: '势力博弈', 事件说明: '旧', 计划执行时间: '1:01:01:08:00', 最早执行时间: '1:01:01:08:00', 最晚执行时间: '1:01:01:20:00', 前置条件: [], 触发条件: [], 阻断条件: [], 执行后影响: [], 错过后影响: [], 关联人物: [], 关联势力: [], 关联地点: [], 关联分解组: [], 关联分歧线: [], 当前状态: '待执行', 主角参与度: 0.1 }] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                女主剧情规划: existingPlan as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '客栈一切如常。' }], shortTerm: '平静一夜。', tavern_commands: [] },
            stream: false,
            playerInput: '休息'
        });

        // 缺失字段时不破坏既有事件与规划（旧待执行事件「旧待执行」的最早时间 1:01:01:08:00
        // 在推进 15 分钟后已到期 → 被确定性升级为进行中，这正是 Minor 修复的行为）
        expect(res.directorWorldEventCount).toBe(1);
        expect(res.nextState.世界.进行中事件.map((e: any) => e.事件名)).toContain('旧事件');
        expect(res.nextState.世界.进行中事件.map((e: any) => e.事件名)).toContain('旧待执行');
        expect(res.nextState.世界.待执行事件).toHaveLength(0);
        expect(res.heroinePlanUpdated).toBe(false);
        expect(res.nextState.女主剧情规划?.阶段推进[0]?.阶段名).toBe('旧阶段');
    });

    it('执行导演后处理V2 女主规划快照注入提示词且未提及条目被保留（Major 修复）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];
        const existingPlan = {
            阶段推进: [{ 阶段名: '初识', 阶段目标: ['建立信任'], 主推女主: ['顾霜晚'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: [], 切换条件: [] }],
            女主条目: [
                { 女主姓名: '顾霜晚', 类型: '红颜', 当前关系状态: '初识', 当前阶段: '试探', 已成立事实: ['客栈一面之缘'], 阶段目标: [], 推进方式: [], 阻断因素: [], 允许突破条件: [], 失败后回退: [] },
                { 女主姓名: '柳青瑶', 类型: '知己', 当前关系状态: '旧识', 当前阶段: '重逢', 已成立事实: ['多年前同门'], 阶段目标: [], 推进方式: [], 阻断因素: [], 允许突破条件: [], 失败后回退: [] }
            ],
            女主互动事件: [{ 女主姓名: '柳青瑶', 事件名: '旧约', 事件说明: '十年前约定的重逢。', 计划触发时间: '1:01:05:10:00', 前置条件: [], 触发条件: [], 阻断条件: [], 成功结果: [], 失败结果: [], 关联剧情任务: [], 当前状态: '待触发' }],
            女主镜头规划: []
        };

        // 导演只输出本回合涉及的顾霜晚条目，未提及柳青瑶
        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 10 },
                女主规划更新: {
                    阶段推进: [{ 阶段名: '初识', 阶段目标: ['建立信任'], 主推女主: ['顾霜晚'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: [], 切换条件: [] }],
                    女主条目: [{ 女主姓名: '顾霜晚', 类型: '红颜', 当前关系状态: '合作', 当前阶段: '同行', 已成立事实: ['并肩退敌'], 阶段目标: [], 推进方式: [], 阻断因素: [], 允许突破条件: [], 失败后回退: [] }],
                    女主互动事件: [{ 女主姓名: '顾霜晚', 事件名: '雨夜同行', 事件说明: '共同护送铜模。', 计划触发时间: '1:01:02:20:00', 前置条件: [], 触发条件: [], 阻断条件: [], 成功结果: [], 失败结果: [], 关联剧情任务: [], 当前状态: '待触发' }],
                    女主镜头规划: []
                },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '客栈' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 2,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [{ id: 'NPC-002', 姓名: '顾霜晚', 是否在场: true } as any],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                女主剧情规划: existingPlan as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '顾霜晚与沈砚并肩护送铜模。' }], shortTerm: '同行一夜。', tavern_commands: [] },
            stream: false,
            playerInput: '护送铜模'
        });

        // 提示词必须包含女主规划快照（模型才能看到已有条目）
        const promptText = vi.mocked(chatClient.请求模型文本).mock.lastCall?.[1]
            .map((m: any) => m.content).join('\n') || '';
        expect(promptText).toContain('女主剧情规划快照');
        expect(promptText).toContain('柳青瑶');

        // 快照里未提及的柳青瑶条目/事件必须保留
        const plan = res.nextState.女主剧情规划;
        expect(res.heroinePlanUpdated).toBe(true);
        expect(plan?.女主条目.some((e: any) => e.女主姓名 === '柳青瑶')).toBe(true);
        expect(plan?.女主条目.some((e: any) => e.女主姓名 === '顾霜晚' && e.当前关系状态 === '合作')).toBe(true);
        expect(plan?.女主互动事件.some((e: any) => e.事件名 === '旧约')).toBe(true);
        expect(plan?.女主互动事件.some((e: any) => e.事件名 === '雨夜同行')).toBe(true);
    });

    it('执行导演后处理V2 显式空数组清空女主规划字段、键缺失保留旧值（Minor 修复）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];
        const existingPlan = {
            阶段推进: [{ 阶段名: '旧阶段', 阶段目标: [], 主推女主: ['旧女主'], 次推女主: [], 禁止越级对象: [], 关联剧情任务: [], 阶段完成判定: [], 切换条件: [] }],
            女主条目: [{ 女主姓名: '旧女主', 类型: '知己', 当前关系状态: '疏远', 当前阶段: '', 已成立事实: [], 阶段目标: [], 推进方式: [], 阻断因素: [], 允许突破条件: [], 失败后回退: [] }],
            女主互动事件: [{ 女主姓名: '旧女主', 事件名: '旧事件', 事件说明: '已过期', 计划触发时间: '', 前置条件: [], 触发条件: [], 阻断条件: [], 成功结果: [], 失败结果: [], 关联剧情任务: [], 当前状态: '已过期' }],
            女主镜头规划: [{ 女主姓名: '旧女主', 镜头标题: '旧镜头', 镜头内容: '', 触发时间: '', 触发条件: [], 关联事件: [], 关联剧情任务: [], 沉淀内容: [], 当前状态: '' }]
        };

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 10 },
                // 显式清空 互动事件 与 镜头规划；键缺失（无 女主条目/阶段推进 键）应保留旧值
                女主规划更新: {
                    女主互动事件: [],
                    女主镜头规划: []
                },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '客栈' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 4,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                女主剧情规划: existingPlan as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '客栈里风平浪静。' }], shortTerm: '无事发生。', tavern_commands: [] },
            stream: false,
            playerInput: '休息'
        });

        const plan = res.nextState.女主剧情规划;
        // 显式 [] 被采纳：互动事件与镜头规划清空
        expect(plan?.女主互动事件).toHaveLength(0);
        expect(plan?.女主镜头规划).toHaveLength(0);
        // 键缺失：阶段推进与女主条目保留旧值
        expect(plan?.阶段推进[0]?.阶段名).toBe('旧阶段');
        expect(plan?.女主条目[0]?.女主姓名).toBe('旧女主');
    });

    it('执行导演后处理V2 待执行事件采纳导演预计时间（Major 修复）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 20 },
                新世界事件: [
                    { 事件名: '中元夜袭', 类型: '秘闻传闻', 事件说明: '红莲教水鬼将在中元节夜袭渡口。', 发生时机: '待执行（3:01:02:18:30）', 关联势力: ['红莲教'] }
                ],
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '渡口' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 1,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 年份: 1, 月份: 1, 日期: 1, 小时: 8, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '渡口传来红莲教夜袭的传闻。' }], shortTerm: '听闻传闻。', tavern_commands: [] },
            stream: false,
            playerInput: '打听消息'
        });

        expect(res.directorWorldEventCount).toBe(1);
        const pending = res.nextState.世界.待执行事件;
        expect(pending?.[0]?.事件名).toBe('中元夜袭');
        // 导演给的预计时间 3:01:02:18:30 被采纳为计划/最早执行时间
        expect(pending?.[0]?.计划执行时间).toBe('3:01:02:18:30');
        expect(pending?.[0]?.最早执行时间).toBe('3:01:02:18:30');
        // 最晚执行时间按预计时间 +1440 分钟推进，早于之前的「当前时间+1440」
        expect(pending?.[0]?.最晚执行时间).toBe('3:01:03:18:30');
    });

    it('执行导演后处理V2 跨年预计时间按结构化字段比较（Minor 修复）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 10 },
                新世界事件: [
                    // 年份 9 与 10 字符串比较 "10:..." < "9:..."，结构化比较才能识别为未来
                    { 事件名: '十年之约', 类型: '秘闻传闻', 事件说明: '十年之约到期。', 发生时机: '待执行（10:01:01:08:00）' }
                ],
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '约定之地' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 1,
                gameInitialTime: '9:12:30:23:40',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '9:12:30:23:40', 年份: 9, 月份: 12, 日期: 30, 小时: 23, 分钟: 40, 季节: '冬', 天气: '晴', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 区地点: '', 子地点: '', 具体地点: '临安西市客栈' } as any,
                社交: [],
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '十年之约的传闻再起。' }], shortTerm: '听闻十年之约。', tavern_commands: [] },
            stream: false,
            playerInput: '回忆往事'
        });

        const pending = res.nextState.世界.待执行事件;
        // 跨年未来时间（9 年末 -> 10 年初）必须被采纳，而不是回落为当前时间
        expect(pending?.[0]?.计划执行时间).toBe('10:01:01:08:00');
        expect(pending?.[0]?.最早执行时间).toBe('10:01:01:08:00');
    });

    it('执行导演后处理V2 已到期旧待执行事件确定性升级为进行中（Minor 修复）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];

        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 10 },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '渡口' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 5,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:03:12:00', 年份: 1, 月份: 1, 日期: 3, 小时: 12, 分钟: 0, 季节: '春', 天气: '小雨', 大地点: '临安', 中地点: '西市', 小地点: '渡口', 区地点: '', 子地点: '', 具体地点: '临安西市渡口' } as any,
                社交: [],
                世界: {
                    地图层级: [], 势力列表: [], 江湖史册: [],
                    进行中事件: [],
                    待执行事件: [
                        { 事件名: '旧约夜袭', 类型: '秘闻传闻', 事件说明: '红莲教水鬼夜袭渡口。', 计划执行时间: '1:01:02:20:00', 最早执行时间: '1:01:02:20:00', 最晚执行时间: '1:01:03:20:00', 前置条件: [], 触发条件: [], 阻断条件: [], 执行后影响: [], 错过后影响: [], 关联人物: [], 关联势力: [], 关联地点: [], 关联分解组: [], 关联分歧线: [], 当前状态: '待执行', 主角参与度: 0.3 }
                    ]
                } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [{ sender: '旁白', text: '渡口气氛骤然紧张。' }], shortTerm: '渡口紧张。', tavern_commands: [] },
            stream: false,
            playerInput: '巡视渡口'
        });

        // 已到期的旧待执行事件被确定性升级为进行中（不依赖模型输出命令）
        const ongoing = res.nextState.世界.进行中事件;
        expect(ongoing?.some((e: any) => e.事件名 === '旧约夜袭' && e.当前状态 === '正在发酵')).toBe(true);
        // 不再留在待执行队列
        expect(res.nextState.世界.待执行事件?.some((e: any) => e.事件名 === '旧约夜袭')).toBe(false);
    });

    it('从状态构建2_0导演圣经 upgrades legacy 1.x saves without duplicating protagonist into cast', () => {
        const bible = 从状态构建2_0导演圣经({
            worldPrompt: '北境风雪江湖',
            role: { 姓名: '沈砚', 性别: '男' } as any,
            social: [
                { 姓名: '沈砚', 身份: '重复主角' },
                { 姓名: '苏清寒', 性别: '女', 身份: '听雪楼剑侍', 境界: '金丹期', 是否在场: true }
            ],
            world: {
                势力列表: [{ ID: 'F1', 名称: '听雪楼', 势力类型: '宗门', 关系网: { 黑风寨: '敌对' } } as any]
            },
            storyPlan: {
                跨章延续事项: [{ 标题: '残剑缺口之谜', 延续到何时: '第2幕', 后续接续条件: ['寻访铸剑师'] }]
            } as any
        });

        expect(bible.核心卡司.some((c) => c.姓名 === '沈砚')).toBe(false);
        expect(bible.核心卡司.some((c) => c.姓名 === '苏清寒')).toBe(true);
        expect(bible.势力暗账[0]?.名称).toBe('听雪楼');
        expect(bible.伏笔台账.some((f) => f.表面载体 === '残剑缺口之谜')).toBe(true);
    });

    it('提取2_0流式正文预览 hides raw thinking and strips ### 正文 prefix, and parseStoryRawText cleans Judge leaks', () => {
        expect(提取2_0流式正文预览('<thinking>内部推演</thinking>')).not.toContain('内部推演');
        expect(提取2_0流式正文预览('<thinking>构思</thinking><正文>\n### 正文\n夜风吹灭了灯笼。')).toBe('夜风吹灭了灯笼。');

        const parsed = parseStoryRawText([
            '<thinking>ok</thinking>',
            '<正文>',
            '【沈砚】“这一剑我接下了。”',
            '判定类型：身手检定',
            '行动目标：硬接来袭剑招',
            '判定值拆解：基础B10 + 环境E0 = 10',
            '变量影响：好感度+2',
            '院门吱呀一声被推开。',
            '</正文>',
            '<短期记忆>沈砚接下一剑。</短期记忆>',
            '<行动选项>',
            'A.顺势追击',
            'B.收剑入鞘',
            '</行动选项>'
        ].join('\n'));
        const bodyText = parsed.logs.map((l) => l.text).join('\n');
        expect(bodyText).toContain('院门吱呀一声被推开');
        expect(bodyText).not.toContain('判定类型：');
        expect(bodyText).not.toContain('变量影响：');
        expect(bodyText).not.toContain('行动目标：');
    });

    it('StoryModal shows planted/fermenting clues safely without leaking unrevealed secrets', () => {
        const bible = 创建空白导演圣经();
        bible.宏观分幕大纲 = [{
            幕次: 1,
            标题: '津门夜雨',
            核心矛盾: '盐引失窃',
            主角目标与破局路径: '寻回账簿',
            关键势力与人物: ['柳青丝'],
            跃迁至下一幕条件: '入夜探仓',
            当前状态: '推进中'
        }];
        bible.伏笔台账 = [
            {
                id: 'FS-PLANTED',
                类型: '物件',
                表面载体: '生锈铜算盘',
                底层真相: '绝密真相_不应该提前剧透',
                知情人: [],
                盲区人物: ['沈砚'],
                建议埋设阶段: '第1回合',
                建议回收阶段: '第4回合',
                触发或回收条件: '拆解算盘',
                状态: '发酵中',
                埋设回合: 1,
                埋设落点描述: '柜台暗格内发现缺珠算盘'
            },
            {
                id: 'FS-RECOVERED',
                类型: '身份暗桩',
                表面载体: '红绳旧铃',
                底层真相: '真相_失散师妹信物已验证',
                知情人: ['沈砚'],
                盲区人物: [],
                建议埋设阶段: '第0回合',
                建议回收阶段: '第2回合',
                触发或回收条件: '对暗号',
                状态: '已回收',
                埋设回合: 0,
                埋设落点描述: '腕间一晃而过的银铃'
            }
        ];

        const html = renderToStaticMarkup(
            React.createElement(StoryModal, {
                story: { 当前章节: undefined as any, 历史卷宗: [] } as any,
                directorBible: bible,
                worldEvents: ['码头戒严升级'],
                onClose: () => {}
            })
        );
        expect(html).toContain('生锈铜算盘');
        expect(html).toContain('柜台暗格内发现缺珠算盘');
        expect(html).not.toContain('绝密真相_不应该提前剧透');
        expect(html).toContain('真相_失散师妹信物已验证');
        expect(html).toContain('码头戒严升级');
    });

    it('执行导演后处理V2 在女主规划快照缺字段时不再抛 reading filter（diag_20261202151442 回归）', async () => {
        const bible = 创建空白导演圣经();
        bible.核心卡司 = [];
        vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<导演更新JSON>' + JSON.stringify({
                环境变更: { 推进分钟数: 20 },
                幕后人物推进: [],
                // 导演只写镜头规划：旧实现会读 base.阶段推进.filter，而快照里根本没有阶段推进
                女主规划更新: {
                    女主镜头规划: [{ 女主姓名: '顾霜晚', 镜头标题: '檐下初见', 镜头内容: '她替你挡下一支冷箭。', 触发时间: '1:01:02:20:00', 触发条件: ['次日仍在客栈'], 当前状态: '待触发' }]
                },
                动态重规划: { 需要重规划: false },
                下回合导演简报: { 本回合舞台焦点: '客栈盘查' }
            }) + '</导演更新JSON>'
        );

        const res = await 执行导演后处理V2({
            state: {
                turnIndex: 0,
                gameInitialTime: '1:01:01:08:00',
                worldPrompt: '江南武林',
                directorBible: bible,
                角色: { 姓名: '沈砚', 当前血量: 100, 最大血量: 100 } as any,
                环境: { 时间: '1:01:01:08:00', 大地点: '临安', 中地点: '西市', 小地点: '客栈', 具体地点: '临安西市客栈' } as any,
                社交: [] as any,
                世界: { 地图层级: [], 势力列表: [], 江湖史册: [], 进行中事件: [], 待执行事件: [] } as any,
                剧情: { 当前章节: { 标题: '第一章', 原文内容: '', 当前分解组: 1 }, 历史卷宗: [] } as any,
                剧情规划: { 近期剧情规划: [], 中期剧情规划: [], 长期剧情规划: [], 跨章延续事项: [] } as any,
                // 残缺快照：只有女主条目、缺另外三个键（旧存档读回或旧版本命令写入的典型形态）
                女主剧情规划: { 女主条目: [{ 女主姓名: '顾霜晚', 类型: '红颜', 当前关系状态: '初识', 当前阶段: '试探' }] } as any,
                记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
                历史记录: [],
                任务列表: [],
                世界大事: []
            },
            apiConfig: { id: 'dir', 名称: '测试', 供应商: 'openai_compatible', baseUrl: 'https://example.test/v1', apiKey: 'k', model: 'm' } as any,
            storyResponse: { logs: [
                { sender: '旁白', text: '顾霜晚在客栈大堂擦拭长剑，目光不时扫向楼梯口。' }
            ], shortTerm: '沈砚与顾霜晚同处客栈。', tavern_commands: [] },
            stream: false,
            playerInput: '下楼查看'
        });

        const plan = res.nextState.女主剧情规划;
        // 旧条目保留 + 新镜头并入，四个键齐全
        expect(plan?.女主条目?.[0]?.女主姓名).toBe('顾霜晚');
        expect(plan?.女主镜头规划?.[0]?.镜头标题).toBe('檐下初见');
        expect(plan?.阶段推进).toEqual([]);
        expect(plan?.女主互动事件).toEqual([]);
    });

    it('渲染开局回合V2 在未开酒馆预设时保留《山海提灯》白描文风、开局COT与无名角色说话人约束', async () => {
        const request = vi.mocked(chatClient.请求模型文本).mockResolvedValueOnce(
            '<正文>\n【旁白】屋顶瓦缝漏下冷雨。\n【血煞盟帮众】“先搜这间破柴房！”\n</正文>\n<短期记忆>雨夜藏身柴房。</短期记忆>'
        );
        const res = await 渲染开局回合V2({
            turnIndex: 0,
            gameInitialTime: '3721:08:14:00:00',
            worldPrompt: '太古界九州江湖。',
            directorBible: 创建空白导演圣经(),
            世界: {},
            剧情: {},
            社交: [],
            角色: { 姓名: '杨培强' } as any,
            环境: { 大地点: '太古界', 中地点: '中州大地', 小地点: '落霞城', 具体地点: '破旧柴房' } as any,
            记忆系统: { 回忆档案: [], 即时记忆: [], 短期记忆: [], 中期记忆: [], 长期记忆: [] },
            历史记录: [],
            任务列表: [],
            世界大事: []
        } as any, {
            gameConfig: { ...默认游戏设置, 启用酒馆预设模式: false, 启用行动选项: false, 启用严格正文对白格式: true },
            openingConfig: {} as any,
            worldConfig: { worldName: '墨色江湖 2.0' },
            apiConfig: { id: 'main', model: 'test' } as any
        }, { stream: false });

        const sentMessages = request.mock.calls[0][1].map((m) => m.content).join('\n');
        expect(sentMessages).toContain('山海提灯');
        expect(sentMessages).toContain('行为逻辑');
        expect(sentMessages).toContain('开局COT');
        expect(sentMessages).toContain('血煞盟帮众');
        expect(res.response.logs).toEqual([
            { sender: '旁白', text: '屋顶瓦缝漏下冷雨。' },
            { sender: '血煞盟帮众', text: '“先搜这间破柴房！”' }
        ]);
    });
});
