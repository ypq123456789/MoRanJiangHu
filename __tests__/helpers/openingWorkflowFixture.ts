import { afterEach, vi } from 'vitest';
import { 执行开场剧情生成工作流 } from '../../hooks/useGame/openingStoryWorkflow';
import { naturalProseSettingsService } from '../../services/naturalProseSettingsService';
import * as novel from '../../services/novelDecompositionInjection';
import * as renderer from '../../engine/storyV2/storyTurnRenderer';
import * as director from '../../engine/storyV2/directorPostTurn';
import * as map from '../../hooks/useGame/mapUpdateWorkflow';
import * as textAI from '../../services/ai/text';
import { applyStateCommand } from '../../utils/stateHelpers';
import type { OpeningFailureDecision, OpeningFailureRequest } from '../../models/openingStageFailure';
import type { OpeningConfig } from '../../types';

const openingControllers: Array<{ current: AbortController | null }> = [];
afterEach(() => {
    for (const ref of openingControllers.splice(0)) ref.current?.abort();
});

export const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
};

export const variableReply = (commands: any[] = []) => `<说明>开局初始化</说明><命令>${JSON.stringify(commands)}</命令>`;
export const openingBody = '晨光照进渡口，远处传来船桨声。';
export const openingResponse = () => ({ logs: [{ sender: '旁白', text: openingBody }], tavern_commands: [], t_var_plan: '据建档初始化人物、行囊及银两。', shortTerm: '抵达渡口。' });
export const fandomOpeningConfig: Partial<OpeningConfig> = { 同人融合: { enabled: true, 作品名: '射雕英雄传', 来源类型: '小说',
    融合强度: '显性同台', 保留原著角色: true, 启用角色替换: false, 替换目标角色名: '', 附加替换角色名列表: [],
    附加角色替换规则列表: [], 启用附加小说: false, 附加小说数据集ID: '' } };

