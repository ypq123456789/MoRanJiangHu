const httpStatus = /\b(?:API Error\s*[:：]\s*|HTTP(?:\/[\d.]+)?\s+)(\d{3})\b/i;
const dailyQuota = /per[_ -]*day[_ -]*limit[_ -]*exceeded|(?:requests|tokens)[_ -]*per[_ -]*day|daily[_ -]*(?:quota|(?:(?:usage|request)[_ -]*)?limit)|(?:每日|每天|当日)(?:请求)?(?:配额|额度|限额|上限)/i;

const durationUnits: Record<string, string> = {
    d: '天', day: '天', days: '天',
    h: '小时', hour: '小时', hours: '小时',
    m: '分钟', minute: '分钟', minutes: '分钟',
    s: '秒', second: '秒', seconds: '秒',
    ms: '毫秒', millisecond: '毫秒', milliseconds: '毫秒'
};

function providerWaitHint(detail: string): string {
    const wait = /\b(resets?\s+in|(?:retry|try again)\s+(?:in|after)|retryDelay\\*"\s*:\s*\\*")\s*/i.exec(detail);
    if (!wait) return '';
    // 兼容 "3 hours, 37 minutes"、"3h37m" 和 RetryInfo 的 "23s"。
    const unit = /(\d{1,8}(?:\.\d{1,9})?)\s*(milliseconds?|seconds?|minutes?|hours?|days?|ms|[dhms])(?![a-z])\s*(?:,\s*)?(?:and\s+)?/iy;
    unit.lastIndex = wait.index + wait[0].length;
    const parts: string[] = [];
    let next: RegExpExecArray | null;
    while (parts.length < 4 && (next = unit.exec(detail)) !== null) {
        parts.push(`${next[1]} ${durationUnits[next[2].toLowerCase()]}`);
    }
    if (!parts.length) return '';
    const duration = parts.join(' ');
    return /^reset/i.test(wait[1])
        ? `服务商提示约 ${duration} 后重置。`
        : `服务商建议约 ${duration} 后重试。`;
}

/** 只用于玩家界面。历史中的错误原文和诊断日志继续用于排查问题。 */
export function formatGenerationErrorForDisplay(text: string): string {
    const status = httpStatus.exec(text);
    if (!status || status[1] !== '429') return text;
    // 历史存档把上游报错和本地重试指引写在同一条消息中。
    const tail = text.slice(status.index + status[0].length);
    const hintAt = tail.search(/\r?\n(?=可点击输入栏|可编辑原文重解析|自动重试次数已耗尽)/);
    const detail = hintAt === -1 ? tail : tail.slice(0, hintAt);
    const hint = hintAt === -1 ? '' : tail.slice(hintAt).replace('立即重试', '重试');
    const reason = dailyQuota.test(detail) ? '当前模型的每日配额已用尽'
        : /quota|usage limit|配额|额度/i.test(detail) ? '当前模型已达到使用配额'
        : '模型服务已限制此次请求';
    const wait = providerWaitHint(detail) || '请稍后重试。';
    return `${text.slice(0, status.index)}${reason}（429）。${wait}也可更换可用模型。${hint}`;
}
