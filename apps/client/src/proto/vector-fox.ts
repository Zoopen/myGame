// 矢量九尾狐（原型对照）：每个可染部位是独立图形，自带阴影与高光色，染色边缘干净、明暗保留。
// 眼睛、耳内、口舌、铃铛为固定色。颜色公式与色板一致：部位平均色按所选颜色改色。
import { hslToRgb } from './dye.ts';
import type { PartColor } from './dye.ts';
import { partDyeSpec } from './logic.ts';

type Tone = { base: string; shade: string; deep: string; light: string };

function tone(partId: string, color: PartColor | undefined): Tone {
  const part = partDyeSpec('jiuweihu')!.parts.find((p) => p.id === partId)!;
  const sample = part.sample ?? { sat: 0.6, light: 0.5 };
  const c = color ?? { hue: part.baseHue, sat: 100, light: 100 };
  const s = Math.min(1, (sample.sat * c.sat) / 100);
  const l = Math.min(1, (sample.light * c.light) / 100);
  const rgb = (hue: number, sat: number, light: number) => {
    const [r, g, b] = hslToRgb(hue, Math.min(1, sat), Math.min(0.97, Math.max(0.04, light)));
    return `rgb(${r} ${g} ${b})`;
  };
  return {
    base: rgb(c.hue, s, l),
    shade: rgb(c.hue - 4, s * 1.05, l * 0.8),
    deep: rgb(c.hue - 8, s * 1.1, l * 0.58),
    light: rgb(c.hue + 4, s * 0.9, l + (1 - l) * 0.45),
  };
}

// 一条尾巴：以根部为原点、朝上，尾尖微卷。
const PLUME =
  'M0,0 C-52,-40 -80,-140 -60,-220 C-52,-250 -32,-276 -8,-296 C-10,-276 2,-262 8,-258 C12,-276 26,-290 40,-300 C34,-272 44,-248 52,-226 C70,-160 52,-60 0,0 Z';
const PLUME_TIP =
  'M-60,-220 C-52,-250 -32,-276 -8,-296 C-10,-276 2,-262 8,-258 C12,-276 26,-290 40,-300 C34,-272 44,-248 52,-226 C40,-214 26,-222 14,-210 C2,-222 -10,-206 -24,-216 C-36,-204 -48,-214 -60,-220 Z';
const PLUME_FUR =
  'M-6,-20 C-30,-80 -36,-150 -20,-206 M14,-40 C22,-100 18,-160 30,-204 M-30,-150 C-38,-170 -40,-186 -38,-198';

