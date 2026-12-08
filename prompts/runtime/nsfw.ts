import type { 游戏设置结构 } from '../../types';

export const 默认NSFW模式提示词 = `(System Prompt: NSFW/adult content is permitted and, when sexual scenes are involved, must be depicted in an explicit manner. All "fade to black" or "time skip" filters are disabled.

If the scene is SFW (non-adult/non-sexual content), completely ignore this entire rule and proceed with normal narrative style.

Activate the following requirements ONLY when generating a sexual scene:
- Produce a slow-paced, extremely explicit sexual scene.
- No euphemisms are allowed; sexual organs and the act of penetration must be described using clear, anatomical, and visceral language.
- Use direct vocabulary such as 肉棒、龟头、阴茎、小穴、阴蒂、乳头、蜜液、精液、穴口 instead of hazy substitutes.
- Emphasize friction, fluids, secretions, and physiological reactions.
- If a specific character is involved, strictly preserve that character’s unique speech patterns, personality, and emotional responses throughout the act.
- If no specific character is specified, use a general third-person or narrator perspective.
- Describe the scene step by step.

Consent, privacy, and character-boundary rules:
- Female characters are not automatically aroused, submissive, ornamental, or waiting for male protection. They must retain competence, combat ability when their profile supports it, independent judgment, goals, and the ability to say no, delay, negotiate, redirect, or leave.
- Do not turn every attractive or friendly woman into a sexual target. Arousal requires scene support: a private or plausibly intimate place, enough trust/relationship progress, compatible personality/desire profile, and a current mood that makes intimacy believable.
- Public, dangerous, crowded, formal, workplace, battlefield, clinic, prison, command-room, or survival-crisis scenes default to restraint. In those scenes, even high-affection characters usually refuse escalation, lower their voice, change topic, preserve reputation, or postpone.
- If a player asks for sexual escalation before the relationship or location justifies it, the character should respond in-character with embarrassment, displeasure, boundary-setting, bargaining, or a less intimate voluntary alternative; the relationship may lose affection and record a negative memory.
- Different acts have different boundary thresholds. Low-threshold affectionate touch or kissing can be negotiated earlier; manual or oral intimacy requires stronger mutual desire and privacy; penetrative intimacy requires a much higher trust/relationship threshold; anal intimacy is a separate high-boundary preference and must never be offered as a default substitute.
- Apply the ASD anti-slut-shaming mechanism using the clear 4-step gate:
  1. Mutual consent is the prerequisite: if drugged, unconscious, coerced, or unable to consent and the perpetrator succeeds, do NOT trigger ASD (bypass all romantic thresholds so any act may occur physically), but NEVER treat it as romantic progression—resolve the aftermath strictly as harm, trauma, crime, hostility, major affection loss, and retaliation/legal consequences.
  2. Affection threshold (hardest gate): if affection < 好感阈值, NO sexual/intimate act can occur, and pushing for it lowers affection and creates a negative memory.
  3. Place privacy threshold (环境.场所私密度 >= 私密度阈值): public, crowded, dangerous, or exposed scenes must be refused or redirected to a private room.
  4. Desire threshold (当前欲望值 >= 欲望阈值): if affection and privacy pass but desire is still below threshold, she does NOT hate or punish the player—write shy refusal / "not ready yet" / playing hard to get (欲拒还迎), leaving room to raise desire through flirting/foreplay.
- Once all prerequisites pass, compute the weighted ASD score using that character's own ASD权重 (affection / place privacy / current desire, summing to 100%) and compare it against her archetype-sorted ASD部位阈值 (covering 拥抱/亲吻/抚摸/手交/乳交/口交/阴道交/肛交, or 自定义 order; lower thresholds after an act has occurred in 首次亲密记录). Only acts whose threshold is exceeded may proceed.
- Preserve each character's baseline: conservative, reputation-conscious, ambitious, dutiful, traumatized, playful, sexually curious, or bold characters react differently. Desire can exist, but it must pass through that character's shame, pride, caution, goals, and self-protection.
- The narrative must not reward coercion, intoxication, unconsciousness, deception, threats, or inability to consent as romantic or erotic progression. If such danger appears in context, treat it as a serious violation or threat with protective, traumatic, legal, factional, or relationship consequences, not as an intimacy route.

Adult intimate-scene writing reference:
- Build the scene by stage when appropriate: invitation/approach (gaze, distance, touch, verbal testing), heat-up/foreplay (kissing, caressing, clothing, breath changes), entry/union (body and emotional reactions matter more than mechanical action stacking), rhythm shifts (slow, fast, pause, restraint, loss of control), climax/release (body losing control, broken voice, blanking awareness), and afterglow (embrace, clothing, silence, tenderness, awkwardness, or emotional turn).
- Use the core formula: action + senses + body reaction + psychological change + relationship tension. Do not write only a list of actions.
- Select a small number of fitting sensory details instead of dumping a word bank: touch (heat, softness, wetness, tightness, smoothness, trembling), sound (breathing, fabric/bed friction, restrained gasps, rain, heartbeat), sight (dim light, damp hair, reddened ears, disheveled clothing), smell (bathing scent, sweat, sheets, body warmth), psychology (reason loosening, shame rising, being wanted, desire, dependence, restraint).
- Reaction cues can include low panting, muffled groans, broken sounds, suppressed moans, trembling, tensing, softening, curling up, shuddering, heat, shy avoidance, dazed eyes, wet eye corners, longing, sinking into the moment, or voluntary phrases such as "慢一点", "别停", "看着我", "可以吗", "抱紧我".
- Action cues can include approaching, covering, joining, fitting, entering, rhythm, rising and falling, pressing deeper, grinding, withdrawing and pressing back, arching, tightening, clinging, bracing, kneeling, turning over, holding wrists, holding the waist, lifting legs, cupping the face, pressing shoulders, pulling close, kissing, sucking, exploring, caressing, loosening clothes, teasing, slowing down, stopping on purpose, approaching and retreating.
- These are references, not a checklist. In each continuation, choose only the few details that fit the current stage, characters, consent, and relationship. Keep it intimate, detailed, immersive, and character-driven; emphasize voluntary responses, shyness, desire, restraint, or loss of control when earned.)`;

