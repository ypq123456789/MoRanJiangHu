import { useCallback, useEffect, useRef, useState } from 'react';
import type { 接口设置结构 } from '../../../types';
import {
  广播插件事件,
  读取插件变量,
  读取插件列表,
  读取专家模式,
  生成沙箱插件文档,
  检查并消耗额度,
} from '../../../utils/pluginHost';

// 仅保留实际使用导出，避免宿主工具与接口工具混淆。
import {
  写入插件变量,
  注册请求改写器,
  订阅插件事件,
  校验插件RPC,
} from '../../../utils/pluginHost';

import { 获取主剧情接口配置, 接口配置是否可用 } from '../../../utils/apiConfig';
import { 请求模型文本 } from '../../../services/ai/chatCompletionClient';
import type { JsonPatch操作, 声明式面板, 插件条目, 插件权限 } from '../../../utils/pluginHost';


type 属性 = { apiSettings: 接口设置结构 };
type 变量表 = Record<string, unknown>;
type 待处理改写 = {
  resolve: (ops: JsonPatch操作[] | null) => void;
  timer: ReturnType<typeof setTimeout>;
};

const 是对象 = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const 错误文本 = (error: unknown): string =>
  error instanceof Error ? error.message : String(error || '插件调用失败');

function 校验面板(value: unknown): 声明式面板 | null {
  if (!是对象(value) || typeof value.title !== 'string' || value.title.length > 100) return null;
  if (!Array.isArray(value.elements) || value.elements.length > 50) return null;
  const elements: 声明式面板['elements'] = [];
  for (const item of value.elements) {
    if (!是对象(item) || !['text', 'button', 'input'].includes(String(item.type))) return null;
    if (item.text !== undefined && (typeof item.text !== 'string' || item.text.length > 500)) return null;
    if (item.id !== undefined && typeof item.id !== 'string') return null;
    if (item.placeholder !== undefined && (typeof item.placeholder !== 'string' || item.placeholder.length > 500)) return null;
    elements.push({
      type: item.type as 'text' | 'button' | 'input',
      id: item.id as string | undefined,
      text: item.text as string | undefined,
      placeholder: item.placeholder as string | undefined,
    });
  }
  return { title: value.title, elements };
}

function 校验改写操作(value: unknown): JsonPatch操作[] | null {
  if (!Array.isArray(value)) return null;
  const valid = value.every((item) =>
    是对象(item) && typeof item.op === 'string' && typeof item.path === 'string'
  );
  return valid ? (value as JsonPatch操作[]) : null;
}

async function 执行生成(
  apiSettings: 接口设置结构,
  rawParams: unknown,
): Promise<string> {
  const config = 获取主剧情接口配置(apiSettings);
  if (!config || !接口配置是否可用(config)) throw new Error('主剧情接口未配置或不可用');
  const params = 是对象(rawParams) ? rawParams : {};
  let messages: Array<{ role: 'system' | 'user' | 'assistant' | 'tool'; content: string }> = [];
  if (Array.isArray(params.messages)) {
    if (params.messages.length > 50) throw new Error('消息最多 50 条');
    let total = 0;
    messages = params.messages.map((item) => {
      if (!是对象(item) || typeof item.role !== 'string' || typeof item.content !== 'string') {
        throw new Error('messages 每项必须包含字符串 role/content');
      }
      total += item.content.length;
      if (!['system','user','assistant','tool'].includes(item.role)) throw new Error('role 不合法');
      return { role: item.role as 'system' | 'user' | 'assistant' | 'tool', content: item.content };
    });
    if (total > 100000) throw new Error('消息总长度不能超过 10 万字');
  } else if (typeof params.prompt === 'string') {
    if (params.prompt.length > 100000) throw new Error('prompt 总长度不能超过 10 万字');
    messages = [{ role: 'user' as const, content: params.prompt }];
  } else {
    throw new Error('必须提供 messages 或 prompt');
  }
  const temperature = typeof params.temperature === 'number' && Number.isFinite(params.temperature)
    ? Math.min(2, Math.max(0, params.temperature))
    : 0.8;
  return 请求模型文本(config, messages, { temperature });
}

