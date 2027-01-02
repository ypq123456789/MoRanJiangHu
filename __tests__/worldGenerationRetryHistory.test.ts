import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as worldBible from '../engine/storyV2/worldBibleGenerator';
import { 初始化世界与圣经V2 } from '../engine/storyV2/runner';
import { 创建会话生命周期工作流 } from '../hooks/useGame/sessionLifecycleWorkflow';
import * as openingStory from '../hooks/useGame/openingStoryWorkflow';
import * as textAI from '../services/ai/text';
import type { 聊天记录结构 } from '../types';

vi.mock('../services/dbService', async (importOriginal) => ({
    ...await importOriginal<typeof import('../services/dbService')>(),
    保存设置: vi.fn(async () => {})
}));
vi.mock('../services/ai/text', async (importOriginal) => ({
    ...await importOriginal<typeof import('../services/ai/text')>(),
    generateWorldFoundationData: vi.fn()
}));

const world = { worldPrompt: '新世界设定', mapLayers: [], factions: [], rawText: '<世界观>新世界设定</世界观>' };
const config = { worldName: '江南' } as any;
const role = { 姓名: '小舟', 天赋列表: [] } as any;
const createSession = (gameConfig: Record<string, boolean> = {}) => {
    let generation = 0;
    let history: 聊天记录结构[] = [];
    let latestConfig: any = null;
    const abortControllerRef = { current: null as AbortController | null };
    const loading = vi.fn();
    const setHistory = (value: 聊天记录结构[] | ((history: 聊天记录结构[]) => 聊天记录结构[])) => {
        history = typeof value === 'function' ? value(history) : value;
    };
    const deps = {
        view: 'game', loading: false,
        apiConfig: { activeConfigId: 'main', configs: [{ id: 'main', baseUrl: 'https://example.test/v1', apiKey: 'test', model: 'old' }] },
        gameConfig: { 启用修炼体系: false, 启用2_0剧情引擎: false, ...gameConfig },
        prompts: [{ id: 'core_world', 标题: '世界', 内容: '', 启用: true }], 世界书列表: [],
        abortControllerRef,
        更新会话代次: () => { generation++; abortControllerRef.current?.abort(); abortControllerRef.current = null; },
        读取会话代次: () => generation,
        设置历史记录: setHistory, 追加系统消息: (content: string) => setHistory([...history, { role: 'system', content, timestamp: Date.now() }]),
        get 历史记录() { return history; }, get 最近开局配置() { return latestConfig; },
        设置最近开局配置: (value: any) => { latestConfig = value; },
        创建开场基础状态: () => ({ 世界: {}, 角色: role, 环境: {} }), 构建前端清空开场状态: (value: any) => value,
        创建开场命令基态: () => ({}), 应用开场基态: () => setHistory([]),
        捕获开局提示词基线: vi.fn(), 恢复开局提示词基线: vi.fn(), 删除本局开局自动存档: vi.fn(), 深拷贝: structuredClone,
        重置自动存档状态: vi.fn(), 清空重Roll快照: vi.fn(), 设置开局配置: vi.fn(), 设置导演圣经: vi.fn(),
        setView: vi.fn(), setLoading: loading, setPrompts: vi.fn(), setShowSettings: vi.fn(),
        获取当前视觉设置快照: () => ({}), 获取当前场景图片档案快照: () => ({}), 推入重Roll快照: vi.fn(),
        应用并同步记忆系统: vi.fn(), 清空变量生成上下文缓存: vi.fn(), setWorldEvents: vi.fn(),
        切换生图存档作用域: vi.fn(), 设置场景图片档案: vi.fn(), 设置角色锚点列表: vi.fn(), 设置当前角色锚点ID: vi.fn(),
        设置开局主剧情进度: vi.fn(), 设置开局文章优化进度: vi.fn(), 设置开局变量生成进度: vi.fn(),
        设置开局导演进度: vi.fn(), 设置开局世界演变进度: vi.fn(), 设置开局规划进度: vi.fn(), 设置开局地图更新进度: vi.fn()
    };
    const flow = 创建会话生命周期工作流(deps as any);
    return { deps, flow, start: () => flow.handleGenerateWorld(config, role, undefined, 'step'),
        get history() { return history; } };
};

