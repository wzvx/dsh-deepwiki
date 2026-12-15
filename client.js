// dsh-deepwiki 客户端面板（二期）。经 __ModuleLoader__ 注册；React 由宿主 require 提供。
// 约定：所有类名 dw- 前缀；颜色只用 --dsw-alias-* 主题变量；不 import 宿主 UI 包。

// ==== 装载外壳：宿主在浏览器里 eval 本文件并注入 require ==== 
;(function boot() {
  if (typeof window === 'undefined' || !window.__ModuleLoader__) return
  try {
    window.__ModuleLoader__.load({
      id: 'dsh-deepwiki',
      factory(require) {
        const React = require('react')
        const h = React.createElement
        const { useState, useEffect, useCallback } = React

        const NS = 'dsh-deepwiki'
        const API_BASE = '/deepwiki/api'
        const REPO_URL = 'https://github.com/wzvx/dsh-deepwiki'
        const ISSUES_URL = REPO_URL + '/issues'
        const AUTHOR_NAME = 'wzvx'

        const CSS = `
        .dw-panel { height:100%; overflow:auto; background:radial-gradient(42% 34% at 16% 6%,color-mix(in srgb,var(--dsw-alias-brand-primary,#315cfa) 9%,transparent),transparent 70%),radial-gradient(38% 30% at 88% 26%,color-mix(in srgb,#ff9a5c 7%,transparent),transparent 70%),radial-gradient(46% 38% at 60% 92%,color-mix(in srgb,var(--dsw-alias-brand-primary,#315cfa) 6%,transparent),transparent 72%),linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fafafc) 55%,transparent),color-mix(in srgb,var(--dsw-alias-bg-base,#ffffff) 72%,transparent)); backdrop-filter:blur(22px) saturate(150%); -webkit-backdrop-filter:blur(22px) saturate(150%); color:var(--dsw-alias-label-primary,#20202a); font:13px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,"PingFang SC","Microsoft YaHei",sans-serif; }
        .dw-shell { display:flex; flex-direction:column; min-height:100%; width:100%; box-sizing:border-box; padding:28px clamp(24px,5vw,88px) 20px; }
        .dw-top { display:flex; align-items:center; gap:9px; }
        .dw-mark { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; border-radius:8px; background:var(--dsw-alias-bg-layer-2,#f5f5f8); color:var(--dsw-alias-brand-primary,#315cfa); flex:none; }
        .dw-h1 { margin:0; font-size:15px; font-weight:650; letter-spacing:.1px; }
        .dw-top-act { margin-left:auto; display:flex; align-items:center; gap:4px; }
        .dw-sum { font-size:11.5px; color:var(--dsw-alias-label-caption,#8b8b97); margin-right:6px; white-space:nowrap; }
        .dw-sub { margin:3px 0 0 37px; font-size:11.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-ico { display:inline-flex; align-items:center; justify-content:center; width:28px; height:28px; border:0; border-radius:8px; background:transparent; color:var(--dsw-alias-label-secondary,#4a4a55); cursor:pointer; }
        .dw-ico:hover { background:var(--dsw-alias-bg-layer-2,#f5f5f8); color:var(--dsw-alias-label-primary,#20202a); }
        .dw-ico:focus-visible { outline:2px solid var(--dsw-alias-brand-primary,#315cfa); outline-offset:1px; }
        .dw-msg { margin:16px 0 0; padding:8px 12px; border-radius:8px; font-size:12.5px; background:var(--dsw-alias-bg-layer-2,#f5f5f8); }
        .dw-msg-info { color:var(--dsw-alias-label-secondary,#4a4a55); }
        .dw-msg-success { color:var(--dsw-alias-state-success-primary,#1a7f4b); background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#1a7f4b) 8%,transparent); }
        .dw-msg-error { color:var(--dsw-alias-state-error-primary,#c62f2f); background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#c62f2f) 7%,transparent); }
        .dw-fetch-wrap { align-self:center; margin:auto 0 0; width:100%; max-width:770px; box-sizing:border-box; filter:drop-shadow(0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 34%,transparent)); }
        .dw-fetch-wrap:focus-within { filter:drop-shadow(0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 55%,transparent)); }
        .dw-fetch { display:flex; align-items:center; gap:8px; width:100%; box-sizing:border-box; padding:6px 6px 6px 20px; border:0; border-radius:999px !important; background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.04)),color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fafafc) 72%,transparent); backdrop-filter:blur(18px) saturate(150%); -webkit-backdrop-filter:blur(18px) saturate(150%); box-shadow:inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(255,255,255,.05); transition:border-color .14s ease, box-shadow .14s ease, background .14s ease; }
        .dw-fetch:focus-within { background:linear-gradient(180deg,rgba(255,255,255,.12),rgba(255,255,255,.05)),color-mix(in srgb,var(--dsw-alias-bg-layer-1,#fafafc) 82%,transparent); box-shadow:inset 0 1px 0 rgba(255,255,255,.26), inset 0 0 0 1.5px color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 10%,transparent); }
#dsh-dw-fetch { border-radius:999px !important; }
        #dsh-dw-fetch-btn { border-radius:50% !important; }
        .dw-shell .dw-fetch { border-radius:999px !important; clip-path:inset(0 round 999px) !important; }
        .dw-shell .dw-fetch .dw-fetch-btn { border-radius:50% !important; clip-path:circle(50% at 50% 50%) !important; }
        .dw-input { flex:1; min-width:0; height:38px; border:0; background:transparent; color:inherit; font:14px/1 ui-monospace,SFMono-Regular,Consolas,monospace; padding:0; }
        .dw-input:focus { outline:none; }
        .dw-input::placeholder { color:var(--dsw-alias-label-tertiary,#9a9aa6); }
        .dw-primary { height:36px; padding:0 18px; border:0; border-radius:10px; background:var(--dsw-alias-brand-primary,#315cfa); color:#ffffff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex:none; transition:background .14s ease, transform .1s ease; }
        .dw-fetch-btn { flex:none; width:40px; height:40px; padding:0; border:0; border-radius:50% !important; background:var(--dsw-alias-brand-primary,#315cfa); color:#ffffff; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; user-select:none; -webkit-user-select:none; outline:none; box-shadow:inset 0 1px 0 rgba(255,255,255,.30); }
        .dw-fetch-btn:focus-visible { box-shadow:inset 0 1px 0 rgba(255,255,255,.30), inset 0 0 0 2px rgba(255,255,255,.55); }
        .dw-primary:hover:not(:disabled) { background:var(--dsw-alias-button-primary-hover,#2a4fd8); }
        .dw-fetch-btn:hover:not([aria-disabled="true"]) { background:var(--dsw-alias-button-primary-hover,#2a4fd8); }
        .dw-primary:active:not(:disabled), .dw-fetch-btn:active:not([aria-disabled="true"]) { transform:scale(.94); }
        .dw-primary:disabled, .dw-fetch-btn[aria-disabled="true"] { opacity:.5; cursor:default; }
        .dw-list { margin-top:10px; margin-bottom:auto; }
        .dw-sec-label { display:flex; align-items:baseline; justify-content:space-between; margin:16px 0 0; padding:0 2px; font-size:11.5px; font-weight:600; letter-spacing:.3px; color:var(--dsw-alias-label-secondary,#71717c); }
        .dw-link { background:none; border:0; padding:0; margin:0; font:inherit; font-weight:400; color:var(--dsw-alias-link,#315cfa); cursor:pointer; }
        .dw-link:hover { text-decoration:underline; }
        .dw-row { display:flex; align-items:center; gap:10px; padding:11px 8px; border-radius:8px; }
        .dw-row + .dw-row { border-top:1px solid var(--dsw-alias-border-l2,#ececf2); }
        .dw-row:hover { background:var(--dsw-alias-bg-layer-1,#fafafc); }
        .dw-dot { width:7px; height:7px; border-radius:50%; background:var(--dsw-alias-label-dimmed,#b0b0ba); flex:none; }
        .dw-dot-fresh { background:var(--dsw-alias-state-success-primary,#1a7f4b); }
        .dw-dot-expiring { background:var(--dsw-alias-state-warn-primary,#a06a00); }
        .dw-dot-expired { background:transparent; border:1.5px solid var(--dsw-alias-label-dimmed,#b8b8c2); box-sizing:border-box; }
        .dw-dot-corrupt { background:var(--dsw-alias-state-error-primary,#c62f2f); }
        .dw-row-name { font:600 12.5px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-label-primary,#20202a); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .dw-row-state { flex:none; width:62px; font-size:11.5px; color:var(--dsw-alias-label-tertiary,#6b6b76); }
        .dw-row-meta { flex:none; font-size:11.5px; color:var(--dsw-alias-label-caption,#8b8b97); font-variant-numeric:tabular-nums; white-space:nowrap; margin-left:auto; }
        .dw-row-act { flex:none; display:inline-flex; gap:2px; opacity:0; transition:opacity .12s ease; }
        .dw-row:hover .dw-row-act, .dw-row:focus-within .dw-row-act { opacity:1; }
        .dw-act-btn { display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border:0; border-radius:6px; background:transparent; color:var(--dsw-alias-label-secondary,#4a4a55); cursor:pointer; }
        .dw-act-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2,#f5f5f8); color:var(--dsw-alias-brand-primary,#315cfa); }
        .dw-act-del:hover:not(:disabled) { color:var(--dsw-alias-state-error-primary,#c62f2f); }
        .dw-act-btn:disabled { opacity:.4; cursor:default; }
        .dw-skel { display:block; height:12px; border-radius:4px; background:var(--dsw-alias-bg-skeleton,#eeeef3); animation:dw-shimmer 1.4s ease-in-out infinite; }
        .dw-skel-a { width:44%; } .dw-skel-b { width:58%; } .dw-skel-c { width:36%; }
        .dw-empty { margin:40px 0; text-align:center; color:var(--dsw-alias-label-caption,#8b8b97); font-size:12.5px;  margin-bottom:auto; }
        .dw-empty svg { opacity:.45; margin-bottom:8px; }
        .dw-modal-mask { position:fixed; inset:0; z-index:50; display:flex; align-items:center; justify-content:center; background:var(--dsw-alias-bg-overlay,rgba(20,20,30,.4)); backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px); animation:dw-fade .14s ease-out; }
        .dw-modal { width:420px; max-width:calc(100vw - 40px); max-height:calc(100vh - 60px); overflow:auto; background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03)),color-mix(in srgb,var(--dsw-alias-bg-layer-1,#ffffff) 55%,transparent); backdrop-filter:blur(30px) saturate(180%); -webkit-backdrop-filter:blur(30px) saturate(180%); border:1px solid color-mix(in srgb,#ffffff 20%,var(--dsw-alias-border-l2,#e3e3ea)); border-radius:16px; box-shadow:inset 0 1px 0 rgba(255,255,255,.20), 0 18px 48px var(--dsw-alias-bg-overlay,rgba(15,15,25,.35)); animation:dw-rise .16s cubic-bezier(.2,.8,.2,1); }
        .dw-modal-wide { width:460px; }
        .dw-dhead { display:flex; align-items:center; padding:16px 20px 0; }
        .dw-dhead h2 { margin:0; font-size:14px; font-weight:650; }
        .dw-dhead .dw-ico { margin-left:auto; }
        .dw-dbody { padding:6px 20px 4px; }
        .dw-sfield { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:8px 0; }
        .dw-slabel { font-size:12.5px; color:var(--dsw-alias-label-secondary,#4a4a55); }
        .dw-snote { display:block; font-size:11px; color:var(--dsw-alias-label-dimmed,#b0b0ba); margin-top:2px; }
        .dw-sinput { width:120px; height:30px; border:1px solid var(--dsw-alias-border-l2,#dcdce4); border-radius:8px; background:var(--dsw-alias-bg-base,#ffffff); color:inherit; font:12.5px/1 ui-monospace,SFMono-Regular,Consolas,monospace; padding:0 10px; text-align:right; flex:none; }
        .dw-sinput:focus { outline:none; border-color:var(--dsw-alias-brand-primary,#315cfa); }
        .dw-ssel { width:min(230px,46%); text-align:left; padding-right:6px; }
        .dw-dfoot { padding:10px 0 4px; }
        .dw-hint { font-size:11px; line-height:1.6; color:var(--dsw-alias-label-dimmed,#b0b0ba); }
        .dw-sep { height:1px; background:var(--dsw-alias-border-l2,#ececf2); margin:14px 0; }
        .dw-meta-row { display:flex; justify-content:space-between; gap:14px; padding:5px 0; font-size:12px; }
        .dw-meta-k { color:var(--dsw-alias-label-tertiary,#6b6b76); flex:none; }
        .dw-meta-v { color:var(--dsw-alias-label-secondary,#4a4a55); font:11.5px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace; text-align:right; overflow-wrap:anywhere; }
        .dw-sec-title { font-size:11px; font-weight:600; letter-spacing:.3px; color:var(--dsw-alias-label-caption,#8b8b97); margin:2px 0 8px; }
        .dw-maint { display:flex; gap:10px; }
        .dw-text { border:0; background:transparent; padding:4px 2px; font-size:12.5px; color:var(--dsw-alias-label-secondary,#4a4a55); cursor:pointer; border-radius:6px; }
        .dw-text:hover:not(:disabled) { color:var(--dsw-alias-brand-primary,#315cfa); }
        .dw-text-del:hover:not(:disabled) { color:var(--dsw-alias-state-error-primary,#c62f2f); }
        .dw-text:disabled { opacity:.4; cursor:default; }
        .dw-modal h3 { margin:16px 20px 0; display:flex; align-items:center; gap:8px; font-size:13.5px; font-weight:650; }
        .dw-modal p { margin:8px 20px 0; font-size:12.5px; line-height:1.7; color:var(--dsw-alias-label-secondary,#4a4a55); }
        .dw-modal-row { display:flex; justify-content:flex-end; gap:8px; padding:14px 20px 16px; }
        .dw-btn { height:30px; padding:0 14px; border:1px solid var(--dsw-alias-border-l2,#dcdce4); border-radius:8px; background:var(--dsw-alias-bg-layer-2,#f5f5f8); color:var(--dsw-alias-label-primary,#20202a); font-size:12.5px; cursor:pointer; }
        .dw-btn:hover:not(:disabled) { border-color:var(--dsw-alias-brand-primary,#315cfa); color:var(--dsw-alias-brand-primary,#315cfa); }
        .dw-btn-danger-solid { background:var(--dsw-alias-state-error-primary,#c62f2f); border-color:transparent; color:#ffffff; }
        .dw-btn-danger-solid:hover:not(:disabled) { color:#ffffff; border-color:transparent; opacity:.9; }
        .dw-btn:disabled { opacity:.5; cursor:default; }
        .dw-spin { display:inline-block; width:13px; height:13px; box-sizing:border-box; border:2px solid color-mix(in srgb,currentColor 30%,transparent); border-top-color:currentColor; border-radius:50%; animation:dw-kfx .8s linear infinite; vertical-align:-2px; }
        .dw-spin-inv { border-color:rgba(255,255,255,.35); border-top-color:#ffffff; }
        @keyframes dw-kfx { to { transform:rotate(360deg); } }
        @keyframes dw-shimmer { 0%,100% { opacity:.55; } 50% { opacity:1; } }
        @keyframes dw-fade { from { opacity:0; } }
        @keyframes dw-rise { from { opacity:0; transform:translateY(8px) scale(.985); } }
        .dw-foot { margin-top:26px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l2,#ececf2); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; font-size:11.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-foot a { color:inherit; text-decoration:none; display:inline-flex; align-items:center; gap:5px; }
        .dw-foot a:hover { color:var(--dsw-alias-brand-primary,#315cfa); }
        .dw-foot-credit { display:inline-flex; align-items:center; gap:6px; }
        .dw-foot-avatar { width:16px; height:16px; border-radius:50%; vertical-align:middle; }
        .dw-italic { font-style:italic; }
        .dw-home-col { align-self:center; width:100%; max-width:770px; box-sizing:border-box; display:flex; flex-direction:column; flex:1 1 auto; min-height:0; }
        .dw-home-col > .dw-fetch-wrap { align-self:stretch; max-width:none; margin:auto 0 0; }
        .dw-row-focus { background:color-mix(in srgb,var(--dsw-alias-brand-primary,#315cfa) 6%,transparent); }
        .dw-brief { margin-top:4px; }
        .dw-brief-head { display:flex; align-items:center; gap:8px; font-size:11.5px; font-weight:600; letter-spacing:.3px; color:var(--dsw-alias-label-secondary,#71717c); }
        .dw-brief-repo { font:600 12px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-label-primary,#20202a); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .dw-brief-exit { flex:none; margin-left:auto; }
        .dw-brief-concl { margin:10px 0 2px; font-size:13px; line-height:1.65; font-weight:550; color:var(--dsw-alias-label-primary,#20202a); }
        .dw-brief-sec { border-top:1px solid var(--dsw-alias-border-l2,#ececf2); margin-top:8px; padding-top:2px; }
        .dw-brief-sum { display:flex; align-items:baseline; gap:7px; font-size:12px; font-weight:600; color:var(--dsw-alias-label-secondary,#4a4a55); padding:5px 0; }
        .dw-brief-num { flex:none; font-size:10.5px; color:var(--dsw-alias-label-dimmed,#b0b0ba); font-variant-numeric:tabular-nums; }
        .dw-brief-pages { margin-left:auto; flex:none; font-size:10.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-brief-body { overflow-wrap:anywhere; font-size:12px; line-height:1.7; color:var(--dsw-alias-label-secondary,#4a4a55); margin:2px 0 8px; }
        .dw-brief-src { margin:0 0 4px; font-size:10.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-brief-pages { margin:-2px 0 8px; opacity:.8; }
        .dw-brief-loading { display:flex; align-items:center; gap:8px; margin-top:16px; font-size:12px; color:var(--dsw-alias-label-tertiary,#9a9aa6); }
        .dw-brief-page { width:100%; box-sizing:border-box; }
        .dw-seg { flex:none; display:inline-flex; align-items:center; gap:2px; padding:2px; border-radius:999px; background:var(--dsw-alias-bg-layer-2,#f2f2f6); }
        .dw-seg-btn { border:0; background:transparent; cursor:pointer; padding:3px 9px; border-radius:999px; font:550 11px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-label-secondary,#71717c); }
        .dw-seg-btn:hover { color:var(--dsw-alias-label-primary,#20202a); }
        .dw-seg-btn[aria-pressed="true"] { background:var(--dsw-alias-bg-base,#fff); color:var(--dsw-alias-brand-primary,#315cfa); font-weight:650; box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 12%,transparent); }
        .dw-md { line-height:1.7; overflow-wrap:anywhere; }
        .dw-md-p { margin:4px 0; }
        .dw-md-h { margin:8px 0 3px; font-size:12.5px; font-weight:650; color:var(--dsw-alias-label-primary,#20202a); }
        .dw-md-ul, .dw-md-ol { margin:4px 0 4px 18px; padding:0; }
        .dw-md-li { margin:2px 0; }
        .dw-md-code { font:11px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace; background:color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 7%,transparent); border-radius:4px; padding:1px 4px; }
        .dw-md-pre { margin:6px 0; padding:8px 10px; border-radius:8px; overflow:auto; max-height:220px; background:color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 6%,transparent); }
        .dw-md-pre code { font:11px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace; white-space:pre; }
        .dw-md-bq { margin:4px 0; padding:0 0 0 8px; border-left:2px solid var(--dsw-alias-border-l2,#ececf2); color:var(--dsw-alias-label-tertiary,#6b6b76); }
        .dw-md-hr { border-top:1px solid var(--dsw-alias-border-l2,#ececf2); margin:8px 0; }
        .dw-md a { color:var(--dsw-alias-link,#315cfa); text-decoration:none; }
        .dw-qa { margin-top:14px; display:flex; flex-direction:column; gap:10px; }
        .dw-qa-clear { align-self:flex-end; }
        .dw-brief-stack { display:flex; flex-direction:column; gap:14px; width:100%; box-sizing:border-box; padding-bottom:6px; }
        /* 历史问答：正常文档流，贴在速览正文下方，跟着页面一起上下滚动 */
        .dw-ask-hist { display:flex; flex-direction:column; gap:10px; width:100%; box-sizing:border-box; padding-top:14px; border-top:1px solid var(--dsw-alias-border-l2,#ececf2); }
        .dw-ask-hist .dw-qa { margin-top:0; }
        .dw-ask-hist .dw-qa-a { max-height:none; }
        .dw-ask-head { display:flex; align-items:center; gap:8px; }
        .dw-ask-title { font-size:10.5px; font-weight:600; letter-spacing:.06em; text-transform:uppercase; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-ask-count { font-size:10.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-ask-hist .dw-qa-clear { align-self:auto; margin-left:auto; }
        /* 提问框：复用主界面那条胶囊搜索栏（.dw-fetch + .dw-input + .dw-fetch-btn），只把外框 sticky 住 */
        .dw-ask { position:sticky; bottom:12px; z-index:6; align-self:center; width:100%; max-width:770px; margin-top:2px; box-sizing:border-box; }
        .dw-ask .dw-fetch { box-shadow:inset 0 1px 0 rgba(255,255,255,.22), 0 12px 28px -14px color-mix(in srgb,var(--dsw-alias-label-primary,#20202a) 42%,transparent); }
        .dw-ask .dw-input { font-family:inherit; font-size:13px; }
        .dw-qa-item { border:1px solid var(--dsw-alias-border-l2,#ececf2); border-radius:12px; padding:10px 12px 12px; background:color-mix(in srgb,var(--dsw-alias-bg-base,#ffffff) 55%,transparent); }
        .dw-qa-q { font-size:12.5px; font-weight:600; color:var(--dsw-alias-label-primary,#20202a); }
        .dw-qa-src { margin-top:6px; font-size:10.5px; color:var(--dsw-alias-label-caption,#8b8b97); }
        .dw-qa-a { margin-top:6px; overflow-wrap:anywhere; font-size:12px; line-height:1.7; color:var(--dsw-alias-label-secondary,#4a4a55); max-height:320px; overflow:auto; }
        .dw-qa-ev { margin-top:8px; }
        .dw-qa-ev-t { font-size:10.5px; font-weight:600; letter-spacing:.3px; color:var(--dsw-alias-label-tertiary,#6b6b76); }
        .dw-qa-ev-item { margin-top:4px; font-size:11.5px; line-height:1.6; white-space:pre-wrap; overflow-wrap:anywhere; color:var(--dsw-alias-label-tertiary,#6b6b76); }
        .dw-qa-ev-n { font:600 11px/1 ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--dsw-alias-link,#315cfa); }
        .dw-qa-note { margin-top:6px; font-size:11px; line-height:1.6; color:var(--dsw-alias-state-warn-primary,#a06a00); }
        @media (max-width:640px) { .dw-shell { padding:18px 14px; } .dw-row-state { display:none; } }
        @media (prefers-reduced-motion:reduce) { *, *::before, *::after { animation-duration:.01ms !important; animation-iteration-count:1 !important; transition-duration:.01ms !important; } }
        `

        // ==== i18n：扁平字典，zh/en 键集一致（smoke 测试校验）====
        const ZH = {
          'settings': '设置',
          'settings.close': '关闭',
          'settings.dataDir': '缓存目录',
          'settings.version': '版本',
          'settings.maintenance': '维护',
          history: '历史缓存仓库',
          'history.more': '全部 {n} 个仓库 →',
          recent: '最近使用',
          back: '返回',
          'row.pages': '{n} 页',
          nav: 'DeepWiki',
          title: 'DeepWiki',
          subtitle: '管理已缓存的 GitHub 仓库 wiki，供 agent 离线速读',
          'status.version': '版本',
          'status.dataDir': '缓存目录',
          'status.repos': '仓库',
          'status.bytes': '占用',
          'fetch.title': '抓取仓库',
          'fetch.placeholder': 'owner/repo',
          'fetch.btn': '抓取',
          'fetch.busy': '抓取中，通常需要 5–30 秒…',
          'fetch.invalid': '格式应为 owner/repo（只允许字母、数字、点、下划线、连字符）',
          'fetch.ok': '{repo} 已就绪（{pages} 页）',
          'table.count': '{n} 个仓库',
          'table.title': '已缓存仓库',
          'table.empty': '还没有缓存。输入 owner/repo 抓取第一个仓库。',
          'table.reload': '刷新列表',
          'col.repo': '仓库',
          'col.pages': '页数',
          'col.bytes': '大小',
          'col.fetched': '抓取时间',
          'col.age': '距今',
          'col.status': '状态',
          'col.actions': '操作',
          'badge.fresh': '新鲜',
          'badge.expiring': '将过期',
          'badge.expired': '已过期',
          'badge.corrupt': '索引损坏',
          'age.days': '{d} 天',
          'act.brief': '速览',
          'act.refresh': '重新抓取',
          'act.delete': '删除',
          'act.cancel': '取消',
          'act.confirm': '确认',
          'modal.delete.title': '删除缓存',
          'modal.delete.text': '确定删除 {repo} 的全部缓存页面？agent 将无法再离线读取它。',
          'modal.cleanupExpired.title': '清理过期缓存',
          'modal.cleanupExpired.text': '删除所有超过 TTL 的缓存仓库？新鲜缓存会保留。',
          'modal.cleanupAll.title': '清空全部缓存',
          'modal.cleanupAll.text': '删除全部已缓存仓库（包括新鲜的）。此操作不可撤销。',
          'cleanup.expired': '清理过期',
          'cleanup.all': '清空全部',
          'cleanup.result': '已删除 {removed} 个，保留 {kept} 个',
          'config.title': '插件配置',
          'config.ttl': '缓存有效期（天）',
          'config.pageMax': '单页最大字符',
          'config.ask': '官方问答超时（毫秒）',
          'config.tr': '本地摘录加工',
          'config.trHow': '处理方式',
          'config.tr.ai': '宿主模型提炼（推荐）',
          'config.tr.deepl': '只翻译（DeepL 免费接口）',
          'config.tr.off': '不加工（原文摘录）',
          'config.trModel': '提炼模型',
          'config.trModel.auto': '自动（优先小模型）',
          'config.trModel.tip': '下拉里是宿主已配置的模型；配置文件也能写 provider/model',
          'config.trTimeout': '提炼超时（毫秒，单次模型调用）',
          'config.tr.none': '没检测到宿主模型：先在 DSH 里配好模型，或改用其它处理方式',
          'config.tr.ok': '已检测到 {n} 个可用模型',
          'config.tr.deeplOn': '已读到 DEEPL_API_KEY',
          'config.tr.deeplOff': '未读到 DEEPL_API_KEY：在 DSH_HOME/.env 里加一行 DEEPL_API_KEY=xxx',
          'config.tr.cache': '提炼结果会缓存；重新抓取该仓库后自动失效',
          'config.tr.enNote': '「只翻译」只在中文界面有意义——英文界面下正文本来就是英文',
          'config.tr.offNote': '只用已缓存页面摘录拼装，一次模型都不调',
          'config.save': '保存配置',
          'config.savedBanner': '已写入配置，插件即将重启生效',
          'config.hint': '取值范围：{r}；越界或非整数会被拒绝。dataDir 只读展示——挪动目录会让现有缓存失联。',
          'config.unavailable': '当前 profile 不支持从面板写配置，请手动编辑配置文件中的 deepwiki 段。',
          'err.NETWORK': '网络错误：面板请求没有到达插件',
          'err.BAD_REPO': '仓库名不合法',
          'err.IN_FLIGHT': '该仓库正在抓取中，请稍候',
          'err.NOT_INDEXED': 'DeepWiki 尚未收录该仓库，可稍后再试或换仓库',
          'err.NO_CACHE': '该仓库没有缓存',
          'err.TOO_LARGE': '该仓库文档过大，已拒绝缓存',
          'err.BAD_MODE': '内部错误：清理模式不合法',
          'err.UPSTREAM': 'DeepWiki 上游暂时不可用，稍后再试',
          'err.BAD_CONFIG': '配置项不合法：数字要在范围内，模型写 provider/model',
          'err.NO_FIELDS': '没有需要保存的改动',
          'err.bad-response': '插件返回了无法解析的响应',
          'err.internal': '插件内部错误：{msg}',
          'err.BAD_QUESTION': '问题太短，再多写几个字',
          'brief.title': '速览',
          'brief.loading': '正在生成速览，首次约需 20–30 秒…',
          'brief.exit': '换仓库',
          'brief.empty': '缓存里没有可摘录的内容',
          'brief.src.cache': '来源：中文速览缓存',
          'brief.src.upstream': '来源：DeepWiki 上游生成',
          'brief.src.local': '来源：本地缓存摘录',
          'brief.mode.title': '速览来源',
          'brief.mode.official': '官方问答',
          'brief.mode.local': '本地摘录',
          'brief.mode.tip.official': '由 DeepWiki 上游问答生成中文速览，首次约需 20–30 秒，之后读缓存',
          'brief.mode.tip.local': '读已缓存页面 → 宿主模型提炼成七段速览（约需 20–60 秒），处理方式可在设置里改',
          'brief.loading.local': '正在从本地缓存摘录速览…',
          'brief.loading.localTr': '正在摘录并翻译成中文（约需十几秒）…',
          'brief.loading.localAi': '正在摘录并提炼速览（看目录 → 检索 → 成文，约需 20–60 秒）…',
          'brief.src.local-zh': '来源：本地摘录（已译中）',
          'brief.src.local-cache': '来源：本地摘录（中文译文缓存）',
          'brief.src.local-ai': '来源：本地摘录（AI 提炼）',
          'brief.src.local-ai-cache': '来源：本地摘录（AI 提炼缓存）',
          'brief.sources': '依据：{pages}',
          'ask.btn': '提问',
          'qa.placeholder': '向 {repo} 提问…（输入 owner/repo 可换仓库）',
          'qa.noRepo': '先抓取一个仓库（或点击下方列表中的仓库），再用这个框提问',
          'qa.asking': '正在回答…',
          'qa.source.upstream': 'DeepWiki 官方回答',
          'qa.source.local': '本地缓存回答（官方问答暂不可用）',
          'qa.evidence': '本地证据',
          'qa.clear': '清空问答',
          'qa.followTitle': '继续追问',
          'qa.count': '共 {n} 条',
          'qa.followPlaceholder': '接着问这个仓库（Enter 发送）',
          'qa.send': '发送',
          feedback: '反馈问题',
          developedBy: 'Developed by',
        }
        const EN = {
          'settings': 'Settings',
          'settings.close': 'Close',
          'settings.dataDir': 'Cache directory',
          'settings.version': 'Version',
          'settings.maintenance': 'Maintenance',
          history: 'Cached repos',
          'history.more': 'All {n} repos →',
          recent: 'Recent',
          back: 'Back',
          'row.pages': '{n} pages',
          nav: 'DeepWiki',
          title: 'DeepWiki',
          subtitle: 'Manage cached GitHub repo wikis for offline agent reading',
          'status.version': 'Version',
          'status.dataDir': 'Cache dir',
          'status.repos': 'Repos',
          'status.bytes': 'Size',
          'fetch.title': 'Fetch a repo',
          'fetch.placeholder': 'owner/repo',
          'fetch.btn': 'Fetch',
          'fetch.busy': 'Fetching, usually 5-30s...',
          'fetch.invalid': 'Expected owner/repo (letters, digits, dot, underscore, hyphen)',
          'fetch.ok': '{repo} ready ({pages} pages)',
          'table.count': '{n} repos',
          'table.title': 'Cached repos',
          'table.empty': 'Nothing cached yet. Type owner/repo above to fetch the first one.',
          'table.reload': 'Reload list',
          'col.repo': 'Repo',
          'col.pages': 'Pages',
          'col.bytes': 'Size',
          'col.fetched': 'Fetched at',
          'col.age': 'Age',
          'col.status': 'Status',
          'col.actions': 'Actions',
          'badge.fresh': 'Fresh',
          'badge.expiring': 'Expiring',
          'badge.expired': 'Expired',
          'badge.corrupt': 'Corrupt index',
          'age.days': '{d}d',
          'act.brief': 'Brief',
          'act.refresh': 'Re-fetch',
          'act.delete': 'Delete',
          'act.cancel': 'Cancel',
          'act.confirm': 'Confirm',
          'modal.delete.title': 'Delete cache',
          'modal.delete.text': 'Delete the whole cache for {repo}? Agents will lose offline access.',
          'modal.cleanupExpired.title': 'Clean expired cache',
          'modal.cleanupExpired.text': 'Delete every cached repo older than its TTL? Fresh entries stay.',
          'modal.cleanupAll.title': 'Clear all cache',
          'modal.cleanupAll.text': 'Delete ALL cached repos, including fresh ones. Not undoable.',
          'cleanup.expired': 'Clean expired',
          'cleanup.all': 'Clear all',
          'cleanup.result': 'Removed {removed}, kept {kept}',
          'config.title': 'Plugin settings',
          'config.ttl': 'Cache TTL (days)',
          'config.pageMax': 'Max chars per page',
          'config.ask': 'Official ask timeout (ms)',
          'config.tr': 'Local excerpt processing',
          'config.trHow': 'Process with',
          'config.tr.ai': 'Host model synthesis (recommended)',
          'config.tr.deepl': 'Translate only (DeepL free API)',
          'config.tr.off': 'No processing (raw excerpt)',
          'config.trModel': 'Synthesis model',
          'config.trModel.auto': 'Auto (prefer a small model)',
          'config.trModel.tip': 'Lists the models configured in DSH; provider/model also works in the config file',
          'config.trTimeout': 'Synthesis timeout (ms, per model call)',
          'config.tr.none': 'No host model detected - configure one in DSH, or pick another mode',
          'config.tr.ok': '{n} host models available',
          'config.tr.deeplOn': 'DEEPL_API_KEY found',
          'config.tr.deeplOff': 'No DEEPL_API_KEY - add DEEPL_API_KEY=xxx to DSH_HOME/.env',
          'config.tr.cache': 'Synthesis results are cached and expire once the wiki is refetched',
          'config.tr.enNote': 'Translate-only matters for the Chinese UI - the English UI is already English',
          'config.tr.offNote': 'Assembles the excerpt from cached pages only, no model calls',
          'config.save': 'Save settings',
          'config.savedBanner': 'Saved. The plugin will restart to apply it.',
          'config.hint': 'Ranges: {r}; non-integers or out-of-range values are rejected. dataDir is read-only - moving it orphans the cache.',
          'config.unavailable': 'This profile cannot save settings from the panel; edit the deepwiki config section by hand.',
          'err.NETWORK': 'Network error: the panel request never reached the plugin',
          'err.BAD_REPO': 'Invalid repo name',
          'err.IN_FLIGHT': 'This repo is already being fetched',
          'err.NOT_INDEXED': 'DeepWiki has not indexed this repo yet; try later or another repo',
          'err.NO_CACHE': 'No cache for this repo',
          'err.TOO_LARGE': 'Repo docs too large to cache',
          'err.BAD_MODE': 'Internal error: bad cleanup mode',
          'err.UPSTREAM': 'DeepWiki upstream unavailable, retry later',
          'err.BAD_CONFIG': 'Invalid settings: numbers must be within range, models must be provider/model',
          'err.NO_FIELDS': 'Nothing changed to save',
          'err.bad-response': 'Plugin returned an unparsable response',
          'err.internal': 'Plugin internal error: {msg}',
          'err.BAD_QUESTION': 'Question too short - add a few more words',
          'brief.title': 'Brief',
          'brief.loading': 'Generating the brief, about 20-30 seconds on the first run...',
          'brief.exit': 'Switch repo',
          'brief.empty': 'Nothing to excerpt from this cache',
          'brief.src.cache': 'Source: cached Chinese brief',
          'brief.src.upstream': 'Source: generated by DeepWiki upstream',
          'brief.src.local': 'Source: local cache excerpt',
          'brief.mode.title': 'Brief source',
          'brief.mode.official': 'Official Q&A',
          'brief.mode.local': 'Local excerpt',
          'brief.mode.tip.official': 'Written by the official DeepWiki Q&A; the first run takes about 20-30 seconds, later ones read the cache',
          'brief.mode.tip.local': 'Reads the cached pages, then a host model distills the 7 sections (about 20-60s); processing mode is in settings',
          'brief.loading.local': 'Excerpting the brief from cached pages...',
          'brief.loading.localTr': 'Excerpting and translating to Chinese...',
          'brief.loading.localAi': 'Excerpting and distilling the brief (outline - search - write, about 20-60s)...',
          'brief.src.local-zh': 'Source: local excerpt (translated)',
          'brief.src.local-cache': 'Source: local excerpt (cached translation)',
          'brief.src.local-ai': 'Source: local excerpt (AI distilled)',
          'brief.src.local-ai-cache': 'Source: local excerpt (cached AI distill)',
          'brief.sources': 'Based on: {pages}',
          'ask.btn': 'Ask',
          'qa.placeholder': 'Ask {repo}... (type owner/repo to switch)',
          'qa.noRepo': 'Fetch a repo first (or click one below), then use this box to ask',
          'qa.asking': 'Answering...',
          'qa.source.upstream': 'DeepWiki official answer',
          'qa.source.local': 'Answer from local cache (official Q&A unavailable)',
          'qa.evidence': 'Local evidence',
          'qa.clear': 'Clear thread',
          'qa.followTitle': 'Ask follow-up',
          'qa.count': '{n} asked',
          'qa.followPlaceholder': 'Ask about this repo (Enter to send)',
          'qa.send': 'Send',
          feedback: 'Feedback',
          developedBy: 'Developed by',
        }

        // ==== 纯函数 helper（无 React 依赖）====
        function activeLocale(locale) {
          try {
            const raw = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : undefined
            const v = typeof raw === 'string' ? raw : (raw && (raw.active || raw.current)) || ''
            if (v) return String(v)
          } catch { /* locale 服务没挂载就走浏览器 */ }
          if (typeof navigator !== 'undefined' && navigator.language) return String(navigator.language)
          return 'zh'
        }

        function interpolate(text, params) {
          if (!params || !text) return text
          return String(text).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m))
        }

        function makeT(locale) {
          // Resolve the language on EVERY call (mirrors one-pack): the host can flip
          // DSH language without re-running apply(), so a frozen t.lang would keep
          // the panel — and the lang param sent to /brief — in the old language.
          const isEn = () => activeLocale(locale).toLowerCase().indexOf('en') === 0
          const t = (key, params) => {
            const raw = isEn()
              ? (EN[key] !== undefined ? EN[key] : (ZH[key] !== undefined ? ZH[key] : key))
              : (ZH[key] !== undefined ? ZH[key] : (EN[key] !== undefined ? EN[key] : key))
            return interpolate(raw, params)
          }
          Object.defineProperty(t, 'lang', { get: () => (isEn() ? 'en' : 'zh') })
          return t
        }

        function registerDictionary(locale) {
          if (!locale || typeof locale.register !== 'function') return
          try { locale.register(NS, { zh: ZH, en: EN }); return } catch { /* 老签名 */ }
          try { locale.register(NS, 'zh', ZH) } catch { /* 忽略 */ }
          try { locale.register(NS, 'en', EN) } catch { /* 忽略 */ }
        }

        function ensureStyles() {
          const tag = 'data-plugin-css'
          let el = document.querySelector('style[' + tag + '="' + NS + '"]')
          if (!el) {
            el = document.createElement('style')
            el.setAttribute(tag, NS)
            document.head.appendChild(el)
          }
          if (el.textContent !== CSS) el.textContent = CSS
          return () => { if (el && el.parentNode) el.parentNode.removeChild(el) }
        }

        const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/

        // 搜索框一框两用：先按「去掉全部空白后是否为 owner/repo」判定，
        // "satori / ky"、" satori/ky " 都能识别；识别不了就当作提问内容。
        function parseRepo(raw) {
          const squashed = String(raw ?? '').replace(/\s+/g, '')
          if (!REPO_RE.test(squashed)) return null
          if (squashed.split('/').some((seg) => seg.startsWith('.'))) return null
          return squashed
        }

        function apiErrorText(err, t) {
          const code = err && err.code
          if (code && (EN['err.' + code] || ZH['err.' + code])) return t('err.' + code)
          if (code === 'CONFIG_UNAVAILABLE') return t('config.unavailable')
          const msg = (err && (err.message || err.code)) || 'unknown'
          return t('err.internal', { msg })
        }

        function fmtBytes(n) {
          if (!Number.isFinite(n) || n <= 0) return '0 B'
          const units = ['B', 'KB', 'MB', 'GB']
          let v = n
          let i = 0
          while (v >= 1024 && i < 3) { v /= 1024; i += 1 }
          return (i === 0 ? String(Math.round(v)) : v.toFixed(1)) + ' ' + units[i]
        }

        function fmtDate(iso) {
          if (!iso) return '-'
          try { return new Date(iso).toLocaleString() } catch { return String(iso) }
        }

        function badgeKind(row, ttlDays) {
          if (row.corrupt) return 'corrupt'
          if (!row.fresh) return 'expired'
          const age = Number(row.ageDays) || 0
          if (age >= (Number(ttlDays) || 7) * 0.75) return 'expiring'
          return 'fresh'
        }

        async function api(path, options) {
          const opts = options || {}
          const init = { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: { accept: 'application/json' } }
          let timer
          if (opts.timeoutMs) {
            const ac = new AbortController()
            init.signal = ac.signal
            timer = setTimeout(() => ac.abort(), opts.timeoutMs)
          }
          if (opts.body !== undefined) {
            init.headers['content-type'] = 'application/json'
            init.body = JSON.stringify(opts.body)
          }
          try {
            const resp = await fetch(API_BASE + path, init)
            let payload
            try { payload = await resp.json() } catch { throw { code: 'bad-response', message: 'HTTP ' + resp.status } }
            if (payload && payload.ok === true) return payload.result
            const err = payload && payload.error
            throw { code: (err && err.code) || 'bad-response', message: (err && err.message) || 'HTTP ' + resp.status }
          } catch (err) {
            if (err && err.code) throw err
            if (err && err.name === 'AbortError') throw { code: 'UPSTREAM', message: 'timeout' }
            throw { code: 'NETWORK', message: String((err && err.message) || err) }
          } finally {
            if (timer) clearTimeout(timer)
          }
        }

        function DeepWikiIcon() {
          return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M2.5 2.6h4.2c.7 0 1.3.6 1.3 1.3v8.6c0-.7-.6-1.3-1.3-1.3H2.5z' }),
            h('path', { d: 'M13.5 2.6H9.3c-.7 0-1.3.6-1.3 1.3v8.6c0-.7.6-1.3 1.3-1.3h4.2z' }))
        }

        function FeedbackIcon() {
          return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true },
            h('path', { d: 'M2.5 3.5h11v7.5H8l-3.2 2.6V11H2.5z' }),
            h('path', { d: 'M8 6v2.2' }),
            h('circle', { cx: 8, cy: 9.8, r: 0.4, fill: 'currentColor', stroke: 'none' }))
        }

        function RefreshIcon() {
          return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M13.3 8a5.3 5.3 0 1 1-1.6-3.8' }),
            h('path', { d: 'M13.4 2.4v2.6h-2.6' }))
        }

        function DownloadIcon() {
          return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M8 2.8v6.2' }),
            h('path', { d: 'M5.3 6.6 8 9.3l2.7-2.7' }),
            h('path', { d: 'M3 12.8h10' }))
        }

        function ClockIcon() {
          return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('circle', { cx: 8, cy: 8, r: 5.4 }),
            h('path', { d: 'M8 5.2V8l2.2 1.7' }))
        }

        function TrashIcon() {
          return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M2.8 4.6h10.4' }),
            h('path', { d: 'M6 4.6V3.1h4v1.5' }),
            h('path', { d: 'M4.3 4.6l.6 8.2h6.2l.6-8.2' }))
        }

        function WarnIcon() {
          return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('path', { d: 'M8 2.7 14.5 13.3h-13z' }),
            h('path', { d: 'M8 6.4v3.1' }),
            h('circle', { cx: 8, cy: 11.4, r: 0.5, fill: 'currentColor', stroke: 'none' }))
        }

        function GearIcon() {
          return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, 'aria-hidden': true },
            h('circle', { cx: 8, cy: 8, r: 2.1 }),
            h('path', { d: 'M8 1.7v1.9M8 12.4v1.9M1.7 8h1.9M12.4 8h1.9M3.6 3.6l1.4 1.4M11 11l1.4 1.4M12.4 3.6 11 5M5 11l-1.4 1.4' }))
        }

        function XIcon() {
          return h('svg', { width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true },
            h('path', { d: 'M4.5 4.5l7 7' }),
            h('path', { d: 'M11.5 4.5l-7 7' }))
        }

        function BackIcon() {
  return h('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
    h('path', { d: 'M10 3 5 8l5 5' }))
}

