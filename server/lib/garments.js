'use strict';
/**
 * Генератор демонстрационных изображений товаров (SVG).
 * Каждое изображение строится из ТИПА изделия и HEX-цвета варианта,
 * поэтому цвет на картинке всегда совпадает с выбранным цветом товара.
 * Логотипы брендов на изделия намеренно НЕ наносятся — реальные фото
 * от бренда загружаются через админ-панель и привязываются к цвету.
 */

const TYPES = ['tshirt', 'longsleeve', 'shirt', 'hoodie', 'jacket', 'puffer', 'pants', 'jeans', 'shorts', 'dress', 'skirt', 'sneakers', 'boots', 'cap', 'bag', 'backpack'];

function clampHex(hex) {
  const h = String(hex || '').replace('#', '').toLowerCase();
  return /^[0-9a-f]{6}$/.test(h) ? h : '777777';
}
function shade(hex, amt) {
  const h = clampHex(hex);
  const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out = n.map((c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt))));
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}
function luminance(hex) {
  const h = clampHex(hex);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/*
 * Реалистичная отрисовка: силуэт + фактура ткани (шум/твил/рибана) + объём (свет, тени по краям)
 * + мягкие складки + строчки и фурнитура. Логотипы брендов не рисуются.
 * Опорные точки плеч/пояса сохранены для AR-наложения (см. client/src/lib/tryon-engine.js).
 */
const MAT = { tshirt: 'knit', longsleeve: 'knit', shirt: 'woven', hoodie: 'fleece', jacket: 'nylon', puffer: 'puffer', pants: 'woven', jeans: 'denim', shorts: 'woven', dress: 'satin', skirt: 'woven', sneakers: 'leather', boots: 'leather', cap: 'woven', bag: 'canvas', backpack: 'nylon' };
const TEX = { knit: [1.1, 0.1], fleece: [0.7, 0.14], woven: [1.4, 0.08], denim: [1.5, 0.18], nylon: [0.8, 0.06], puffer: [0.8, 0.05], satin: [0.6, 0.04], leather: [0.45, 0.08], canvas: [1.2, 0.16], wool: [0.9, 0.16] };

function design(type, c) {
  const st = (d, w = 1.4) => `<path d="${d}" fill="none" stroke="${c.thread}" stroke-width="${w}" stroke-dasharray="4 3" stroke-linecap="round" opacity=".75"/>`;
  const rib = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c.dark}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#rib)"/>`;
  switch (type) {
    case 'tshirt':
      return {
        body: 'M128 86 C145 76 158 68 168 63 C178 80 222 80 232 63 C242 68 255 76 272 86 L314 106 C330 116 340 128 348 142 L312 192 L288 172 C290 250 292 350 292 432 C230 446 170 446 108 432 C108 350 110 250 112 172 L88 192 L52 142 C60 128 70 116 86 106 Z',
        under: '<path d="M168 63 C180 86 220 86 232 63 C220 74 180 74 168 63 Z" fill="' + c.darker + '"/>',
        folds: [['M140 200 C150 260 146 330 152 420', 1], ['M262 200 C252 270 258 340 250 420', 1], ['M206 140 C210 230 200 320 206 420', 0]],
        top: `<path d="M166 62 C178 90 222 90 234 62" fill="none" stroke="${c.dark}" stroke-width="9" stroke-linecap="round"/>` + st('M164 70 C178 98 222 98 236 70') + st('M110 422 C170 436 230 436 290 422') + st('M58 150 L92 184') + st('M342 150 L308 184'),
      };
    case 'longsleeve':
      return {
        body: 'M128 86 C145 76 158 68 168 63 C178 80 222 80 232 63 C242 68 255 76 272 86 L310 108 C322 118 328 132 330 150 L350 372 L314 382 L282 198 C280 280 280 370 280 446 C226 458 174 458 120 446 C120 370 120 280 118 198 L86 382 L50 372 L70 150 C72 132 78 118 90 108 Z',
        under: '<path d="M168 63 C180 86 220 86 232 63 C220 74 180 74 168 63 Z" fill="' + c.darker + '"/>',
        folds: [['M80 220 C76 280 72 330 68 360', 1], ['M320 220 C324 280 328 330 332 360', 1], ['M146 200 C152 280 146 350 152 430', 1], ['M254 200 C248 280 254 350 248 430', 1]],
        top: `<path d="M166 62 C178 90 222 90 234 62" fill="none" stroke="${c.dark}" stroke-width="9" stroke-linecap="round"/>` + rib(48, 360, 40, 22).replace('<rect', '<rect transform="rotate(4 68 371)"').replace('<rect x', '<rect transform="rotate(4 68 371)" x') + rib(312, 360, 40, 22) + st('M122 436 C175 448 225 448 280 436'),
      };
    case 'shirt':
      return {
        body: 'M128 86 L172 60 L200 96 L228 60 L272 86 L312 110 C322 120 328 134 330 150 L350 384 L314 392 L284 200 L284 446 L116 446 L116 200 L86 392 L50 384 L70 150 C72 134 78 120 88 110 Z',
        folds: [['M80 230 C76 290 72 340 66 372', 1], ['M320 230 C324 290 328 340 334 372', 1], ['M150 210 C156 300 150 370 156 436', 1], ['M250 210 C244 300 250 370 244 436', 1]],
        top: `<path d="M172 60 L156 96 L200 118 L244 96 L228 60 L200 96 Z" fill="${c.light}" stroke="${c.line}" stroke-width="1.2"/>` +
          `<path d="M200 118 L200 446" stroke="${c.dark}" stroke-width="2"/><path d="M206 118 L206 446" stroke="${c.line}" stroke-width=".8" opacity=".6"/>` +
          [140, 190, 240, 290, 340, 390].map((y) => `<circle cx="203" cy="${y}" r="4.2" fill="${c.button}" stroke="${c.line}" stroke-width=".8"/><circle cx="202" cy="${y - 1}" r="1.2" fill="#fff" opacity=".6"/>`).join('') +
          `<path d="M226 150 L266 150 L266 192 Q246 200 226 192 Z" fill="none" stroke="${c.line}" stroke-width="1.4"/>` + st('M128 100 Q200 128 272 100') +
          `<rect x="48" y="362" width="40" height="26" fill="${c.dark}" transform="rotate(5 68 375)"/><rect x="312" y="362" width="40" height="26" fill="${c.dark}" transform="rotate(-5 332 375)"/>`,
      };
    case 'hoodie':
      return {
        body: 'M126 90 C140 80 152 74 160 70 Q200 128 240 70 C248 74 260 80 274 90 L316 112 C326 122 330 136 332 152 L352 380 L314 390 L284 204 L284 430 L118 430 L116 204 L86 390 L48 380 L68 152 C70 136 76 122 86 112 Z M150 72 Q200 6 250 72 L244 116 Q200 138 156 116 Z',
        under: `<path d="M162 84 Q200 40 238 84 Q236 112 200 120 Q164 112 162 84 Z" fill="${c.darker}"/>`,
        folds: [['M82 230 C78 290 74 340 68 370', 1], ['M318 230 C322 290 326 340 332 370', 1], ['M150 160 C156 230 150 290 156 320', 1], ['M250 160 C244 230 250 290 244 320', 1], ['M120 210 C150 220 170 214 190 206', 0]],
        top: `<path d="M184 118 C182 150 184 180 186 212" stroke="${c.cord}" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M216 118 C218 150 216 180 214 212" stroke="${c.cord}" stroke-width="3.5" fill="none" stroke-linecap="round"/><rect x="182" y="208" width="7" height="14" rx="2" fill="${c.metal}"/><rect x="211" y="208" width="7" height="14" rx="2" fill="${c.metal}"/>` +
          `<path d="M140 318 L260 318 L282 412 L118 412 Z" fill="${c.base}" opacity=".35"/><path d="M140 318 L260 318 L282 412 L118 412 Z" fill="none" stroke="${c.dark}" stroke-width="2"/>` + st('M144 324 L256 324') +
          rib(116, 430, 170, 24) + rib(48, 368, 40, 24).replace(/<rect /g, '<rect transform="rotate(4 68 380)" ') + rib(312, 368, 40, 24).replace(/<rect /g, '<rect transform="rotate(-4 332 380)" '),
      };
    case 'jacket':
      return {
        body: 'M126 84 L168 58 L200 80 L232 58 L274 84 L316 110 C326 120 332 134 334 150 L354 388 L314 398 L286 202 L288 452 L112 452 L114 202 L86 398 L46 388 L66 150 C68 134 74 120 84 110 Z',
        folds: [['M80 230 C76 290 72 340 66 380', 1], ['M320 230 C324 290 328 340 334 380', 1], ['M150 210 C156 300 150 370 156 440', 1], ['M250 210 C244 300 250 370 244 440', 1], ['M96 160 C100 200 104 240 104 270', 0]],
        top: `<path d="M168 58 L148 112 L200 152 L252 112 L232 58 L200 80 Z" fill="${c.dark}" stroke="${c.line}" stroke-width="1.2"/>` +
          `<path d="M200 152 L200 452" stroke="${c.darker}" stroke-width="7"/><path d="M200 152 L200 452" stroke="${c.metal}" stroke-width="3" stroke-dasharray="2 2"/><rect x="195" y="150" width="10" height="18" rx="2" fill="${c.metal}"/>` +
          `<path d="M128 318 L180 318 L180 330 L128 330 Z M220 318 L272 318 L272 330 L220 330 Z" fill="${c.dark}"/>` + st('M128 334 L180 334') + st('M220 334 L272 334') +
          `<rect x="112" y="432" width="176" height="20" fill="${c.dark}"/>` + st('M112 438 L288 438') + st('M72 160 L92 380') + st('M328 160 L308 380'),
      };
    case 'puffer': {
      const ys = [56, 104, 152, 200, 248, 296, 344, 392, 452];
      const bands = ys.slice(0, -1).map((y, i) => `<rect x="30" y="${y}" width="340" height="${ys[i + 1] - y}" fill="url(#pf)"/>`).join('');
      return {
        body: 'M120 84 L164 56 L200 70 L236 56 L280 84 L326 112 C338 124 344 140 346 158 L366 388 L320 400 L292 212 L294 454 L106 454 L108 212 L80 400 L34 388 L54 158 C56 140 62 124 74 112 Z',
        shading: bands + ys.slice(1, -1).map((y) => `<path d="M30 ${y} Q200 ${y + 8} 370 ${y}" fill="none" stroke="${c.darker}" stroke-width="2.6"/>`).join(''),
        folds: [['M76 240 C72 300 68 350 62 384', 1], ['M324 240 C328 300 332 350 338 384', 1]],
        top:
          `<path d="M164 56 L160 26 L240 26 L236 56 Z" fill="${c.base}"/><path d="M164 56 L160 26 L240 26 L236 56 Z" fill="url(#pf)"/>` +
          `<path d="M200 30 L200 454" stroke="${c.darker}" stroke-width="7"/><path d="M200 30 L200 454" stroke="${c.metal}" stroke-width="3" stroke-dasharray="2 2"/><rect x="195" y="40" width="10" height="20" rx="2" fill="${c.metal}"/>`,
      };
    }
    case 'pants':
    case 'jeans': {
      const j = type === 'jeans';
      return {
        body: 'M128 54 L272 54 L280 170 L292 462 L218 462 L201 180 L199 180 L182 462 L108 462 L120 170 Z',
        folds: [['M160 90 C168 200 160 320 150 450', 0], ['M240 90 C232 200 240 320 250 450', 0]],
        top: `<rect x="128" y="54" width="144" height="24" fill="${c.dark}"/>` + st('M128 60 L272 60') + st('M128 74 L272 74') +
          [140, 172, 228, 260].map((x) => `<rect x="${x}" y="52" width="6" height="30" rx="1" fill="${c.dark}" stroke="${c.line}" stroke-width=".6"/>`).join('') +
          `<circle cx="200" cy="66" r="5" fill="${j ? c.metal : c.button}" stroke="${c.line}"/>` + st('M200 78 L200 150 Q200 168 214 172') +
          (j ? st('M136 84 Q146 132 186 128', 1.6) + st('M264 84 Q254 132 214 128', 1.6) + `<circle cx="140" cy="88" r="2.6" fill="${c.metal}"/><circle cx="260" cy="88" r="2.6" fill="${c.metal}"/>` + st('M244 86 L262 86 L262 104 L244 104') +
            `<path d="M150 240 Q166 236 180 246 M146 256 Q162 252 178 262 M222 246 Q236 236 252 240 M224 262 Q240 252 254 256" stroke="#fff" stroke-opacity=".22" stroke-width="3" fill="none" filter="url(#bl2)"/>`
            : st('M140 84 Q152 120 182 118') + st('M260 84 Q248 120 218 118')) +
          st('M110 452 L180 452') + st('M220 452 L290 452'),
      };
    }
    case 'shorts':
      return {
        body: 'M124 110 L276 110 L284 210 L298 330 L214 340 L201 222 L199 222 L186 340 L102 330 L116 210 Z',
        folds: [['M150 240 C156 280 152 310 148 330', 1], ['M250 240 C244 280 248 310 252 330', 1]],
        top: `<rect x="124" y="110" width="152" height="24" fill="${c.dark}"/><path d="M188 134 L186 176 M212 134 L214 176" stroke="${c.cord}" stroke-width="3" stroke-linecap="round"/>` + st('M104 322 L184 332') + st('M216 332 L296 322'),
      };
    case 'dress':
      return {
        body: 'M160 60 Q200 92 240 60 L262 70 L260 196 Q332 360 344 462 Q200 486 56 462 Q68 360 140 196 L138 70 Z',
        folds: [['M170 214 Q150 340 118 460', 1], ['M200 214 Q200 340 200 470', 0], ['M230 214 Q250 340 282 460', 1], ['M150 230 Q128 350 92 455', 0], ['M250 230 Q272 350 308 455', 0]],
        top: `<path d="M140 196 Q200 212 260 196" stroke="${c.dark}" stroke-width="5" fill="none"/>` + st('M62 452 Q200 476 338 452'),
      };
    case 'skirt':
      return {
        body: 'M140 120 L260 120 Q322 300 342 430 Q200 452 58 430 Q78 300 140 120 Z',
        folds: [['M160 140 Q130 300 100 430', 1], ['M184 140 Q170 300 160 440', 0], ['M216 140 Q230 300 240 440', 1], ['M240 140 Q270 300 300 430', 0]],
        top: `<rect x="140" y="110" width="120" height="24" fill="${c.dark}"/>` + st('M64 422 Q200 446 336 422'),
      };
    case 'sneakers':
      return {
        body: 'M46 318 Q48 260 102 244 L160 214 Q194 198 222 226 L264 266 Q330 276 354 304 Q368 326 356 344 L60 348 Q44 342 46 318 Z',
        folds: [['M150 232 C180 250 220 270 260 280', 1]],
        top: `<path d="M40 340 L358 340 Q366 360 352 372 L66 374 Q40 370 40 340 Z" fill="${c.sole}"/><path d="M42 362 L356 362" stroke="#000" stroke-opacity=".18" stroke-width="2"/><path d="M48 372 L350 372 Q346 382 334 384 L70 384 Q52 382 48 372 Z" fill="${c.outsole}"/>` +
          `<path d="M280 278 Q340 288 356 312 Q330 320 300 312 Z" fill="${c.dark}" opacity=".55"/><path d="M48 318 Q60 280 100 268 L108 330 Z" fill="${c.dark}" opacity=".5"/>` +
          `<path d="M156 222 L236 286" stroke="${c.dark}" stroke-width="22" stroke-linecap="round" opacity=".35"/>` +
          [0, 1, 2, 3, 4].map((i) => `<circle cx="${164 + i * 16}" cy="${232 + i * 12}" r="3.2" fill="${c.metal}"/><path d="M${158 + i * 16} ${240 + i * 12} L${178 + i * 16} ${226 + i * 12}" stroke="${c.lace}" stroke-width="5" stroke-linecap="round"/>`).join('') +
          `<path d="M118 298 Q200 262 306 314" fill="none" stroke="${c.dark}" stroke-width="10" stroke-linecap="round" opacity=".7"/>` + st('M60 334 L350 334') + st('M104 254 Q90 290 96 330'),
      };
    case 'boots':
      return {
        body: 'M120 90 L230 90 L234 290 Q320 300 344 336 L346 360 L100 360 L110 200 Z',
        folds: [['M140 120 C146 200 140 260 132 330', 1], ['M210 120 C214 200 216 250 226 296', 0]],
        top: `<path d="M150 100 L200 100 L204 240 Q176 250 150 240 Z" fill="#1c1c1c" opacity=".55"/>${[110, 130, 150, 170, 190, 210, 230].map((y) => `<path d="M152 ${y} L202 ${y}" stroke="#000" stroke-opacity=".25"/>`).join('')}` +
          `<rect x="220" y="66" width="14" height="34" rx="4" fill="${c.dark}"/><path d="M96 360 L350 360 L350 392 L96 392 Z" fill="#1a1a1a"/><path d="M96 378 L350 378" stroke="#000" stroke-opacity=".4"/>` + st('M104 352 L344 352'),
      };
    case 'cap':
      return {
        body: 'M100 290 Q100 150 200 140 Q300 150 300 290 Z',
        folds: [['M150 160 Q138 220 146 290', 1], ['M250 160 Q262 220 254 290', 1]],
        top: `<path d="M200 142 L200 290" stroke="${c.dark}" stroke-width="2"/>` + st('M150 162 Q140 222 146 290') + st('M250 162 Q260 222 254 290') +
          `<circle cx="160" cy="200" r="3.5" fill="${c.darker}"/><circle cx="240" cy="200" r="3.5" fill="${c.darker}"/><circle cx="200" cy="142" r="8" fill="${c.dark}"/>` +
          `<path d="M90 290 L310 290 Q382 300 388 332 Q300 340 200 322 Q118 318 90 302 Z" fill="${c.dark}"/>` + st('M120 300 Q200 318 300 304', 1.2) + st('M130 308 Q220 326 330 318', 1.2),
      };
    case 'bag':
      return {
        body: 'M90 170 L310 170 L330 430 L70 430 Z',
        folds: [['M120 200 Q130 320 112 420', 1], ['M280 200 Q270 320 288 420', 1]],
        under: `<path d="M150 172 Q150 76 200 76 Q250 76 250 172" fill="none" stroke="${c.dark}" stroke-width="13"/>`,
        top: `<path d="M90 170 L310 170 L312 198 L88 198 Z" fill="${c.dark}"/>` + st('M92 192 L308 192') + st('M74 420 L326 420') + st('M150 172 Q150 82 200 82 Q250 82 250 172', 1.2),
      };
    case 'backpack':
      return {
        body: 'M130 120 Q130 60 200 60 Q270 60 270 120 L282 430 Q200 446 118 430 Z',
        folds: [['M150 140 Q140 300 136 420', 1], ['M250 140 Q260 300 264 420', 1]],
        top: `<path d="M150 254 L250 254 Q260 254 260 266 L262 400 Q200 412 138 400 L140 266 Q140 254 150 254 Z" fill="${c.dark}"/>` + st('M146 262 L254 262') +
          `<path d="M150 276 L250 276" stroke="${c.metal}" stroke-width="2.5" stroke-dasharray="2 2"/><rect x="236" y="272" width="10" height="8" rx="2" fill="${c.metal}"/>` +
          `<path d="M170 60 Q200 30 230 60" fill="none" stroke="${c.dark}" stroke-width="8"/>` + st('M140 130 Q200 110 260 130'),
      };
    default:
      return { body: 'M100 100 L300 100 L300 400 L100 400 Z', folds: [], top: '' };
  }
}