describe('开局世界生成重试', () => {
    const generate = vi.mocked(textAI.generateWorldFoundationData);
    beforeEach(() => { generate.mockReset(); });
    afterEach(() => { vi.restoreAllMocks(); });

    it.each([true, false])('2.0 开局和独立引擎入口均把玩家的自动重试开关 %s 传给世界生成器', async enabled => {
        const session = createSession({ 启用2_0剧情引擎: true, 启用自动重试: enabled });
        const stop = new Error('测试到达世界生成器');
        const generateBible = vi.spyOn(worldBible, '生成世界与导演圣经V2').mockRejectedValue(stop);
        await session.start();
        await expect(初始化世界与圣经V2({
            charData: role,
            config: { gameConfig: session.deps.gameConfig, worldConfig: config, openingConfig: {} } as any
        })).rejects.toBe(stop);
        for (const [options] of generateBible.mock.calls) {
            expect(options).toMatchObject({ autoRetry: enabled });
        }
        expect(generateBible).toHaveBeenCalledTimes(2);
    });

    it('非流式完整重试期间持续显示最新失败原因和次数，耗尽后只显示一次详情', async () => {
        const session = createSession({ 启用2_0剧情引擎: true, 启用自动重试: true, 启用非流式输出: true });
        const progress: string[] = [];
        const failure = '2.0 世界观与导演圣经未通过完整性校验：势力地盘缺失。已自动重试 2 次。';
        vi.spyOn(worldBible, '生成世界与导演圣经V2').mockImplementationOnce(async options => {
            expect(options.stream).toBe(false);
            options.onRegenerate?.(1, ['<世界基底>村庄跳级']);
            progress.push(session.history.at(-1)!.content);
            options.onRegenerate?.(2, ['<导演圣经>势力地盘缺失']);
            progress.push(session.history.at(-1)!.content);
            throw Object.assign(new Error(failure), { name: 'WorldBibleValidationError' });
        });
        await session.start();
        expect(progress[0]).toContain('村庄跳级');
        expect(progress[1]).toMatch(/第 2 次/);
        expect(progress[1]).toContain('势力地盘缺失');
        expect(progress[1]).not.toContain('首稿');
        expect(session.history.filter(item => item.content.includes(failure))).toHaveLength(1);
        expect(session.history.at(-1)?.content).toContain('快速重开');
        expect(session.deps.设置导演圣经).not.toHaveBeenCalled();
    });

    it('停止世界生成会中止当前自动重试，迟到的模型结果不会改写取消状态', async () => {
        const session = createSession({ 启用2_0剧情引擎: true, 启用自动重试: true });
        let release!: () => void;
        const generateBible = vi.spyOn(worldBible, '生成世界与导演圣经V2').mockImplementationOnce(async options => {
            options.onRegenerate?.(1, ['地图层级错误']);
            await new Promise<void>(resolve => { release = resolve; });
            options.onRegenerate?.(2, ['过期重试']);
            throw new Error('过期结果');
        });
        const request = session.start();
        await vi.waitFor(() => expect(generateBible).toHaveBeenCalledOnce());
        try {
            const controller = session.deps.abortControllerRef.current;
            expect(controller).not.toBeNull();
            controller!.abort();
            expect(generateBible.mock.calls[0][0].signal?.aborted).toBe(true);
            await request;
            expect(session.history.map(item => item.content)).toEqual([expect.stringMatching(/已(?:停止|取消)/)]);
            expect(session.deps.setLoading).toHaveBeenLastCalledWith(false);
            expect(session.deps.abortControllerRef.current).toBeNull();
        } finally {
            release();
            await request;
        }
        expect(session.history.at(-1)?.content).not.toContain('过期');
        expect(session.deps.设置导演圣经).not.toHaveBeenCalled();
    });

    it('429 后换模型仅重建世界，当前错误可见，重试成功后只保留新的写入提示', async () => {
        const session = createSession();
        generate.mockRejectedValueOnce(new Error('HTTP 429')).mockResolvedValueOnce(world);
        await session.start();
        expect(session.history.map(item => item.content)).toEqual([
            '【生成失败】HTTP 429', expect.stringMatching(/\[开局生成失败\]（v[^）]+）HTTP 429/)
        ]);
        session.deps.apiConfig.configs[0].model = 'new';
        await session.flow.handleQuickRestart('world_only');
        expect(generate.mock.lastCall?.[2].model).toBe('new');
        expect(session.history.map(item => item.content)).toEqual([expect.stringContaining('世界观提示词已写入')]);
    });

    it.each(['成功', '失败'] as const)('旧模型迟到的流式预览及%s不会改写新会话', async (outcome) => {
        const session = createSession();
        let finish!: () => void;
        let preview!: () => void;
        generate.mockImplementationOnce(async (_seed, _char, _api, stream) => {
            preview = () => stream?.onDelta?.('', '旧模型的迟到预览');
            await new Promise<void>(resolve => { finish = resolve; });
            if (outcome === '失败') throw new Error('旧 HTTP 429');
            return { ...world, worldPrompt: '过期世界' };
        }).mockResolvedValueOnce(world);
        const abandoned = session.start();
        await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
        await session.flow.handleQuickRestart('world_only');
        const completed = [...session.history];
        session.deps.setPrompts.mockClear();
        session.deps.setLoading.mockClear();
        preview();
        finish();
        await abandoned;
        expect(session.history).toEqual(completed);
        expect(session.deps.setPrompts).not.toHaveBeenCalled();
        expect(session.deps.setLoading).not.toHaveBeenCalled();
    });

    it('确认重开后立即撤下旧故障，等待清理旧自动档时仍可阅读世界资料', async () => {
        const session = createSession();
        generate.mockRejectedValueOnce(new Error('旧 429')).mockResolvedValueOnce(world);
        await session.start();
        const note = { role: 'system' as const, content: '世界书已导入', timestamp: 1 };
        session.deps.设置历史记录([note, ...session.history]);
        let resume!: () => void;
        session.deps.删除本局开局自动存档.mockImplementationOnce(() => new Promise<void>(resolve => { resume = resolve; }));
        const restart = session.flow.handleQuickRestart('world_only');
        const preparing = [...session.history];
        resume();
        await restart;
        expect(preparing).toEqual([note]);
    });

    it.each(['opening_only', 'all'] as const)('%s 换模型重试时重新建快照，重 Roll 可恢复的历史不含旧错误', async mode => {
        const session = createSession();
        generate.mockRejectedValueOnce(new Error('旧 429')).mockResolvedValueOnce(world);
        await session.start();
        // React 事件处理器捕获的是点击时的历史，设置新历史后，本次调用中的闭包仍然读到旧值。
        const worldNote = { role: 'system', content: '玩家写入的世界设定', timestamp: 1 };
        const playerText = { role: 'user', content: '我记得旧 429', timestamp: 2 };
        Object.defineProperty(session.deps, '历史记录', { value: [worldNote, playerText, ...session.history] });
        session.deps.apiConfig.configs[0].model = 'new';
        const opening = vi.spyOn(openingStory, '执行开场剧情生成工作流').mockRejectedValueOnce(new Error('新错误'));
        try {
            await session.flow.handleQuickRestart(mode);
            expect(opening).toHaveBeenCalledOnce();
            expect(opening.mock.calls[0][3].model).toBe('new');
            expect(generate).toHaveBeenCalledTimes(mode === 'all' ? 2 : 1);
            expect(session.deps.推入重Roll快照.mock.lastCall?.[0].回档前历史).toEqual([worldNote, playerText]);
            expect(session.history.map(item => item.content)).toEqual(['【生成失败】新错误', expect.stringContaining('新错误')]);
        } finally {
            opening.mockRestore();
        }
    });
});
