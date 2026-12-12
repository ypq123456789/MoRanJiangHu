import { 是否原生Capacitor环境 } from './nativeRuntime';

// 网页版（https 页面）连接 http 本地/局域网服务的混合内容提示。
// 浏览器规则：https 页面 fetch http://局域网IP 会被混合内容拦截，代码绕不过；
// http://localhost / 127.0.0.1 是例外放行（仍需本地服务开 CORS）。APK 无此限制。

const 解析地址 = (raw: string): URL | null => {
    const text = (raw || '').trim();
    if (!text) return null;
    const candidates = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? [text] : [`http://${text}`];
    for (const candidate of candidates) {
        try {
            const url = new URL(candidate);
            if (/^https?:$/i.test(url.protocol)) return url;
        } catch { /* 继续 */ }
    }
    return null;
};

export const 是本机回环主机 = (hostname: string): boolean => {
    const host = hostname.toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '[::1]' || /^127\./.test(host);
};

export const 是局域网主机 = (hostname: string): boolean => {
    const host = hostname.toLowerCase();
    if (是本机回环主机(host)) return true;
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return true;
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172) {
        const second = Number(match172[1]);
        return second >= 16 && second <= 31;
    }
    return /\.local$/i.test(host);
};

/** 地址是 http 且指向局域网（非回环）主机：https 网页版会被混合内容拦截。 */
export const 是http局域网地址 = (baseUrlRaw: string): boolean => {
    const url = 解析地址(baseUrlRaw);
    return Boolean(url && url.protocol === 'http:' && 是局域网主机(url.hostname) && !是本机回环主机(url.hostname));
};

/** 当前页面是否为 https（混合内容拦截只发生在 https 页面）。 */
export const 当前页面为https = (): boolean => (
    typeof window !== 'undefined' && window.location?.protocol === 'https:'
);

/**
 * 生成明确提示；不适用时返回空串。
 * pageProtocol 可注入便于测试，缺省读当前页面。
 */
export const 构建http本地服务提示 = (baseUrlRaw: string, pageProtocol?: string): string => {
    // APK 的页面协议也是 https 且已 allowMixedContent，http 局域网可直连，不提示。
    if (pageProtocol === undefined && 是否原生Capacitor环境()) return '';
    const protocol = pageProtocol ?? (typeof window !== 'undefined' ? window.location?.protocol : undefined);
    if (protocol !== 'https:') return '';
    const url = 解析地址(baseUrlRaw);
    if (!url || url.protocol !== 'http:') return '';
    if (是本机回环主机(url.hostname)) {
        return '提示：网页版连本机服务请确认本地服务已启动并开启 CORS（如 Ollama 设置 OLLAMA_ORIGINS=*），且监听地址可达；只监听 127.0.0.1 时用 http://127.0.0.1:端口 填写。';
    }
    if (是局域网主机(url.hostname)) {
        const port = url.port ? `:${url.port}` : '';
        return `提示：当前是 https 网页版，浏览器会按混合内容规则拦截 http://${url.hostname}${port} 这类局域网 http 地址，代码无法绕过。连本机服务请改填 http://localhost${port || ':端口'}（并开启 CORS，如 Ollama 设置 OLLAMA_ORIGINS=*）；连局域网其他机器的 http 服务请改用 APK 版（不受混合内容限制）。`;
    }
    return '提示：当前是 https 网页版，浏览器会拦截 http 地址（混合内容规则）；请改用 https 接口，或用 APK 版连接 http 服务。';
};