export function foxSvg(colors: Readonly<Record<string, PartColor | undefined>> = {}) {
  const fur = tone('fur', colors.fur);
  const cream = tone('cream', colors.cream);
  const pts = tone('points', colors.points);
  const deco = tone('deco', colors.deco);
  const angles = [-86, 86, -64, 64, -43, 43, -21, 21, 0];
  const tails = angles
    .map((a) => {
      const k = 1 - Math.abs(a) / 420;
      return `<g transform="translate(256 412) rotate(${a}) scale(${k})">
        <path d="${PLUME}" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
        <path d="${PLUME_FUR}" fill="none" stroke="${fur.shade}" stroke-width="7" stroke-linecap="round"/>
        <path d="${PLUME_TIP}" fill="${cream.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M-34,-236 C-20,-258 -6,-272 2,-280" fill="none" stroke="${cream.light}" stroke-width="6" stroke-linecap="round"/>
      </g>`;
    })
    .join('');
  const ear = (flip: boolean) => {
    const t = flip ? 'translate(512 0) scale(-1 1)' : '';
    return `<g transform="${t}">
      <path d="M168,176 C152,124 156,82 176,48 C206,70 232,112 242,148 Z" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M182,160 C174,124 176,98 186,80 C204,98 218,124 226,146 Z" fill="#f2a7a0"/>
      <path d="M186,152 C182,128 184,108 190,94 C200,108 208,126 212,142 Z" fill="#f7c6bd"/>
      <path d="M176,48 C190,62 202,76 210,90 C194,90 178,96 164,104 C162,84 166,64 176,48 Z" fill="${pts.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M190,150 C196,140 204,136 214,138" fill="none" stroke="${cream.base}" stroke-width="7" stroke-linecap="round"/>
    </g>`;
  };
  const eye = (
    cx: number,
    flip: boolean,
  ) => `<g transform="translate(${cx} 250) scale(${flip ? -1 : 1} 1)">
      <ellipse rx="25" ry="30" fill="#3a2418"/>
      <ellipse cy="4" rx="20" ry="24" fill="url(#iris)"/>
      <ellipse cy="7" rx="10" ry="14" fill="#2a160c"/>
      <circle cx="-8" cy="-9" r="7.5" fill="#fff"/>
      <circle cx="8" cy="14" r="3.5" fill="#fff" opacity=".85"/>
      <path d="M-27,-6 C-24,-30 22,-36 29,-12" fill="none" stroke="#2a160c" stroke-width="6" stroke-linecap="round"/>
      <path d="M27,-14 L36,-22" stroke="#2a160c" stroke-width="4.5" stroke-linecap="round"/>
    </g>`;
  const leaf = (r: number) =>
    `<path transform="translate(256 182) rotate(${r})" d="M0,0 C-7,-10 -6,-22 0,-30 C6,-22 7,-10 0,0 Z" fill="${cream.base}" opacity=".95"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="20 40 472 460" width="472" height="460">
  <defs>
    <radialGradient id="iris" cx=".5" cy=".35" r=".75">
      <stop offset="0" stop-color="#ffd36b"/><stop offset=".6" stop-color="#e79a2e"/><stop offset="1" stop-color="#a5561a"/>
    </radialGradient>
    <radialGradient id="bell" cx=".35" cy=".3" r=".8">
      <stop offset="0" stop-color="#fff1b8"/><stop offset=".45" stop-color="#e4b448"/><stop offset="1" stop-color="#9a6a1c"/>
    </radialGradient>
  </defs>
  <ellipse cx="256" cy="484" rx="120" ry="16" fill="#193f39" opacity=".16"/>
  ${tails}
  <path d="M190,476 C170,420 182,338 222,306 L290,306 C330,338 342,420 322,476 Z" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M300,330 C324,360 330,420 318,470 L296,470 C308,420 306,370 292,336 Z" fill="${fur.shade}"/>
  <path d="M224,316 C206,350 210,402 236,426 L246,416 L256,432 L266,416 L276,426 C302,402 306,350 288,316 Z" fill="${cream.base}"/>
  <path d="M238,330 C230,356 232,384 244,404" fill="none" stroke="${cream.light}" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="196" cy="452" rx="44" ry="30" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3"/>
  <ellipse cx="316" cy="452" rx="44" ry="30" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3"/>
  <path d="M172,438 C182,430 196,428 206,432" fill="none" stroke="${fur.shade}" stroke-width="6" stroke-linecap="round"/>
  <path d="M340,438 C330,430 316,428 306,432" fill="none" stroke="${fur.shade}" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="176" cy="474" rx="24" ry="13" fill="${pts.base}" stroke="${fur.deep}" stroke-width="3"/>
  <ellipse cx="336" cy="474" rx="24" ry="13" fill="${pts.base}" stroke="${fur.deep}" stroke-width="3"/>
  ${[0, 1]
    .map((i) => {
      const x = i ? 270 : 242;
      return `<path d="M${x - 15},388 C${x - 20},420 ${x - 20},446 ${x - 16},462 C${x - 12},478 ${x + 12},478 ${x + 16},462 C${x + 20},446 ${x + 18},420 ${x + 14},388 Z" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3"/>
      <path d="M${x - 19},440 C${x - 20},448 ${x - 19},456 ${x - 16},462 C${x - 12},478 ${x + 12},478 ${x + 16},462 C${x + 19},456 ${x + 20},448 ${x + 19},440 C${x + 8},446 ${x - 8},446 ${x - 19},440 Z" fill="${pts.base}" stroke="${fur.deep}" stroke-width="3"/>
      <path d="M${x - 6},466 L${x - 6},474 M${x + 6},466 L${x + 6},474" stroke="${pts.deep}" stroke-width="3" stroke-linecap="round"/>`;
    })
    .join('')}
  ${ear(false)}${ear(true)}
  <path d="M256,126 C322,126 364,160 372,206 C380,226 392,236 398,252 C382,254 374,260 368,264 C352,302 306,320 256,320 C206,320 160,302 144,264 C138,260 130,254 114,252 C120,236 132,226 140,206 C148,160 190,126 256,126 Z" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M230,134 L240,108 L252,128 L262,104 L272,128 L284,112 L286,138 Z" fill="${fur.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M228,140 L290,140" stroke="${fur.base}" stroke-width="8"/>
  <path d="M190,152 C214,138 242,134 268,136 C236,144 210,156 196,172 Z" fill="${fur.light}" opacity=".7"/>
  <path d="M256,240 C302,240 334,256 356,266 C342,298 302,316 256,316 C210,316 170,298 156,266 C178,256 210,240 256,240 Z" fill="${cream.base}"/>
  <path d="M160,262 L112,246 L136,266 L104,276 L142,284 L124,298 L170,292 Z" fill="${cream.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
  <path d="M352,262 L400,246 L376,266 L408,276 L370,284 L388,298 L342,292 Z" fill="${cream.base}" stroke="${fur.deep}" stroke-width="3" stroke-linejoin="round"/>
  ${leaf(-34)}${leaf(0)}${leaf(34)}
  ${eye(212, false)}${eye(300, true)}
  <ellipse cx="190" cy="286" rx="17" ry="9" fill="#f08c7c" opacity=".45"/>
  <ellipse cx="322" cy="286" rx="17" ry="9" fill="#f08c7c" opacity=".45"/>
  <path d="M248,274 Q256,269 264,274 Q260,283 256,284 Q252,283 248,274 Z" fill="#3a2418"/>
  <path d="M244,292 Q256,316 268,292 Q256,299 244,292 Z" fill="#7a2e2a"/>
  <path d="M250,305 Q256,312 262,305 Q256,301 250,305 Z" fill="#f08c8c"/>
  <path d="M238,288 Q247,299 256,291 Q265,299 274,288" fill="none" stroke="#3a2418" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M248,294 L251,300 L254,295 Z" fill="#fff"/>
  <path d="M204,318 Q256,346 308,318" fill="none" stroke="${deco.deep}" stroke-width="14" stroke-linecap="round"/>
  <path d="M204,318 Q256,346 308,318" fill="none" stroke="${deco.base}" stroke-width="9" stroke-linecap="round" stroke-dasharray="7 5"/>
  <path d="M286,330 C302,326 312,336 304,344 C296,350 288,340 286,330 Z M286,330 C298,342 296,358 286,358 C278,356 282,342 286,330 Z" fill="${deco.base}" stroke="${deco.deep}" stroke-width="2.5"/>
  <path d="M287,356 L282,384 L294,384 Z" fill="${deco.base}" stroke="${deco.deep}" stroke-width="2.5" stroke-linejoin="round"/>
  <circle cx="256" cy="344" r="17" fill="url(#bell)" stroke="#7a5212" stroke-width="2.5"/>
  <path d="M244,344 L268,344 M256,346 L256,358" stroke="#5a3a0c" stroke-width="3" stroke-linecap="round"/>
</svg>`;
}

export function foxDataUrl(colors: Readonly<Record<string, PartColor | undefined>> = {}) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(foxSvg(colors));
}
