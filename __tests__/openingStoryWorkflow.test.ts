import { afterEach, describe, expect, it, vi } from 'vitest';
import { 安全触发开局主角自动生图, 执行开场剧情生成工作流 } from '../hooks/useGame/openingStoryWorkflow';
import { naturalProseSettingsService } from '../services/naturalProseSettingsService';
import * as novelInjection from '../services/novelDecompositionInjection';
import * as storyRenderer from '../engine/storyV2/storyTurnRenderer';
import * as director from '../engine/storyV2/directorPostTurn';
import * as apiConfig from '../utils/apiConfig';
import * as mapUpdate from '../hooks/useGame/mapUpdateWorkflow';
import * as variables from '../hooks/useGame/variableModelWorkflow';
import * as textAI from '../services/ai/text';
import { createOpeningRig, fandomOpeningConfig, openingBody } from './helpers/openingWorkflowFixture';

afterEach(() => vi.restoreAllMocks());

describe('openingStoryWorkflow', () => {
    it.each(['小说拆分', '文章优化', '变量生成', '地图更新', '取消导演'] as const)('V2 开局在%s等待期间的切档和当前用户取消', async (stage) => {
        let resume!: () => void;
        const pending = new Promise<void>(resolve => { resume = resolve; });
        const rendered = { response: { logs: [{ sender: '旁白', text: '旧档正文。' }] }, rawText: '旧档正文。' };
        const api = { baseUrl: 'https://example.org', model: 'test', apiKey: 'test' } as any;
        vi.spyOn(naturalProseSettingsService, 'load').mockResolvedValue({} as any);
        const novel = vi.spyOn(novelInjection, '获取开局小说拆分注入文本').mockImplementation(async () => {
            if (stage === '小说拆分') await pending;
            return '';
        });
        vi.spyOn(apiConfig, '获取文章优化接口配置').mockReturnValue(api);
        vi.spyOn(apiConfig, '获取变量计算接口配置').mockReturnValue(api);
        vi.spyOn(apiConfig, '变量校准功能已启用').mockReturnValue(stage === '变量生成');
        vi.spyOn(apiConfig, '获取地图自动更新接口配置').mockReturnValue(api);
        const variable = vi.spyOn(variables, '执行变量模型校准工作流').mockImplementation(async () => {
            await pending;
            return { commands: [], model: 'test', reports: [], rawText: '' };
        });
        const map = vi.spyOn(mapUpdate, '生成地图更新').mockImplementation(async () => {
            await pending;
            return { ok: true, phase: 'done' as const, commands: [], rawText: '', statusText: '已更新' };
        });
        const render = vi.spyOn(storyRenderer, '渲染开局回合V2').mockResolvedValue(rendered as any);
        const direct = vi.spyOn(director, '执行导演后处理V2').mockImplementation(async ({ state }) => {
            if (stage === '取消导演') await pending;
            return { nextState: state, rawText: '', replanned: false, offscreenSpillovers: [], plantedForeshadows: [],
                fermentedForeshadows: [], paidOffForeshadows: [], directorWorldEventCount: 0, heroinePlanUpdated: false,
                directorMs: 1, contextChars: 0 };
        });
        const deps = {
            abortControllerRef: { current: null as AbortController | null }, apiConfig: {}, 导演圣经: {},
            规范化环境信息: () => ({}), 规范化剧情状态: () => ({}), 规范化剧情规划状态: () => ({}),
            规范化女主剧情规划状态: () => ({}), 规范化同人剧情规划状态: () => ({}), 规范化同人女主剧情规划状态: () => ({}),
            规范化角色物品容器映射: () => ({}), 规范化社交列表: () => [], 规范化世界状态: () => ({}),
            规范化门派状态: () => ({}), 规范化战斗状态: () => ({}),
            游戏设置启用自动重试: () => false, 计算回复耗时秒: () => 1, 估算AI输出Token: () => 1,
            文章优化功能已开启: () => stage === '文章优化',
            执行带自动重试的生成请求: ({ action }: any) => action(),
            执行正文润色: vi.fn(async () => { await pending; return { ...rendered, applied: true }; }),
            设置历史记录: vi.fn(), 设置开局主剧情进度: vi.fn(), 设置开局文章优化进度: vi.fn(),
            设置开局规划进度: vi.fn(), 设置开局世界演变进度: vi.fn(),
            设置开局变量生成进度: vi.fn(), 设置开局地图更新进度: vi.fn(), 设置角色: vi.fn(),
            请求开局阶段失败决策: vi.fn(async () => 'skip' as const),
            设置开局导演进度: vi.fn(), 设置导演圣经: vi.fn(), performAutoSave: vi.fn()
        };
        const opening = 执行开场剧情生成工作流({}, [], true, api, undefined, deps as any);
        const waiting = { 小说拆分: novel, 文章优化: deps.执行正文润色, 变量生成: variable, 地图更新: map, 取消导演: direct }[stage]!;
        await vi.waitFor(() => expect(waiting).toHaveBeenCalled());
        deps.abortControllerRef.current!.abort();
        if (stage === '取消导演') {
            resume();
            await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
            expect(deps.设置开局导演进度).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'cancelled' }));
            expect(deps.abortControllerRef.current).toBeNull();
            return;
        }
        const next = new AbortController();
        deps.abortControllerRef.current = next;
        vi.clearAllMocks();
        resume();
        await opening;
        for (const write of [deps.设置历史记录, deps.设置开局主剧情进度, deps.设置开局文章优化进度,
            deps.设置开局规划进度, deps.设置开局世界演变进度, deps.设置开局导演进度, deps.设置导演圣经,
            deps.设置开局变量生成进度, deps.设置开局地图更新进度, deps.设置角色, deps.performAutoSave, render, direct, variable, map]) {
            expect(write).not.toHaveBeenCalled();
        }
        expect(deps.abortControllerRef.current).toBe(next);
    });

    it('切换存档后，迟到的开局请求不会写入新局或清空新请求', async () => {
        let resume!: (value: { enabled: boolean }) => void;
        const load = vi.spyOn(naturalProseSettingsService, 'load')
            .mockImplementation(() => new Promise(resolve => { resume = resolve; }));
        const deps = {
            abortControllerRef: { current: null as AbortController | null },
            设置历史记录: vi.fn(), 设置开局主剧情进度: vi.fn(), 设置开局导演进度: vi.fn(),
            规范化环境信息: () => ({})
        };
        try {
            const abandoned = 执行开场剧情生成工作流({}, [], false, {} as any, undefined, deps as any);
            const current = new AbortController();
            deps.abortControllerRef.current!.abort();
            deps.abortControllerRef.current = current;
            deps.设置历史记录.mockClear();
            resume({ enabled: false });
            await abandoned;
            expect(deps.abortControllerRef.current).toBe(current);
            expect(deps.设置历史记录).not.toHaveBeenCalled();
            expect(deps.设置开局主剧情进度).not.toHaveBeenCalled();
            expect(deps.设置开局导演进度).not.toHaveBeenCalled();
        } finally {
            load.mockRestore();
        }
    });

    it.each(['v2', 'legacy'] as const)('%s 变量普通失败保持等待，明确 retry 仅重跑变量，后续地图与存档随后启动', async path => {
        const rig = createOpeningRig({ path, postStages: true });
        vi.spyOn(textAI, 'generateWorldEvolutionUpdate').mockResolvedValue({ commands: [], updates: [], rawText: '<命令></命令>' } as any);
        vi.spyOn(textAI, 'generatePlanningAnalysis').mockResolvedValue({ commands: [], shouldUpdate: false, rawText: '<命令></命令>' } as any);
        const variable = vi.spyOn(variables, '执行变量模型校准工作流')
            .mockRejectedValueOnce(new Error('变量接口暂时断开'))
            .mockResolvedValueOnce({ commands: [], reports: [], rawText: '', model: 'test-model' });
        let settled = false;
        const opening = rig.start().finally(() => { settled = true; });
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'variable', stageLabel: '开局变量生成',
            kind: 'stage', canReroll: false, manualAttempt: 1, errorText: '变量接口暂时断开' });
        expect(rig.requests[0].signal).toBe(rig.deps.abortControllerRef.current.signal);
        await Promise.resolve();
        expect(settled).toBe(false);
        expect(variable).toHaveBeenCalledTimes(1);
        expect(rig.mapUpdate).not.toHaveBeenCalled();
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.deps.设置开局变量生成进度).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'error' }));
        const params = variable.mock.calls[0][0];
        expect(params).toMatchObject({ isOpeningRound: true, openingTaskContext: {
            currentGameTime: '1:01:01:08:00', openingRoleSetupText: expect.stringContaining('贺闻渡'), openingConfigText: expect.stringContaining('保留渡口开场') } });
        expect(params.openingVariableRepair).toMatchObject({ assertCurrent: expect.any(Function),
            onPrepared: expect.any(Function), onFullGenerationPrepared: expect.any(Function) });
        rig.answer(0, 'retry');
        await opening;
        expect(variable).toHaveBeenCalledTimes(2);
        expect(path === 'v2' ? rig.render : rig.story).toHaveBeenCalledTimes(1);
        expect(rig.mapUpdate).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it.each(['v2', 'legacy'] as const)('%s 普通阶段拒绝无效 reroll 决策，停止开局而不静默跳过', async path => {
        const rig = createOpeningRig({ path, polish: true });
        vi.spyOn(variables, '执行变量模型校准工作流').mockResolvedValue({ commands: [], reports: [], rawText: '', model: 'test' });
        const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        rig.deps.执行正文润色.mockRejectedValueOnce(new Error('文章优化不可用'));
        const opening = rig.start();
        const assertion = expect(opening).rejects.toThrow('决策无效');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'polish', kind: 'stage', canReroll: false });
        rig.answer(0, 'reroll');
        await assertion;
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.deps.设置开局文章优化进度.mock.calls.some(([progress]: any[]) => progress.phase === 'skipped')).toBe(false);
        errorLog.mockRestore();
    });

    it.each(['v2', 'legacy'] as const)('%s 文章优化返回 applied:false 携带 error 时等待明确选择后才能继续', async path => {
        const rig = createOpeningRig({ path, polish: true });
        const variable = vi.spyOn(variables, '执行变量模型校准工作流').mockResolvedValue({ commands: [], reports: [], rawText: '', model: 'test' });
        rig.deps.执行正文润色.mockResolvedValueOnce({ applied: false, error: '优化后正文为空', rawText: '<正文></正文>' });
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'polish', kind: 'stage', canReroll: false,
            errorText: '优化后正文为空', manualAttempt: 1 });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.deps.设置开局文章优化进度).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'error', rawText: '<正文></正文>' }));
        rig.answer(0, 'skip');
        await opening;
        expect(rig.deps.执行正文润色).toHaveBeenCalledTimes(1);
        expect(variable).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it.each(['polish', 'map'] as const)('省次数 %s 预取失败后显式 retry 使用独立请求，不重复旧分节', async stage => {
        const polish = stage === 'polish';
        const raw = polish ? '<正文></正文>' : '<命令>set 世界.地图层级 = 错误地图</命令>';
        const rig = createOpeningRig({ path: 'legacy', polish, postStages: !polish,
            ...(polish ? { prefetchedPolish: raw } : { prefetchedMap: raw }) });
        vi.spyOn(variables, '执行变量模型校准工作流').mockResolvedValue({ commands: [], reports: [], rawText: '', model: 'test' });
        vi.spyOn(textAI, 'generateWorldEvolutionUpdate').mockResolvedValue({ commands: [], updates: [], rawText: '<命令></命令>' } as any);
        vi.spyOn(textAI, 'generatePlanningAnalysis').mockResolvedValue({ commands: [], shouldUpdate: false, rawText: '<命令></命令>' } as any);
        if (polish) rig.deps.执行正文润色.mockResolvedValueOnce({ applied: false, error: '优化后正文为空', rawText: raw });
        else rig.mapUpdate.mockResolvedValueOnce({ ok: false, phase: 'error', commands: [], rawText: raw, statusText: '地图分节错误' } as any);
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: stage, kind: 'stage', canReroll: false });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(0, 'retry');
        await opening;
        const calls = polish ? rig.deps.执行正文润色.mock.calls.map((call: any[]) => call[2])
            : rig.mapUpdate.mock.calls.map(call => call[0]);
        expect(calls).toHaveLength(2);
        expect(calls[0].prefetchedRawText).toBe(raw);
        expect(calls[1].prefetchedRawText).toBeUndefined();
        expect(rig.story).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it('同人开局变量普通失败使用共同双选决策和专用初始化上下文，显式 skip 保留正文', async () => {
        const rig = createOpeningRig({ path: 'v2', openingConfig: fandomOpeningConfig });
        const variable = vi.spyOn(variables, '执行变量模型校准工作流').mockRejectedValueOnce(new Error('同人变量失败'));
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        expect(rig.requests[0]).toMatchObject({ stageId: 'variable', kind: 'stage', canReroll: false, errorText: '同人变量失败' });
        expect(rig.render).not.toHaveBeenCalled();
        expect(rig.direct).not.toHaveBeenCalled();
        expect(rig.story).toHaveBeenCalledTimes(1);
        expect(variable.mock.calls[0][0]).toMatchObject({ isOpeningRound: true, openingConfig: fandomOpeningConfig,
            extraPromptAppend: expect.stringContaining('同人模式下，变量落地也要贴住当前章节窗口'),
            openingTaskContext: { currentGameTime: '1:01:01:08:00', openingRoleSetupText: expect.stringContaining('贺闻渡'),
                openingConfigText: expect.stringContaining('保留渡口开场') },
            openingVariableRepair: { onFullGenerationPrepared: expect.any(Function), onPrepared: expect.any(Function) } });
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(0, 'skip');
        await opening;
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave.mock.calls[0][0].history[0].structuredResponse.logs[0].text).toBe(openingBody);
    });

    it.each(['polish-variable', 'world-planning-map'] as const)('%s 并行失败有一项收到非法决策时终止所有 signal，迟到选择不落盘', async stages => {
        const polish = stages === 'polish-variable';
        const rig = createOpeningRig({ path: 'legacy', polish, postStages: !polish });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const variable = vi.spyOn(variables, '执行变量模型校准工作流');
        if (polish) {
            rig.deps.执行正文润色.mockRejectedValueOnce(new Error('文章优化失败'));
            variable.mockRejectedValueOnce(new Error('变量失败'));
        } else {
            variable.mockResolvedValue({ commands: [], reports: [], rawText: '', model: 'test' });
            vi.spyOn(textAI, 'generateWorldEvolutionUpdate').mockRejectedValue(new Error('世界失败'));
            vi.spyOn(textAI, 'generatePlanningAnalysis').mockRejectedValue(new Error('规划失败'));
            rig.mapUpdate.mockRejectedValue(new Error('地图失败'));
        }
        const opening = rig.start();
        const assertion = expect(opening).rejects.toThrow('决策无效');
        await vi.waitFor(() => expect(rig.requests).toHaveLength(polish ? 2 : 3));
        const active = rig.requests.findIndex(request => request.stageId === (polish ? 'variable' : 'planning'));
        rig.answer(active, 'reroll');
        await assertion;
        expect(rig.requests.every(request => request.signal.aborted)).toBe(true);
        expect(rig.deps.abortControllerRef.current).toBeNull();
        const writes = [rig.deps.设置历史记录, rig.deps.设置角色, rig.deps.设置开局变量生成进度,
            rig.deps.设置开局文章优化进度, rig.deps.设置开局世界演变进度, rig.deps.设置开局地图更新进度];
        writes.forEach(write => write.mockClear());
        rig.requests.forEach((_request, index) => rig.answer(index, 'skip'));
        await Promise.resolve();
        writes.forEach(write => expect(write).not.toHaveBeenCalled());
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
    });

    it('普通失败缺少决策入口时以可诊断错误结束，不自动 skip 或落盘', async () => {
        const rig = createOpeningRig({ polish: true });
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        rig.deps.执行正文润色.mockRejectedValueOnce(new Error('优化失败'));
        delete rig.deps.请求开局阶段失败决策;
        await expect(rig.start()).rejects.toThrow(/决策.*未配置|缺少.*决策|失败决策入口/);
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
    });

    it('传统开局文章优化和变量同时失败各自等待，先解决一项不能绕过另一项落盘', async () => {
        const rig = createOpeningRig({ path: 'legacy', polish: true });
        rig.deps.执行正文润色.mockRejectedValueOnce(new Error('优化失败'));
        const variable = vi.spyOn(variables, '执行变量模型校准工作流').mockRejectedValueOnce(new Error('变量失败'));
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        expect(new Set(rig.requests.map(request => request.stageId))).toEqual(new Set(['polish', 'variable']));
        rig.answer(rig.requests.findIndex(request => request.stageId === 'variable'), 'skip');
        await Promise.resolve();
        await Promise.resolve();
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(rig.requests.findIndex(request => request.stageId === 'polish'), 'skip');
        await opening;
        expect(variable).toHaveBeenCalledTimes(1);
        expect(rig.deps.执行正文润色).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it('传统开局世界/规划/地图并行失败保持独立请求，已解决两项仍不提前存档', async () => {
        const rig = createOpeningRig({ path: 'legacy', postStages: true });
        vi.spyOn(variables, '执行变量模型校准工作流').mockResolvedValue({ commands: [], reports: [], rawText: '', model: 'test' });
        vi.spyOn(textAI, 'generateWorldEvolutionUpdate').mockRejectedValue(new Error('世界失败'));
        vi.spyOn(textAI, 'generatePlanningAnalysis').mockRejectedValue(new Error('规划失败'));
        rig.mapUpdate.mockRejectedValue(new Error('地图失败'));
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(3));
        expect(new Set(rig.requests.map(request => request.stageId))).toEqual(new Set(['world', 'planning', 'map']));
        for (const request of rig.requests) expect(request).toMatchObject({ kind: 'stage', canReroll: false, manualAttempt: 1 });
        rig.answer(rig.requests.findIndex(request => request.stageId === 'planning'), 'skip');
        rig.answer(rig.requests.findIndex(request => request.stageId === 'map'), 'skip');
        await Promise.resolve();
        await Promise.resolve();
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        rig.answer(rig.requests.findIndex(request => request.stageId === 'world'), 'skip');
        await opening;
        expect(rig.deps.performAutoSave).toHaveBeenCalledTimes(1);
    });

    it.each(['v2', 'legacy'] as const)('%s 等待普通决策时主动停止按 AbortError 结束，迟到选择不会发新请求', async path => {
        const rig = createOpeningRig({ path });
        const variable = vi.spyOn(variables, '执行变量模型校准工作流').mockRejectedValueOnce(new Error('变量网络失败'));
        const opening = rig.start();
        const assertion = expect(opening).rejects.toMatchObject({ name: 'AbortError' });
        await vi.waitFor(() => expect(rig.requests).toHaveLength(1));
        rig.deps.abortControllerRef.current.abort();
        await assertion;
        rig.answer(0, 'retry');
        expect(variable).toHaveBeenCalledTimes(1);
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
        expect(rig.deps.abortControllerRef.current).toBeNull();
    });

    it('传统开局并行失败等待时切档，所有未决阶段中止且没有旧状态写入', async () => {
        const rig = createOpeningRig({ path: 'legacy', polish: true });
        rig.deps.执行正文润色.mockRejectedValueOnce(new Error('文章优化失败'));
        vi.spyOn(variables, '执行变量模型校准工作流').mockRejectedValueOnce(new Error('变量失败'));
        const opening = rig.start();
        await vi.waitFor(() => expect(rig.requests).toHaveLength(2));
        const oldController = rig.deps.abortControllerRef.current;
        oldController.abort();
        const nextController = new AbortController();
        rig.deps.abortControllerRef.current = nextController;
        const writes = [rig.deps.设置历史记录, rig.deps.设置开局变量生成进度,
            rig.deps.设置开局文章优化进度, rig.deps.设置角色, rig.deps.设置社交];
        writes.forEach(write => write.mockClear());
        await opening;
        rig.answer(0, 'retry');
        rig.answer(1, 'skip');
        await Promise.resolve();
        writes.forEach(write => expect(write).not.toHaveBeenCalled());
        expect(rig.requests.every(request => request.signal.aborted)).toBe(true);
        expect(rig.deps.abortControllerRef.current).toBe(nextController);
        expect(rig.deps.performAutoSave).not.toHaveBeenCalled();
    });

    it('handles async player image trigger failures without leaking an unhandled rejection', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const trigger = vi.fn(async () => {
            throw new TypeError('NetworkError when attempting to fetch resource.');
        });

        await expect(安全触发开局主角自动生图(trigger, { 姓名: '前月荷' } as any, '测试触发')).resolves.toBe(false);

        expect(trigger).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(
            '测试触发失败，已保持开局流程继续',
            expect.any(TypeError)
        );
        warnSpy.mockRestore();
    });
});
