import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { 题材模式类型 } from '../../../models/system';
import {
    境界分组,
    境界数值点总数,
    境界数值轴,
    境界后缀风格,
    删除境界分组,
    切换境界后缀风格,
    境界分组转手动提示词,
    新增境界分组,
    读取初始境界分组,
    调整境界小阶数,
    移动境界分组,
    重命名境界分组,
    校验境界分组
} from '../../../utils/realmEditor';

interface Props {
    /** 当前手动境界提示词（空表示使用题材默认体系）。 */
    value: string;
    题材模式?: 题材模式类型 | null;
    onChange: (prompt: string) => void;
    /** 草稿校验状态上报：无效时向导应阻止下一步/开局，避免带着未生效编辑继续。 */
    onValidityChange?: (errors: string[]) => void;
}

const 后缀选项: Array<{ value: 境界后缀风格; label: string }> = [
    { value: '重', label: '一重/二重' },
    { value: '层', label: '一层/二层' },
    { value: '阶', label: '一阶/二阶' },
    { value: '期', label: '初期/中期/圆满' },
    { value: '无', label: '无后缀' }
];

const 小按钮样式 = 'px-2 py-1 text-[11px] rounded border border-gray-700 text-gray-300 hover:text-white hover:border-wuxia-gold/60 disabled:opacity-35 disabled:cursor-not-allowed transition-colors';

/**
 * 开局境界可视化编辑器：大境界分组列表，可增删、改名、调小阶数、排序。
 * 编辑结果实时生成等价的手动境界提示词写入上层状态；未编辑时不改动原值，
 * 「恢复题材默认」清空手动提示词回到题材默认体系。
 */