/** 仅替换开局外部依赖；变量校准、命令解析及补写执行器保持真实。 */
export const createOpeningRig = (options: {
    path?: 'v2' | 'legacy'; polish?: boolean; postStages?: boolean; prefetched?: string; openingConfig?: Partial<OpeningConfig>;
    prefetchedPolish?: string; prefetchedMap?: string;
} = {}) => {
    const path = options.path || 'v2';
    const api = { id: 'main', 名称: '测试主剧情', baseUrl: 'https://opening.test/v1', apiKey: 'mock-only', model: 'test-model', 供应商: 'openai', 协议覆盖: 'auto', maxTokens: 8192 } as any;
    const configs = [api, ...['polish', 'variable', 'world', 'planning', 'map'].map(id => ({ ...api, id, 名称: id, baseUrl: `https://${id}.test/v1` }))];
    const feature: any = { 变量生成模式: 'single', 变量计算独立模型开关: true, 变量计算渠道ID: 'variable', 变量计算使用模型: api.model,
        文章优化独立模型开关: Boolean(options.polish), 文章优化渠道ID: 'polish', 文章优化使用模型: api.model,
        世界演变功能启用: Boolean(options.postStages), 世界演变独立模型开关: true, 世界演变渠道ID: 'world', 世界演变使用模型: api.model,
        规划分析功能启用: Boolean(options.postStages), 规划分析独立模型开关: true, 规划分析渠道ID: 'planning', 规划分析使用模型: api.model,
        地图生成功能启用: Boolean(options.postStages), 地图自动更新独立模型开关: true, 地图自动更新渠道ID: 'map', 地图自动更新使用模型: api.model,
        省次数模式启用: Boolean(options.prefetched || options.prefetchedPolish || options.prefetchedMap), 省次数模式包含开局: true };
    const context: any = { 角色: { 姓名: '贺闻渡', 性别: '男', 年龄: 20, 金钱: { 银子: 10 }, 物品列表: [], 装备: {}, 功法列表: [], 所属门派ID: 'none' },
        环境: { 时间: '1:01:01:08:00', 大地点: '九州', 中地点: '江南', 小地点: '渡口', 具体地点: '岸边' },
        社交: [], 世界: { 地图层级: [], 势力列表: Array.from({ length: 9 }, (_, i) => ({ ID: `FACTION-${i}`, 名称: `渡口帮会${i}`, 主角声望: 0 })) },
        战斗: { 是否战斗中: false }, 玩家门派: {}, 任务列表: [], 约定列表: [], 剧情: {}, 剧情规划: {} };
    const copy = <T,>(value: T): T => value === undefined ? value : structuredClone(value);
    const norm = (value: any) => value || {};
    const store: any = copy(context);
    const requests: OpeningFailureRequest[] = [];
    const decisions: ReturnType<typeof deferred<OpeningFailureDecision>>[] = [];
    const requestDecision = vi.fn((request: OpeningFailureRequest) => {
        requests.push(request);
        const pending = deferred<OpeningFailureDecision>();
        decisions.push(pending);
        const onAbort = () => pending.reject(new DOMException('测试开局已中止', 'AbortError'));
        if (request.signal.aborted) onAbort();
        else request.signal.addEventListener('abort', onAbort, { once: true });
        return pending.promise.finally(() => request.signal.removeEventListener('abort', onAbort));
    });
    const deps: any = { ...copy(context), apiConfig: { configs, activeConfigId: 'main', currentConfigId: 'main', 功能模型占位: feature },
        gameConfig: { 启用2_0剧情引擎: path === 'v2', 启用修炼体系: false, 启用饱腹口渴系统: false, 启用非流式输出: true, 启用COT伪装注入: false, 启用行动选项: false },
        memoryConfig: {}, builtinPromptEntries: [], worldbooks: [], abortControllerRef: { current: null }, 深拷贝: copy,
        规范化环境信息: norm, 规范化角色物品容器映射: norm, 规范化社交列表: (value: any) => value || [],
        规范化世界状态: norm, 规范化战斗状态: norm, 规范化门派状态: norm, 规范化剧情状态: norm,
        规范化剧情规划状态: norm, 规范化女主剧情规划状态: norm, 规范化同人剧情规划状态: norm, 规范化同人女主剧情规划状态: norm,
        请求开局阶段失败决策: requestDecision,
        游戏设置启用自动重试: () => false, 执行带自动重试的生成请求: ({ action }: any) => action(1),
        提取解析失败原始信息: (error: any) => error?.message || '', 获取原始AI消息: (text: string) => text,
        估算消息Token: () => 1, 估算AI输出Token: () => 1, 计算回复耗时秒: () => 1,
        更新流式草稿为自动重试提示: (history: any) => history,
        构建系统提示词: vi.fn(() => ({ contextPieces: {} })),
        文章优化功能已开启: () => Boolean(options.polish),
        执行正文润色: vi.fn(async (response: any) => ({ applied: true, response, rawText: openingBody })),
        设置历史记录: vi.fn((value: any) => { store.history = typeof value === 'function' ? value(store.history || []) : value; }),
        setPrompts: vi.fn(), setWorldEvents: vi.fn(), 设置游戏初始时间: vi.fn(), 应用并同步记忆系统: vi.fn(),
        设置开局主剧情进度: vi.fn(), 设置开局文章优化进度: vi.fn(), 设置开局导演进度: vi.fn(), 设置开局变量生成进度: vi.fn(),
        设置开局世界演变进度: vi.fn(), 设置开局规划进度: vi.fn(), 设置开局地图更新进度: vi.fn(),
        记录变量生成上下文: vi.fn(), performAutoSave: vi.fn(async () => undefined),
        触发新增NPC自动生图: vi.fn(), 触发主角自动生图: vi.fn(), 触发场景自动生图: vi.fn(),
        提取新增NPC列表: (before: any[], after: any[]) => after.filter(item => !before.some(old => old.id === item.id)) };
    for (const key of ['角色', '环境', '社交', '世界', '战斗', '玩家门派', '任务列表', '约定列表', '剧情', '剧情规划', '女主剧情规划', '同人剧情规划', '同人女主剧情规划', '导演圣经', '上一回合导演圣经']) {
        deps[`设置${key}`] = vi.fn((value: any) => { store[key] = value; });
    }
    // 复用真正的 push/add/set 应用逻辑，避免仅比较 mock 参数而漏掉重复结算。
    deps.processResponseCommands = vi.fn((response: any, base = context, config: any = {}) => {
        let next = copy(base);
        for (const command of response.tavern_commands || []) {
            const applied = applyStateCommand(next.角色, next.环境, next.社交, next.世界, next.战斗, next.剧情,
                next.剧情规划, next.女主剧情规划, next.同人剧情规划, next.同人女主剧情规划,
                next.玩家门派, next.任务列表, next.约定列表, command.key, command.value, command.action);
            next = { ...next, 角色: applied.char, 环境: applied.env, 社交: applied.social, 世界: applied.world,
                战斗: applied.battle, 剧情: applied.story, 剧情规划: applied.storyPlan, 女主剧情规划: applied.heroinePlan,
                同人剧情规划: applied.fandomStoryPlan, 同人女主剧情规划: applied.fandomHeroinePlan,
                玩家门派: applied.sect, 任务列表: applied.tasks, 约定列表: applied.agreements };
        }
        if (config.applyState !== false) Object.assign(store, next);
        return next;
    });
    vi.spyOn(naturalProseSettingsService, 'load').mockResolvedValue({ enabled: false } as any);
    vi.spyOn(novel, '获取开局小说拆分注入文本').mockResolvedValue('');
    vi.spyOn(novel, '获取激活小说拆分注入文本').mockResolvedValue('');
    const render = vi.spyOn(renderer, '渲染开局回合V2').mockResolvedValue({ response: openingResponse(), rawText: openingBody } as any);
    const direct = vi.spyOn(director, '执行导演后处理V2').mockImplementation(async ({ state }) => ({ nextState: state, rawText: '', replanned: false } as any));
    const prefetchedSections = [options.prefetched ? `<变量校准>${options.prefetched}</变量校准>` : '',
        options.prefetchedPolish ? `<润色正文>${options.prefetchedPolish}</润色正文>` : '',
        options.prefetchedMap ? `<地图更新>${options.prefetchedMap}</地图更新>` : ''].filter(Boolean).join('\n');
    // 与服务层契约一致：要求捕获时回传实际请求消息（夹具以 orderedMessages 代替服务层注入后的消息链）。
    const story = vi.spyOn(textAI, 'generateStoryResponse').mockImplementation(async (...args: any[]) => ({ response: openingResponse(), rawText: prefetchedSections
        ? `${openingBody}\n<省次数附加>${prefetchedSections}</省次数附加>` : openingBody,
        ...(args[7]?.captureRequestMessages ? { requestMessages: args[7].orderedMessages } : {}) } as any));
    const mapUpdate = vi.spyOn(map, '生成地图更新').mockResolvedValue({ ok: true, phase: 'done', commands: [], rawText: '', statusText: '已更新' } as any);
    openingControllers.push(deps.abortControllerRef);
    return { context, deps, store, api, requests, decisions, render, direct, story, mapUpdate,
        start: () => {
            const opening = 执行开场剧情生成工作流(context, [], false, api, { 开局额外要求: '保留渡口开场', 开局配置: { 题材模式: '武侠', ...options.openingConfig } as OpeningConfig }, deps);
            // 测试中途断言失败时也观察终态；返回原 Promise，正常错误断言仍会得到拒绝。
            void opening.catch(() => undefined);
            return opening;
        },
        answer: (index: number, decision: OpeningFailureDecision) => decisions[index].resolve(decision) };
};