function PanelFooter({ t }) {
          return h('footer', { className: 'dw-foot' },
            h('a', { href: ISSUES_URL, target: '_blank', rel: 'noreferrer' }, h(FeedbackIcon), t('feedback')),
            h('span', { className: 'dw-foot-credit' },
              h('span', { className: 'dw-italic' }, t('developedBy')),
              h('img', { className: 'dw-foot-avatar', src: 'https://github.com/' + AUTHOR_NAME + '.png?size=32', alt: AUTHOR_NAME }),
              h('a', { href: REPO_URL, target: '_blank', rel: 'noreferrer' }, AUTHOR_NAME)))
        }

        // 服务端进程可能还在跑旧版 lib/api.js（Node 模块缓存钉住，重启应用才换新）：
        // 旧 /brief 直接返回 brief 本体，新的是 {kind, source, note, brief}。统一成后者。
        function normalizeBriefData(data) {
          if (data && typeof data === 'object' && 'brief' in data && 'source' in data) return data
          return { kind: 'local', source: 'local', note: null, provider: null, sources: null, brief: data ?? null }
        }

        // 速览来源偏好（0.5.0）：浏览器级默认值，只落 localStorage。不写 profile 配置——
        // lib/config-editor.js 改插件自身条目会让宿主重启本插件，为一个 UI 偏好太重。
        const BRIEF_SOURCE_KEY = 'dsh-deepwiki.briefSource'
        function normalizeBriefSource(v) { return v === 'local' || v === 'official' ? v : 'official' }
        // 0.8.0：本地摘录（缓存页摘录 + 宿主模型提炼）还没完善，先整体从界面撤下：速览不再有
        // 「本地摘录」来源选项，设置里也不再出现「本地摘录加工」。实现一行不删——把下面改成
        // true（并恢复 test/client.test.js 里标了 skip 的用例）即可重新上架。
        const LOCAL_EXCERPT_UI = false
        // 速览进行中的文案跟着「本地摘录的处理方式」走，别让用户对着转圈猜在等什么。
        function briefLoadingKey(source, aiProvider) {
          if (source !== 'local') return 'brief.loading'
          const p = aiProvider || 'ai'
          return (p === 'ai' || p === 'hosted') ? 'brief.loading.localAi' : (p === 'deepl' || p === 'deepl-free') ? 'brief.loading.localTr' : 'brief.loading.local'
        }
        // 面板既跑在宿主 document 里，也在 vm 沙箱 realm 里被 eval：localStorage 可能压根
        // 没有、可能被隐私模式拒绝访问、可能超额。typeof 守卫 + try/catch 两层都要。
        function readBriefSource() {
          try {
            if (typeof localStorage === 'undefined' || !localStorage || typeof localStorage.getItem !== 'function') return 'official'
            return normalizeBriefSource(localStorage.getItem(BRIEF_SOURCE_KEY))
          } catch {
            return 'official'
          }
        }
        function writeBriefSource(v) {
          try {
            if (typeof localStorage === 'undefined' || !localStorage || typeof localStorage.setItem !== 'function') return
            localStorage.setItem(BRIEF_SOURCE_KEY, normalizeBriefSource(v))
          } catch {
            // 偏好是 best-effort：存不下也只是下次回到官方问答。
          }
        }
        // ==== 追问历史（速览页悬浮追问框）====
        // 需求：速览页里追问，切页/刷新回来历史还在，但不能比仓库缓存活得更久。所以历史
        // 按仓库分桶存在 qaMemo + localStorage，有效期跟仓库缓存同一个 ttlDays（默认 7 天），
        // 读写时顺手丢掉过期条目；仓库被删除/清理时整桶删掉。
        const QA_STORE_PREFIX = 'dsh-deepwiki.qa.'
        const QA_MAX = 40
        const QA_TTL_DAYS = 7
        const QA_DAY_MS = 86400000
        const qaMemo = {}
        const qaDrafts = {}
        function qaStorage() {
          try {
            if (typeof localStorage === 'undefined' || !localStorage) return null
            if (typeof localStorage.getItem !== 'function' || typeof localStorage.setItem !== 'function') return null
            return localStorage
          } catch {
            return null
          }
        }
        // 只留下能渲染的字段：pending 属于 UI 中间态，绝不落盘，否则刷新后卡在转圈。
        function normalizeQaItem(item) {
          if (!item || typeof item !== 'object') return null
          const q = String(item.q || item.question || '').trim()
          if (!q) return null
          const out = { q: q }
          if (item.id) out.id = String(item.id)
          if (item.repo) out.repo = String(item.repo)
          if (item.answer) out.answer = String(item.answer)
          if (item.source) out.source = String(item.source)
          if (Array.isArray(item.evidence)) {
            out.evidence = item.evidence.map((e) => ({ n: (e && e.n) || 0, title: (e && e.title) || '', snippet: (e && e.snippet) || '' }))
          }
          if (item.note) out.note = String(item.note)
          if (item.error) out.error = String(item.error)
          if (item.ts) out.ts = Number(item.ts) || 0
          return out
        }
        function qaOpts(opts) {
          const days = Number(opts && opts.ttlDays)
          const now = Number(opts && opts.now)
          return { ttlDays: days > 0 ? days : QA_TTL_DAYS, now: now > 0 ? now : Date.now() }
        }
        // 和仓库缓存同一把尺子：ts 早于 ttlDays 天的条目直接丢。
        function qaPrune(list, opts) {
          const o = qaOpts(opts)
          const cut = o.now - o.ttlDays * QA_DAY_MS
          return (list || []).filter((it) => !it.ts || it.ts >= cut)
        }
        // 只写存储，不动 memo：调用方自己决定内存里留什么。
        function qaPersist(repo, arr) {
          const ls = qaStorage()
          if (!ls) return
          try {
            if (arr.length) ls.setItem(QA_STORE_PREFIX + repo, JSON.stringify(arr))
            else ls.removeItem(QA_STORE_PREFIX + repo)
          } catch {
            // 历史是 best-effort：存不下，本次会话里照样能看。
          }
        }
        function readQaHistory(repo, opts) {
          if (!repo) return []
          const o = qaOpts(opts)
          let list = qaMemo[repo]
          let fromDisk = false
          if (!list) {
            list = []
            const ls = qaStorage()
            if (ls) {
              try {
                const raw = ls.getItem(QA_STORE_PREFIX + repo)
                const arr = raw ? JSON.parse(raw) : null
                if (Array.isArray(arr)) {
                  list = arr.map(normalizeQaItem).filter(Boolean)
                  fromDisk = true
                }
              } catch {
                list = []
              }
            }
          }
          const kept = qaPrune(list, o).slice(-QA_MAX)
          if (fromDisk && kept.length !== list.length) qaPersist(repo, kept)
          qaMemo[repo] = kept
          return kept.slice()
        }
        function writeQaHistory(repo, list, opts) {
          if (!repo) return []
          const arr = qaPrune((list || []).map(normalizeQaItem).filter(Boolean), opts).slice(-QA_MAX)
          qaMemo[repo] = arr
          qaPersist(repo, arr)
          return arr.slice()
        }
        function qaPushPending(repo, item, opts) {
          const list = readQaHistory(repo, opts).concat([item])
          qaMemo[repo] = list
          return list.slice()
        }
        function qaSettle(repo, id, settled, opts) {
          const list = (qaMemo[repo] || readQaHistory(repo, opts)).map((it) => (it.id === id ? settled : it))
          return writeQaHistory(repo, list, opts)
        }
        // 仓库被删除/清理时整桶清掉：历史不会比缓存活得更久。
        function purgeQaHistory(repo, opts) {
          if (repo) writeQaHistory(repo, [], opts)
        }
        function clearQaHistory() {
          const ls = qaStorage()
          if (ls && typeof ls.length === 'number' && typeof ls.key === 'function') {
            try {
              const keys = []
              for (let i = 0; i < ls.length; i += 1) {
                const k = ls.key(i)
                if (k && k.indexOf(QA_STORE_PREFIX) === 0) keys.push(k)
              }
              keys.forEach((k) => ls.removeItem(k))
            } catch {
              // best-effort
            }
          }
          Object.keys(qaMemo).forEach((k) => { delete qaMemo[k] })
        }

        // 唯一决定 /brief 请求体的地方。en 保留 'official'：lib/api.js 对 en 本来就走本地
        // 摘录（中文七段模板写死），客户端伪造 mode 只会掩盖意图，面板在 en 下直接隐藏控件。
        function briefRequestBody(repo, lang, force, source) {
          return { repo, lang: lang === 'en' ? 'en' : 'zh', force: !!force, source: normalizeBriefSource(source) }
        }

        function BookIcon() {
          return h('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
            h('path', { d: 'M8 3.8C6.9 3.1 5.6 2.8 3.3 2.8v9.7c2.3 0 3.6.3 4.7 1 1.1-.7 2.4-1 4.7-1V2.8c-2.4 0-3.6.3-4.7 1z' }),
            h('path', { d: 'M8 3.8v9.7' }))
        }

        // ==== 迷你 markdown 渲染（0.3 反馈：「对 md 的渲染不好」）====
        // 宿主 MarkdownText 不可复用：practices.md 禁止把 Harness Client 包（含
        // ui-primitives）require 为模块，且它们本就不注册进 window.__ModuleLoader__。
        // 这里自带够用子集：标题/有序无序列表/围栏代码/引用/hr/粗斜体/行内码/链接；
        // mermaid 等语言围栏按代码块原样展示。纯函数，测试经 __internals 直调。
        function mdInline(text, keyBase) {
          const src = String(text ?? '')
          const out = []
          const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]]+)\]\(([^)\s]*)\)|(https?:\/\/[^\s)\]]+)/g
          let last = 0
          let k = 0
          let m
          while ((m = re.exec(src))) {
            if (m.index > last) out.push(src.slice(last, m.index))
            const key = keyBase + '-i' + (k++)
            if (m[1] !== undefined) out.push(h('code', { key, className: 'dw-md-code' }, m[1]))
            else if (m[2] !== undefined) out.push(h('strong', { key }, m[2]))
            else if (m[3] !== undefined) out.push(h('em', { key }, m[3]))
            else if (m[4] !== undefined) {
              // [README.md:38]() 这类空 href 的文件引用：按行内码保留文本
              out.push(m[5]
                ? h('a', { key, href: m[5], target: '_blank', rel: 'noreferrer' }, m[4])
                : h('code', { key, className: 'dw-md-code' }, m[4]))
            } else if (m[6] !== undefined) out.push(h('a', { key, href: m[6], target: '_blank', rel: 'noreferrer' }, m[6]))
            last = m.index + m[0].length
          }
          if (last < src.length) out.push(src.slice(last))
          return out
        }

        function mdBlocks(source) {
          const lines = String(source ?? '').replace(/\r\n/g, '\n').split('\n')
          const blocks = []
          let bi = 0
          let para = []
          let list = null
          let fence = null
          const flushPara = () => {
            if (!para.length) return
            blocks.push(h('div', { key: 'b' + (bi++), className: 'dw-md-p' }, mdInline(para.join(' '), 'p' + bi)))
            para = []
          }
          const flushList = () => {
            if (!list) return
            const ordered = list.ordered
            const items = list.items
            list = null
            blocks.push(h(ordered ? 'ol' : 'ul', { key: 'b' + (bi++), className: ordered ? 'dw-md-ol' : 'dw-md-ul' },
              items.map((it, j) => h('li', { key: 'li' + j }, mdInline(it, 'l' + bi + '-' + j)))))
          }
          for (const raw of lines) {
            const line = raw.replace(/\s+$/, '')
            const fenceEdge = /^\s*(?:```|~~~)/.test(line)
            if (fence) {
              if (fenceEdge) {
                blocks.push(h('pre', { key: 'b' + (bi++), className: 'dw-md-pre' }, h('code', null, fence.join('\n'))))
                fence = null
              } else fence.push(line)
              continue
            }
            if (fenceEdge) { flushPara(); flushList(); fence = []; continue }
            if (!line.trim()) { flushPara(); flushList(); continue }
            const hm = /^(#{1,4})\s+(.*)$/.exec(line)
            if (hm) { flushPara(); flushList(); blocks.push(h('div', { key: 'b' + (bi++), className: 'dw-md-h' }, mdInline(hm[2], 'h' + bi))); continue }
            if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) { flushPara(); flushList(); blocks.push(h('div', { key: 'b' + (bi++), className: 'dw-md-hr' })); continue }
            const om = /^\s*(\d+)[.)]\s+(.*)$/.exec(line)
            if (om) {
              flushPara()
              if (list && !list.ordered) flushList()
              if (!list) list = { ordered: true, items: [] }
              list.items.push(om[2])
              continue
            }
            const um = /^\s*[-*+]\s+(.*)$/.exec(line)
            if (um) {
              flushPara()
              if (list && list.ordered) flushList()
              if (!list) list = { ordered: false, items: [] }
              list.items.push(um[1])
              continue
            }
            const bm = /^\s*>\s?(.*)$/.exec(line)
            if (bm) { flushPara(); flushList(); blocks.push(h('div', { key: 'b' + (bi++), className: 'dw-md-bq' }, mdInline(bm[1], 'q' + bi))); continue }
            para.push(line.trim())
          }
          if (fence) blocks.push(h('pre', { key: 'b' + (bi++), className: 'dw-md-pre' }, h('code', null, fence.join('\n'))))
          flushPara()
          flushList()
          return blocks
        }

        // 7段式速览：后端 lib/brief.js 从缓存页摘录组装，面板内整页渲染（无弹窗、无外框）。
        function BriefCard({ t, brief, onExit, compact, source, note, provider, sources, mode, onMode }) {
          if (!brief) return null
          // en 面板没有可切换的东西（官方问答只产中文）→ 隐藏分段控件，别给假选项。
          // 本地摘录撤下期间同理：没有可切的东西就不给控件。
          const showSeg = LOCAL_EXCERPT_UI && Boolean(onMode) && t.lang !== 'en'
          return h('div', { className: 'dw-brief' },
            compact ? null : h('div', { className: 'dw-brief-head' },
              h('span', null, t('brief.title')),
              h('span', { className: 'dw-brief-repo', title: brief.repo }, brief.repo),
              showSeg ? h('div', { className: 'dw-seg', role: 'group', 'aria-label': t('brief.mode.title') },
                h('button', { type: 'button', className: 'dw-seg-btn', 'aria-pressed': mode === 'local' ? 'false' : 'true', title: t('brief.mode.tip.official'), onClick: () => onMode('official') }, t('brief.mode.official')),
                h('button', { type: 'button', className: 'dw-seg-btn', 'aria-pressed': mode === 'local' ? 'true' : 'false', title: t('brief.mode.tip.local'), onClick: () => onMode('local') }, t('brief.mode.local'))) : null,
              onExit ? h('button', { className: 'dw-link dw-brief-exit', onClick: onExit }, t('brief.exit')) : null),
            note ? h('div', { className: 'dw-qa-note' }, note) : null,
            brief.conclusion ? h('div', { className: 'dw-brief-concl' }, mdInline(brief.conclusion, 'bc')) : null,
            source ? h('div', { className: 'dw-brief-src' }, t('brief.src.' + source) + (provider ? ' \u00b7 ' + provider : '')) : null,
            (sources && sources.length)
              ? h('div', { className: 'dw-brief-src dw-brief-pages' }, t('brief.sources', { pages: sources.map((s) => String((s && (s.title || s.n)) || '')).join(t.lang === 'en' ? ', ' : '、') }))
              : null,
            (brief.sections || []).map((s) => h(BriefSection, { key: 's' + s.n, t, s })))
        }

        // 速览段落只有全展开一种形态（用户反馈：去掉点击折叠）：静态标题行 + 正文，无 details/summary。
        function BriefSection({ t, s }) {
          return h('div', { className: 'dw-brief-sec' },
            h('div', { className: 'dw-brief-sum' },
              h('span', { className: 'dw-brief-num' }, s.n + '/7'),
              h('span', null, s.title),
              s.pages && s.pages.length ? h('span', { className: 'dw-brief-pages' }, t('row.pages', { n: s.pages.length })) : null),
            h('div', { className: 'dw-brief-body dw-md' }, s.body ? mdBlocks(s.body) : t('brief.empty')))
        }


        // 追问条目：主界面的问答线程和速览页底共用同一套展示（问题 / 来源 / 证据 / 错误）。
        function qaItemEl(t, item, i) {
          const q = item.q || item.question || ''
          return h('div', { key: item.id || 'qa' + i, className: 'dw-qa-item' },
            h('div', { className: 'dw-qa-q' }, q),
            item.pending ? h('div', { className: 'dw-qa-a' }, h('i', { className: 'dw-spin' }), ' ' + t('qa.asking')) : null,
            item.error ? h('div', { className: 'dw-qa-note' }, item.error) : null,
            !item.pending && !item.error ? h('div', { className: 'dw-qa-src' }, t('qa.source.' + (item.source || 'local'))) : null,
            !item.pending && !item.error && item.answer ? h('div', { className: 'dw-qa-a dw-md' }, mdBlocks(item.answer)) : null,
            !item.pending && !item.error && item.evidence && item.evidence.length
              ? h('div', { className: 'dw-qa-ev' },
                  h('div', { className: 'dw-qa-ev-t' }, t('qa.evidence')),
                  item.evidence.map((e, j) => h('div', { className: 'dw-qa-ev-item', key: 'e' + j },
                    h('span', { className: 'dw-qa-ev-n' }, 'p' + e.n + ' ' + e.title), '\n' + e.snippet)))
              : null,
            item.note ? h('div', { className: 'dw-qa-note' }, item.note) : null)
        }

        // 历史问答：贴在速览正文下面、跟页面一起滚动（不再浮起来）。历史来自 qaFor
        // （qaMemo + localStorage，和仓库同有效期），所以切页卸载后回来还在。
        function BriefAskHistory({ t, items, onClear }) {
          if (!items || !items.length) return null
          return h('section', { className: 'dw-ask-hist', 'aria-label': t('qa.followTitle') },
            h('div', { className: 'dw-ask-head' },
              h('span', { className: 'dw-ask-title' }, t('qa.followTitle')),
              h('span', { className: 'dw-ask-count' }, t('qa.count', { n: items.length })),
              h('button', { className: 'dw-link dw-qa-clear', onClick: onClear }, t('qa.clear'))),
            h('div', { className: 'dw-qa' }, items.map((item, i) => qaItemEl(t, item, i))))
        }

        // 提问框：sticky 在面板底部的输入行（历史在上面正常流里）。未发送的草稿按仓库存在 qaDrafts 里。
        function BriefAsk({ t, repo, busy, onAsk }) {
          const [draft, setDraft] = useState(qaDrafts[repo] || '')
          const update = (v) => {
            qaDrafts[repo] = v
            setDraft(v)
          }
          const send = () => {
            const q = String(draft || '').trim()
            if (!q || busy) return
            update('')
            onAsk(q)
          }
          // 和主界面同一条胶囊搜索栏：.dw-fetch + .dw-input + 圆形 .dw-fetch-btn（箭头图标）。
          return h('div', { className: 'dw-ask', role: 'group', 'aria-label': t('qa.followTitle') },
            h('div', { className: 'dw-fetch', id: 'dsh-dw-ask' },
              h('input', {
                className: 'dw-input',
                value: draft,
                placeholder: t('qa.followPlaceholder'),
                onChange: (e) => update(e.target.value),
                onKeyDown: (e) => {
                  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send() }
                },
              }),
              h('span', {
                role: 'button',
                tabIndex: busy ? -1 : 0,
                className: 'dw-fetch-btn',
                'aria-disabled': busy ? 'true' : 'false',
                title: t('qa.send'),
                'aria-label': t('qa.send'),
                onClick: send,
                onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send() } },
              }, busy
                ? h('i', { className: 'dw-spin dw-spin-inv' })
                : h('svg', { viewBox: '0 0 16 16', width: 17, height: 17, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                    h('path', { d: 'M8 12.5v-9' }), h('path', { d: 'M4.2 7.8 8 4l3.8 3.8' })))))
        }

        function Panel({ t }) {
          const [repos, setRepos] = useState(null)
          const [meta, setMeta] = useState({})
          const [config, setConfig] = useState(null)
          const [inputs, setInputs] = useState({ repo: '', ttlDays: '', pageMaxChars: '', askTimeoutMs: '', translateProvider: '', translateModel: '', translateTimeoutMs: '', aiProvider: '', aiModel: '', aiTimeoutMs: '' })
          const [busy, setBusy] = useState({})
          const [msg, setMsg] = useState(null)
          const [modal, setModal] = useState(null)
          const [settingsOpen, setSettingsOpen] = useState(false)
          const [view, setView] = useState('home')
          const [focus, setFocus] = useState(null)
          const [brief, setBrief] = useState(null) // {repo, loading, data, error}
          const [briefOpen, setBriefOpen] = useState(null)
          // 本地摘录撤下期间固定官方问答，不再读浏览器偏好（偏好本身保留在 localStorage）。
          const [briefSource, setBriefSource] = useState(LOCAL_EXCERPT_UI ? readBriefSource() : 'official')
          const [trInfo, setTrInfo] = useState(null) // GET /llm-models → {llmReady, models, deeplReady, current}
          // 追问历史只按仓库存一份真账本（qaMemo + localStorage），state 只是渲染镜像；有效期
          // 跟仓库缓存共用 ttlDays，过期条目读写时自动丢掉。
          const ttl = (config && config.current && config.current.ttlDays) || 7
          const qaOpts = { ttlDays: ttl }
          const [qaMap, setQaMap] = useState({})
          const qaFor = (repo) => (repo ? qaMap[repo] || readQaHistory(repo, qaOpts) : [])
          const setQaFor = (repo, list) => { if (repo) setQaMap((prev) => ({ ...prev, [repo]: list })) }
          // 仓库没了，历史也跟着没：内存镜像和存储一起清。
          const dropQa = (repo) => {
            purgeQaHistory(repo, qaOpts)
            setQaMap((prev) => { const next = Object.assign({}, prev); delete next[repo]; return next })
          }
          const [adopted, setAdopted] = useState(false)

          const loadAll = useCallback(async () => {
            try {
              // /llm-models 是 0.6 新增的探测路由；旧服务端 404 就当作没有，别拖垮整页
              const [r, c, tr] = await Promise.all([api('/repos'), api('/config'), api('/llm-models').catch(() => null)])
              setRepos(r.repos)
              setMeta(r)
              setConfig(c)
              setTrInfo(tr)
              setInputs((prev) => ({
                repo: prev.repo,
                ttlDays: String(c.current.ttlDays),
                pageMaxChars: String(c.current.pageMaxChars),
                askTimeoutMs: String(c.current.askTimeoutMs),
                translateProvider: c.current.translateProvider || 'auto',
                translateModel: c.current.translateModel || 'auto',
                translateTimeoutMs: String(c.current.translateTimeoutMs || 60000),
                aiProvider: c.current.aiProvider || 'ai',
                aiModel: c.current.aiModel || 'auto',
                aiTimeoutMs: String(c.current.aiTimeoutMs || 90000),
              }))
            } catch (err) {
              setMsg({ kind: 'error', text: apiErrorText(err, t) })
            }
          }, [t])

          useEffect(() => { loadAll() }, [loadAll])

          // 首屏落地：已有缓存时自动 adopt 最新仓库 → 速览 + 问答入口直接出现在主界面；
          // 「换仓库」(leaveFocus) 后 adopted=true，不再抢回焦点。
          useEffect(() => {
            if (adopted || focus || !repos || repos.length === 0) return
            const top = repos.find((r) => !r.corrupt)
            if (!top) return
            setAdopted(true)
            focusRepo(top.repo)
            // eslint-disable-next-line
          }, [repos, focus, adopted])

          // 宿主会覆盖 border-radius 且 ref 不执行；实测带 deps 的 effect 能跑（此前无 deps 版本被 shim 跳过）：
          // 每次状态变化后写回行内 !important 圆角（diag 实测 computed 生效；clip-path 已撤以恢复投影与聚焦光晕）。
          useEffect(() => {
            if (typeof document === 'undefined' || !document.querySelectorAll) return
            const set = (sel, v, cp) => { document.querySelectorAll(sel).forEach((el) => { el.style.setProperty('border-radius', v, 'important'); el.style.setProperty('clip-path', cp, 'important') }) }
            set('.dw-fetch', '999px', 'inset(0 round 999px)')
            set('.dw-fetch-btn', '50%', 'circle(50% at 50% 50%)')
          }, [repos, busy, view, settingsOpen, inputs.repo, msg, focus, brief, qaMap])

          const setB = (key, val) => setBusy((prev) => {
            const next = { ...prev }
            if (val) next[key] = val; else delete next[key]
            return next
          })

          const runFetch = async (repoRaw, isRefresh) => {
            const repo = parseRepo(repoRaw)
            if (!repo) {
              setMsg({ kind: 'error', text: t('fetch.invalid') })
              return
            }
            setB(repo, true)
            try {
              const result = await api('/fetch', { body: { repo, refresh: !!isRefresh }, timeoutMs: 300000 })
              setMsg({ kind: 'success', text: t('fetch.ok', { repo, pages: result.pageCount }) })
              setInputs((p) => ({ ...p, repo: '' }))
              await loadAll()
              focusRepo(repo)
              setBriefOpen(repo) // 抓取成功 → 面板整页呈现一句话结论 + 7 段速览（全部展开）
              setView('brief')
              runBrief(repo, false, briefSource)
            } catch (err) {
              setMsg({ kind: 'error', text: apiErrorText(err, t) })
            } finally {
              setB(repo, false)
            }
          }

          // ==== 一框两用：抓取 / 追问；速览收进弹窗，主界面不再平铺 ====
          const runBrief = async (repo, force, source) => {
            setBrief({ repo, loading: true })
            try {
              const mode = normalizeBriefSource(source)
              const cfg = (config && config.current) || {}
              // 超时跟着来源走：官方问答受 askTimeoutMs 约束；本地摘录在 AI 提炼下最多四次
              // 模型调用（规划/成文/重试/补写），按 aiTimeoutMs*3 估算并封顶 4 分钟——客户端
              // 先断也没关系，服务端仍会写缓存，再点一次就是秒开的缓存命中。
              const aiMode = cfg.aiProvider || 'ai'
              const localTimeout = aiMode === 'ai'
                ? Math.min(240000, (Number(cfg.aiTimeoutMs) || 90000) * 3 + 20000)
                : aiMode === 'deepl'
                  ? (Number(cfg.translateTimeoutMs) || 60000) + 20000
                  : 20000
              const timeoutMs = mode === 'local'
                ? localTimeout
                : (Number(cfg.askTimeoutMs) || Number(meta.askTimeoutMs) || 90000) + 25000
              const data = await api('/brief', {
                body: briefRequestBody(repo, t.lang, force, mode),
                timeoutMs,
              })
              setBrief({ repo, data: normalizeBriefData(data) })
            } catch (err) {
              setBrief({ repo, error: apiErrorText(err, t) })
            }
          }
          const openBrief = (repo) => {
            setBriefOpen(repo)
            setView('brief')
            if (!(brief && brief.repo === repo && (brief.data || brief.loading))) runBrief(repo, false, briefSource)
          }
          const closeBrief = () => { setBriefOpen(null); setView('home') }
          // 切换来源：先落盘偏好，再就地重跑速览（本地摘录是纯字符串活，秒回；官方问答可能
          // 命中缓存，未命中才等上游）。同仓库重复点当前项不重跑。
          const chooseBriefSource = (next) => {
            const mode = normalizeBriefSource(next)
            setBriefSource(mode)
            writeBriefSource(mode)
            const repo = briefOpen || (brief && brief.repo)
            if (repo) runBrief(repo, false, mode)
          }

          // 切焦点/离开焦点都不再清空线程：每个仓库的历史留在 qaFor 里，回来接着看。
          const focusRepo = (repo) => { setFocus(repo) }
          const leaveFocus = () => { setFocus(null) }

          const clearQa = (repo) => setQaFor(repo, writeQaHistory(repo, [], qaOpts))

          // askRepo 让速览页底也能追问：那里 ask 的是正在看的速览仓库，不是主界面的 focus。
          const runAsk = async (question, askRepo) => {
            const repo = askRepo || focus
            if (!repo) return
            const q = String(question || '').trim()
            if (!q) return
            const id = 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
            setInputs((p) => ({ ...p, repo: '' }))
            setQaFor(repo, qaPushPending(repo, { id: id, q: q, repo: repo, pending: true, ts: Date.now() }, qaOpts))
            setB('ask', true)
            try {
              const r = await api('/ask', { body: { repo, question }, timeoutMs: (Number(meta.askTimeoutMs) || 90000) + 25000 })
              setQaFor(repo, qaSettle(repo, id, Object.assign({ id: id, q: q, repo: repo }, r, { pending: false, ts: Date.now() }), qaOpts))
            } catch (err) {
              setQaFor(repo, qaSettle(repo, id, { id: id, q: q, repo: repo, error: apiErrorText(err, t), ts: Date.now() }, qaOpts))
            } finally {
              setB('ask', false)
            }
          }

          // owner/repo（空格随意）→ 抓取；其余输入 → 向 focus 仓库提问
          const submit = () => {
            if (busy.fetch || busy.ask) return
            const repo = parseRepo(inputs.repo)
            if (repo) { runFetch(repo, false); return }
            const q = String(inputs.repo || '').trim()
            if (!q) return
            if (!focus) { setMsg({ kind: 'error', text: t('qa.noRepo') }); return }
            // 主界面不再展示问答线程：追问落到速览页底部的悬浮框，答复和后续追问都在那里看。
            openBrief(focus)
            runAsk(q, focus)
          }

          const runDelete = async (repo) => {
            setB(repo, true)
            try {
              await api('/delete', { body: { repo } })
              setMsg({ kind: 'info', text: t('act.delete') + ': ' + repo })
              dropQa(repo)
              await loadAll()
            } catch (err) {
              setMsg({ kind: 'error', text: apiErrorText(err, t) })
            } finally {
              setB(repo, false)
              setModal(null)
            }
          }

          const runCleanup = async (mode) => {
            setB('cleanup', true)
            try {
              const r = await api('/cleanup', { body: { mode } })
              setMsg({ kind: 'info', text: t('cleanup.result', { removed: (r.removed && r.removed.length) || 0, kept: r.kept }) })
              if (mode === 'all') { clearQaHistory(); setQaMap({}) }
              else (r.removed || []).forEach((name) => dropQa(name))
              await loadAll()
            } catch (err) {
              setMsg({ kind: 'error', text: apiErrorText(err, t) })
            } finally {
              setB('cleanup', false)
              setModal(null)
            }
          }

          const saveConfig = async () => {
            if (!config) return
            const cur = config.current
            const patch = {}
            for (const key of ['ttlDays', 'pageMaxChars', 'askTimeoutMs', 'translateTimeoutMs', 'aiTimeoutMs']) {
              const raw = inputs[key]
              if (raw === '' || raw === undefined || raw === null) continue
              const v = Number(raw)
              if (!Number.isInteger(v) || v === cur[key]) {
                if (!Number.isInteger(v)) { setMsg({ kind: 'error', text: t('err.BAD_CONFIG') }); return }
                continue
              }
              patch[key] = v
            }
            // 处理方式/模型是字符串项：只比有没有改动
            for (const key of ['translateProvider', 'translateModel', 'aiProvider', 'aiModel']) {
              const raw = inputs[key]
              if (raw === '' || raw === undefined || raw === null || raw === cur[key]) continue
              patch[key] = raw
            }
            if (Object.keys(patch).length === 0) { setMsg({ kind: 'info', text: t('err.NO_FIELDS') }); return }
            setB('config', true)
            try {
              await api('/config', { body: patch })
              setMsg({ kind: 'success', text: t('config.savedBanner') })
            } catch (err) {
              setMsg({ kind: 'error', text: apiErrorText(err, t) })
            } finally {
              setB('config', false)
            }
          }

          const rangesText = config && config.ranges
            ? Object.keys(config.ranges).map((k) => k + ': ' + config.ranges[k][0] + '-' + config.ranges[k][1]).join('; ')
            : ''

          const rowItem = (row) => {
            const kind = badgeKind(row, ttl)
            const busyRow = !!busy[row.repo]
            const metaBits = row.corrupt ? '\u2014' : [t('row.pages', { n: row.pageCount }), fmtBytes(row.bytes), t('age.days', { d: row.ageDays })].join('  \u00b7  ')
            return h('div', { key: row.repo, className: 'dw-row' + (row.repo === focus ? ' dw-row-focus' : ''), title: row.repo, onClick: () => { setView('home'); focusRepo(row.repo) } },
              h('span', { className: 'dw-dot dw-dot-' + kind, 'aria-hidden': true }),
              h('span', { className: 'dw-row-name', title: row.repo }, row.repo),
              h('span', { className: 'dw-row-state' }, t('badge.' + kind)),
              h('span', { className: 'dw-row-meta', title: row.fetchedAt ? fmtDate(row.fetchedAt) : '' }, metaBits),
              h('span', { className: 'dw-row-act', onClick: (e) => e.stopPropagation() },
                kind !== 'corrupt' && h('button', { className: 'dw-act-btn', disabled: busyRow, title: t('act.brief'), 'aria-label': t('act.brief'), onClick: () => openBrief(row.repo) }, h(BookIcon)),
                kind !== 'corrupt' && h('button', { className: 'dw-act-btn', disabled: busyRow, title: t('act.refresh'), 'aria-label': t('act.refresh'), onClick: () => runFetch(row.repo, true) }, busyRow ? h('i', { className: 'dw-spin' }) : h(RefreshIcon)),
                h('button', { className: 'dw-act-btn dw-act-del', disabled: busyRow, title: t('act.delete'), 'aria-label': t('act.delete'), onClick: () => setModal({ kind: 'delete', repo: row.repo }) }, h(XIcon))))
          }

          const skelRow = (i) => h('div', { key: 'sk' + i, className: 'dw-row' },
            h('span', { className: 'dw-dot' }),
            h('span', { className: 'dw-skel dw-skel-' + 'abc'[i] }))

          const recent = repos ? repos.slice().sort((a, b) => (b.fetchedAt || 0) - (a.fetchedAt || 0)).slice(0, 3) : null

          const modalText = modal && (
            modal.kind === 'delete' ? t('modal.delete.text', { repo: modal.repo })
              : modal.kind === 'cleanupExpired' ? t('modal.cleanupExpired.text')
                : t('modal.cleanupAll.text'))
          const modalTitle = modal && (
            modal.kind === 'delete' ? t('modal.delete.title')
              : modal.kind === 'cleanupExpired' ? t('modal.cleanupExpired.title')
                : t('modal.cleanupAll.title'))

          const rowModalProps = modal ? {
            title: modalTitle,
            text: modalText,
            busy: !!(modal.repo ? busy[modal.repo] : busy.cleanup),
            onCancel: () => setModal(null),
            onConfirm: () => {
              if (modal.kind === 'delete') { runDelete(modal.repo) }
              else { runCleanup(modal.kind === 'cleanupExpired' ? 'expired' : 'all') }
            },
            t,
          } : null

        return h('div', { className: 'dw-panel' },
          h('div', { className: 'dw-shell' },
            h('header', { className: 'dw-top' },
              h('span', { className: 'dw-mark' }, h(DeepWikiIcon)),
              h('h1', { className: 'dw-h1' }, t('title')),
              h('div', { className: 'dw-top-act' },
                repos ? h('span', { className: 'dw-sum' }, t('table.count', { n: repos.length }) + (Number.isFinite(meta.totalBytes) ? ' \u00b7 ' + fmtBytes(meta.totalBytes) : '')) : null,
                view !== 'home'
                  ? h('button', { className: 'dw-ico', title: t('back'), 'aria-label': t('back'), onClick: () => (view === 'brief' ? closeBrief() : setView('home')) }, h(BackIcon))
                  : h('button', { className: 'dw-ico', title: t('history'), 'aria-label': t('history'), onClick: () => setView('all') }, h(ClockIcon)),
                h('button', { className: 'dw-ico', title: t('table.reload'), 'aria-label': t('table.reload'), onClick: loadAll }, h(RefreshIcon)),
                h('button', { className: 'dw-ico', title: t('settings'), 'aria-label': t('settings'), onClick: () => setSettingsOpen(true) }, h(GearIcon)))),
            h('div', { className: 'dw-sub' }, t('subtitle')),
            msg ? h('div', { className: 'dw-msg dw-msg-' + msg.kind }, msg.text) : null,
            view === 'brief'
              ? h('div', { className: 'dw-brief-page', key: 'brief' },
                  !brief || brief.repo !== briefOpen || brief.loading
                    ? h('div', { className: 'dw-brief-loading' }, h('i', { className: 'dw-spin' }), h('span', null, t(briefLoadingKey(briefSource, ((config && config.current) || {}).aiProvider || ((trInfo && trInfo.ai) || {}).provider))))
                    : brief.error
                      ? h('div', { className: 'dw-msg dw-msg-error' }, brief.error)
                      : h('div', { className: 'dw-brief-stack' },
                          h(BriefCard, { t, brief: brief.data.brief, source: brief.data.source, note: brief.data.note, provider: brief.data.provider, sources: brief.data.sources, mode: briefSource, onMode: chooseBriefSource, onExit: closeBrief }),
                          h(BriefAskHistory, { t, items: qaFor(briefOpen), onClear: () => clearQa(briefOpen) }),
                          h(BriefAsk, { t, repo: briefOpen, busy: !!busy.ask, onAsk: (q) => runAsk(q, briefOpen) })))
              : view === 'all'
              ? (repos !== null && repos.length === 0
                  ? h('div', { className: 'dw-empty' }, h(DeepWikiIcon), h('div', null, t('table.empty')))
                  : h('div', { className: 'dw-list' }, repos === null ? [0, 1, 2, 3, 4].map(skelRow) : repos.map(rowItem)))
              : h('div', { className: 'dw-home-col', key: 'home' }, (function () {
                const typingRepo = parseRepo(inputs.repo) !== null
                const askMode = !!focus && !typingRepo
                const btnBusy = !!busy.fetch || !!busy.ask
                const btnLabel = askMode ? t('ask.btn') : t('fetch.btn')
                return [
                  h('div', { className: 'dw-fetch-wrap', key: 'fetch', id: 'dsh-dw-fetch-wrap' }, h('div', { className: 'dw-fetch', id: 'dsh-dw-fetch', ref: (el) => { if (el) el.style.setProperty('border-radius', '999px', 'important') } },
                    h('input', {
                      className: 'dw-input',
                      placeholder: askMode ? t('qa.placeholder', { repo: focus }) : t('fetch.placeholder'),
                      value: inputs.repo,
                      onChange: (e) => setInputs((p) => ({ ...p, repo: e.target.value })),
                      onKeyDown: (e) => { if (e.key === 'Enter') submit() },
                    }),
                    h('span', { role: 'button', tabIndex: btnBusy ? -1 : 0, className: 'dw-fetch-btn', id: 'dsh-dw-fetch-btn', 'aria-disabled': btnBusy ? 'true' : 'false', title: btnLabel, 'aria-label': btnLabel, ref: (el) => { if (el) el.style.setProperty('border-radius', '50%', 'important') }, onClick: submit, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); submit() } } },
                      btnBusy
                        ? h('i', { className: 'dw-spin dw-spin-inv' })
                        : h('svg', { viewBox: '0 0 16 16', width: 17, height: 17, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
                            h('path', { d: 'M8 12.5v-9' }), h('path', { d: 'M4.2 7.8 8 4l3.8 3.8' }))))),
                  repos !== null && repos.length === 0
                    ? h('div', { className: 'dw-empty', key: 'empty' }, h(DeepWikiIcon), h('div', null, t('table.empty')))
                    : repos === null
                      ? h('div', { className: 'dw-list', key: 'list' }, [0, 1, 2].map(skelRow))
                      : [
                        h('div', { className: 'dw-sec-label', key: 'label' }, t('recent'),
                          repos.length > 3 ? h('button', { className: 'dw-link', onClick: () => setView('all') }, t('history.more', { n: repos.length })) : null),
                        h('div', { className: 'dw-list', key: 'recent' }, recent.map(rowItem)),
                      ],
                ]
              })())),
          settingsOpen && config ? h(SettingsModal, {
            t,
            config,
            inputs,
            setInputs,
            saveConfig,
            busy,
            meta,
            tr: trInfo,
            onClose: () => setSettingsOpen(false),
            onCleanup: (kind) => setModal({ kind }),
          }) : null,
          rowModalProps ? h(Modal, rowModalProps) : null,

        )
        }

        function Modal({ title, text, busy, onCancel, onConfirm, t }) {
          return h('div', { className: 'dw-modal-mask', onMouseDown: onCancel },
            h('div', { className: 'dw-modal', onMouseDown: (e) => e.stopPropagation() },
              h('h3', null, h(WarnIcon), title),
              h('p', null, text),
              h('div', { className: 'dw-modal-row' },
                h('button', { className: 'dw-btn', onClick: onCancel, disabled: busy }, t('act.cancel')),
                h('button', { className: 'dw-btn dw-btn-danger-solid', onClick: onConfirm, disabled: busy },
                  busy ? h('span', null, h('i', { className: 'dw-spin' }), '...') : t('act.confirm')))))
        }

        function SettingsModal({ t, config, inputs, setInputs, saveConfig, busy, meta, tr, onClose, onCleanup }) {
          const ranges = config.ranges || {}
          const field = (key, label) => h('div', { className: 'dw-sfield', key: key },
            h('div', null,
              h('div', { className: 'dw-slabel' }, label),
              h('div', { className: 'dw-snote' }, ranges[key] ? ranges[key][0] + ' - ' + ranges[key][1] : '')),
            h('input', { className: 'dw-sinput', type: 'number', value: inputs[key], onChange: (e) => setInputs((p) => ({ ...p, [key]: e.target.value })) }))
          const selectField = (key, label, note, options) => h('div', { className: 'dw-sfield', key: key },
            h('div', null,
              h('div', { className: 'dw-slabel' }, label),
              note ? h('div', { className: 'dw-snote' }, note) : null),
            h('select', { className: 'dw-sinput dw-ssel', value: inputs[key] == null ? '' : inputs[key], onChange: (e) => setInputs((p) => ({ ...p, [key]: e.target.value })) },
              options.map((o) => h('option', { key: o.value, value: o.value }, o.label))))
          // 处理方式与模型选项来自 /llm-models 的探测结果；旧服务端没有 ai* 字段时退回
          // 0.6 的 translate* 三选项——前端必须能在旧后端上工作（新旧不对称的常态）。
          const legacyTr = !(tr && Array.isArray(tr.aiProviders))
          const trProviders = legacyTr
            ? ((tr && Array.isArray(tr.providers) && tr.providers.length) ? tr.providers : ['auto', 'hosted', 'deepl-free'])
            : tr.aiProviders
          const trKey = legacyTr ? 'translateProvider' : 'aiProvider'
          const trLabel = legacyTr
            ? { auto: t('config.tr.off'), hosted: t('config.tr.ai'), 'deepl-free': t('config.tr.deepl') }
            : { ai: t('config.tr.ai'), deepl: t('config.tr.deepl'), off: t('config.tr.off') }
          const trMode = inputs[trKey] || (legacyTr ? 'auto' : 'ai')
          const trModels = ((tr && tr.models) || []).filter((m) => m && m.provider && m.model)
          const aiNote = (mode) => (mode === 'off' || mode === 'auto')
            ? t('config.tr.offNote')
            : (mode === 'deepl' || mode === 'deepl-free')
              ? (t.lang === 'en' ? t('config.tr.enNote') : (tr && tr.deeplReady ? t('config.tr.deeplOn') : t('config.tr.deeplOff')))
              : (tr && tr.llmReady ? t('config.tr.cache') : t('config.tr.none'))
          const trNote = (legacyTr && t.lang === 'en' && trMode === 'auto') ? t('config.tr.enNote') : aiNote(trMode)
          const modelKey = legacyTr ? 'translateModel' : 'aiModel'
          const timeoutKey = (trMode === 'deepl' || trMode === 'deepl-free') ? 'translateTimeoutMs' : 'aiTimeoutMs'
          const showModel = trMode === 'ai' || trMode === 'hosted'
          const showTimeout = trMode !== 'off' && trMode !== 'auto'
          return h('div', { className: 'dw-modal-mask', onMouseDown: onClose },
            h('div', { className: 'dw-modal dw-modal-wide', onMouseDown: (e) => e.stopPropagation() },
              h('div', { className: 'dw-dhead' },
                h('h2', null, t('settings')),
                h('button', { className: 'dw-ico', onClick: onClose, title: t('settings.close'), 'aria-label': t('settings.close') }, h(XIcon))),
              h('div', { className: 'dw-dbody' },
                field('ttlDays', t('config.ttl')),
                field('pageMaxChars', t('config.pageMax')),
                field('askTimeoutMs', t('config.ask')),
                // 「本地摘录加工」随 LOCAL_EXCERPT_UI 一起撤下；保存逻辑与字段都留着，只是不渲染。
                ...(LOCAL_EXCERPT_UI ? [
                  h('div', { className: 'dw-sep' }),
                  h('div', { className: 'dw-sec-title' }, t('config.tr')),
                  selectField(trKey, t('config.trHow'), trNote, trProviders.map((p) => ({ value: p, label: trLabel[p] || p }))),
                  showModel ? selectField(modelKey, t('config.trModel'), tr && tr.llmReady ? t('config.tr.ok', { n: trModels.length }) : t('config.trModel.tip'), [{ value: 'auto', label: t('config.trModel.auto') }].concat(trModels.map((m) => ({ value: m.provider + '/' + m.model, label: m.provider + '/' + m.modelName })))) : null,
                  showTimeout ? field(timeoutKey, t('config.trTimeout')) : null,
                ] : []),
                h('div', { className: 'dw-dfoot' },
                  h('button', { className: 'dw-primary', disabled: !!busy.config || !config, onClick: saveConfig },
                    busy.config ? h('span', null, h('i', { className: 'dw-spin dw-spin-inv' }), t('config.save')) : t('config.save'))),
                h('div', { className: 'dw-hint' }, t('config.hint', { r: Object.keys(ranges).map((k) => k + ': ' + ranges[k][0] + '-' + ranges[k][1]).join('; ') })),
                h('div', { className: 'dw-sep' }),
                h('div', { className: 'dw-meta-row' },
                  h('span', { className: 'dw-meta-k' }, t('settings.dataDir')),
                  h('span', { className: 'dw-meta-v', title: meta.dataDir || '' }, meta.dataDir || '-')),
                h('div', { className: 'dw-meta-row' },
                  h('span', { className: 'dw-meta-k' }, t('settings.version')),
                  h('span', { className: 'dw-meta-v' }, meta.version ? 'v' + meta.version : '-')),
                h('div', { className: 'dw-sep' }),
                h('div', { className: 'dw-sec-title' }, t('settings.maintenance')),
                h('div', { className: 'dw-maint' },
                  h('button', { className: 'dw-text', disabled: !!busy.cleanup, onClick: () => onCleanup('cleanupExpired') }, t('cleanup.expired')),
                  h('button', { className: 'dw-text dw-text-del', disabled: !!busy.cleanup, onClick: () => onCleanup('cleanupAll') }, t('cleanup.all'))),
                  h(PanelFooter, { t }))))
        }

        const BoundaryBase = (React && React.Component) || class {
          constructor(props) { this.props = props; this.state = {} }
          setState(patch) { this.state = { ...this.state, ...patch } }
        }

        class PanelBoundary extends BoundaryBase {
          static getDerivedStateFromError(error) { return { error } }
          render() {
            if (this.state && this.state.error) {
              const t = this.props && this.props.t
              const text = t ? t('err.internal', { msg: String((this.state.error && this.state.error.message) || this.state.error) }) : String(this.state.error)
              return h('div', { className: 'dw-panel' }, h('div', { className: 'dw-msg dw-msg-error' }, text))
            }
            return this.props.children
          }
        }

        function PanelWithBoundary(props) {
          return h(PanelBoundary, props, h(Panel, props))
        }

        return {
          inject: ['slots', 'locale'],
          dictionaries: { zh: ZH, en: EN },
          __components: { SettingsModal: SettingsModal, PanelFooter: PanelFooter, BriefCard: BriefCard, BriefAsk: BriefAsk, BriefAskHistory: BriefAskHistory },
          __internals: { parseRepo: parseRepo, mdBlocks: mdBlocks, mdInline: mdInline, normalizeBriefData: normalizeBriefData, BRIEF_SOURCE_KEY: BRIEF_SOURCE_KEY, LOCAL_EXCERPT_UI: LOCAL_EXCERPT_UI, normalizeBriefSource: normalizeBriefSource, briefLoadingKey: briefLoadingKey, readBriefSource: readBriefSource, writeBriefSource: writeBriefSource, briefRequestBody: briefRequestBody, QA_STORE_PREFIX: QA_STORE_PREFIX, QA_MAX: QA_MAX, QA_TTL_DAYS: QA_TTL_DAYS, readQaHistory: readQaHistory, writeQaHistory: writeQaHistory, purgeQaHistory: purgeQaHistory, clearQaHistory: clearQaHistory, normalizeQaItem: normalizeQaItem, qaDrafts: qaDrafts },
          apply(ctx) {
            // Re-activation (plugin toggle) can hand us a ctx whose services
            // are not mounted yet: ctx.effect may be absent and reading
            // ctx.locale may throw. Never let that abort apply() — otherwise
            // the slot registrations below are skipped and the panel stays
            // gone until a full page reload. (one-pack guards the same reads.)
            if (ctx && typeof ctx.effect === 'function') {
              ctx.effect(() => ensureStyles(), 'deepwiki: styles')
            }
            let locale = null
            try {
              locale = ctx && ctx.locale != null ? ctx.locale : null
            } catch {
              locale = null
            }
            if (locale) registerDictionary(locale)
            const t = makeT(locale)
            ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
              name: 'sidebar.panellist', id: 'deepwiki', order: 30, label: () => t('nav'), locale: NS, inject: () => ({ t }),
            }, DeepWikiIcon))
            ctx.slots.inject('main', () => ctx.slots.register({
              name: 'main', key: 'deepwiki', locale: NS, inject: () => ({ t }),
            }, PanelWithBoundary))
          },
        }
      },
    })
  } catch (error) {
    if (!/duplicate factory registration/i.test(String((error && error.message) || error))) throw error
  }
})()