const RealmEditor: React.FC<Props> = ({ value, 题材模式, onChange, onValidityChange }) => {
    const [stages, setStages] = useState<境界分组[]>(() => 读取初始境界分组(value, 题材模式));
    const 已编辑Ref = useRef(false);
    const 上次外部值Ref = useRef(value);
    const 上次题材Ref = useRef(题材模式);

    // 外部值变化（导入文件/应用预设/切换题材且未手动编辑）时重新同步分组。
    useEffect(() => {
        const 外部变化 = value !== 上次外部值Ref.current;
        const 题材变化 = 题材模式 !== 上次题材Ref.current;
        上次外部值Ref.current = value;
        上次题材Ref.current = 题材模式;
        if (题材变化 && !已编辑Ref.current) {
            setStages(读取初始境界分组(value, 题材模式));
            return;
        }
        if (外部变化) {
            // 自己编辑回写的值与当前分组等价时不重置，避免输入中途跳动。
            const 当前生成 = 校验境界分组(stages).length === 0 ? 境界分组转手动提示词(stages, { 原提示词: value, 题材模式 }) : '';
            if (value !== 当前生成) {
                已编辑Ref.current = Boolean(value.trim());
                setStages(读取初始境界分组(value, 题材模式));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, 题材模式]);

    const errors = useMemo(() => 校验境界分组(stages), [stages]);

    useEffect(() => {
        onValidityChange?.(errors);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [errors]);
    const 总小阶 = stages.reduce((sum, stage) => sum + stage.标签.length, 0);

    const 应用编辑 = (next: 境界分组[]) => {
        已编辑Ref.current = true;
        setStages(next);
        if (校验境界分组(next).length === 0) {
            const prompt = 境界分组转手动提示词(next, { 原提示词: value, 题材模式 });
            上次外部值Ref.current = prompt;
            onChange(prompt);
        }
    };

    const 恢复题材默认 = () => {
        已编辑Ref.current = false;
        上次外部值Ref.current = '';
        setStages(读取初始境界分组('', 题材模式));
        onChange('');
    };

    let 数值点游标 = 0;

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-gray-500 leading-5">
                    直接增删、改名境界即可，保存后自动生成境界体系；小阶总数固定 {境界数值点总数}，增删时自动在相邻境界间调配。
                </div>
                <button type="button" onClick={恢复题材默认} className={小按钮样式}>
                    恢复题材默认
                </button>
            </div>

            <div className="space-y-2">
                {stages.map((stage, index) => {
                    const 起始数值 = 境界数值轴[数值点游标];
                    数值点游标 += stage.标签.length;
                    const 结束数值 = 境界数值轴[数值点游标 - 1];
                    return (
                        <div
                            key={stage.id}
                            className="rounded-xl border border-gray-800 bg-black/25 px-3 py-2.5 space-y-2"
                        >
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[11px] text-gray-500 font-mono shrink-0 w-14">
                                    {起始数值 === 结束数值 ? `值 ${起始数值}` : `值 ${起始数值}~${结束数值}`}
                                </span>
                                <input
                                    value={stage.名称}
                                    onChange={(e) => 应用编辑(重命名境界分组(stages, index, e.target.value))}
                                    placeholder="境界名称，如 紫府"
                                    aria-label={`第 ${index + 1} 个境界名称`}
                                    className="flex-1 min-w-[7rem] bg-black/50 border border-gray-700 focus:border-wuxia-gold px-2.5 py-1.5 text-sm text-white outline-none rounded-md transition-colors"
                                />
                                <select
                                    value={stage.后缀风格}
                                    onChange={(e) => 应用编辑(切换境界后缀风格(stages, index, e.target.value as 境界后缀风格))}
                                    aria-label="小阶后缀风格"
                                    className="bg-black/50 border border-gray-700 focus:border-wuxia-gold px-2 py-1.5 text-xs text-gray-200 outline-none rounded-md"
                                >
                                    {后缀选项.map((option) => (
                                        <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                </select>
                                <div className="flex items-center gap-1 shrink-0">
                                    <button
                                        type="button"
                                        className={小按钮样式}
                                        disabled={stage.标签.length <= 1}
                                        onClick={() => 应用编辑(调整境界小阶数(stages, index, -1))}
                                        aria-label="减少小阶"
                                    >
                                        小阶 −
                                    </button>
                                    <span className="text-xs text-gray-300 w-6 text-center">{stage.标签.length}</span>
                                    <button
                                        type="button"
                                        className={小按钮样式}
                                        disabled={stages.length >= 境界数值点总数}
                                        onClick={() => 应用编辑(调整境界小阶数(stages, index, 1))}
                                        aria-label="增加小阶"
                                    >
                                        小阶 +
                                    </button>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <button type="button" className={小按钮样式} disabled={index === 0} onClick={() => 应用编辑(移动境界分组(stages, index, -1))} aria-label="上移">↑</button>
                                    <button type="button" className={小按钮样式} disabled={index === stages.length - 1} onClick={() => 应用编辑(移动境界分组(stages, index, 1))} aria-label="下移">↓</button>
                                    <button
                                        type="button"
                                        className={小按钮样式}
                                        disabled={stages.length >= 境界数值点总数}
                                        onClick={() => 应用编辑(新增境界分组(stages, index))}
                                    >
                                        + 新增境界
                                    </button>
                                    <button
                                        type="button"
                                        className={`${小按钮样式} hover:!border-red-400/70 hover:!text-red-300`}
                                        disabled={stages.length <= 1}
                                        onClick={() => 应用编辑(删除境界分组(stages, index))}
                                    >
                                        删除
                                    </button>
                                </div>
                            </div>
                            <div className="text-[11px] text-gray-500 leading-5 break-words">
                                {stage.标签.join(' · ')}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-gray-500">共 {stages.length} 个境界 · {总小阶} 个小阶</span>
                {errors.length > 0 ? (
                    <span className="text-red-300">{errors.join('')}</span>
                ) : (
                    <span className="text-gray-500">{已编辑Ref.current || value.trim() ? '已生成自定义境界体系，开局时生效。' : '当前为题材默认境界，编辑后自动切换为自定义。'}</span>
                )}
            </div>
        </div>
    );
};

export default RealmEditor;
