import { createTypographyFonts, validFontFile, FILE_LIMIT } from './typography-fonts.js';

const ROLES = {
    body: ['正文', '整个段落的字形、粗细和颜色。'],
    quote: ['对白', '酒馆已经识别为对白的引号文字。'],
    em: ['心声与斜体', '匹配用单星号标记的强调文字。'],
    strong: ['加粗', '匹配用双星号标记的重点文字。'],
    link: ['链接', '保留下划线与原有链接行为。'],
    block: ['引用块', '匹配以 > 开头的独立引用段。'],
};
const FAMILIES = {
    device: ['跟随手机系统', 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif'],
    browser: ['浏览器默认黑体', 'sans-serif'],
    sans: ['系统黑体', '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif'],
    serif: ['宋体 / 衬线', '"Songti SC", "Noto Serif CJK SC", "SimSun", serif'],
    kai: ['楷体 / 手写感', '"Kaiti SC", "STKaiti", "KaiTi", "LXGW WenKai", serif'],
    rounded: ['圆体', '"Yuanti SC", "Hiragino Maru Gothic ProN", "YouYuan", sans-serif'],
    mono: ['等宽', '"SF Mono", Consolas, "Noto Sans Mono CJK SC", monospace'],
};
const number = (label,min,max,step,unit) => ({type:'number',label,min,max,step,unit});
const QUICK_RANGES = {size:16,leading:1.95,inset:0,tracking:.02,gap:.82};
const SHADOWS = {
    none: ['关闭','none'],
    soft: ['柔影','0 .07em .14em'],
    print: ['印刷偏移','.055em .055em 0'],
    glow: ['微光','0 0 .24em'],
    deep: ['立体投影','.08em .1em .06em'],
    halo: ['柔光晕','0 0 .08em, 0 0 .34em'],
};
// One column per reading style. Only the six effect fields are stored on the selected role.
const RECIPES = {
    warm: [
        ['清简',400,.025,0,null,'none',null],
        ['松烟',550,.035,.2,'#46877b','soft','#145649'],
        ['流萤',500,.085,.1,null,'glow','#59d6a6'],
    ],
    classic: [
        ['烛影',450,.05,0,null,'soft','#c87636'],
        ['铅印',600,.06,.25,null,'print','#ad7152'],
        ['浮雕',650,.04,.3,'#8b6954','deep','#5d4935'],
    ],
    moon: [
        ['薄墨',450,.045,.18,null,'soft','#384960'],
        ['月晕',500,.08,.15,null,'halo','#6e9ce6'],
        ['霓彩',550,.07,.25,'#8493dd','glow','#b268ef'],
    ],
    sunny: [
        ['晓风',400,.075,0,null,'none',null],
        ['蓝晒',600,.015,.15,null,'print','#3376b8'],
        ['冰晶',700,.055,.35,'#669fd3','halo','#8ddcff'],
    ],
};
const trackingKey = role => role==='body' ? 'tracking' : role+'-tracking';
const recipeKeys = role => [role+'-weight',trackingKey(role),role+'-outline',role+'-edge',role+'-shadow',role+'-shade'];
const shadowPaint = (name,color) => {
    if (!name || name==='none') return 'none';
    const tint = color || (['glow','halo'].includes(name) ? 'currentColor' : '#182333');
    const opacity = {soft:38,print:54,glow:80,deep:58,halo:65}[name];
    return SHADOWS[name][1].split(', ').map(layer=>`${layer} color-mix(in srgb, ${tint} ${opacity}%, transparent)`).join(', ');
};
for (const role of Object.keys(ROLES)) {
    QUICK_RANGES[role+'-weight'] = role==='strong'?600:400;
    QUICK_RANGES[trackingKey(role)] = .02;
    QUICK_RANGES[role+'-outline'] = 0;
}
const SPACING = ['leading','inset'];
const FIELD_HINTS = {
    leading:'值越大，上下两行越松。', inset:'正文离左右边缘的距离。',
    'body-weight':'数值越大，笔画越粗。', tracking:'每个字之间的空隙。',
    word:'主要调整英文单词间的空隙。', gap:'两段文字之间的距离。',
    indent:'填 0 取消缩进。', measure:'越窄，文字越早换行。',
    align:'决定文字靠左、铺满一行还是居中。',
};
const QUICK_TYPE = {
    style: {label:'斜体',value:'italic',isOn:value=>value==='italic'},
    weight: {label:'加粗',value:700,isOn:value=>value>=700},
    scale: {label:'放大',value:1.15,isOn:value=>value>1},
};
const ink = strength => `color-mix(in srgb, currentColor ${strength}%, transparent)`;
// The sampler and the real paragraph use the same paint recipes.
const MARKS = {
    quote: {
        plain:['无装饰',{}],
        wash:['淡色圆底',{bg:ink(13),radius:'.30em',pad:'.05em .26em'}],
        underline:['细下划线',{line:'underline',stroke:'solid'}],
        highlight:['半高荧光',{bg:`linear-gradient(transparent 56%, ${ink(26)} 56%, ${ink(26)} 92%, transparent 92%)`,pad:'0 .12em'}],
        dotted:['点状下划线',{line:'underline',stroke:'dotted'}],
        wave:['波浪下划线',{line:'underline',stroke:'wavy'}],
        double:['双下划线',{line:'underline',stroke:'double'}],
        frame:['细线框',{shadow:`inset 0 0 0 1px ${ink(43)}`,radius:'.22em',pad:'.07em .30em'}],
    },
    body: {
        plain:['无装饰',{}],
        paper:['淡色纸底',{bg:ink(8),radius:'.35em',inset:'.55em',block:'.22em'}],
        rail:['左侧细线',{shadow:`inset 1px 0 ${ink(60)}`,inset:'.55em',block:'.10em'}],
        frame:['纸笺细框',{shadow:`inset 0 0 0 1px ${ink(25)}`,radius:'.28em',inset:'.55em',block:'.22em'}],
        rule:['段尾细线',{shadow:`inset 0 -1px ${ink(32)}`,block:'.18em'}],
        dotrule:['段尾点线',{bg:`radial-gradient(circle, ${ink(45)} .75px, transparent 1px) 0 100% / 5px 2px repeat-x`,block:'.20em'}],
        margin:['页边双线',{bg:`linear-gradient(90deg, ${ink(46)} 1px, transparent 1px 3px, ${ink(24)} 3px 4px, transparent 4px)`,inset:'.65em',block:'.10em'}],
        fade:['淡墨渐隐',{bg:`linear-gradient(90deg, ${ink(14)}, transparent 86%)`,radius:'.28em',inset:'.55em',block:'.18em'}],
    },
};
const MARK_DEFAULTS = {bg:'none',shadow:'none',radius:'0',pad:'0',line:'none',stroke:'solid',inset:'0px',block:'0'};
const markPaint = (role, mark) => mark ? {...MARK_DEFAULTS,...MARKS[role][mark][1]} : {};
const choice = (label,options) => ({type:'select',label,options});
const layout = {
    size: number('正文字号',12,40,1,'px'), leading: number('正文行距',1.2,3.2,.05,''),
    tracking: number('字距',-.08,.25,.005,'em'), word: number('词距',0,.6,.01,'em'),
    gap: number('段间距',0,2.5,.05,'em'), indent: number('首行缩进',0,4,.25,'em'),
    inset: number('左右留白',0,48,1,'px'), measure: number('每行最长字宽',16,72,1,'em'),
    align: choice('对齐方式',{start:'左对齐',justify:'两端对齐',center:'居中'}),
};
function roleFields(role) {
    return {
        [`${role}-face`]: {type:'face',label:ROLES[role][0]+'字体'}, [`${role}-weight`]: number('字重',100,900,50,''),
        ...(role==='body' ? {} : {[trackingKey(role)]:layout.tracking}),
        [`${role}-outline`]: number('描边粗细',0,1.5,.05,'px'),
        [`${role}-edge`]: {type:'color',label:'描边颜色'},
        [`${role}-shadow`]: choice('文字阴影',Object.fromEntries(Object.entries(SHADOWS).map(([k,[label]])=>[k,label]))),
        [`${role}-shade`]: {type:'color',label:'阴影颜色'},
        [`${role}-style`]: choice('字姿',{normal:'正体',italic:'斜体'}),
        ...(Object.hasOwn(MARKS,role) ? {[`${role}-scale`]: number('字号倍率',1,1.5,.05,'')} : {}),
        [`${role}-day`]: {type:'color',label:'日间字色'}, [`${role}-night`]: {type:'color',label:'夜间字色'},
    };
}
const fields = {...layout,...Object.assign({},...Object.keys(ROLES).map(roleFields)),
    ...Object.fromEntries(Object.entries(MARKS).map(([role,recipe])=>[`${role}-mark`,{type:'mark',options:recipe}]))};
const layoutKeys = Object.keys(fields).filter(k => !/-(day|night|edge|outline|shadow|shade)$/.test(k));
const record = x => x && typeof x === 'object' && !Array.isArray(x);
const namedFont = /^[\p{L}\p{M}\p{N} ._-]{1,64}$/u;
const validName = x => typeof x === 'string' && x.length > 0 && x.length <= 36 && !/\p{C}/u.test(x) && x === x.trim();
const FORMAT = 'NVWA-typography';
const LIMIT = 16;
const clean = value => typeof value === 'string' ? value.trim() : '';
const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function normalizeTypography(value) {
    if (!record(value)) return null;
    const result = {};
    for (const [key, rule] of Object.entries(fields)) {
        if (!Object.hasOwn(value,key)) continue;
        const v = value[key];
        if (rule.type === 'number') { if (typeof v !== 'number' || !Number.isFinite(v) || v < rule.min || v > rule.max) return null; }
        else if (typeof v !== 'string') return null;
        else if (rule.type === 'color') { if (!/^#[\da-f]{6}$/i.test(v)) return null; }
        else if (rule.type === 'select' || rule.type === 'mark') { if (!Object.hasOwn(rule.options,v)) return null; }
        else if (!Object.hasOwn(FAMILIES,v) && !(v.startsWith('system:') && namedFont.test(v.slice(7)))
            && !(v.startsWith('file:') && validFontFile(v.slice(5)))) return null;
        result[key] = rule.type === 'color' ? v.toLowerCase() : v;
    }
    return Object.keys(value).length === Object.keys(result).length ? result : null;
}
// Consolidate old appearance settings with the workbench without overwriting newer overrides.
export function migrateProseSpacing(settings) {
    const legacy = {};
    const leading = Number(settings.proseLeading), inset = Number(settings.proseInset);
    if (Number.isFinite(leading) && leading > 0) legacy.leading = Math.min(2.6, Math.max(1.4, Math.round(leading * 20) / 20));
    if (Number.isFinite(inset) && inset > 0) legacy.inset = Math.min(48, Math.max(1, Math.round(inset)));
    if (Object.keys(legacy).length) settings.typography = normalizeTypography({...legacy,...normalizeTypography(settings.typography)});
    if (Object.hasOwn(settings,'proseLeading')) settings.proseLeading = 0;
    if (Object.hasOwn(settings,'proseInset')) settings.proseInset = 0;
}
const normalizeProfiles = values => Array.isArray(values) ? values.slice(0,LIMIT).flatMap(entry => {
    const v = entry && normalizeTypography(entry.values);
    return v && validName(entry.name) && typeof entry.base === 'string' && Object.hasOwn(BASES, entry.base) ? [{name:entry.name,base:entry.base,values:v}] : [];
}) : [];
const BASES = {
    warm:['青瓷','青绿对白 · 留白排版'], classic:['栖暖','柔琥珀色 · 安静叙事'],
    moon:['笺月','宋体优先 · 疏朗书卷'], sunny:['晴笺','清爽黑体 · 蓝调对白'],
};
const asActive = values => Object.keys(values).length ? values : null;
const filesOf = values => Object.keys(ROLES).map(role=>values?.[`${role}-face`]).filter(x=>x?.startsWith('file:')).map(x=>x.slice(5));

function setStyle(el, key, value) {
    const prop = '--ilg-type-' + key;
    if (el.style.getPropertyValue(prop) !== value) {
        if (value) el.style.setProperty(prop,value);
        else el.style.removeProperty(prop);
    }
}
function variables(el, values, fonts) {
    const effective = {};
    for (const [key,rule] of Object.entries(fields)) {
        const v = values?.[key];
        if (rule.type === 'mark') { if (v !== undefined) effective[key]=v; continue; }
        let css = '';
        if (v !== undefined) {
            if (rule.type === 'face') {
                if (v.startsWith('file:')) { if (fonts.loaded(v.slice(5))) css = `"${fonts.familyOf(v.slice(5))}"`; }
                else if (v.startsWith('system:')) css = `"${v.slice(7)}"`;
                else css = FAMILIES[v][1];
                if (css && (v.startsWith('file:') || v.startsWith('system:'))) {
                    const fallback = key === 'body-face' ? '' : 'var(--ilg-type-body-face, ';
                    css += `, ${fallback}var(--ilg-prose-font, var(--mainFontFamily, sans-serif))${fallback ? ')' : ''}`;
                }
            } else if (key.endsWith('-shadow')) css=shadowPaint(v,values[key.slice(0,-7)+'-shade']);
            else css = String(v) + (rule.unit ?? '');
        }
        setStyle(el,key,css);
        if (css) effective[key] = css;
    }
    setStyle(el,'align-last',values?.align === 'justify' ? 'start' : values?.align ? 'auto' : '');
    for (const role of Object.keys(MARKS)) {
        const mark = values?.[`${role}-mark`];
        const paint = markPaint(role,mark);
        for (const part of Object.keys(MARK_DEFAULTS)) setStyle(el,`${role}-mark-${part}`,paint[part] ?? '');
        if (role === 'body') el.toggleAttribute('data-ilg-type-body-mark',!!mark && mark!=='plain');
    }
    el.toggleAttribute('data-ilg-type-measure',values?.measure !== undefined);
    el.toggleAttribute('data-ilg-type-inset',values?.inset !== undefined);
    return values ? layoutKeys.map(k=>effective[k] ?? '').join('|') : '';
}
const options = entries => entries.map(([value,label])=>`<option value="${value}">${label}</option>`).join('');
function control(key, rule) {
    const hint = FIELD_HINTS[key];
    const attrs = `data-type-key="${key}" id="ilg-type-${key}"${hint ? ` aria-describedby="ilg-type-hint-${key}"` : ''}`;
    let input;
    if (rule.type === 'number') input = `<div class="ilg-type-input-pair"><input ${attrs} type="number" min="${rule.min}" max="${rule.max}" step="any" inputmode="decimal" placeholder="${key.endsWith('-outline')?'关闭':SPACING.includes(key)?'跟随风格':'继承'}"><span>${rule.unit || (key.endsWith('weight')?'':'倍')}</span></div>${Object.hasOwn(QUICK_RANGES,key) ? `<input type="range" data-type-range="${key}" aria-label="拖动调整${rule.label}"${hint ? ` aria-describedby="ilg-type-hint-${key}"` : ''} min="${rule.min}" max="${rule.max}" step="${rule.step}" value="${QUICK_RANGES[key]}">` : ''}`;
    if (rule.type === 'select') input = `<select ${attrs}><option value="">继承</option>${options(Object.entries(rule.options))}</select>`;
    if (rule.type === 'color') input = `<div class="ilg-type-color"><input type="color" value="#777777" data-type-swatch="${key}" aria-label="选择${rule.label}"><input ${attrs} type="text" maxlength="7" placeholder="自动" autocomplete="off" spellcheck="false"></div>`;
    if (rule.type === 'face') input = `<div><select ${attrs}><option value="">继承</option>${options(Object.entries(FAMILIES).map(([id,[label]])=>[id,label]))}<option value="system:">输入系统字体名…</option></select><input type="text" data-type-system="${key}" aria-label="${ROLES[key.split('-')[0]][0]}的系统字体名" maxlength="64" placeholder="如 PingFang SC" autocomplete="off" hidden></div>`;
    const [role,kind] = key.split('-');
    const quick = Object.hasOwn(MARKS,role) && QUICK_TYPE[kind];
    const shortcut = key==='indent' ? '<button type="button" data-type-action="indent" aria-pressed="false">空两字</button>' : quick ? `<button type="button" aria-pressed="false" data-type-quick="${kind}" data-type-quick-role="${role}" title="${quick.label}">${quick.label}</button>` : '';
    return `<div class="ilg-type-field"><div class="ilg-type-label"><label for="ilg-type-${key}">${rule.label}</label>${shortcut}</div>${input}${hint ? `<small class="ilg-type-field-hint" id="ilg-type-hint-${key}">${hint}</small>` : ''}</div>`;
}
const group = fields => Object.entries(fields).map(([key,rule])=>control(key,rule)).join('');
const quickKeys = ['size','leading','indent','inset'];
const panes = {style:'字体字效',layout:'段落排版',files:'字库方案'};
function presetCards() {
    return `<fieldset class="ilg-reading-choice" aria-describedby="ilg-type-preset-hint"><legend class="ilg-sr-only">预设搭配</legend>
        ${Object.entries(BASES).map(([value,[label,detail]])=>`<label data-reading-style="${value}"><input type="radio" name="ilg-reading-style" aria-label="${label}，仅换底稿并恢复默认行距和留白" value="${value}"><span><span class="ilg-style-name">${label}</span><span class="ilg-style-sample" aria-hidden="true"><span>微光落在纸上</span><q>故事慢慢说</q></span><span class="ilg-style-detail">${detail}</span></span></label>`).join('')}
        ${recipeButtons()}
    </fieldset>`;
}
const fieldGroup = keys => group(Object.fromEntries(keys.map(k=>[k,fields[k]])));
function markPicker(role) {
    const title=ROLES[role][0];
    const styles=[['',['跟随底稿',{}]],...Object.entries(MARKS[role])];
    return `<details class="ilg-type-mark-section"><summary>${title}装饰</summary>
        <fieldset class="ilg-type-marks" data-type-marks="${role}">
        <legend class="ilg-sr-only">${title}标记样式</legend>
        ${styles.map(([key,[label]])=>`<label class="ilg-type-mark-tile"><input type="radio" name="ilg-type-${role}-mark" data-type-mark="${role}" value="${key}"><span class="ilg-type-mark-label"><span class="ilg-type-mark-sample" aria-hidden="true" style="${Object.entries(markPaint(role,key)).map(([part,value])=>`--sample-${part}:${value}`).join(';')}">${role==='body'?'这一行':'“留下来”'}</span><span>${label}</span></span></label>`).join('')}
        </fieldset></details>`;
}
function rolePanel(role) {
    const grid = keys => `<div class="ilg-type-grid">${fieldGroup(keys.map(k=>k==='tracking' ? trackingKey(role) : role+'-'+k))}</div>`;
    return `<section data-type-role-panel="${role}" ${role==='body'?'':'hidden'}>
        ${grid(['weight','tracking'])}
        ${grid(['outline','edge','shadow','shade'])}
        <details><summary>字姿与日夜字色</summary>
            ${grid(Object.hasOwn(MARKS,role) ? ['style','scale','day','night'] : ['style','day','night'])}
        </details>
        ${Object.hasOwn(MARKS,role)?markPicker(role):''}
    </section>`;
}
function recipeButtons() {
    // Keep tab order and visual order aligned across the four columns.
    return RECIPES.warm.map((_,row)=>Object.keys(BASES).map(key=>{
        const [name,weight,tracking,width,edge,shadow,shade]=RECIPES[key][row];
        return `<button type="button" data-reading-style="${key}" data-type-recipe="${row}" aria-pressed="false"><span style="font-weight:${weight};letter-spacing:${tracking}em;-webkit-text-stroke:${width}px ${edge || 'currentColor'};text-shadow:${shadowPaint(shadow,shade)}">${name}</span></button>`;
    }).join('')).join('');
}
const SAMPLES = {
    chinese:['风把雨送到书店门口。她合上书，灯下的纸页跟着亮起来。','“把这一页留给明天，好不好？”','她没有说出归期。','夜航手记  ·  第三页'],
    lines:['【提示】雨停了。\n【发现】旧车票上写着明天的日期。\n【注意】末班车来了。','“我们赶得上。”','她握紧车票。','候车室 · 夜'],
    mixed:['夜里 23:47，Room 206 的灯还亮着。ABCDEFGHIJKLMNOPQRSTUVWXYZ / 0123456789','“Meet me at dawn，别忘带伞。”','注：Aa Bb Cc · 214.50 mm','Field notes  ·  第 03 页'],
};
// Legacy WebViews lack text-indent: each-line. Empty inline boxes add no copyable characters.
export const supportsEachLine = globalThis.CSS?.supports('text-indent', '2em each-line');
export function markHardBreaks(paragraph) {
    for (const br of paragraph.querySelectorAll('br')) {
        if (!br.nextSibling || br.nextSibling.nodeName==='BR' || br.nextSibling.hasAttribute?.('data-ilg-line-start')) continue;
        const spacer=document.createElement('span');
        spacer.setAttribute('data-ilg-line-start','');
        br.after(spacer);
    }
}
export function createTypographyStudio({root, chat, settings, save, setBase, paintRange=()=>{}}) {
    settings.typography = asActive(normalizeTypography(settings.typography) ?? {});
    settings.typeProfiles = normalizeProfiles(settings.typeProfiles);
    const ui = document.createElement('section');
    ui.className = 'ilg-type-studio';
    ui.setAttribute('aria-label','字体工坊');
    ui.innerHTML = `<header class="ilg-type-head"><h3>字体工坊</h3><span class="ilg-type-state" data-type-state></span></header>
    <section class="ilg-type-presets" aria-label="预设搭配">
        <div class="ilg-type-preset-tools">
            <label class="ilg-type-object"><span>对象</span><select id="ilg-type-role" aria-label="调整对象">${options(Object.entries(ROLES).map(([r,[label]])=>[r,label]))}</select></label>
            <div class="ilg-type-modes" role="group" aria-label="预设范围">
                <button type="button" data-type-mode="pair" aria-pressed="true">整套搭配</button>
                <button type="button" data-type-mode="effect" aria-pressed="false">只换字效</button>
            </div>
        </div>
        ${presetCards()}
        <div class="ilg-type-recipe-head"><span id="ilg-type-preset-hint" class="ilg-type-hint"></span><button type="button" data-type-action="reset-fx">重置字效</button></div>
    </section>
    <div class="ilg-type-desk"><div class="ilg-type-proof-side"><div class="ilg-type-proof"><div class="ilg-type-proof-bar"><strong>试排页</strong><div><select aria-label="预览用字" data-type-sample><option value="chinese">中文长段</option><option value="mixed">中英数字</option><option value="lines">连续提示</option></select><select aria-label="预览光线" data-type-tone><option value="auto">跟随日夜</option><option value="day">日间</option><option value="night">夜间</option></select></div></div>
    <article class="ilg-type-page" tabindex="0" data-ilg-typography aria-label="排版预览" lang="zh-CN"><p class="ilg-type-line"><span data-type-copy></span> <strong>故事还很长。</strong></p><p class="ilg-type-line"><q></q> <em></em></p><blockquote class="ilg-type-line"></blockquote><p class="ilg-type-line"><a href="#ilg-typography-proof" id="ilg-typography-proof">链接示例</a></p></article></div>
    <div class="ilg-type-actions"><button type="button" data-type-action="apply" class="ilg-type-primary">应用到聊天</button><button type="button" data-type-action="revert" hidden>撤回试排</button><button type="button" data-type-action="clear" hidden>停用自定义</button></div></div>
    <div class="ilg-type-controls">
    <div class="ilg-type-nav" role="group" aria-label="工坊工具">${Object.entries(panes).map(([key,title])=>`<button type="button" data-type-tab="${key}" aria-pressed="${key==='style'}">${title}</button>`).join('')}</div>
    <section data-type-pane="style">
        <div class="ilg-type-target">
            ${Object.keys(ROLES).map(r=>`<div data-type-face-panel="${r}" ${r==='body'?'':'hidden'}>${fieldGroup([r+'-face'])}</div>`).join('')}
        </div>
        <p class="ilg-type-hint" data-type-font-tip hidden>若与手机主题不同，可手动导入字体。</p>
        ${Object.keys(ROLES).map(rolePanel).join('')}
    </section>
    <section data-type-pane="layout" class="ilg-type-common" hidden>
        <div class="ilg-type-grid">${fieldGroup(quickKeys)}</div>
        <div class="ilg-type-grid">${fieldGroup(['align','gap','word','measure'])}</div>
        <p class="ilg-type-hint">清空数值跟随默认排版。手动换行也缩进，自动折行不缩进。</p>
        <div data-type-native></div>
    </section>
    <section data-type-pane="files" hidden>
    <details><summary><span>本机字库</span></summary><div class="ilg-type-shelf"><label for="ilg-type-upload">导入字体文件</label><input type="file" multiple id="ilg-type-upload" accept=".otf,.ttf,.woff,.woff2"><p class="ilg-type-hint">支持 WOFF2 / WOFF / TTF / OTF，单个 ≤16 MB，最多 ${FILE_LIMIT} 个。文件只存当前浏览器，不上传。</p><div data-type-files></div></div></details>
    <details><summary><span>我的排版</span></summary><div class="ilg-type-shelf"><label for="ilg-type-profile-name">方案名</label><div class="ilg-type-actions"><input id="ilg-type-profile-name" type="text" maxlength="36" placeholder="例如：深夜宋笺" autocomplete="off"><button type="button" data-type-action="save" disabled>另存方案</button></div><label for="ilg-type-profiles">已存方案</label><select id="ilg-type-profiles"></select><div class="ilg-type-actions"><button type="button" data-type-action="load">载入试排</button><button type="button" data-type-action="delete">删除方案</button><button type="button" data-type-action="export">导出 JSON</button><label class="ilg-type-file-button">导入 JSON<input type="file" data-type-import accept=".json,application/json"></label></div><p class="ilg-type-hint">方案保存底稿、参数和字体文件名，不包含字体文件。换浏览器时，重新导入同名原字体即可。</p></div></details>
    </section>
    <p class="ilg-type-missing" data-type-missing hidden></p><p class="ilg-type-feedback" role="status" aria-live="polite"></p><button type="button" class="ilg-type-back" data-type-action="proof">回到试排页</button></div></div>`;
    const find = selector=>ui.querySelector(selector);
    const page = find('.ilg-type-page'), notice = find('.ilg-type-feedback');
    const profileList = find('#ilg-type-profiles'), nameBox = find('#ilg-type-profile-name');
    const target = find('#ilg-type-role');
    function selectPane(key) {
        for (const pane of ui.querySelectorAll('[data-type-pane]')) pane.hidden=pane.dataset.typePane!==key;
        for (const tab of ui.querySelectorAll('[data-type-tab]')) tab.setAttribute('aria-pressed',String(tab.dataset.typeTab===key));
        if (key==='files') startFonts();
    }
    function selectRole(role) {
        target.value=role;
        for (const panel of ui.querySelectorAll('[data-type-role-panel],[data-type-face-panel]')) {
            panel.hidden=(panel.dataset.typeRolePanel || panel.dataset.typeFacePanel)!==role;
        }
        syncRecipes();
        focusSample(role);
    }
    function focusSample(role) {
        const sample=page.querySelector({body:'p',quote:'q',em:'em',strong:'strong',block:'blockquote',link:'a'}[role]);
        page.scrollTop=role==='body'?0:page.scrollTop+sample.getBoundingClientRect().top-page.getBoundingClientRect().top-page.clientHeight/3;
    }
    const tiles = [...ui.querySelectorAll('[data-type-recipe]')];
    const recipeOf = el => RECIPES[el.dataset.readingStyle][el.dataset.typeRecipe];
    let pairStyle = true;
    function syncRecipes() {
        const keys=recipeKeys(target.value);
        let effect = keys.some(k=>k in draft) ? '自定义' : '默认';
        for (const el of tiles) {
            const [name, ...recipe]=recipeOf(el);
            const match=keys.every((k,i)=>(draft[k] ?? null)===recipe[i]);
            if (match) effect=name;
            el.setAttribute('aria-pressed',String(match && (!pairStyle || el.dataset.readingStyle===base)));
        }
        find('#ilg-type-preset-hint').textContent=BASES[base][0]+' · '+ROLES[target.value][0]+' · '+effect;
        button('reset-fx').disabled=!keys.some(k=>k in draft);
        find('[data-type-font-tip]').hidden=!['device','browser'].includes(draft[target.value+'-face']);
    }
    function selectMode(mode) {
        pairStyle=mode==='pair';
        find('.ilg-type-presets').classList.toggle('ilg-type-effects-only',!pairStyle);
        for (const el of ui.querySelectorAll('[data-type-mode]')) el.setAttribute('aria-pressed',String(el.dataset.typeMode===mode));
        for (const el of tiles) {
            const prefix=pairStyle ? BASES[el.dataset.readingStyle][0]+' · ' : '';
            el.setAttribute('aria-label',prefix+recipeOf(el)[0]);
        }
        syncRecipes();
    }
    const controls = [...ui.querySelectorAll('[data-type-key]')];
    const quickToggles = [...ui.querySelectorAll('[data-type-quick]')];
    const presets = [...ui.querySelectorAll('[name="ilg-reading-style"]')];
    const button = key=>find(`[data-type-action="${key}"]`);
    let draft = {...settings.typography}, base = settings.readingStyle, opened = false, fontWork = Promise.resolve();
    const fonts = createTypographyFonts(render);
    const note = message=>{ notice.textContent = message; };
    function fileReferences() { return [...new Set([...filesOf(draft), ...filesOf(settings.typography)])]; }
    function applyRoot() {
        const active = settings.enabled ? settings.typography : null;
        fonts.use([...(settings.enabled ? filesOf(active) : []), ...(opened ? filesOf(draft) : [])]);
        const key = variables(chat,active,fonts);
        root.toggleAttribute('data-ilg-typography',!!active);
        if (active) { if (root.dataset.ilgTypeLayout !== key) root.dataset.ilgTypeLayout = key; }
        else root.removeAttribute('data-ilg-type-layout');
    }
    function render() {
        applyRoot();
        page.dataset.ilgReadingStyle = base;
        const tone = find('[data-type-tone]').value;
        page.classList.toggle('ilg-light',tone === 'day' || tone === 'auto' && root.classList.contains('ilg-light'));
        variables(page,draft,fonts);
        page.toggleAttribute('data-ilg-type-justify',!!settings.justifyText);
        page.toggleAttribute('data-ilg-type-indent',!!settings.firstLineIndent);
        setStyle(page,'size',draft.size ? draft.size+'px' : settings.chatFontSize ? settings.chatFontSize+'px' : '');
        for (const key of SPACING) {
            const slider = find(`[data-type-range="${key}"]`);
            if (draft[key] !== undefined) { slider.removeAttribute('aria-valuetext'); continue; }
            if (key==='leading' && page.isConnected) {
                const inherited = getComputedStyle(page.querySelector('p'));
                slider.value = parseFloat(inherited.lineHeight) / parseFloat(inherited.fontSize);
            }
            slider.setAttribute('aria-valuetext','跟随风格'); paintRange(slider);
        }
        const dirty = !equal(draft,settings.typography ?? {}) || base !== settings.readingStyle;
        find('[data-type-state]').textContent = settings.enabled === false ? '扩展已暂停' : dirty ? '试排未应用' : settings.typography ? '自定义已应用' : '继承原风格';
        button('indent').setAttribute('aria-pressed',String((draft.indent ?? (settings.firstLineIndent ? 2 : 0))===2));
        button('apply').disabled = !dirty;
        button('clear').hidden = !settings.typography;
        button('revert').hidden = !dirty;
        for (const toggle of quickToggles) {
            const {typeQuick:kind,typeQuickRole:role} = toggle.dataset;
            toggle.setAttribute('aria-pressed',String(QUICK_TYPE[kind].isOn(draft[`${role}-${kind}`])));
        }
        syncRecipes();
        const missing = fileReferences().filter(fonts.unavailable);
        find('[data-type-missing]').hidden = !missing.length;
        find('[data-type-missing]').textContent = missing.length ? '字库暂缺：'+missing.join('、')+'。目前使用继承字体，可重新导入同名文件。' : '';
    }
    function syncControls() {
        for (const radio of presets) radio.checked = radio.value === base;
        for (const radio of ui.querySelectorAll('[data-type-mark]')) radio.checked = radio.value === (draft[radio.dataset.typeMark+'-mark'] ?? '');
        controls.forEach(syncControl);
    }
    function syncControl(el) {
        const k = el.dataset.typeKey, v = draft[k] ?? '';
        const local = find(`[data-type-system="${k}"]`);
        if (local) {
            const existing = [...el.options].filter(option=>option.value.startsWith('file:')).map(option=>option.value.slice(5));
            const wanted = [...new Set([...fonts.names(), ...(v.startsWith('file:') ? [v.slice(5)] : [])])];
            if (!equal(wanted,existing)) {
                for (const option of [...el.options]) if (option.value.startsWith('file:')) option.remove();
                for (const file of wanted) el.add(new Option('文件 · '+file + (fonts.names().includes(file)?'':'（未导入）'),'file:'+file));
            }
            const isLocal = v.startsWith('system:');
            el.value = isLocal ? 'system:' : v;
            local.hidden = !isLocal; local.value = isLocal ? v.slice(7) : '';
        } else el.value = v;
        el.removeAttribute('aria-invalid');
        const color = find(`[data-type-swatch="${k}"]`);
        if (color) color.value = v || '#777777';
        const range = find(`[data-type-range="${k}"]`);
        if (range) { range.value = v === '' ? QUICK_RANGES[k] : v; paintRange(range); }
    }
    function syncProfiles(selected = profileList.value) {
        profileList.replaceChildren(new Option('选择已存方案',''),...settings.typeProfiles.map(({name},i)=>new Option(name,String(i))));
        profileList.value = [...profileList.options].some(o=>o.value===selected) ? selected : '';
        button('load').disabled = button('delete').disabled = profileList.value === '';
        button('save').disabled = !validName(clean(nameBox.value)) || settings.typeProfiles.length >= LIMIT || settings.typeProfiles.some(p=>p.name===clean(nameBox.value));
    }
    function syncFiles() {
        const list = find('[data-type-files]');
        list.replaceChildren();
        for (const file of fonts.names()) {
            const item = document.createElement('div'); item.className = 'ilg-type-file';
            const name = document.createElement('span'); name.textContent = file;
            const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '移除';
            remove.setAttribute('aria-label','移除字体 '+file);
            remove.addEventListener('click',()=>queueFont(async()=>{ await fonts.remove(file); note('已移除字体 '+file+'；使用它的方案会暂时回退。'); }));
            item.append(name,remove); list.append(item);
        }
        if (!list.children.length) list.textContent = '字库为空，可先用系统字体试排。';
        for (const el of controls) if (fields[el.dataset.typeKey].type==='face') syncControl(el);
        render();
    }
    function queueFont(action) {
        fontWork = fontWork.then(action).then(syncFiles).catch(error=>note(error instanceof Error ? error.message : '无法访问本机字库，请检查浏览器的存储权限。'));
    }
    function refreshSample() {
        const [body,quote,em,block] = SAMPLES[find('[data-type-sample]').value];
        const copy=page.querySelector('[data-type-copy]');
        copy.replaceChildren(...body.split('\n').flatMap((line,i)=>i?[document.createElement('br'),line]:[line]));
        if (!supportsEachLine) markHardBreaks(copy);
        page.scrollTop=0;
        page.querySelector('q').textContent = quote;
        page.querySelector('em').textContent = em; page.querySelector('blockquote').textContent = block;
    }
    function changeValue(key, value, control) {
        note('');
        const next = {...draft};
        if (value === '') delete next[key]; else next[key] = value;
        const valid = normalizeTypography(next);
        if (!valid) { control.setAttribute('aria-invalid','true'); return; }
        control.removeAttribute('aria-invalid');
        draft = valid; render();
    }
    ui.addEventListener('input',event=>{
        const el = event.target;
        if (el === nameBox) { syncProfiles(); return; }
        const {typeKey:key,typeSwatch:swatch,typeSystem:system,typeRange:range} = el.dataset;
        if (range) { const text=find(`#ilg-type-${range}`); text.value=el.value; changeValue(range,Number(el.value),text); }
        else if (swatch) { const text=find(`#ilg-type-${swatch}`); text.value=el.value; changeValue(swatch,el.value,text); }
        else if (system) {
            const value=clean(el.value);
            if (value) changeValue(system,'system:'+value,el); else changeValue(system,'',el);
        } else if (key) {
            const custom = find(`[data-type-system="${key}"]`);
            if (custom) {
                custom.hidden = el.value !== 'system:';
                if (!custom.hidden) { custom.focus(); changeValue(key,'',el); return; }
                custom.value = ''; custom.removeAttribute('aria-invalid');
            }
            const value = el.value;
            if (el.validity.badInput) { note(''); el.setAttribute('aria-invalid','true'); return; }
            changeValue(key,fields[key].type==='number' && value!=='' ? Number(value) : value,el);
            const color = find(`[data-type-swatch="${key}"]`);
            if (color && /^#[\da-f]{6}$/i.test(value)) color.value = value;
            const slider = find(`[data-type-range="${key}"]`);
            if (slider) { slider.value = value === '' ? QUICK_RANGES[key] : value; paintRange(slider); }
        }
    });
    ui.addEventListener('change',event=>{
        const el = event.target;
        if (el.matches('[data-type-mark]')) changeValue(el.dataset.typeMark+'-mark',el.value,el);
        if (el.matches('[data-type-tone]')) render();
        if (el.matches('[data-type-sample]')) refreshSample();
        if (el===target) selectRole(el.value);
        if (el===profileList) syncProfiles();
        if (el.matches('#ilg-type-upload') && el.files.length) {
            const files=[...el.files]; el.value='';
            queueFont(async()=>{
                const added=[],failed=[];
                for (const file of files) {
                    try { await fonts.add(file); added.push(file.name); }
                    catch (error) { failed.push(file.name+' · '+error.message); }
                }
                note([added.length ? '已导入 '+added.join('、')+'，可在「字体字效」中选择。' : '', ...failed].filter(Boolean).join(' '));
            });
        }
        if (el.matches('[data-type-import]') && el.files.length) {
            const [file]=el.files; el.value='';
            void (async()=>{
                try {
                    if (file.size>16384) throw new Error();
                    const entry=JSON.parse(await file.text());
                    const next=entry?.format===FORMAT && entry.version===1 && Object.hasOwn(BASES,entry.base) && normalizeTypography(entry.values);
                    if (!next) throw new Error();
                    if (validName(entry.name)) nameBox.value=entry.name;
                    base=entry.base; draft=next; syncControls(); syncProfiles(); render(); note('已导入试排，点「应用到聊天」后生效。');
                } catch { note('这不是有效的 NVWA 排版方案，当前试排未改动。'); }
            })();
        }
    });
    function commit(values, nextBase, message) {
        settings.typography=values; settings.readingStyle=nextBase;
        base=nextBase; draft={...values}; setBase(); syncControls(); render(); save(); note(message);
    }
    function usableDraft() {
        const invalid=find('[data-type-key][aria-invalid="true"],[data-type-system][aria-invalid="true"]');
        if (!invalid) return true;
        selectPane(invalid.closest('[data-type-pane]').dataset.typePane);
        const role=invalid.closest('[data-type-role-panel],[data-type-face-panel]');
        if (role) selectRole(role.dataset.typeRolePanel || role.dataset.typeFacePanel);
        const details=invalid.closest('details'); if (details) details.open=true;
        invalid.focus(); note('请修正标记的值，或清空该项以继承底稿。'); return false;
    }
    ui.addEventListener('click',event=>{
        if (presets.includes(event.target)) {
            base=event.target.value;
            for (const key of SPACING) {
                delete draft[key];
                syncControl(find(`#ilg-type-${key}`));
            }
            note(''); render();
            return;
        }
        const mode=event.target.closest('[data-type-mode]');
        if (mode) { selectMode(mode.dataset.typeMode); return; }
        const tab=event.target.closest('[data-type-tab]');
        if (tab) { selectPane(tab.dataset.typeTab); return; }
        const recipe=event.target.closest('[data-type-recipe]');
        if (recipe || event.target.closest('[data-type-action="reset-fx"]')) {
            const values=recipe ? recipeOf(recipe).slice(1) : [];
            const next={...draft}, keys=recipeKeys(target.value);
            keys.forEach((key,i)=>{
                if (values[i]==null) delete next[key]; else next[key]=values[i];
            });
            const valid=normalizeTypography(next);
            if (!valid) return;
            if (recipe && pairStyle) {
                base=recipe.dataset.readingStyle;
                for (const radio of presets) radio.checked=radio.value===base;
            }
            draft=valid;
            for (const key of keys) syncControl(find('#ilg-type-'+key));
            note(''); render(); focusSample(target.value); return;
        }
        const toggle=event.target.closest('[data-type-quick]');
        if (toggle) {
            const {typeQuick:kind,typeQuickRole:role}=toggle.dataset;
            const key=`${role}-${kind}`;
            const preset=QUICK_TYPE[kind];
            const value=preset.isOn(draft[key]) ? '' : preset.value;
            const input=find(`#ilg-type-${key}`);
            input.value=value;
            changeValue(key,value,input); syncControl(input);
            return;
        }
        const action=event.target.closest('[data-type-action]')?.dataset.typeAction;
        if (event.target.closest('#ilg-typography-proof')) event.preventDefault();
        if (!action) return;
        if (action==='indent') {
            const input=find('#ilg-type-indent');
            changeValue('indent',button('indent').getAttribute('aria-pressed')==='true'?0:2,input);
            syncControl(input);
            return;
        }
        const sel=profileList.value, saved=sel===''? null : settings.typeProfiles[Number(sel)];
        if (action==='apply' && usableDraft()) commit(asActive(draft),base,settings.enabled ? '已应用到普通聊天正文。' : '已保存，重新启用扩展后应用到聊天。');
        if (action==='clear') commit(null,settings.readingStyle,'已停用自定义，保留你储存的排版方案。');
        if (action==='proof') { find('[data-type-sample]').focus({preventScroll:true}); find('.ilg-type-proof').scrollIntoView({block:'start'}); }
        if (action==='revert') { draft={...settings.typography}; base=settings.readingStyle; syncControls(); render(); note('已撤回本次试排改动。'); }
        if (action==='save' && usableDraft()) { const name=clean(nameBox.value); settings.typeProfiles=[...settings.typeProfiles,{name,base,values:{...draft}}]; nameBox.value=''; syncProfiles(String(settings.typeProfiles.length-1)); save(); note('已储存方案「'+name+'」。'); }
        if (action==='load' && saved) { draft={...saved.values}; base=saved.base; syncControls(); render(); note('已载入试排「'+saved.name+'」，聊天尚未改动。'); }
        if (action==='delete' && saved) { settings.typeProfiles=settings.typeProfiles.filter((_,i)=>i!==Number(sel)); syncProfiles(''); save(); note('已删除存档「'+saved.name+'」，聊天与试排不变。'); }
        if (action==='export' && usableDraft()) {
            const payload={format:FORMAT,version:1,name:clean(nameBox.value)||(saved?.base===base && equal(saved.values,draft) ? saved.name : '我的排版'),base,values:draft};
            const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
            const link=document.createElement('a'); link.href=url; link.download='NVWA-排版方案.json'; link.click();
            setTimeout(()=>URL.revokeObjectURL(url),1000); note('已导出当前试排（不包含字体文件）。');
        }
    });
    // Load names on entry so the very first native font picker already includes saved files.
    ui.addEventListener('ilg-type-open',startFonts);
    function startFonts() { if (!opened) { opened=true; queueFont(()=>fonts.init()); } }
    function sync({reset=false}={}) {
        if (reset) { draft={...settings.typography}; base=settings.readingStyle; syncControls(); syncProfiles(); }
        if (fileReferences().length) startFonts();
        render();
    }
    refreshSample(); syncControls(); syncProfiles(); selectMode('pair');
    return {ui,sync,applyRoot};
}
