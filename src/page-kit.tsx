// What Academy's own pages are drawn with. The list and the builders use the host's kit;
// a quiz, a deck, a course, its scores, and a result take Bible Academy's look (Academy REQ36),
// a surface of the plugin's own, styled only with the page's tokens so a theme holds.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import { Button, Notice, SaveActions, SaveNotice, SkeletonBar, Stack, useCrumbs, useDirty, useFileChanges, usePluginHost, type Crumb, type Dirty, type PluginHost } from 'eidosmd/page';

export const CSS = `
.qz { width: 100%; max-width: 880px; margin: 0 auto; padding: 4px 0 56px; font-size: var(--text-body); line-height: 1.6; color: var(--color-fg); }
.qz a { color: inherit; text-decoration: none; }
.qz a.qz-link { color: var(--color-accent); }
.qz a.qz-link:hover { text-decoration: underline; }
.qz-eyebrow { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 4px; color: var(--color-muted) !important; font-size: var(--text-sm); }
a.qz-eyebrow:hover { color: var(--color-accent) !important; }
.qz-eyebrow + .qz-eyebrow { margin-left: 8px; }
.qz-h1 { margin: 0; font-size: var(--text-4xl); font-weight: 600; line-height: 1.25; }
.qz-h1 span { color: var(--color-accent); }
.qz-h2 { margin: 26px 0 10px; font-size: var(--text-xl); font-weight: 600; }
.qz-card { min-width: 0; padding: 14px 16px; background: var(--color-raised); border: 1px solid var(--color-line); border-radius: var(--radius-xl); }
.qz-loading { box-sizing: border-box; padding: 18px 12px; }
.qz-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.qz-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
/* the kit's small button, for a link or a button of the plugin's own */
.qz-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; box-sizing: border-box; height: 28px; padding: 0 10px; border: 1px solid var(--color-accent); border-radius: var(--radius-control); background: var(--color-accent); color: var(--color-on-accent) !important; font: inherit; font-size: var(--text-sm); line-height: 1; text-decoration: none !important; white-space: nowrap; cursor: pointer; }
.qz-btn:hover { background: var(--color-accent-strong); border-color: var(--color-accent-strong); }
.qz-btn.secondary { border-color: var(--color-line); background: var(--color-raised); color: var(--color-fg) !important; }
.qz-btn.secondary:hover:not(:disabled) { border-color: var(--color-line-strong); background: var(--color-hover); }
/* on a card a dark theme may draw its lines in the card's own color, which would leave a button no edge */
.qz-card .qz-btn.secondary, td .qz-btn.secondary { border-color: color-mix(in srgb, var(--color-line-strong) 70%, transparent); }
[data-touch] .qz-btn { height: 44px; padding: 0 14px; font-size: var(--text-base); }
.qz-btn:disabled { opacity: .5; cursor: default; }
.qz-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.qz-badge { display: inline-flex; align-items: center; gap: 4px; box-sizing: border-box; height: 22px; padding: 0 8px; border: 1px solid var(--color-line-strong); border-radius: 999px; color: var(--color-muted); font-size: var(--text-sm); line-height: 1; white-space: nowrap; }
.qz-badge.accent { border-color: transparent; background: var(--color-accent-soft); color: var(--color-accent); }
.qz-badge.good { border-color: transparent; background: color-mix(in srgb, var(--color-ok) 14%, transparent); color: var(--color-fg); }
.qz-progress { height: 6px; margin: 10px 0 4px; overflow: hidden; border-radius: 999px; background: color-mix(in srgb, var(--color-line-strong) 55%, transparent); }
.qz-progress > div { height: 100%; border-radius: 999px; background: var(--color-accent); }
.qz-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin: 0 0 12px; }
.qz-stat { padding: 14px 16px; background: var(--color-raised); border: 1px solid var(--color-line); border-radius: var(--radius-xl); }
.qz-stat.hero { border-color: color-mix(in srgb, var(--color-accent) 50%, transparent); background: var(--color-accent-soft); }
.qz-stat.hero .qz-stat-value { color: var(--color-accent); }
.qz-stat-label { color: var(--color-muted); font-size: var(--text-sm); }
.qz-stat-value { margin: 4px 0 2px; font-size: var(--text-3xl); font-weight: 600; line-height: 1.25; font-variant-numeric: tabular-nums; }
.qz-stat-sub { color: var(--color-muted); font-size: var(--text-sm); }
.qz-up { color: var(--color-ok); font-weight: 600; }
.qz-down { color: var(--color-error); font-weight: 600; }
.qz-muted { color: var(--color-muted); }
.qz-small { font-size: var(--text-sm); }
.qz-prompt { margin: 20px 0; font-size: var(--text-4xl); font-weight: 700; line-height: 1.35; letter-spacing: -.02em; white-space: pre-wrap; }
.qz-option { display: block; width: 100%; min-height: 44px; margin-bottom: 8px; padding: 12px 16px; border: 1px solid var(--color-line); border-radius: var(--radius-xl); background: var(--color-raised); color: var(--color-fg); font: inherit; line-height: 1.45; text-align: left; cursor: pointer; }
.qz-option-why { display: block; margin-top: 4px; color: var(--color-muted); font-size: var(--text-sm); font-weight: 400; }
.qz-option-why-edit { margin: -2px 30px 10px 24px; }
.qz-option:hover:not(:disabled) { border-color: var(--color-accent); background: var(--color-hover); }
.qz-option:disabled { cursor: default; }
.qz-option.on, .qz-option.on:hover:not(:disabled) { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: 0 0 0 1px var(--color-accent); }
.qz-option.correct { border-color: var(--color-ok); background: color-mix(in srgb, var(--color-ok) 12%, transparent); }
.qz-option.wrong { border-color: var(--color-error); background: color-mix(in srgb, var(--color-error) 12%, transparent); }
.qz-feedback { margin: 18px 0; padding: 12px 16px; border-left: 3px solid var(--color-line); border-radius: 0 12px 12px 0; background: var(--color-raised); white-space: pre-wrap; }
.qz-feedback.correct { border-left-color: var(--color-ok); }
.qz-feedback.wrong { border-left-color: var(--color-error); }
.qz-hero { padding: 34px 20px; text-align: center; }
.qz-score { margin: 10px 0; color: var(--color-accent); font-size: 88px; font-weight: 800; line-height: 1; letter-spacing: -.05em; font-variant-numeric: tabular-nums; }
.qz-review { padding: 14px 0; border-top: 1px solid var(--color-line); }
.qz-yes { color: var(--color-ok); font-weight: 700; }
.qz-no { color: var(--color-error); font-weight: 700; }
button.qz-rowlink { padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 500; text-align: left; cursor: pointer; }
button.qz-rowlink:hover { color: var(--color-accent); }
.qz-tabs { display: flex; gap: 2px; margin-bottom: 18px; overflow: auto hidden; box-shadow: inset 0 -1px 0 var(--color-line); font-size: var(--text-base); }
.qz-tab { padding: 8px 12px; border-bottom: 2px solid transparent; color: var(--color-muted) !important; white-space: nowrap; }
.qz-tab:hover { color: var(--color-fg) !important; }
.qz-tab[aria-current] { border-color: var(--color-accent); color: var(--color-fg) !important; }
.qz-props { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 6px 0; align-items: start; margin: 18px 0 22px; font-size: var(--text-base); }
.qz-props dt { color: var(--color-muted); line-height: 28px; }
.qz-props dd { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; min-height: 28px; margin: 0; }
/* every control in the list of properties is one height */
.qz-props dd > [data-slot=select] { width: 220px; }
.qz-props dd [aria-haspopup=listbox], .qz-props dd input { box-sizing: border-box; height: 28px; padding-top: 0; padding-bottom: 0; font-size: var(--text-base); }
.qz-props dd .qz-pill { box-sizing: border-box; height: 28px; padding: 0 10px; border-color: var(--color-line); border-radius: var(--radius-control); background: var(--color-raised); font-size: var(--text-base); }
.qz-props dd .qz-user { padding-left: 6px; }
.qz-props dd .qz-avatar, .qz-who .qz-avatar { width: 18px; height: 18px; }
.qz-who { display: inline-flex; align-items: center; gap: 6px; }
.qz-pill { display: inline-flex; align-items: center; gap: 4px; max-width: 280px; height: 22px; padding: 0 8px; overflow: hidden; border: 1px solid var(--color-line-strong); border-radius: 11px; background: none; color: inherit; font-size: var(--text-sm); white-space: nowrap; text-overflow: ellipsis; }
.qz-pill button { padding: 0; border: 0; background: none; color: var(--color-muted); font: inherit; cursor: pointer; }
.qz-pill button:hover { color: var(--color-fg); }
.qz-add { display: inline-flex; align-items: center; min-width: max-content; border-radius: var(--radius-md); color: var(--color-faint); font-size: var(--text-base); cursor: pointer; }
.qz-add:hover { background: var(--color-hover); color: var(--color-fg); }
.qz-add [aria-haspopup=listbox] { padding: 1px 6px; border-color: transparent; background: transparent; color: inherit; }
.qz-add [aria-haspopup=listbox]:hover { border-color: var(--color-line); }
.qz-help { display: inline-flex; vertical-align: -2px; color: var(--color-faint); cursor: help; }
.qz-help:hover, .qz-help:focus-visible { color: var(--color-fg); }
.qz-user { padding-left: 3px; }
.qz-avatar { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: var(--color-accent-soft); color: var(--color-accent-strong); font-size: var(--text-3xs); font-weight: 700; }
.qz-me { color: var(--color-accent-strong); font-weight: 600; }
.qz-bars { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; align-items: end; height: 150px; }
.qz-bar { display: flex; flex-direction: column; justify-content: flex-end; gap: 4px; height: 100%; color: var(--color-muted); font-size: var(--text-sm); text-align: center; }
.qz-bar i { display: block; min-height: 2px; border-radius: 4px 4px 0 0; background: var(--color-line-strong); }
.qz-bar.mine { color: var(--color-fg); font-weight: 600; }
.qz-bar.mine i { background: var(--color-accent); }
.qz-barlabels { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--color-line); color: var(--color-muted); font-size: var(--text-sm); text-align: center; }
.qz-barlabels .mine { color: var(--color-accent); font-weight: 600; }
.qz-move { display: inline-flex; flex-direction: column; gap: 2px; }
.qz-move button { display: flex; align-items: center; justify-content: center; width: 24px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: none; color: var(--color-muted); cursor: pointer; }
.qz-move button:hover:not(:disabled) { background: var(--color-hover); color: var(--color-fg); }
.qz-move button:disabled { opacity: .3; cursor: default; }
.qz-quiz { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 8px; }
.qz-builder { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; }
/* a long list scrolls on its own, held beside the question open */
.qz-qlist { position: sticky; top: 12px; flex: 1 1 250px; max-width: 320px; max-height: calc(100vh - 120px); overflow-y: auto; overscroll-behavior: contain; border: 1px solid var(--color-line); border-radius: var(--radius-xl); }
.qz-qrow { display: flex; gap: 8px; width: 100%; padding: 8px 10px; border: 0; border-bottom: 1px solid var(--color-line); background: none; color: inherit; font: inherit; font-size: var(--text-sm); text-align: left; cursor: pointer; }
.qz-qrow:last-child { border-bottom: 0; }
.qz-qrow:hover { background: var(--color-hover); }
.qz-qrow[aria-current] { background: var(--color-accent-soft); }
.qz-qrow span:last-child { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.qz-qform { display: flex; flex: 999 1 420px; flex-direction: column; gap: 14px; min-width: 0; max-width: 720px; }
.qz-label { display: block; margin-bottom: 4px; color: var(--color-muted); font-size: var(--text-sm); }
.qz-key { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; }
.qz-key input[type=radio] { flex: none; width: 16px; height: 16px; accent-color: var(--color-ok); }
.qz-aux { padding: 0 12px 12px; font-size: var(--text-base); }
.qz-enroll { margin-bottom: 18px; }
.qz-head-actions { display: inline-flex; flex: none; align-items: center; gap: 6px; }
.qz-qrow span.qz-badge:last-child { display: inline-flex; flex: none; align-self: flex-start; }
.qz-qrow .qz-clamp { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.qz-flash { display: flex; flex-direction: column; justify-content: center; gap: 14px; width: 100%; min-height: 300px; margin-top: 18px; padding: 36px 40px; color: var(--color-fg); font: inherit; text-align: center; cursor: pointer; }
.qz-flash:disabled { cursor: default; }
.qz-flash:hover:not(:disabled) { border-color: var(--color-accent); }
.qz-flash-front { font-size: var(--text-4xl); font-weight: 700; line-height: 1.35; letter-spacing: -.02em; white-space: pre-wrap; }
.qz-flash-back { font-size: var(--text-xl); line-height: 1.5; white-space: pre-wrap; }
.qz-flash-rule { display: block; height: 1px; margin: 6px 25%; background: var(--color-line); }
.qz-flash-preview { padding: 14px 16px; text-align: center; }
.qz-flash-preview .qz-label { text-align: left; }
.qz-flash-preview .qz-flash-front { font-size: var(--text-xl); }
.qz-grades { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 18px; }
.qz-grades .qz-option { display: flex; flex-direction: column; align-items: center; gap: 2px; margin: 0; text-align: center; }
.qz-quiet-link { padding: 0; border: 0; background: none; font: inherit; cursor: pointer; }
.qz-quiet-link:hover { color: var(--color-fg); text-decoration: underline; }
.qz-pre { margin: 8px 0 0; padding: 8px 10px; overflow-x: auto; border-radius: var(--radius-md); background: var(--color-raised); font-family: var(--font-mono); font-size: var(--text-sm); white-space: pre; }
.qz-inline { display: block; width: 100%; margin: -2px -6px; padding: 2px 6px; box-sizing: content-box; border: 0; border-radius: var(--radius-md); background: none; color: inherit; font: inherit; letter-spacing: inherit; line-height: inherit; text-align: left; white-space: pre-wrap; cursor: text; }
.qz-inline:hover { background: var(--color-hover); }
.qz-inline-empty { color: var(--color-faint); }
.qz-inline-field { display: block; width: 100%; margin-top: -2px; margin-bottom: 4px; margin-left: -6px; padding: 2px 6px; box-sizing: content-box; border: 0; border-radius: var(--radius-md); outline: 2px solid var(--color-accent); background: var(--color-raised); color: var(--color-fg); font-family: inherit; resize: vertical; }
.qz-course-description { margin: 0 0 14px; line-height: 1.6; }
.qz-menu { position: fixed; z-index: 1000; min-width: 180px; padding: 4px; border: 1px solid var(--color-line); border-radius: var(--radius-lg); background: var(--color-raised); box-shadow: var(--shadow-popover); font-size: var(--text-base); white-space: nowrap; }
.qz-menu button { display: block; width: 100%; padding: 6px 10px; border: 0; border-radius: var(--radius-md); background: none; color: var(--color-fg); font: inherit; text-align: left; cursor: pointer; }
.qz-menu button:hover, .qz-menu button:focus-visible { background: var(--color-hover); outline: none; }
.qz-menu button[data-danger] { color: var(--color-error); }
.qz-menu button:disabled { color: var(--color-muted); cursor: default; }
.qz-menu button:disabled:hover { background: none; }
.qz-menu button small { display: block; max-width: 260px; color: var(--color-faint); font-size: var(--text-sm); white-space: normal; }
.qz-menu hr { height: 1px; margin: 4px 0; border: 0; background: var(--color-line); }
.qz-home-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr)); gap: 16px; margin-bottom: 20px; }
.qz-home-card { display: flex; flex-direction: column; box-sizing: border-box; min-height: 200px; padding: 16px 18px; font-size: var(--text-base); }
.qz-home-card > header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.qz-home-card h2 { margin: 0; font-size: var(--text-base); font-weight: 600; }
.qz-home-title { display: block; color: var(--color-fg); font-size: var(--text-md); font-weight: 500; text-decoration: none; }
.qz-home-title:hover { text-decoration: underline; }
.qz-home-foot { display: flex; align-items: center; gap: 6px; margin-top: auto; padding-top: 16px; }
.qz-todo { display: flex; align-items: center; gap: 12px; min-height: 52px; border-top: 1px solid color-mix(in srgb, var(--color-line-strong) 45%, transparent); }
.qz-todo > span { flex: 1; min-width: 0; }
.qz-meter { display: flex; align-items: center; gap: 8px; min-width: 150px; }
.qz-meter > .qz-progress { flex: 1; margin: 0; }
.qz-meter > span { min-width: 76px; color: var(--color-muted); font-size: var(--text-sm); font-variant-numeric: tabular-nums; white-space: nowrap; }
.qz-listbar { margin-bottom: 10px; }
.qz-cell-title { color: var(--color-fg); font-weight: 500; text-decoration: none; }
.qz-cell-title:hover { text-decoration: underline; }
.qz-home-tabs button { border-width: 0 0 2px; background: none; font: inherit; cursor: pointer; }
.qz-home-tabs .qz-tab[aria-selected=true] { border-color: var(--color-accent); color: var(--color-fg) !important; }
.qz-home-tabs .qz-tab span { margin-left: 6px; color: var(--color-faint); font-family: var(--font-mono); font-size: var(--text-xs); }
.qz-practice { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.qz-practice .qz-actions { margin: 0; }
.qz-start { display: flex; flex-direction: column; gap: 16px; max-width: 760px; }
.qz-start-title { margin: 0 0 4px; font-size: var(--text-2xl); font-weight: 600; }
.qz-steps { display: flex; align-items: center; gap: 2px; margin: 0; padding: 0; overflow-x: auto; list-style: none; }
.qz-steps li { display: flex; flex: none; align-items: center; gap: 2px; }
.qz-steps li + li::before { content: ""; width: 18px; height: 1px; background: var(--color-line-strong); }
.qz-steps button { display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px 0 5px; border: 0; border-radius: 999px; background: none; color: var(--color-faint); font: inherit; font-size: var(--text-base); }
.qz-steps button:not(:disabled) { cursor: pointer; }
.qz-steps button:not(:disabled):hover { background: var(--color-hover); }
.qz-steps li[data-state=done] button { color: var(--color-muted); }
.qz-steps li[data-state=here] button { background: var(--color-accent-soft); color: var(--color-fg); font-weight: 600; }
.qz-step-mark { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border: 1px solid var(--color-line-strong); border-radius: 50%; font-size: var(--text-xs); font-weight: 600; }
.qz-steps li[data-state=done] .qz-step-mark { border-color: var(--color-accent); color: var(--color-accent); }
.qz-steps li[data-state=here] .qz-step-mark { border-color: var(--color-accent); background: var(--color-accent); color: var(--color-on-accent); }
.qz-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
.qz-tile { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 14px; border: 1px solid var(--color-line); border-radius: var(--radius-xl); background: var(--color-raised); color: var(--color-fg); font: inherit; text-align: left; cursor: pointer; }
.qz-tile:hover:not(:disabled) { border-color: var(--color-line-strong); background: var(--color-hover); }
.qz-tile[aria-checked=true], .qz-tile[aria-checked=true]:hover { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: 0 0 0 1px var(--color-accent); }
.qz-tile:disabled { opacity: .5; cursor: default; }
.qz-minibar { width: 90px; height: 6px; margin: 4px 0 0; }
.qz-attempts-row td { padding: 0 6px 10px 34px; }
.qz-attempt { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: baseline; padding: 4px 0; font-size: var(--text-sm); }
.qz-attempt > span:first-child { min-width: 64px; color: var(--color-muted); }
.qz-attempt button { padding: 0; border: 0; background: none; color: var(--color-accent); font: inherit; cursor: pointer; }
.qz-attempt button:hover { text-decoration: underline; }
button.qz-toggle { display: inline-flex; gap: 4px; padding: 0; border: 0; background: none; color: var(--color-accent); font: inherit; cursor: pointer; }
.qz-faint { color: var(--color-faint); }
.qz-block { display: block; }
.qz-qrow span.qz-qtext:last-child { display: block; flex: 1; min-width: 0; -webkit-line-clamp: unset; }
.qz-one { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
button.qz-add { padding: 2px 8px; border: 1px dashed var(--color-line-strong); background: none; font: inherit; font-size: var(--text-sm); }
.qz-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.qz-check { display: inline-flex; gap: 6px; align-items: flex-start; font-size: var(--text-sm); cursor: pointer; }
.qz-check input { flex: none; width: 15px; height: 15px; margin-top: 3px; accent-color: var(--color-accent); }
.qz-key input[type=checkbox] { flex: none; width: 16px; height: 16px; accent-color: var(--color-ok); }
.qz-picker { padding: 12px 14px; border: 1px solid var(--color-line); border-radius: var(--radius-xl); background: var(--color-raised); }
.qz-take { max-width: 1040px; padding-top: 32px; }
.qz-take .qz-prompt { margin: 40px 0 32px; }
.qz-context { margin: -18px 0 28px; color: var(--color-muted); white-space: pre-wrap; }
.qz-figure { margin: 0 0 28px; }
.qz-figure img { display: block; max-width: 100%; max-height: 420px; border: 1px solid var(--color-line); border-radius: var(--radius-2xl); }
.qz-tf { display: grid; max-width: 520px; grid-template-columns: 1fr 1fr; gap: 14px; }
.qz-tf .qz-option { margin-bottom: 0; text-align: center; font-weight: 700; }
.qz-opt { display: flex; gap: 12px; align-items: flex-start; }
.qz-box { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 18px; height: 18px; margin-top: 3px; border: 1.5px solid var(--color-line-strong); border-radius: 5px; font-size: 12px; font-weight: 800; line-height: 1; }
.qz-box.on { border-color: var(--color-accent); background: var(--color-accent); color: var(--color-on-accent); }
.qz-row-item { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; padding: 12px 16px; border: 1px solid var(--color-line); border-radius: var(--radius-3xl); background: var(--color-raised); }
.qz-row-item.correct { border-color: var(--color-ok); background: color-mix(in srgb, var(--color-ok) 12%, transparent); }
.qz-row-item.wrong { border-color: var(--color-error); background: color-mix(in srgb, var(--color-error) 12%, transparent); }
.qz-n { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 50%; background: var(--color-hover); color: var(--color-muted); font-size: var(--text-sm); font-weight: 700; }
.qz-grow { flex: 1; min-width: 0; }
.qz-move { display: inline-flex; gap: 4px; }
.qz-local-mark { display: inline-flex; flex: none; align-items: center; margin-left: auto; color: var(--color-muted); }
.qz-local-mark + * { margin-left: 6px; }
.qz-chip-local { display: inline-flex; gap: 6px; align-items: center; }
.qz-row-item.qz-sortable { cursor: grab; user-select: none; }
.qz-row-item.qz-held { border-color: var(--color-accent); box-shadow: var(--shadow-popover); cursor: grabbing; }
.qz-grip { flex: none; padding: 4px 2px; color: var(--color-muted); font-size: var(--text-lg); line-height: 1; touch-action: none; cursor: grab; }
.qz-input, .qz-area, .qz-select { width: 100%; border: 1px solid var(--color-line); border-radius: var(--radius-2xl); background: var(--color-raised); color: var(--color-fg); font: inherit; }
.qz-input { height: 52px; padding: 0 16px; font-size: var(--text-lg); }
.qz-input.correct { border-color: var(--color-ok); background: color-mix(in srgb, var(--color-ok) 12%, transparent); }
.qz-input.wrong { border-color: var(--color-error); background: color-mix(in srgb, var(--color-error) 12%, transparent); }
.qz-area { display: block; min-height: 180px; padding: 14px 18px; line-height: 1.55; resize: vertical; }
.qz-select { width: auto; min-width: 220px; height: 40px; padding: 0 10px; }
.qz-pending { margin: 24px 0; padding: 16px 20px; border: 1px solid var(--color-line); border-radius: var(--radius-2xl); background: var(--color-raised); }
.qz-h3 { margin: 14px 0 4px; font-size: var(--text-base); font-weight: 700; }
.qz-score-of { margin-left: .1em; color: var(--color-muted); font-size: 40px; letter-spacing: -.02em; }
.qz-lines { white-space: pre-line; }
.qz-pts { display: inline-flex; overflow: hidden; border: 1px solid var(--color-line); border-radius: var(--radius-xl); }
.qz-pts button { min-width: 44px; height: 44px; border: 0; border-right: 1px solid var(--color-line); background: var(--color-raised); color: var(--color-fg); font: inherit; font-weight: 700; cursor: pointer; }
.qz-pts button:last-child { border-right: 0; }
.qz-pts button.on { background: var(--color-accent); color: var(--color-on-accent); }
.qz-suggest { margin-top: 12px; padding: 12px 16px; border: 1px solid color-mix(in srgb, var(--color-accent) 40%, transparent); border-radius: var(--radius-2xl); background: var(--color-accent-soft); }
.qz-answer { padding: 12px 16px; border: 1px solid var(--color-line); border-radius: var(--radius-2xl); background: var(--color-raised); white-space: pre-wrap; }
button.qz-link { padding: 0; border: 0; background: none; color: var(--color-accent); font: inherit; font-weight: 500; cursor: pointer; }
.qz-one { max-width: 420px; }
.qz-edit { display: grid; grid-template-columns: minmax(240px, 300px) minmax(0, 1fr); gap: 16px; align-items: start; }
/* the questions and the quiz's settings stay in view while a long question scrolls */
.qz-edit-side { position: sticky; top: 12px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.qz-edit-main { min-width: 0; }
.qz-panel { min-width: 0; overflow: clip; border: 1px solid var(--color-line); border-radius: var(--radius-xl); background: var(--color-raised); }
.qz-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding: 8px 14px; border-bottom: 1px solid var(--color-line); }
.qz-panel-title { font-size: var(--text-sm); font-weight: 600; }
.qz-panel-foot { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-top: 1px solid var(--color-line); }
.qz-plist { max-height: calc(100vh - 380px); min-height: 120px; overflow-y: auto; overscroll-behavior: contain; }
.qz-plist .qz-qrow { align-items: flex-start; padding: 9px 12px; }
.qz-plist .qz-qrow[aria-current] { box-shadow: inset 3px 0 0 var(--color-accent); }
.qz-qnum { display: inline-flex; flex: none; align-items: center; justify-content: center; min-width: 22px; height: 22px; margin-top: 1px; border-radius: 6px; background: var(--color-hover); color: var(--color-muted); font-size: var(--text-xs); font-weight: 700; font-variant-numeric: tabular-nums; }
.qz-qrow[aria-current] .qz-qnum { background: var(--color-accent); color: var(--color-on-accent); }
.qz-addq { width: 100%; min-height: 36px; padding: 6px 10px; border: 1px dashed var(--color-line-strong); border-radius: var(--radius-lg); background: none; color: var(--color-fg); font: inherit; font-size: var(--text-sm); font-weight: 600; cursor: pointer; }
.qz-addq:hover:not(:disabled) { border-color: var(--color-accent); background: var(--color-accent-soft); color: var(--color-accent); }
.qz-addq:disabled { opacity: .45; cursor: default; }
.qz-gen { display: flex; align-items: center; gap: 6px; }
.qz-gen > :last-child { flex: 1; }
.qz-gen [data-slot=button] { width: 100%; }
.qz-gen-count { flex: none; width: 64px; }
.qz-settings { display: flex; flex-direction: column; gap: 12px; padding: 12px 14px; }
.qz-edit-head { justify-content: flex-start; flex-wrap: wrap; padding: 8px 10px 8px 16px; }
.qz-edit-num { font-weight: 700; white-space: nowrap; }
.qz-edit-type { flex: 0 1 190px; min-width: 150px; }
.qz-edit-tools { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
.qz-edit-body { display: flex; flex-direction: column; }
.qz-sec { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-bottom: 1px solid var(--color-line); }
.qz-sec:last-child { border-bottom: 0; }
.qz-sec-title { color: var(--color-faint); font-size: var(--text-xs); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.qz-extras { display: flex; flex-wrap: wrap; gap: 8px; }
.qz-extras > div { flex: 1 1 100%; }
.qz-extras > div:has(> button.qz-add) { flex: none; }
/* Save stays in reach at the foot of the window however long the question */
.qz-edit-foot { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px 10px 16px; border-top: 1px solid var(--color-line); background: var(--color-raised); }
.qz-edit-empty { display: flex; align-items: center; justify-content: center; min-height: 220px; padding: 24px; text-align: center; }
.qz-grade { display: flex; flex-direction: column; gap: 10px; max-width: 760px; }
.qz-grade-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.qz-grade-head button { color: var(--color-accent); }
.qz-grade-card { display: flex; flex-direction: column; gap: 14px; }
.qz-grade-who { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.qz-grade-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding-top: 14px; border-top: 1px solid var(--color-line); }
@media (max-width: 760px) { .qz-edit { grid-template-columns: 1fr; } .qz-edit-side { position: static; } .qz-plist { max-height: 280px; } }
@media (max-width: 640px) { .qz-tf, .qz-two { grid-template-columns: 1fr; } .qz-select { width: 100%; min-width: 0; } .qz-row-item { flex-wrap: wrap; } .qz-take { padding-top: 12px; } }
@media (max-width: 760px) { .qz-score { font-size: 68px; } .qz-prompt { font-size: var(--text-2xl); } .qz-qlist { position: static; max-width: none; max-height: 320px; } }
`;

