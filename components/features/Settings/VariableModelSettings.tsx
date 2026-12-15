import React, { useEffect, useMemo, useState } from 'react';
import { 接口设置结构, 单接口配置结构, 功能模型占位配置结构 } from '../../../types';
import GameButton from '../../ui/GameButton';
import ToggleSwitch from '../../ui/ToggleSwitch';
import VariableStepEditor, { type VariableStepEditorProps } from './VariableStepEditor';
import { 构建OpenAI兼容模型列表候选地址, 获取变量计算接口配置, 规范化接口设置 } from '../../../utils/apiConfig';
import { 构建模型列表请求头, 读取可复用自定义请求头 } from '../../../utils/customRequestHeaders';
import StageApiModelSelector from './StageApiModelSelector';
import { 功能模型建议说明 } from './FunctionModelAdviceTip';

interface Props extends VariableStepEditorProps {
    settings: 接口设置结构;
    onSave: (settings: 接口设置结构) => void;
}

const VariableModelSettings: React.FC<Props> = ({ settings, onSave, ...editorProps }) => {
    // 桌面和移动面板可能同时挂载，不能让隐藏面板重置可见面板的单选组。
    const modeGroup = React.useId();
    const [form, setForm] = useState<接口设置结构>(() => 规范化接口设置(settings));
    const [modelOptions, setModelOptions] = useState<string[]>([]);
    const [loadingModels, setLoadingModels] = useState(false);
    const [message, setMessage] = useState('');
    const [showSuccess, setShowSuccess] = useState(false);

    useEffect(() => {
        const normalized = 规范化接口设置(settings);
        setForm(normalized);
        setModelOptions([]);
    }, [settings]);

    const activeConfig = useMemo<单接口配置结构 | null>(() => {
        if (!form.configs.length) return null;
        const selected = form.configs.find((cfg) => cfg.id === form.activeConfigId);
        return selected || form.configs[0] || null;
    }, [form.activeConfigId, form.configs]);

    const 主剧情解析模型 = useMemo(() => {
        return (activeConfig?.model || '').trim() || (form.功能模型占位.主剧情使用模型 || '').trim();
    }, [activeConfig?.model, form.功能模型占位.主剧情使用模型]);

    const 独立模型开启 = Boolean(form.功能模型占位.变量计算独立模型开关);
    const 模式名称 = ({ parallel: '并发分步', serial: '串行分步', single: '单步' } as const)[form.功能模型占位.变量生成模式];
    const 合并模式 = form.功能模型占位.省次数模式启用;
    const 独立API地址 = (form.功能模型占位.变量计算API地址 || '').trim();
    const 独立API密钥 = (form.功能模型占位.变量计算API密钥 || '').trim();

    const updatePlaceholder = <K extends keyof 功能模型占位配置结构>(key: K, value: 功能模型占位配置结构[K]) => {
        setForm((prev) => ({
            ...prev,
            功能模型占位: {
                ...prev.功能模型占位,
                [key]: value
            }
        }));
    };

    const fetchModelsFromCurrentConfig = async (): Promise<string[] | null> => {
        const resolvedBaseUrl = 独立模型开启 && 独立API地址
            ? 独立API地址
            : (activeConfig?.baseUrl || '');
        const resolvedApiKey = 独立模型开启 && 独立API密钥
            ? 独立API密钥
            : (activeConfig?.apiKey || '');
        if (!resolvedApiKey || !resolvedBaseUrl) {
            setMessage('请先填写可用的 API Key 与 Base URL（支持独立变量接口）。');
            return null;
        }
        try {
            const candidateUrls = 构建OpenAI兼容模型列表候选地址(resolvedBaseUrl);
            for (const url of candidateUrls) {
                const res = await fetch(url, {
                    headers: 构建模型列表请求头({
                        baseUrl: resolvedBaseUrl,
                        apiKey: resolvedApiKey,
                        自定义请求头: 读取可复用自定义请求头(resolvedBaseUrl, activeConfig)
                    })
                });
                if (!res.ok) continue;
                const data = await res.json();
                if (data && Array.isArray(data.data)) {
                    return data.data.map((m: any) => m?.id).filter(Boolean);
                }
            }
            setMessage('获取失败：返回格式错误。');
            return null;
        } catch (e: any) {
            setMessage(`获取失败：${e.message}`);
            return null;
        }
    };

    const handleFetchModels = async () => {
        setLoadingModels(true);
        setMessage('');
        const models = await fetchModelsFromCurrentConfig();
        if (models) {
            setModelOptions(models);
            setMessage('变量生成模型列表获取成功。');
        }
        setLoadingModels(false);
    };

    const handleToggleIndependent = (checked: boolean) => {
        setForm((prev) => {
            return {
                ...prev,
                功能模型占位: {
                    ...prev.功能模型占位,
                    变量计算独立模型开关: checked,
                    变量计算使用模型: (prev.功能模型占位.变量计算使用模型 || '').trim() || 主剧情解析模型 || ''
                }
            };
        });
    };

    const handleSave = () => {
        if (独立模型开启 && !获取变量计算接口配置(form)?.model) {
            setMessage('已开启变量独立模型，请先获取列表并选择模型。');
            return;
        }
        const normalized = 规范化接口设置(form);
        onSave(normalized);
        setForm(normalized);
        setShowSuccess(true);
        setTimeout(() => setShowSuccess(false), 2000);
    };

    const variableModelValue = (form.功能模型占位.变量计算使用模型 || '').trim();
    const variableModelDisplay = 独立模型开启 ? variableModelValue : 主剧情解析模型;
    const selectOptions = Array.from(
        new Set(
            [
                ...modelOptions,
                variableModelValue,
                主剧情解析模型
            ]
                .map((item) => (item || '').trim())
                .filter(Boolean)
        )
    );

    return (
        <div className="space-y-6 text-sm animate-fadeIn">
            <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3 mb-6">
                <div>
                    <div className="flex items-center gap-1.5">
                        <h3 className="text-cyan-200 font-serif font-bold text-xl">变量生成</h3>
                        {/* 「模型配置建议」问号：说清该配什么模型、三档取舍与常见误区 */}
                        <功能模型建议说明 stageId="variable" />
                    </div>
                    <div className="mt-1 text-xs text-gray-400">统一管理变量生成总开关、模型与接口。这里的开关只影响本地确定性修正和独立变量生成链路，不再向主剧情正文上下文注入旧式变量命令协议。</div>
                </div>
            </div>

            <div className="rounded-md border border-cyan-500/20 bg-cyan-950/10 p-4 space-y-4">
                <div className="text-[11px] text-gray-400">
                    当前启用接口配置：{activeConfig?.名称 || '未配置'}。开启后，会启用本地确定性修正与独立变量生成链路；关闭后，两者都会停用，但不会影响主剧情正文上下文。
                </div>

                <label className="flex items-center justify-between gap-3 text-xs text-gray-300">
                    <span>启用变量生成</span>
                    <ToggleSwitch
                        checked={独立模型开启}
                        onChange={handleToggleIndependent}
                        ariaLabel="切换变量生成"
                    />
                </label>

                <fieldset className="space-y-2 text-xs leading-5 text-gray-300">
                    <legend className="font-bold">变量生成模式</legend>
                    {([
                        ['parallel', '并发分步（默认）', '七类按需请求，无关步骤跳过；大批人物、物品会再拆分，可能增加调用费或触发限流。'],
                        ['serial', '串行分步', '逐步请求，等待时间更长，适合限制并发的接口。'],
                        ['single', '单步（旧版）', '一次请求处理所有变量，节省调用次数，沿用旧模板。']
                    ] as const).map(([mode, label, description]) => (
                        <label key={mode} className="flex items-start gap-2 cursor-pointer">
                            <input type="radio" className="mt-1" name={modeGroup} value={mode}
                                checked={form.功能模型占位.变量生成模式 === mode}
                                onChange={() => updatePlaceholder('变量生成模式', mode)} />
                            <span>{label}：{description}</span>
                        </label>
                    ))}
                    {form.功能模型占位.变量生成模式 === 'parallel' && (
                        <label className="flex items-center gap-3">最大并发数（默认 3）
                            <select className="rounded border border-gray-500 bg-black/50 px-3 py-1 text-gray-300"
                                aria-label="变量生成并发数" value={form.功能模型占位.变量生成并发数}
                                onChange={event => updatePlaceholder('变量生成并发数', Number(event.target.value))}>
                                {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
                            </select>
                        </label>
                    )}
                    <p>保存后：{独立模型开启
                        ? `开局 ${合并模式 && form.功能模型占位.省次数模式包含开局 !== false ? '省次数优先' : 模式名称} · 后续 ${合并模式 ? '省次数优先' : 模式名称}`
                        : '变量生成已关闭'}</p>
                    <p>省次数模式优先于变量生成模式。关闭省次数模式、不包含开局或缺少变量分节需独立兜底时，才按这里的模式执行。</p>
                </fieldset>
                <VariableStepEditor {...editorProps} />

                <StageApiModelSelector
                    form={form}
                    enabled={独立模型开启}
                    title="变量生成"
                    modelKey="变量计算使用模型"
                    channelKey="变量计算渠道ID"
                    baseUrlKey="变量计算API地址"
                    apiKeyKey="变量计算API密钥"
                    fallbackModel={主剧情解析模型}
                    onChange={updatePlaceholder}
                />

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">变量独立 API 地址（可选）</label>
                    <input
                        type="text"
                        value={form.功能模型占位.变量计算API地址 || ''}
                        onChange={(e) => updatePlaceholder('变量计算API地址', e.target.value)}
                        placeholder={activeConfig?.baseUrl || '留空则复用主剧情 Base URL'}
                        disabled={!独立模型开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立模型开启
                                ? 'bg-black/50 border-gray-700 focus:border-cyan-400'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主剧情 Base URL；填写后仅变量生成请求改用此地址。
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-xs text-gray-300">变量独立 API 密钥（可选）</label>
                    <input
                        type="password"
                        value={form.功能模型占位.变量计算API密钥 || ''}
                        onChange={(e) => updatePlaceholder('变量计算API密钥', e.target.value)}
                        placeholder={activeConfig?.apiKey ? '留空则复用主剧情 API Key' : 'sk-...'}
                        disabled={!独立模型开启}
                        className={`w-full border p-2 text-white rounded-md outline-none ${
                            独立模型开启
                                ? 'bg-black/50 border-gray-700 focus:border-cyan-400'
                                : 'bg-black/30 border-gray-800 text-gray-400'
                        }`}
                    />
                    <div className="text-[11px] text-gray-500">
                        留空则复用主剧情 API Key；填写后变量生成请求优先使用该密钥。
                    </div>
                </div>

                <div className="rounded-md border border-cyan-500/20 bg-black/25 p-3 text-[11px] leading-5 text-gray-400">
                    返回内容只用于变量更新，不参与正文生成。变量模型失败时，会自动回退为“主剧情命令 + 本地变量修正”。
                </div>
            </div>

            {message && <p className="text-xs text-wuxia-cyan animate-pulse">{message}</p>}

            <div className="pt-6 border-t border-cyan-500/20 mt-8">
                <GameButton onClick={handleSave} variant="primary" className="w-full">
                    {showSuccess ? '✔ 配置已保存' : '保存设置'}
                </GameButton>
            </div>
        </div>
    );
};

export default VariableModelSettings;
