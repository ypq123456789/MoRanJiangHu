import React from 'react';
import { lazyImportWithReload, preloadLazyImport } from './lazyImportWithReload';
import { 读取懒组件版本, 订阅懒组件重建 } from './lazyComponentRebuild';

export type 可预加载组件<T extends React.ComponentType<any>> = React.FC<React.ComponentProps<T>> & {
    preload: () => Promise<unknown>;
    importKey: string;
};

/**
 * 创建可重建的懒组件（原 App.tsx 工厂，抽出供设置内层页签共用）。
 *
 * 背景（2026-12-18 jyj 反馈）：设置弹窗内层 58 个页签曾是模块级
 * `React.lazy`，chunk 加载失败后 rejected payload 被永久缓存；
 * 错误边界「重新加载」只重建了外层 settings-modal，内层
 * settings-image-generation 等永远抛缓存错误，重试无效。
 * 所有懒组件都必须走本工厂，边界重试时按 importKey 递增版本，
 * 即可生成全新 React.lazy 实例真正重新 import。
 *
 * 按重建版本缓存 React.lazy 实例（v1.0.682 致命回归的修复，勿改回 useMemo）：
 * React.lazy 的 payload 挂在 lazy 实例对象上。懒组件首次渲染就 suspend 时，
 * Suspense 会提交 fallback，primary 子树（含薄壳 hook 与 useMemo 缓存）被
 * 整体删除；chunk 到位后 ping 回来，primary 从零重挂载。若 lazy 实例由
 * useMemo 按 fiber 生命周期创建，每次重挂载都会拿到全新 payload，形成
 * 自激死循环。把实例按版本缓存进工厂闭包，语义与模块级单例一致；
 * 版本变化（用户点「重新加载」）时换新实例，保留绕开 rejected payload 的能力。
 */
export const 创建可重建懒组件 = <T extends React.ComponentType<any>>(
    importKey: string,
    loader: () => Promise<{ default: T }>
): 可预加载组件<T> => {
    // preload 走不带 reload 的加载器：预热失败只 warn，绝不整页刷新。
    const preloadLoader = () => preloadLazyImport(importKey, loader);

    const 懒实例表 = new Map<number, React.LazyExoticComponent<T>>();
    const 获取懒实例 = (版本: number): React.LazyExoticComponent<T> => {
        let 实例 = 懒实例表.get(版本);
        if (!实例) {
            实例 = React.lazy(() => lazyImportWithReload(importKey, loader)) as React.LazyExoticComponent<T>;
            懒实例表.set(版本, 实例);
        }
        return 实例;
    };

    const 可重建懒壳: 可预加载组件<T> = (props) => {
        const 版本 = React.useSyncExternalStore(
            (listener) => 订阅懒组件重建(importKey, listener),
            () => 读取懒组件版本(importKey),
            () => 读取懒组件版本(importKey)
        );
        return React.createElement(获取懒实例(版本), props);
    };

    可重建懒壳.preload = preloadLoader;
    可重建懒壳.importKey = importKey;
    return 可重建懒壳;
};