/**
 * @param {object} o
 * @param {string} o.type  тип изделия
 * @param {string} o.hex   цвет варианта
 * @param {string} o.view  front | detail | flat (без фона — для AR-наложения)
 */
function garmentSvg({ type, hex, view = 'front' }) {
  const t = TYPES.includes(type) ? type : 'tshirt';
  const base = '#' + clampHex(hex);
  const lum = luminance(base);
  const light = lum < 0.2;
  const c = {
    base,
    dark: shade(base, light ? 0.14 : -0.2),
    darker: shade(base, light ? 0.06 : -0.42),
    light: shade(base, lum > 0.85 ? -0.08 : 0.25),
    line: lum > 0.8 ? '#b9b7b1' : shade(base, light ? 0.3 : -0.45),
    thread: t === 'jeans' ? '#d29a3c' : lum > 0.6 ? shade(base, -0.28) : shade(base, 0.32),
    metal: t === 'jeans' ? '#b78a45' : '#c9c9c9', button: lum > 0.6 ? '#f2efe8' : shade(base, -0.3),
    cord: lum > 0.6 ? shade(base, -0.25) : '#e9e6df', lace: lum > 0.7 ? '#ffffff' : lum < 0.2 ? '#f3f3f3' : shade(base, 0.6),
    sole: lum < 0.15 ? '#1d1d1d' : '#f6f4ef', outsole: lum < 0.15 ? '#0e0e0e' : '#c9b48a',
  };
  const D = design(t, c);
  const mat = MAT[t];
  const [freq, amt0] = TEX[mat];
  const amt = amt0 * (1 - lum * 0.55);
  const defs = `
<linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${shade(base, light ? 0.1 : 0.08)}"/><stop offset=".5" stop-color="${base}"/><stop offset="1" stop-color="${shade(base, light ? -0.1 : -0.16)}"/></linearGradient>
<radialGradient id="hl" cx=".38" cy=".22" r=".75"><stop offset="0" stop-color="#fff" stop-opacity="${mat === 'satin' || mat === 'nylon' || mat === 'leather' ? 0.38 : 0.22}"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="sd" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".32"/><stop offset=".22" stop-color="#000" stop-opacity="0"/><stop offset=".78" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient>
<linearGradient id="pf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".05"/><stop offset=".35" stop-color="#fff" stop-opacity=".28"/><stop offset=".75" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></linearGradient>
<pattern id="rib" width="5" height="10" patternUnits="userSpaceOnUse"><rect width="5" height="10" fill="none"/><line x1="1" y1="0" x2="1" y2="10" stroke="#000" stroke-opacity=".28" stroke-width="1.4"/></pattern>
<pattern id="tw" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><rect width="5" height="5" fill="none"/><line x1="0" y1="0" x2="0" y2="5" stroke="#fff" stroke-opacity=".13" stroke-width="2"/></pattern>
<filter id="tx" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${amt * 2.2} -${amt * 0.6}"/></filter>
<filter id="bl" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
<filter id="bl2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.5"/></filter>
<clipPath id="cp"><path d="${D.body}"/></clipPath>`;
  const folds = (D.folds || []).map(([d, dark]) => `<path d="${d}" fill="none" stroke="${dark ? '#000' : '#fff'}" stroke-opacity="${dark ? 0.32 : 0.22}" stroke-width="${dark ? 16 : 12}" stroke-linecap="round" filter="url(#bl)"/>`).join('');
  const garment = `${D.under || ''}<path d="${D.body}" fill="url(#g)"/>
<g clip-path="url(#cp)">${mat === 'denim' ? '<rect width="400" height="500" fill="url(#tw)"/>' : ''}<rect width="400" height="500" filter="url(#tx)"/>${D.shading || ''}${folds}<rect width="400" height="500" fill="url(#sd)"/><rect width="400" height="500" fill="url(#hl)"/></g>
<path d="${D.body}" fill="none" stroke="${c.line}" stroke-width="1.3" stroke-linejoin="round" opacity=".7"/>${D.top || ''}`;
  if (view === 'flat') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs>${defs}</defs>${garment}</svg>`;
  const dark = view === 'detail';
  const bg = dark
    ? '<radialGradient id="bg" cx=".5" cy=".38" r=".85"><stop offset="0" stop-color="#3b3046"/><stop offset="1" stop-color="#1b1521"/></radialGradient>'
    : '<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f6fa"/><stop offset=".78" stop-color="#eeeaf3"/><stop offset="1" stop-color="#e1dae9"/></linearGradient>';
  const tf = dark ? 'translate(-70 -60) scale(1.35)' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><defs>${defs}${bg}<filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-opacity="${dark ? 0.6 : 0.2}"/></filter></defs><rect width="400" height="500" fill="url(#bg)"/>${dark ? '' : '<ellipse cx="200" cy="476" rx="150" ry="10" fill="#231b2b" opacity=".1"/>'}<g filter="url(#sh)" transform="${tf}">${garment}</g></svg>`;
}

/** Нейтральная текстовая плашка бренда (не логотип). Официальный логотип загружается в админке. */
function brandMarkSvg(name, accent = '#111111') {
  const safe = String(name).replace(/[<>&"]/g, '');
  const fs = safe.length > 10 ? 34 : safe.length > 6 ? 44 : 56;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200"><rect width="400" height="200" fill="#231b2b"/><rect x="12" y="12" width="376" height="176" fill="none" stroke="${accent}" stroke-opacity=".6"/><text x="200" y="114" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" letter-spacing="6" font-size="${fs}" fill="#f3eff8">${safe.toUpperCase()}</text></svg>`;
}

module.exports = { TYPES, garmentSvg, brandMarkSvg, clampHex };
