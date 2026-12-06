import { describe, expect, it } from 'vitest';
import { 默认提示词 } from '../prompts';
import { 写作_风格 } from '../prompts/writing/style';
import { 内置提示词历史指纹 } from '../data/builtinPromptLegacyHashes';
import { 同步内置提示词到最新 } from '../utils/builtinPromptSync';
import { 计算内容指纹 } from '../utils/contentFingerprint';

const 取内置 = (id: string) => {
    const matched = 默认提示词.find(item => item.id === id);
    if (!matched) throw new Error(`缺少内置提示词 ${id}`);
    return matched;
};
const 旧版原文 = '【文风参考：旧版本原文】';
const 当前文风指纹 = () => 计算内容指纹(写作_风格.内容);

// 用一条“旧版本内置原文”模拟老玩家提示词池里的内容；指纹表由脚本生成，这里只在用例内临时登记并还原。
const 登记旧版指纹并执行 = (run: () => void) => {
    const original = 内置提示词历史指纹.write_style;
    内置提示词历史指纹.write_style = [计算内容指纹(旧版原文), 当前文风指纹()];
    try {
        run();
    } finally {
        内置提示词历史指纹.write_style = original;
    }
};

describe('同步内置提示词到最新', () => {
    it('老玩家提示词池里从没改过的参考文风会换成最新的白描原文', () => {
        登记旧版指纹并执行(() => {
            const pool = [
                { ...取内置('write_style'), 内容: 旧版原文, 启用: true },
                { ...取内置('write_req'), 内容: '玩家自己改过的写作要求' }
            ];

            const result = 同步内置提示词到最新(pool);

            expect(result.upgraded).toEqual(['write_style']);
            expect(result.pool[0]).toEqual({ ...取内置('write_style'), 内容: 写作_风格.内容, 启用: true, 内置指纹: 当前文风指纹() });
            expect(result.pool[1]).toBe(pool[1]);
        });
    });

    it('玩家改过内容的内置提示词保持原样', () => {
        const pool = [{ ...取内置('write_style'), 内容: `${取内置('write_style').内容}\n玩家补充：多用短句。` }];
        const result = 同步内置提示词到最新(pool);
        expect(result.upgraded).toEqual([]);
        expect(result.pool).toBe(pool);
    });

    it('内容已是最新时记下指纹，之后内置原文再更新也能识别出玩家没改过', () => {
        const pool = [{ ...取内置('write_style') }];
        const first = 同步内置提示词到最新(pool);
        expect(first.upgraded).toEqual([]);
        expect(first.pool[0].内置指纹).toBe(计算内容指纹(写作_风格.内容));

        const builtin = 默认提示词.find(item => item.id === 'write_style')!;
        const previous = builtin.内容;
        try {
            builtin.内容 = `${previous}\n新版本补充的一句话。`;
            const second = 同步内置提示词到最新(first.pool);
            expect(second.upgraded).toEqual(['write_style']);
            expect(second.pool[0].内容).toContain('新版本补充的一句话。');
        } finally {
            builtin.内容 = previous;
        }
    });

    it('玩家在指纹记录之后改过内容，即使内置原文又更新了也不覆盖', () => {
        const pool = [{ ...取内置('write_style') }];
        const annotated = 同步内置提示词到最新(pool).pool;
        annotated[0] = { ...annotated[0], 内容: `${annotated[0].内容}\n玩家补充。` };
        const builtin = 默认提示词.find(item => item.id === 'write_style')!;
        const previous = builtin.内容;
        try {
            builtin.内容 = `${previous}\n新版本补充的一句话。`;
            const result = 同步内置提示词到最新(annotated);
            expect(result.upgraded).toEqual([]);
            expect(result.pool).toBe(annotated);
        } finally {
            builtin.内容 = previous;
        }
    });

    it('玩家删掉的内置提示词不会被补回，AI 写入的世界观也不受影响', () => {
        const pool = [
            { ...取内置('core_world'), 内容: '开局时 AI 生成的世界观' },
            { id: 'custom_prompt', 标题: '自定义', 内容: '玩家自建', 类型: '自定义' as const, 启用: true }
        ];
        const result = 同步内置提示词到最新(pool);
        expect(result.upgraded).toEqual([]);
        expect(result.pool).toHaveLength(2);
        expect(result.pool[0].内容).toBe('开局时 AI 生成的世界观');
    });

    it('历史指纹表收录了参考文风更新前后的两个版本', () => {
        const fingerprints = 内置提示词历史指纹.write_style || [];
        expect(fingerprints).toContain(当前文风指纹());
        expect(fingerprints.filter(item => item !== 当前文风指纹()).length).toBeGreaterThan(0);
    });

    it('内容指纹不受换行符影响', () => {
        expect(计算内容指纹('第一行\r\n第二行')).toBe(计算内容指纹('第一行\n第二行'));
        expect(计算内容指纹('第一行\n第二行')).not.toBe(计算内容指纹('第一行 第二行'));
    });
});