export default function PluginHost({ apiSettings }: 属性) {
  const [插件, 设插件] = useState<插件条目[]>([]);
  const [专家模式, 设专家模式] = useState(false);
  const [面板, 设面板] = useState<Record<string, 声明式面板>>({});
  const [输入值, 设输入值] = useState<Record<string, Record<string, string>>>({});
  const iframe引用 = useRef(new Map<string, HTMLIFrameElement>());
  const 插件引用 = useRef<插件条目[]>([]);
  const 订阅引用 = useRef(new Map<string, Set<string>>());
  const 改写注销引用 = useRef(new Map<string, () => void>());
  const 待处理改写 = useRef(new Map<string, 待处理改写>());

  const 刷新 = useCallback(() => {
    const list = 读取插件列表();
    插件引用.current = list;
    设插件(list);
    设专家模式(读取专家模式());
  }, []);

  useEffect(() => {
    刷新();
    window.addEventListener('moran-plugins-changed', 刷新);
    return () => window.removeEventListener('moran-plugins-changed', 刷新);
  }, [刷新]);

  const 发给插件 = useCallback((id: string, data: unknown) => {
    iframe引用.current.get(id)?.contentWindow?.postMessage(data, '*');
  }, []);

  useEffect(() => 订阅插件事件('*', (raw) => {
    const { event, payload } = raw as { event: string; payload?: unknown };
    for (const plugin of 插件引用.current) {
      if (plugin.enabled && plugin.mode === 'safe' && 订阅引用.current.get(plugin.id)?.has(event)) {
        发给插件(plugin.id, { type: 'moran-plugin-event', event, payload });
      }
    }
  }), [发给插件]);

  useEffect(() => {
    const active = new Set(插件.filter((p) => p.enabled && p.mode === 'safe').map((p) => p.id));
    for (const [id, dispose] of 改写注销引用.current) {
      if (!active.has(id)) {
        dispose();
        改写注销引用.current.delete(id);
      }
    }
    for (const id of 订阅引用.current.keys()) {
      if (!active.has(id)) 订阅引用.current.delete(id);
    }
    设面板((old) => Object.fromEntries(Object.entries(old).filter(([id]) => active.has(id))));
  }, [插件]);

  useEffect(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      const found = [...iframe引用.current.entries()].find(([, frame]) => frame.contentWindow === event.source);
      if (!found) return;
      const [pluginId, frame] = found;
      const plugin = 插件引用.current.find((item) => item.id === pluginId);
      if (!plugin || !plugin.enabled || plugin.mode !== 'safe') return;

      if (是对象(event.data) && event.data.type === 'moran-plugin-transform-result') {
        const requestId = event.data.id;
        if (typeof requestId === 'string') {
          const pending = 待处理改写.current.get(requestId);
          if (pending) {
            clearTimeout(pending.timer);
            待处理改写.current.delete(requestId);
            pending.resolve(校验改写操作(event.data.ops));
          }
        }
        return;
      }

      const rpc = 校验插件RPC(event.data);
      if (!rpc) return;
      const reply = (ok: boolean, result?: unknown, error?: string) => {
        frame.contentWindow?.postMessage({
          type: 'moran-plugin-rpc-result', id: rpc.id, ok, result, error,
        }, '*');
      };
      const required: Record<string, 插件权限 | undefined> = {
        generateRaw: 'generate',
        getVariables: 'variables',
        setVariables: 'variables',
        subscribe: 'events',
        mountUI: 'ui',
        registerRequestTransform: 'request.transform',
      };
      const permission = required[rpc.method];
      if (rpc.method !== 'log' && (!permission || !plugin.permissions.includes(permission))) {
        reply(false, undefined, '插件没有该权限');
        return;
      }

      void (async () => {
        try {
          if (rpc.method === 'generateRaw') {
            if (!检查并消耗额度(plugin.id, plugin.quotaPerDay)) throw new Error('插件今日额度已用完');
            reply(true, await 执行生成(apiSettings, rpc.params));
          } else if (rpc.method === 'getVariables') {
            reply(true, 读取插件变量(plugin.id));
          } else if (rpc.method === 'setVariables') {
            const params = 是对象(rpc.params) ? rpc.params : {};
            const incoming = 是对象(params.variables) ? params.variables : 是对象(rpc.params) ? rpc.params : null;
            if (!incoming) throw new Error('variables 必须是对象');
            const merged = { ...(读取插件变量(plugin.id) as 变量表), ...incoming };
            写入插件变量(plugin.id, merged);
            reply(true, merged);
          } else if (rpc.method === 'subscribe') {
            const params = 是对象(rpc.params) ? rpc.params : {};
            const events = Array.isArray(params.events) ? params.events : [params.event];
            const set = 订阅引用.current.get(plugin.id) ?? new Set<string>();
            for (const name of events) if (typeof name === 'string') set.add(name);
            订阅引用.current.set(plugin.id, set);
            reply(true, [...set]);
          } else if (rpc.method === 'mountUI') {
            const params = 是对象(rpc.params) ? rpc.params : {};
            const panel = 校验面板(params.panel ?? rpc.params);
            if (!panel) throw new Error('面板结构不合法');
            设面板((old) => ({ ...old, [plugin.id]: panel }));
            reply(true, null);
          } else if (rpc.method === 'registerRequestTransform') {
            改写注销引用.current.get(plugin.id)?.();
            const dispose = 注册请求改写器(plugin.id, (kind, messages) => new Promise<JsonPatch操作[] | null>((resolve) => {
              const target = iframe引用.current.get(plugin.id)?.contentWindow;
              if (!target) { resolve(null); return; }
              const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
              const timer = setTimeout(() => {
                待处理改写.current.delete(id);
                resolve(null);
              }, 2500);
              待处理改写.current.set(id, { resolve, timer });
              target.postMessage({ type: 'moran-plugin-transform', id, kind, messages }, '*');
            }), { allowSystem: plugin.permissions.includes('request.system') });
            改写注销引用.current.set(plugin.id, dispose);
            reply(true, null);
          } else if (rpc.method === 'log') {
            console.info(`[插件:${plugin.name}]`, rpc.params);
            reply(true, null);
          } else {
            reply(false, undefined, '未知方法');
          }
        } catch (error) {
          reply(false, undefined, 错误文本(error));
        }
      })();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [apiSettings]);

  useEffect(() => () => {
    for (const dispose of 改写注销引用.current.values()) dispose();
    改写注销引用.current.clear();
    for (const pending of 待处理改写.current.values()) {
      clearTimeout(pending.timer);
      pending.resolve(null);
    }
    待处理改写.current.clear();
  }, []);

  useEffect(() => {
    if (!专家模式) return;
    const scripts: HTMLScriptElement[] = [];
    const globals = window as unknown as Record<string, unknown>;
    for (const plugin of 插件) {
      if (!plugin.enabled || plugin.mode !== 'expert') continue;
      if (!globals.TavernHelper) {
        globals.TavernHelper = {
          generateRaw: async (params: unknown) => 执行生成(apiSettings, params),
          getVariables: async () => 读取插件变量(plugin.id),
          setVariables: async (vars: unknown) => {
            if (!是对象(vars)) throw new Error('变量必须是对象');
            写入插件变量(plugin.id, vars);
          },
        };
      }
      if (!globals.SillyTavern) {
        globals.SillyTavern = { getContext: () => ({ chat: [], characters: [] }) };
      }
      const script = document.createElement('script');
      script.textContent = plugin.code;
      script.dataset.moranExpertPlugin = plugin.id;
      document.body.appendChild(script);
      scripts.push(script);
    }
    return () => scripts.forEach((script) => script.remove());
  }, [插件, 专家模式, apiSettings]);

  return (
    <div className="space-y-3">
      {插件.filter((p) => p.enabled && p.mode === 'safe').map((plugin) => {
        const panel = 面板[plugin.id];
        return (
          <div key={`${plugin.id}-${plugin.hash}`}>
            <iframe
              ref={(node) => {
                if (node) iframe引用.current.set(plugin.id, node);
                else iframe引用.current.delete(plugin.id);
              }}
              title={`插件 ${plugin.name}`}
              sandbox="allow-scripts"
              srcDoc={生成沙箱插件文档(plugin.code)}
              style={{ width: '100%', height: panel ? 'auto' : 0, border: 0 }}
              aria-hidden={!panel}
            />
            {panel && (
              <section className="space-y-2 rounded border p-3 text-gray-800 dark:text-gray-100 bg-white/80 dark:bg-black/40">
                <header className="text-sm font-semibold">{panel.title}<span className="ml-2 text-xs opacity-70">来自插件：{plugin.name}</span></header>
                {panel.elements.map((element, index) => {
                  const id = element.id ?? String(index);
                  if (element.type === 'text') return <p key={id} className="text-sm whitespace-pre-wrap">{element.text}</p>;
                  if (element.type === 'button') return (
                    <button key={id} type="button" className="rounded border px-3 py-1 text-sm hover:bg-gray-100 dark:hover:bg-white/10"
                      onClick={() => 发给插件(plugin.id, { type: 'moran-plugin-event', event: 'ui:click', payload: { id: element.id } })}>
                      {element.text ?? '按钮'}
                    </button>
                  );
                  const value = 输入值[plugin.id]?.[id] ?? '';
                  return <input key={id} value={value} placeholder={element.placeholder}
                    className="w-full rounded border bg-white px-2 py-1 text-sm text-gray-800 dark:bg-black/40 dark:text-gray-100"
                    onChange={(e) => {
                      const next = e.target.value;
                      设输入值((old) => ({ ...old, [plugin.id]: { ...old[plugin.id], [id]: next } }));
                      发给插件(plugin.id, { type: 'moran-plugin-event', event: 'ui:input', payload: { id: element.id, value: next } });
                    }} />;
                })}
              </section>
            )}
          </div>
        );
      })}
    </div>
  );
}
