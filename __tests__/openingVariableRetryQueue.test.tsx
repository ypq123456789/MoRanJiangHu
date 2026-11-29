// @vitest-environment jsdom
import React, { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import InputArea from '../components/features/Chat/InputArea';

type Props = React.ComponentProps<typeof InputArea>;
type Progress = NonNullable<Props['openingVariableGenerationProgress']>;
type Retry = NonNullable<Props['onRetryLatestVariableGeneration']>;
afterEach(cleanup);

function OpeningQueue({ retry, phase = 'skipped', generation = 1 }: { retry: Retry; phase?: Progress['phase']; generation?: number }) {
    const [progress, setProgress] = useState<Progress>({ phase, text: '开局变量旧错误 429' });
    const activeGeneration = useRef(generation);
    activeGeneration.current = generation;
    return <InputArea onSend={() => ({})} onStop={() => {}} onRegenerate={() => null} loading={false}
        openingVariableGenerationProgress={progress} openingPlanningProgress={{ phase: 'skipped', text: '导演统一处理' }}
        canRetryLatestVariableGeneration variableQueueGeneration={generation}
        onRetryLatestVariableGeneration={options => retry({ onVariableGenerationProgress: item => {
            if (activeGeneration.current === generation) setProgress(item);
            options?.onVariableGenerationProgress?.(item);
        } })} />;
}

describe('开局变量队列续跑', () => {
    it.each(['底部', '队列行'])('从%s续跑时原行立即更新，共享忙碌状态并保留模型、耗时和返回内容', async (source) => {
        let finish!: () => void;
        const retry = vi.fn<Retry>((options) => new Promise<null>((resolve) => {
            options?.onVariableGenerationProgress?.({ phase: 'start', text: '正在请求续跑模型' });
            finish = () => {
                options?.onVariableGenerationProgress?.({ phase: 'done', modelName: '续跑模型',
                    elapsedMs: 1350, text: '已补充一条命令', commandTexts: ['set 声望 = 1'], rawText: '续跑完整回复' });
                resolve(null);
            };
        }));
        render(<OpeningQueue retry={retry} />);
        fireEvent.click(screen.getByTitle('展开独立更新阶段队列'));
        const bottom = screen.getByTitle('基于当前正文继续变量生成') as HTMLButtonElement;
        const row = screen.getAllByRole('button', { name: '变量续跑' }).find(button => button !== bottom);
        if (source === '队列行') expect(row).toBeDefined();
        fireEvent.click(source === '底部' ? bottom : row!);
        expect(screen.queryByText(/开局变量旧错误/)).toBeNull();
        expect(screen.getByText('正在请求续跑模型')).toBeTruthy();
        expect(bottom.disabled).toBe(true);
        fireEvent.click(bottom);
        await act(async () => finish());
        expect(retry).toHaveBeenCalledTimes(1);
        expect(screen.getByText('模型：续跑模型')).toBeTruthy();
        expect(screen.getByText('1.4s')).toBeTruthy();
        expect(screen.getByText('已补充一条命令')).toBeTruthy();
        expect(screen.getAllByText('已跳过')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: '查看原始回复' }));
        expect(screen.getByText('续跑完整回复')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: '查看命令' }));
        expect(screen.getByText('set 声望 = 1')).toBeTruthy();
    });

    it('失败仍在原行，保留这次返回的错误数据并可再次续跑', async () => {
        const retry: Retry = async options => {
            options?.onVariableGenerationProgress?.({ phase: 'error', text: '续跑连接中断', rawText: '已收到的回复',
                modelName: '新模型', elapsedMs: 660 });
            return '续跑连接中断';
        };
        render(<OpeningQueue retry={retry} phase="error" />);
        fireEvent.click(screen.getByTitle('基于当前正文继续变量生成'));
        expect(await screen.findByRole('heading', { name: '继续变量生成失败' })).toBeTruthy();
        expect(screen.queryByText(/开局变量旧错误/)).toBeNull();
        expect(screen.getByText('模型：新模型')).toBeTruthy();
        expect(screen.getByText('660ms')).toBeTruthy();
        expect(screen.getAllByRole('button', { name: '变量续跑' })).toHaveLength(2);
    });

    it('切换队列后忽略上次请求的迟到回调和错误弹窗', async () => {
        let finish!: () => void;
        const retry: Retry = options => new Promise(resolve => {
            finish = () => {
                options?.onVariableGenerationProgress?.({ phase: 'error', text: '旧请求迟到' });
                resolve('旧请求迟到');
            };
        });
        const { rerender } = render(<OpeningQueue retry={retry} />);
        fireEvent.click(screen.getByTitle('基于当前正文继续变量生成'));
        rerender(<OpeningQueue retry={retry} generation={2} />);
        await act(async () => finish());
        expect(screen.queryByText(/旧请求迟到/)).toBeNull();
        expect(screen.queryByRole('heading', { name: '继续变量生成失败' })).toBeNull();
    });
});
