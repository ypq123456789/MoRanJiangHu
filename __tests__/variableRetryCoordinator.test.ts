// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { 创建变量校准协调器 } from '../hooks/useGame/variableCalibrationCoordinator';

const setup = (enabled = true, configured = true) => {
    const api = configured ? { model: '续跑模型' } : null;
    const model = vi.fn();
    const rebuild = vi.fn();
    const onProgress = vi.fn();
    const controller = { current: null as AbortController | null };
    const busy = vi.fn();
    const workflow = 创建变量校准协调器({
        variableGenerationAbortControllerRef: controller, set变量生成中: busy,
        变量生成功能已启用: () => enabled, 获取变量计算接口配置: () => api, 接口配置是否可用: Boolean,
        世界演变进行中Ref: { current: false }, 世界演变功能已开启: () => false, 收集最近变量生成上下文: () => [],
        执行变量模型校准工作流: model, 使用快照重建解析回合: rebuild, 深拷贝: structuredClone,
        合并变量生成结果到响应: (base: any, calibration: any) => ({ ...base, tavern_commands: calibration.commands }),
        序列化变量生成命令: (cmd: any) => cmd.key
    } as any);
    const run = (isCurrent = () => true) => workflow.后台执行变量校准({
        snapshot: { 回档前状态: {}, 回档前历史: [] } as any, parsedResponse: { logs: [] },
        rawText: '正文', playerInput: '', onProgress, isCurrent
    });
    return { run, onProgress, model, rebuild, controller, busy };
};

describe('变量续跑协调器', () => {
    it.each([[false, true, '已关闭'], [true, false, '未配置']] as const)('功能启用 %s、渠道可用 %s 时如实跳过', async (enabled, configured, reason) => {
        const { run, onProgress, model, rebuild } = setup(enabled, configured);
        await run();
        expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'skipped', text: expect.stringContaining(reason) }));
        expect(model).not.toHaveBeenCalled();
        expect(rebuild).not.toHaveBeenCalled();
    });

    it('零命令保留完整回复，完成本行并免于重放回合', async () => {
        const { run, onProgress, model, rebuild } = setup();
        model.mockResolvedValue({ commands: [], reports: [], rawText: '<命令>无</命令>' });
        await run();
        expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'done', rawText: '<命令>无</命令>' }));
        expect(rebuild).not.toHaveBeenCalled();
    });

    it('用户取消或换档后模型仍返回命令时，均不重建旧回合', async () => {
        for (const cancel of [true, false]) {
            const { run, onProgress, model, rebuild, controller } = setup();
            let current = true;
            model.mockImplementation(async () => {
                if (cancel) controller.current!.abort();
                else current = false;
                return { commands: [{ action: 'set', key: '角色.声望', value: 1 }], reports: [], rawText: '旧回复' };
            });
            await run(() => current);
            expect(rebuild).not.toHaveBeenCalled();
            if (cancel) expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ phase: 'cancelled' }));
            else expect(onProgress.mock.calls.map(([item]) => item.phase)).not.toContain('done');
        }
    });
});