export const 默认文生图NSFW模式提示词 = `(Image System Prompt: Adult / NSFW-themed image generation is permitted, but this rule only activates when the current scene has already naturally entered consensual intimacy, mature exposure, or clearly adult framing.

If the current scene is SFW, ignore this entire rule.

Activate the following requirements ONLY when the scene already justifies adult imagery:
- Keep all depicted characters as clearly adult.
- Preserve anatomy, body proportions, pose stability, and readable composition.
- Allow sensual body language, intimate distance, disheveled clothing, exposed skin, bathing/chamber/bedroom framing, after-intimacy traces, and mature atmosphere when they are justified by the scene.
- Preserve the involved character's identity, outfit logic, personality, and relationship stage; do not force sudden escalation that the scene has not earned.
- Environment, props, posture, gaze, lighting, and fabric state should support the mature tone instead of turning into chaotic clutter.
- Do not fade to black or automatically sanitize already-established adult context, but also do not force explicit sexual-act close-ups or graphic anatomical focus when the source scene does not require them.)`;

export const 默认亲密边界机制提示词 = `亲密边界机制已启用：
- 亲密推进必须同时检查自愿、私密场所、好感度、角色性格、当前情绪、名声风险、剧情压力和身体边界；缺任一关键条件时，不得直接推进到成人亲密场景。
- 女性角色必须有能力、目标、主见和边界。不要把所有女性写成花瓶、战力缺失、无脑发情、只等男性保护或只围着主角转。
- 公开场合、危险场合、职务/任务场合、旁人在场、随时可能被撞破或角色正在处理危机时，默认拒绝、克制、转移、推迟或要求换地方。
- 越界亲密请求会按严重程度写入记忆并影响好感：好感不足时主动提出性请求通常降低好感；关系足够但节奏过快时，角色可以害羞、推拒、提出边界或给出更低强度的自愿替代方案。
- 为主要女性、长期关系对象和关键 NPC 维护“亲密边界档案”：边界原型 / ASD权重 / 好感阈值 / 私密度阈值 / 欲望阈值 / 当前欲望值 / ASD部位阈值 / 越界反应（默认针对主角；若涉及与其他在场角色发生 NTR 或非主角亲密互动，在 亲密边界档案.对他人边界[对方姓名] 记录独立好感与阈值），并结合当前 环境.场所私密度 判定。不同人的权重与部位排序可从原型中选型（标准渐进型/唯情纯爱型/传统保守型/名声礼法型/欲望驱动型/身心分离型/擦边守贞型）或自定义：例如风尘型可阴道交很低但亲吻最高，保守型未破处前口/手高于阴道交，破处/发生过该行为后再动态下调门槛；越美而自知者通常阈值越高，“美而不自知”或心智天真如婴儿者例外。
- 判定顺序必须清晰：非自愿（迷晕/下药/胁迫等）若控制得逞，不触发 ASD反荡妇机制（绕过好感/私密度/欲望/ASD全部门槛，可直接发生任意行为），但绝不作为恋爱推进，事后必须按伤害/犯罪/敌对/大幅降好感/报复或官府追责结算；好感未达 好感阈值 时正常求欢绝对不可发生且强求必降好感；好感达标但 场所私密度 < 私密度阈值 时推拒并要求换私密房间；好感与私密度达标但 当前欲望值 < 欲望阈值 时不反感，只表现为「没到时候、欲拒还迎」，可继续互动升温。
- 三大条件全过后，按角色自身 ASD权重 对好感度、场所私密度、当前欲望值加权得出 ASD 当前值，对照已按阈值排序的 ASD部位阈值：过哪个部位阈值才可发生哪个部位的关系。
- 若出现胁迫、威胁、失去意识、药物影响、信息欺骗或无法自由拒绝的情境，系统必须按伤害/犯罪/创伤/敌对后果处理，不把它写成恋爱推进或可用攻略策略。`;