// The way back over the page. Eidos MD 0.18 has no useCrumbs and reads the way back from the address instead.
export function useTrail(trail: Crumb[] | null): void {
  useCrumbs?.(trail);
}

export const Q = (value: string): string => encodeURIComponent(value);

export function pageHref(host: PluginHost, path: string): string {
  return host.hrefs.page(path);
}

export const studyHref = (host: PluginHost, query: Record<string, string>): string => `${pageHref(host, 'study')}?${new URLSearchParams(query).toString()}`;

export function Link({ to, className, children, ...rest }: { to: string; className?: string; children: ReactNode; [key: string]: unknown }): JSX.Element {
  const host = usePluginHost();
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        host.navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

export function Surface({ children }: { children: ReactNode }): JSX.Element {
  return (
    <>
      <style>{CSS}</style>
      {children}
    </>
  );
}

export const asPercent = (fraction: number | null | undefined): string => (fraction === null || fraction === undefined ? '-' : `${Math.round(fraction * 100)}%`);

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Change between two fractions, in percentage points, as the Academy says it; `same` is said when there is none.
export function Delta({ change, suffix, same }: { change: number | null | undefined; suffix: string; same: string }): JSX.Element | null {
  if (change === null || change === undefined) return null;
  const points = Math.round(change * 100);
  if (points === 0) return <span>{same}</span>;
  return (
    <span>
      <span className={points > 0 ? 'qz-up' : 'qz-down'}>
        {points > 0 ? '+' : '−'}
        {Math.abs(points)}
      </span>{' '}
      {suffix}
    </span>
  );
}

export function Stat({ label, value, sub, hero }: { label: string; value: ReactNode; sub?: ReactNode; hero?: boolean }): JSX.Element {
  return (
    <div className={`qz-stat${hero ? ' hero' : ''}`}>
      <div className="qz-stat-label">{label}</div>
      <div className="qz-stat-value">{value}</div>
      {sub !== undefined && <div className="qz-stat-sub">{sub}</div>}
    </div>
  );
}

// What a heading means, behind a ? (the design system's HelpMark, which the kit does not hand a plugin yet).
export function HelpMark({ tip }: { tip: string }): JSX.Element {
  return (
    <span className="qz-help" tabIndex={0} role="img" aria-label={tip} data-tip={tip} data-tip-pos="right" data-tip-now="">
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" />
        <path d="M6.2 6.2a1.9 1.9 0 1 1 2.7 1.7c-.6.3-.9.7-.9 1.3M8 11.6h.01" />
      </svg>
    </span>
  );
}

const initialsOf = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');

// A person as the page's own pills draw one: their initials in a round mark, then their name, in the accent when it is you.
export function UserPill({ alias, name, children }: { alias: string; name?: string | null | undefined; children?: ReactNode }): JSX.Element {
  const host = usePluginHost();
  const shown = name ?? alias;
  const me = host.user?.alias === alias;
  return (
    <span className="qz-pill qz-user" title={`@${alias}`}>
      <span className="qz-avatar" aria-hidden="true">
        {initialsOf(shown)}
      </span>
      <span className={me ? 'qz-me' : undefined}>{shown}</span>
      {children}
    </span>
  );
}

// A person in a table's cell: the same mark and name, with no pill around them.
export function Who({ alias, name }: { alias: string; name: string | null }): JSX.Element {
  const shown = name ?? alias;
  return (
    <span className="qz-who" title={`@${alias}`}>
      <span className="qz-avatar" aria-hidden="true">
        {initialsOf(shown)}
      </span>
      {shown}
    </span>
  );
}

// How far through something a person is: a bar, and the count beside it.
export function Meter({ done, of, label }: { done: number; of: number; label: string }): JSX.Element {
  return (
    <span className="qz-meter">
      <span className="qz-progress" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={of} aria-label={label}>
        <div style={{ width: `${(done / Math.max(1, of)) * 100}%` }} />
      </span>
      <span>{label}</span>
    </span>
  );
}

export interface MenuEntry {
  label: string;
  run: () => void | Promise<void>;
  danger?: boolean;
  // a line before it, setting its group apart
  rule?: boolean;
  // why it can't be picked now, said under it
  disabled?: string;
}

// A row's menu at the pointer, as the page's own is (the kit does not hand a plugin its RowMenu yet).
// `fromRight` sets its right edge at `x`. It closes on a pick, a press outside it, or Escape, and the arrow keys walk it.
export function ContextMenu({ x, y, items, onClose, fromRight = false }: { x: number; y: number; items: MenuEntry[]; onClose: () => void; fromRight?: boolean }): JSX.Element {
  const held = useRef<HTMLDivElement>(null);
  // measured at the left edge, where nothing narrows it, then moved before it is seen
  const [at, setAt] = useState({ x: 4, y });
  useLayoutEffect(() => {
    const box = held.current?.getBoundingClientRect();
    if (!box) return;
    // kept on the screen, whichever corner of it the press was in
    const left = fromRight ? x - box.width : x;
    setAt({ x: Math.max(4, Math.min(left, window.innerWidth - box.width - 4)), y: Math.max(4, Math.min(y, window.innerHeight - box.height - 4)) });
    held.current?.querySelector('button')?.focus();
  }, [x, y, fromRight]);
  useEffect(() => {
    const press = (event: MouseEvent): void => {
      if (!held.current?.contains(event.target as Node)) onClose();
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const rows = [...(held.current?.querySelectorAll('button') ?? [])];
      const from = rows.indexOf(document.activeElement as HTMLButtonElement);
      rows[(from + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
    };
    window.addEventListener('mousedown', press);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', press);
      window.removeEventListener('keydown', key);
    };
  }, [onClose]);
  return (
    <div ref={held} className="qz-menu" role="menu" style={{ left: at.x, top: at.y }} onContextMenu={(event) => event.preventDefault()}>
      {items.map((item) => (
        <div key={item.label}>
          {item.rule && <hr />}
          <button
            type="button"
            role="menuitem"
            data-danger={item.danger || undefined}
            disabled={item.disabled !== undefined}
            onClick={() => {
              onClose();
              void item.run();
            }}
          >
            {item.label}
            {item.disabled && <small>{item.disabled}</small>}
          </button>
        </div>
      ))}
    </div>
  );
}

export function LaptopMark(): JSX.Element {
  const { t } = usePluginHost();
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={t('local')}>
      <path d="M5 6h14v10H5zM3 19h18" />
    </svg>
  );
}

export function Loading(): JSX.Element {
  return (
    <div className="qz qz-loading">
      <Stack gap="md">
        <SkeletonBar width={180} height={20} />
        <SkeletonBar width="70%" height={34} />
        <SkeletonBar width="100%" height={110} />
        <SkeletonBar width="100%" height={210} />
      </Stack>
    </div>
  );
}

export function Failed({ message }: { message: string }): JSX.Element {
  return (
    <div className="qz">
      <Notice tone="error">{message}</Notice>
    </div>
  );
}

const message = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

// A route's answer, fetched again whenever a file of the plugin's or a blueprint changes on disk.
export function useData<T>(path: string | null): { data: T | null; error: string | null; reload: () => void } {
  const host = usePluginHost();
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({ path: null, data: null, error: null });
  const load = useCallback(() => {
    if (path === null) return;
    host.get<T>(path).then(
      (data) => setState({ path, data, error: null }),
      (cause: unknown) => setState({ path, data: null, error: message(cause) }),
    );
  }, [host, path]);
  useEffect(load, [load]);
  useFileChanges(load);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload: load };
}

