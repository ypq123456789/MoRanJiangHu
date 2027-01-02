import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  专家确认短语,
  默认每日额度,
  保存专家模式,
  保存插件列表,
  读取专家模式,
  读取插件列表,
  读取今日额度用量,
  计算代码哈希,
  解析插件清单,
  校验专家确认,
} from '../../../utils/pluginHost';
import type { 插件条目, 插件模式, 插件权限 } from '../../../utils/pluginHost';

const 全部权限: Array<{ key: 插件权限; label: string }> = [
  { key: 'generate', label: '生成' },
  { key: 'variables', label: '变量' },
  { key: 'events', label: '事件' },
  { key: 'ui', label: '界面' },
  { key: 'request.transform', label: '请求改写' },
  { key: 'request.system', label: '系统消息' },
];

const 通知变更 = () => window.dispatchEvent(new Event('moran-plugins-changed'));

export default function PluginSettings() {
  const [插件列表, 设插件列表] = useState<插件条目[]>(() => 读取插件列表());
  const [专家模式, 设专家模式] = useState(() => 读取专家模式());
  const [导入文本, 设导入文本] = useState('');
  const [导入模式, 设导入模式] = useState<插件模式>('safe');
  const [专家确认输入, 设专家确认输入] = useState('');
  const [提示消息, 设提示消息] = useState('');
  const [文件名, 设文件名] = useState('导入插件');

  useEffect(() => {
    const refresh = () => {
      设插件列表(读取插件列表());
      设专家模式(读取专家模式());
    };
    window.addEventListener('moran-plugins-changed', refresh);
    return () => window.removeEventListener('moran-plugins-changed', refresh);
  }, []);

  const 保存 = (list: 插件条目[]) => {
    设插件列表(list);
    保存插件列表(list);
    通知变更();
  };

  const 导入 = async () => {
    if (!导入文本.trim()) { 设提示消息('请先粘贴插件代码或选择文件'); return; }
    if (导入模式 === 'expert' && !专家模式) { 设提示消息('请先开启专家模式'); return; }
    try {
      const manifest = 解析插件清单(导入文本, 文件名.replace(/\.(js|txt)$/i, ''));
      const hash = await 计算代码哈希(导入文本);
      const declared = Array.isArray(manifest.permissions) ? manifest.permissions : null;
      const entry: 插件条目 = {
        id: `plugin-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: manifest.name,
        version: manifest.version,
        mode: 导入模式,
        code: 导入文本,
        hash,
        enabled: false,
        permissions: declared ?? ['variables', 'events', 'ui'],
        quotaPerDay: 默认每日额度,
        createdAt: Date.now(),
      };
      保存([...插件列表, entry]);
      设导入文本('');
      设提示消息(`已导入「${entry.name}」，默认保持关闭`);
    } catch (error) {
      设提示消息(error instanceof Error ? error.message : '导入失败，请检查插件清单');
    }
  };

  const 选择文件 = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      设导入文本(await file.text());
      设文件名(file.name);
      设提示消息(`已读取 ${file.name}`);
    } catch {
      设提示消息('文件读取失败');
    }
    event.target.value = '';
  };

  const 修改 = (id: string, patch: Partial<插件条目>) => {
    保存(插件列表.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const 切换专家模式 = (on: boolean) => {
    if (on && !校验专家确认(专家确认输入)) {
      设提示消息(`请输入完整确认短语：${专家确认短语}`);
      return;
    }
    设专家模式(on);
    保存专家模式(on);
    设专家确认输入('');
    if (!on) {
      const next = 插件列表.map((p) => p.mode === 'expert' ? { ...p, enabled: false } : p);
      设插件列表(next);
      保存插件列表(next);
    }
    通知变更();
    设提示消息(on ? '专家模式已开启' : '专家模式已关闭，专家插件已停用');
  };

  return (
    <div className="space-y-4 p-4 text-gray-800 dark:text-gray-100">
      <section className="space-y-2 text-sm">
        <h2 className="text-lg font-bold">插件管理</h2>
        <p>安全模式在沙箱中隔离运行，断网且读不到密钥与存档；仅能通过你授权的宿主能力交互。</p>
        <p className="text-red-600 dark:text-red-400">专家模式脚本与游戏同源，拥有页面完整能力，请务必谨慎。</p>
      </section>

      {提示消息 && <div className="rounded border bg-white/80 p-2 text-sm dark:bg-black/40">{提示消息}</div>}

      <section className="space-y-3 rounded border bg-white/80 p-3 dark:bg-black/40">
        <h3 className="font-semibold">导入插件</h3>
        <textarea value={导入文本} onChange={(e) => 设导入文本(e.target.value)} rows={8}
          placeholder="粘贴 JavaScript 插件代码，代码中可声明插件清单"
          className="w-full rounded border bg-white p-2 font-mono text-xs text-gray-800 dark:bg-black/40 dark:text-gray-100" />
        <input type="file" accept=".js,.txt" onChange={选择文件} className="text-sm" />
        <div className="flex flex-wrap gap-4 text-sm">
          <label><input type="radio" checked={导入模式 === 'safe'} onChange={() => 设导入模式('safe')} /> 安全模式</label>
          <label title={专家模式 ? '' : '请先开启专家模式'} className={!专家模式 ? 'opacity-50' : ''}>
            <input type="radio" disabled={!专家模式} checked={导入模式 === 'expert'} onChange={() => 设导入模式('expert')} /> 专家模式
          </label>
          {!专家模式 && <span className="text-xs opacity-70">开启专家模式后才能导入专家插件</span>}
        </div>
        <button type="button" onClick={() => void 导入()} className="rounded bg-blue-600 px-4 py-1.5 text-white hover:bg-blue-700">导入</button>
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold">已安装插件（{插件列表.length}）</h3>
        {插件列表.length === 0 && <p className="text-sm opacity-70">尚未安装插件</p>}
        {插件列表.map((plugin) => (
          <article key={plugin.id} className="space-y-3 rounded border bg-white/80 p-3 dark:bg-black/40">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{plugin.name}</strong>
              <span className="text-xs opacity-70">v{plugin.version}</span>
              <span className={`rounded px-2 py-0.5 text-xs ${plugin.mode === 'safe' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                {plugin.mode === 'safe' ? '安全' : '专家'}
              </span>
              <code className="text-xs opacity-70">{plugin.hash.slice(0, 16)}</code>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {全部权限.map(({ key, label }) => (
                <label key={key}>
                  <input type="checkbox" className="mr-1" checked={plugin.permissions.includes(key)}
                    onChange={(e) => 修改(plugin.id, {
                      permissions: e.target.checked
                        ? [...new Set([...plugin.permissions, key])]
                        : plugin.permissions.filter((p) => p !== key),
                    })} />{label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label>每日额度 <input type="number" min={0} step={1} value={plugin.quotaPerDay}
                onChange={(e) => 修改(plugin.id, { quotaPerDay: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                className="ml-1 w-24 rounded border bg-white px-2 py-1 text-gray-800 dark:bg-black/40 dark:text-gray-100" /></label>
              <span>今日用量：{读取今日额度用量(plugin.id)} / {plugin.quotaPerDay}</span>
              <label><input type="checkbox" className="mr-1" checked={plugin.enabled}
                onChange={(e) => {
                  if (e.target.checked && plugin.mode === 'expert' && !专家模式) {
                    设提示消息('专家模式未开启，不能启用专家插件');
                    return;
                  }
                  修改(plugin.id, { enabled: e.target.checked });
                }} />启用</label>
              <button type="button" className="rounded border border-red-400 px-3 py-1 text-red-600 dark:text-red-400"
                onClick={() => {
                  if (window.confirm(`确定删除插件「${plugin.name}」？`)) 保存(插件列表.filter((p) => p.id !== plugin.id));
                }}>删除</button>
            </div>
          </article>
        ))}
      </section>

      <section className="space-y-3 rounded border border-red-400 bg-red-50/70 p-3 dark:bg-red-950/20">
        <h3 className="font-semibold text-red-700 dark:text-red-400">专家模式</h3>
        <p className="text-sm text-red-600 dark:text-red-400">专家模式下脚本与游戏同源运行，可读取你的接口密钥、存档与登录态，恶意脚本可窃取并外发。仅运行你完全信任来源的脚本，建议先用测试密钥并备份存档。</p>
        {专家模式 ? (
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-red-600 dark:text-red-400">当前已开启</span>
            <button type="button" onClick={() => 切换专家模式(false)} className="rounded border px-3 py-1">关闭专家模式</button>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="block text-sm">输入确认短语：<code>{专家确认短语}</code></label>
            <input value={专家确认输入} onChange={(e) => 设专家确认输入(e.target.value)}
              className="w-full max-w-lg rounded border bg-white px-2 py-1 text-gray-800 dark:bg-black/40 dark:text-gray-100" />
            <button type="button" disabled={专家确认输入 !== 专家确认短语} onClick={() => 切换专家模式(true)}
              className="rounded bg-red-600 px-3 py-1 text-white disabled:cursor-not-allowed disabled:opacity-40">开启专家模式</button>
          </div>
        )}
      </section>
    </div>
  );
}