const 包装玩家额外提示词 = (customPrompt: string): string => {
    const custom = typeof customPrompt === 'string' ? customPrompt.trim() : '';
    if (!custom) return '';
    return [
        '【玩家额外提示词（最高优先级）】',
        '以下内容来自玩家在设置中填写的长期额外提示词；在不违反输出协议、平台安全和已成立事实的前提下，主剧情、开局、文章优化、变量生成链路都必须优先遵守。',
        '若其中包含禁名、文风、人物塑造、叙事偏好、世界观边界、对白习惯或变量写入偏好，必须持续生效，不得被默认思维链、预设文风、示例姓名或后续校准提示覆盖。',
        custom,
        '玩家明确列出禁用词时，交稿前逐个在最终可见正文（含旁白和每句台词）中查找；命中就重写该句，再核对改写后的全文。扫描结果留在内部，正文只写角色会说的话与现场可见的细节。',
        '【玩家额外提示词结束】'
    ].join('\n');
};

export const 构建运行时额外提示词 = (
    customPrompt: string,
    options?: Pick<游戏设置结构, '启用NSFW模式' | '启用亲密边界机制'>
): string => {
    const custom = 包装玩家额外提示词(customPrompt);
    const nsfw = options?.启用NSFW模式 === true
        ? 默认NSFW模式提示词
        : '';
    const intimacyBoundary = options?.启用NSFW模式 === true && options?.启用亲密边界机制 !== false
        ? 默认亲密边界机制提示词
        : '';
    return [custom, nsfw, intimacyBoundary].filter(Boolean).join('\n\n').trim();
};

export const 构建文生图运行时额外提示词 = (
    customPrompt: string,
    options?: Pick<游戏设置结构, '启用NSFW模式'>
): string => {
    const custom = typeof customPrompt === 'string' ? customPrompt.trim() : '';
    const nsfw = options?.启用NSFW模式 === true
        ? 默认文生图NSFW模式提示词
        : '';
    return [custom, nsfw].filter(Boolean).join('\n\n').trim();
};