// Runs a change, saying a failure in a toast.
export function useAct(): (title: string, work: () => Promise<unknown>) => Promise<boolean> {
  const host: PluginHost = usePluginHost();
  return useCallback(
    async (title, work) => {
      try {
        await work();
        return true;
      } catch (cause) {
        host.toast(title, 'error', message(cause));
        return false;
      }
    },
    [host],
  );
}

// ---- a draft held the design kit's way ------------------------------------------------------------

// useDirty, SaveActions, and SaveNotice came with Eidos MD 0.26.0. On it, a question or a card being written is held
// as every page's unsaved work is: leaving it asks Save, Discard, or Keep editing, and a save that fails keeps it and
// says why. An older host has none of them, so a draft there is held as it always was, dropped when it is left.
export const KIT_DRAFTS = typeof useDirty === 'function' && typeof SaveActions === 'function' && typeof SaveNotice === 'function';

type DraftOptions = Parameters<typeof useDirty>[0];

// the host's own on 0.26.0; on an older host, the same shape with leaving never asking and a failed save in a toast
export const useDraft: (options: DraftOptions, failed: string) => Dirty = KIT_DRAFTS ? (options) => useDirty(options) : usePlainDraft;

function usePlainDraft(options: DraftOptions, failed: string): Dirty {
  const host: PluginHost = usePluginHost();
  const [saving, setSaving] = useState(false);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    try {
      return (await options.save()) !== false;
    } catch (cause) {
      host.toast(failed, 'error', message(cause));
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { dirty: options.dirty, saving, failed: null, saved: false, save, discard: options.discard, leave: (then) => then() };
}

// Discard and Save for a draft: the kit's SaveActions on 0.26.0, the plugin's own two buttons on an older host
export function DraftActions({ draft, canSave = true }: { draft: Dirty; canSave?: boolean }): JSX.Element {
  const { t } = usePluginHost();
  if (KIT_DRAFTS) return <SaveActions draft={draft} />;
  return (
    <span className="qz-edit-tools">
      <Button disabled={!draft.dirty || draft.saving} onClick={draft.discard}>
        {t('discard')}
      </Button>
      <Button variant="primary" disabled={!draft.dirty || !canSave || draft.saving} onClick={() => void draft.save()}>
        {t('save')}
      </Button>
    </span>
  );
}

// why the last save failed, under the form, on a host that says so
export function DraftNotice({ draft }: { draft: Dirty }): JSX.Element | null {
  return KIT_DRAFTS ? <SaveNotice draft={draft} /> : null;
}
