#!/usr/bin/env node
// Draws the release banner of every repository in banners.json: node banners/make.mjs [<name>...]
// Needs Chrome (CHROME names the program) and the Inter font. The paw is the one on the pin's screen (yenapin, main/ui.c).
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const dir = import.meta.dirname;
const banners = JSON.parse(readFileSync(path.join(dir, 'banners.json'), 'utf8'));
const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(banners);

const PARTS = [[0, 42, 68, 54, 0], [-83, -8, 25, 33, -24], [-33, -58, 27, 38, -8], [33, -58, 27, 38, 8], [83, -8, 25, 33, 24]];
const TURN = Math.cos(0.42);
const DEPTH = 24 * Math.sin(0.42) * 1.9;

function oval(cx, cy, rx, ry, rot, lobes = 0) {
	const c = Math.cos((rot * Math.PI) / 180);
	const s = Math.sin((rot * Math.PI) / 180);
	const points = Array.from({length: 72}, (_, i) => {
		const a = (2 * Math.PI * i) / 72;
		const k = 1 + lobes * Math.cos(3 * (a + Math.PI / 2));
		const x = rx * k * Math.cos(a);
		const y = ry * k * Math.sin(a);
		return `${((cx + x * c - y * s) * TURN).toFixed(2)},${(cy + x * s + y * c).toFixed(2)}`;
	});
	return `M${points.join('L')}Z`;
}

function paw() {
	const layers = (d, fill, from, to) => Array.from({length: 24}, (_, i) => `<path d="${d}" fill="${fill}" transform="translate(${(from + ((to - from) * i) / 23).toFixed(2)} 0)"/>`).join('');
	const lobes = i => (i ? 0 : 0.07);
	const outline = PARTS.map(([x, y, rx, ry, r], i) => layers(oval(x, y, rx + 5, ry + 5, r, lobes(i)), '#3A1E00', DEPTH, 0)).join('');
	const body = PARTS.map(([x, y, rx, ry, r], i) => {
		const d = oval(x, y, rx, ry, r, lobes(i));
		return `${layers(d, 'url(#side)', DEPTH, 1)}<path d="${oval(x, y, rx + 1.5, ry + 1.5, r, lobes(i))}" fill="#3A1E00" opacity=".35"/><path d="${d}" fill="url(#fur)"/>`;
	}).join('');
	const pads = PARTS.map(([x, y, rx, ry, r], i) => {
		const w = rx * 0.64;
		const h = ry * 0.64;
		return `<path d="${oval(x, y, w + 2, h + 2, r, i ? 0 : 0.12)}" fill="url(#pad)"/><path d="${oval(x - w * 0.3, y - h * 0.42, w * 0.24, h * 0.16, -25)}" fill="#C9A58C"/>`;
	}).join('');
	return outline + body + pads;
}

const escape = s => s.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]);
const print = (x, y, r, o) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(.2)" fill="#FFC233" opacity="${o}">${PARTS.map(([a, b, c, d, e], i) => `<path d="${oval(a, b, c, d, e, i ? 0 : 0.07)}"/>`).join('')}</g>`;

function svg(title, line) {
	const [family, name] = title.includes('/') ? title.split('/') : [undefined, title];
	const heading = `${family ? `<tspan fill="#B98A3E">${escape(family)}</tspan><tspan fill="#6B4A1C" dx="10">/</tspan><tspan dx="10">` : '<tspan>'}${escape(name)}</tspan>`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="320" viewBox="0 0 1280 320" font-family="Inter Display, Inter">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1C120A"/><stop offset="1" stop-color="#0D0805"/></linearGradient>
<radialGradient id="glow" cx="1040" cy="160" r="360" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#E58A10" stop-opacity=".42"/><stop offset="1" stop-color="#E58A10" stop-opacity="0"/></radialGradient>
<linearGradient id="fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD25C"/><stop offset="1" stop-color="#FFBA22"/></linearGradient>
<linearGradient id="side" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E58A10"/><stop offset="1" stop-color="#B8650A"/></linearGradient>
<linearGradient id="pad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A2D1F"/><stop offset="1" stop-color="#331E15"/></linearGradient>
<clipPath id="card"><rect width="1280" height="320" rx="28"/></clipPath>
</defs>
<g clip-path="url(#card)">
<rect width="1280" height="320" fill="url(#bg)"/><rect width="1280" height="320" fill="url(#glow)"/>
${print(560, 292, 68, 0.05)}${print(660, 252, 74, 0.07)}${print(745, 290, 66, 0.09)}${print(845, 246, 72, 0.12)}
<g transform="translate(1040 160) rotate(-7) scale(1.18)">${paw()}</g>
<text x="72" y="${line ? 166 : 188}" font-size="92" font-weight="700" letter-spacing="-2" fill="#FFF3D6">${heading}</text>
<text x="76" y="222" font-size="29" font-weight="400" fill="#D8BE93">${escape(line)}</text>
</g></svg>`;
}

const tmp = mkdtempSync(path.join(tmpdir(), 'banner-'));
for (const name of names) {
	const page = path.join(tmp, `${name}.html`);
	writeFileSync(page, `<style>*{margin:0}svg{display:block}</style>${svg(banners[name].title, banners[name].line)}`);
	execFileSync(process.env.CHROME ?? 'google-chrome', ['--headless', '--no-sandbox', '--hide-scrollbars', '--default-background-color=00000000', `--user-data-dir=${tmp}/profile`, '--force-device-scale-factor=1.25', '--window-size=1280,320', `--screenshot=${path.join(dir, `${name}.png`)}`, `file://${page}`], {stdio: 'ignore'});
	console.log(`${name}.png`);
}
