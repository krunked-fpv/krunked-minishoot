import {
  DEFAULT_KEYBINDS,
  type ControlGlyphId,
  type InputDeviceKind,
  type PowerId,
  type SkillId,
} from '../contracts';

const INK = '#270804';
const PARCHMENT = '#f5ebd6';
const CREAM = '#fff8e8';
const TEAL = '#10a090';
const GOLD = '#f0a83c';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Convert a browser KeyboardEvent.code or Mouse button code to a compact cap label. */
export function formatKeyCode(code: string): string {
  if (!code) return '?';
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse1') return 'MMB';
  if (code === 'Mouse2') return 'RMB';
  if (code === 'Mouse3') return 'M4';
  if (code === 'Mouse4') return 'M5';
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  if (code === 'Tab') return 'TAB';
  if (code === 'Enter' || code === 'NumpadEnter') return 'ENTER';
  if (code === 'Backspace') return 'BKSP';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'CTRL';
  if (code === 'AltLeft' || code === 'AltRight') return 'ALT';
  if (code === 'ArrowUp') return 'UP';
  if (code === 'ArrowDown') return 'DOWN';
  if (code === 'ArrowLeft') return 'LEFT';
  if (code === 'ArrowRight') return 'RIGHT';
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return 'N' + code.slice(6);
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  return code.slice(0, 6).toUpperCase();
}

function resolveKeyboardGlyphLabel(
  glyph: ControlGlyphId,
  keybinds?: Record<string, string>,
): string {
  const kb = keybinds ?? DEFAULT_KEYBINDS;
  const resolve = (action: string, fallback: string): string =>
    formatKeyCode(kb[action] || fallback);

  switch (glyph) {
    case 'move':
      return `${formatKeyCode(kb.moveUp || 'KeyW')}${formatKeyCode(kb.moveLeft || 'KeyA')}${formatKeyCode(kb.moveDown || 'KeyS')}${formatKeyCode(kb.moveRight || 'KeyD')}`;
    case 'aim':
      return 'MOUSE';
    case 'fire':
      return resolve('fire', 'Mouse0');
    case 'supershot':
      return resolve('supershot', 'Mouse2');
    case 'dash':
      return resolve('dashBoost', 'Space');
    case 'boost':
      return formatKeyCode(kb.boost || 'ShiftLeft');
    case 'power_bomb':
      return kb.powerBomb && kb.powerBomb !== DEFAULT_KEYBINDS.powerBomb
        ? formatKeyCode(kb.powerBomb)
        : 'Q';
    case 'power_slow':
      return kb.powerSlow && kb.powerSlow !== DEFAULT_KEYBINDS.powerSlow
        ? formatKeyCode(kb.powerSlow)
        : 'E';
    case 'power_ally':
      return kb.powerAlly && kb.powerAlly !== DEFAULT_KEYBINDS.powerAlly
        ? formatKeyCode(kb.powerAlly)
        : 'R';
    case 'interact':
      return kb.interact && kb.interact !== DEFAULT_KEYBINDS.interact
        ? formatKeyCode(kb.interact)
        : 'F';
    case 'map':
      return resolve('map', 'KeyM');
    case 'upgrades':
      return resolve('upgrades', 'Tab');
    case 'pause':
      return resolve('pause', 'Escape');
    case 'confirm':
      return 'ENTER';
    case 'cancel':
      return 'ESC';
  }
}

/** Human-readable label for a glyph on a specific input device. */
export function getControlGlyphLabel(
  glyph: ControlGlyphId,
  device: InputDeviceKind,
  keybinds?: Record<string, string>,
): string {
  if (device === 'keyboard_mouse') {
    return resolveKeyboardGlyphLabel(glyph, keybinds);
  }
  if (device === 'touch') {
    switch (glyph) {
      case 'move':
        return 'L-PAD';
      case 'aim':
      case 'fire':
        return 'R-PAD';
      case 'supershot':
        return 'SUPER';
      case 'dash':
        return 'DASH';
      case 'boost':
        return 'BOOST';
      case 'power_bomb':
        return 'BOMB';
      case 'power_slow':
        return 'SLOW';
      case 'power_ally':
        return 'ALLY';
      case 'interact':
        return 'USE';
      case 'map':
        return 'MAP';
      case 'upgrades':
        return 'INV';
      case 'pause':
        return 'PAUSE';
      case 'confirm':
        return 'TAP';
      case 'cancel':
        return 'BACK';
    }
  }

  if (device === 'playstation') {
    switch (glyph) {
      case 'move':
        return 'L3';
      case 'aim':
        return 'R3';
      case 'fire':
        return 'R2';
      case 'supershot':
        return 'R1';
      case 'dash':
        return 'L1';
      case 'boost':
        return 'L2';
      case 'power_bomb':
        return 'Square';
      case 'power_slow':
        return 'Triangle';
      case 'power_ally':
        return 'R3';
      case 'interact':
        return 'Circle';
      case 'map':
        return 'D-Down';
      case 'upgrades':
        return 'Share';
      case 'pause':
        return 'Options';
      case 'confirm':
        return 'Cross';
      case 'cancel':
        return 'Circle';
    }
  }

  if (device === 'switch') {
    switch (glyph) {
      case 'move':
        return 'LS';
      case 'aim':
        return 'RS';
      case 'fire':
        return 'ZR';
      case 'supershot':
        return 'R';
      case 'dash':
        return 'L';
      case 'boost':
        return 'ZL';
      case 'power_bomb':
        return 'Y';
      case 'power_slow':
        return 'X';
      case 'power_ally':
        return 'R3';
      case 'interact':
        return 'A';
      case 'map':
        return 'D-Down';
      case 'upgrades':
        return '-';
      case 'pause':
        return '+';
      case 'confirm':
        return 'B';
      case 'cancel':
        return 'A';
    }
  }

  // Xbox & Generic / Tesla standard layout
  switch (glyph) {
    case 'move':
      return 'LS';
    case 'aim':
      return 'RS';
    case 'fire':
      return 'RT';
    case 'supershot':
      return 'RB';
    case 'dash':
      return 'LB';
    case 'boost':
      return 'LT';
    case 'power_bomb':
      return device === 'xbox' ? 'X' : 'W';
    case 'power_slow':
      return device === 'xbox' ? 'Y' : 'N';
    case 'power_ally':
      return 'R3';
    case 'interact':
      return device === 'xbox' ? 'B' : 'E';
    case 'map':
      return 'D-DN';
    case 'upgrades':
      return device === 'xbox' ? 'VIEW' : 'SEL';
    case 'pause':
      return device === 'xbox' ? 'MENU' : 'STRT';
    case 'confirm':
      return device === 'xbox' ? 'A' : 'S';
    case 'cancel':
      return device === 'xbox' ? 'B' : 'E';
  }
}

function renderCircleBadge(
  label: string,
  fill: string,
  textColor: string,
  size: number,
  fontSize = 13,
): string {
  return `<svg class="km-glyph" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="11.5" fill="${fill}" stroke="${INK}" stroke-width="2.2"/>
    <circle cx="14" cy="12.6" r="8.6" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>
    <text x="14" y="18.5" text-anchor="middle" font-family="Trebuchet MS,Segoe UI,sans-serif" font-size="${fontSize}" font-weight="900" fill="${textColor}">${escapeXml(label)}</text>
  </svg>`;
}

function renderPsSymbolBadge(
  shape: 'cross' | 'circle' | 'square' | 'triangle',
  size: number,
): string {
  let inner = '';
  if (shape === 'cross') {
    inner = `<path d="M9.5 9.5 L18.5 18.5 M18.5 9.5 L9.5 18.5" stroke="#78b7ff" stroke-width="2.5" stroke-linecap="round"/>`;
  } else if (shape === 'circle') {
    inner = `<circle cx="14" cy="14" r="5" fill="none" stroke="#ff7a7a" stroke-width="2.4"/>`;
  } else if (shape === 'square') {
    inner = `<rect x="9.5" y="9.5" width="9" height="9" rx="1.2" fill="none" stroke="#f08ad6" stroke-width="2.4"/>`;
  } else {
    inner = `<polygon points="14,8.5 19.2,18.2 8.8,18.2" fill="none" stroke="#56e0ba" stroke-width="2.3" stroke-linejoin="round"/>`;
  }
  return `<svg class="km-glyph" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="11.5" fill="#2c2426" stroke="${INK}" stroke-width="2.2"/>
    ${inner}
  </svg>`;
}

function renderTriggerBadge(label: string, size: number, fill = '#3b2620'): string {
  const w = Math.round(size * 1.25);
  return `<svg class="km-glyph" width="${w}" height="${size}" viewBox="0 0 34 28" aria-hidden="true">
    <path d="M6 7 C6 4 9 3 17 3 C25 3 28 4 28 7 L30 20 C30 23.5 27.5 25 23 25 L11 25 C6.5 25 4 23.5 4 20 Z" fill="${fill}" stroke="${INK}" stroke-width="2.2"/>
    <text x="17" y="18.2" text-anchor="middle" font-family="Trebuchet MS,Segoe UI,sans-serif" font-size="11" font-weight="900" fill="${PARCHMENT}">${escapeXml(label)}</text>
  </svg>`;
}

function renderBumperBadge(label: string, size: number, fill = '#4a3028'): string {
  const w = Math.round(size * 1.35);
  return `<svg class="km-glyph" width="${w}" height="${size}" viewBox="0 0 38 28" aria-hidden="true">
    <rect x="2.5" y="6" width="33" height="16" rx="7" fill="${fill}" stroke="${INK}" stroke-width="2.2"/>
    <text x="19" y="17.8" text-anchor="middle" font-family="Trebuchet MS,Segoe UI,sans-serif" font-size="10.5" font-weight="900" fill="${CREAM}">${escapeXml(label)}</text>
  </svg>`;
}

function renderStickBadge(label: string, size: number): string {
  return `<svg class="km-glyph" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <circle cx="14" cy="14" r="11.5" fill="#3a2822" stroke="${INK}" stroke-width="2.2"/>
    <circle cx="14" cy="14" r="7.5" fill="#594036" stroke="${INK}" stroke-width="1.4"/>
    <text x="14" y="17.5" text-anchor="middle" font-family="Trebuchet MS,Segoe UI,sans-serif" font-size="9.5" font-weight="900" fill="${PARCHMENT}">${escapeXml(label)}</text>
  </svg>`;
}

function renderMouseBadge(
  highlight: 'left' | 'right' | 'move',
  size: number,
): string {
  const leftFill = highlight === 'left' ? GOLD : PARCHMENT;
  const rightFill = highlight === 'right' ? TEAL : PARCHMENT;
  const bodyFill = highlight === 'move' ? '#f6d899' : '#e6d4b5';
  return `<svg class="km-glyph" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <rect x="6" y="3" width="16" height="22" rx="8" fill="${bodyFill}" stroke="${INK}" stroke-width="2.1"/>
    <path d="M6 12 L14 12 L14 3.5 C9.2 3.5 6 6.8 6 11 Z" fill="${leftFill}" stroke="${INK}" stroke-width="1.6"/>
    <path d="M22 12 L14 12 L14 3.5 C18.8 3.5 22 6.8 22 11 Z" fill="${rightFill}" stroke="${INK}" stroke-width="1.6"/>
    <line x1="14" y1="3" x2="14" y2="12" stroke="${INK}" stroke-width="1.8"/>
    <line x1="6" y1="12" x2="22" y2="12" stroke="${INK}" stroke-width="1.8"/>
  </svg>`;
}

function renderKeycapBadge(label: string, size: number): string {
  const compact = label.length <= 2;
  const width = compact ? size : Math.max(size * 1.25, size * (0.48 * label.length + 0.55));
  const vbW = compact ? 28 : Math.max(36, label.length * 10 + 14);
  const fontSize = label.length >= 5 ? 9.5 : label.length >= 3 ? 10.5 : 12.5;
  return `<svg class="km-glyph" width="${Math.round(width)}" height="${size}" viewBox="0 0 ${vbW} 28" aria-hidden="true">
    <rect x="2" y="3" width="${vbW - 4}" height="22" rx="5.5" fill="${PARCHMENT}" stroke="${INK}" stroke-width="2.1"/>
    <rect x="4" y="4.5" width="${vbW - 8}" height="17" rx="3.5" fill="${CREAM}" opacity="0.65"/>
    <text x="${vbW / 2}" y="17.6" text-anchor="middle" font-family="Trebuchet MS,Segoe UI,sans-serif" font-size="${fontSize}" font-weight="900" fill="${INK}">${escapeXml(label)}</text>
  </svg>`;
}

/**
 * Render a crisp storybook-inked inline SVG control glyph tailored to the active device
 * (`keyboard_mouse`, `xbox`, `playstation`, `switch`, `gamepad_generic`, `touch`)
 * and current user keybinds.
 */
export function renderControlGlyphSvg(
  glyph: ControlGlyphId,
  device: InputDeviceKind,
  keybinds?: Record<string, string>,
  size = 24,
): string {
  if (device === 'keyboard_mouse') {
    const label = resolveKeyboardGlyphLabel(glyph, keybinds);
    if (label === 'LMB') return renderMouseBadge('left', size);
    if (label === 'RMB') return renderMouseBadge('right', size);
    if (glyph === 'aim') return renderMouseBadge('move', size);
    return renderKeycapBadge(label, size);
  }

  if (device === 'touch') {
    const label = getControlGlyphLabel(glyph, 'touch');
    return renderBumperBadge(label, size, 'rgba(39,8,4,0.72)');
  }

  if (device === 'xbox') {
    switch (glyph) {
      case 'confirm':
        return renderCircleBadge('A', '#34b457', '#fff', size);
      case 'cancel':
      case 'interact':
        return renderCircleBadge('B', '#e0484c', '#fff', size);
      case 'power_bomb':
        return renderCircleBadge('X', '#358be6', '#fff', size);
      case 'power_slow':
        return renderCircleBadge('Y', '#edb428', INK, size);
      case 'dash':
        return renderBumperBadge('LB', size);
      case 'supershot':
        return renderBumperBadge('RB', size);
      case 'boost':
        return renderTriggerBadge('LT', size);
      case 'fire':
        return renderTriggerBadge('RT', size);
      case 'move':
        return renderStickBadge('LS', size);
      case 'aim':
      case 'power_ally':
        return renderStickBadge('RS', size);
      case 'upgrades':
        return renderBumperBadge('VIEW', size);
      case 'pause':
        return renderBumperBadge('MENU', size);
      case 'map':
        return renderBumperBadge('D-DN', size);
    }
  }

  if (device === 'playstation') {
    switch (glyph) {
      case 'confirm':
        return renderPsSymbolBadge('cross', size);
      case 'cancel':
      case 'interact':
        return renderPsSymbolBadge('circle', size);
      case 'power_bomb':
        return renderPsSymbolBadge('square', size);
      case 'power_slow':
        return renderPsSymbolBadge('triangle', size);
      case 'dash':
        return renderBumperBadge('L1', size, '#2c2426');
      case 'supershot':
        return renderBumperBadge('R1', size, '#2c2426');
      case 'boost':
        return renderTriggerBadge('L2', size, '#2c2426');
      case 'fire':
        return renderTriggerBadge('R2', size, '#2c2426');
      case 'move':
        return renderStickBadge('L3', size);
      case 'aim':
      case 'power_ally':
        return renderStickBadge('R3', size);
      case 'upgrades':
        return renderBumperBadge('SH', size, '#2c2426');
      case 'pause':
        return renderBumperBadge('OPT', size, '#2c2426');
      case 'map':
        return renderBumperBadge('D-DN', size, '#2c2426');
    }
  }

  if (device === 'switch') {
    switch (glyph) {
      case 'confirm':
        return renderCircleBadge('B', '#e6dac4', INK, size);
      case 'cancel':
      case 'interact':
        return renderCircleBadge('A', '#e6dac4', INK, size);
      case 'power_bomb':
        return renderCircleBadge('Y', '#e6dac4', INK, size);
      case 'power_slow':
        return renderCircleBadge('X', '#e6dac4', INK, size);
      case 'dash':
        return renderBumperBadge('L', size, '#353136');
      case 'supershot':
        return renderBumperBadge('R', size, '#353136');
      case 'boost':
        return renderTriggerBadge('ZL', size, '#353136');
      case 'fire':
        return renderTriggerBadge('ZR', size, '#353136');
      case 'move':
        return renderStickBadge('LS', size);
      case 'aim':
      case 'power_ally':
        return renderStickBadge('RS', size);
      case 'upgrades':
        return renderCircleBadge('-', '#353136', CREAM, size, 16);
      case 'pause':
        return renderCircleBadge('+', '#353136', CREAM, size, 15);
      case 'map':
        return renderBumperBadge('D-DN', size, '#353136');
    }
  }

  // Generic / Tesla USB & Bluetooth controllers
  switch (glyph) {
    case 'confirm':
      return renderCircleBadge('A', PARCHMENT, INK, size);
    case 'cancel':
    case 'interact':
      return renderCircleBadge('B', PARCHMENT, INK, size);
    case 'power_bomb':
      return renderCircleBadge('X', PARCHMENT, INK, size);
    case 'power_slow':
      return renderCircleBadge('Y', PARCHMENT, INK, size);
    case 'dash':
      return renderBumperBadge('L1', size);
    case 'supershot':
      return renderBumperBadge('R1', size);
    case 'boost':
      return renderTriggerBadge('LT', size);
    case 'fire':
      return renderTriggerBadge('RT', size);
    case 'move':
      return renderStickBadge('LS', size);
    case 'aim':
    case 'power_ally':
      return renderStickBadge('RS', size);
    case 'upgrades':
      return renderBumperBadge('SEL', size);
    case 'pause':
      return renderBumperBadge('STRT', size);
    case 'map':
      return renderBumperBadge('D-DN', size);
  }
}

/**
 * Render a storybook-inked quarter-filled crystal heart (`quarters` clamped to 0..4).
 */
export function renderQuarterHeartSvg(quarters: number, size = 24): string {
  const q = Math.max(0, Math.min(4, Math.round(quarters)));
  const uid = `km-hq-${q}`;
  const heartPath =
    'M14 24.4 C12.7 23.3 3.2 16.8 3.2 9.8 C3.2 6.0 6.1 3.4 9.5 3.4 C11.6 3.4 13.2 4.5 14 6.1 C14.8 4.5 16.4 3.4 18.5 3.4 C21.9 3.4 24.8 6.0 24.8 9.8 C24.8 16.8 15.3 23.3 14 24.4 Z';

  // Quarter fill clips: 1=top-left, 2=left-half, 3=left+bottom-right, 4=full
  let fillShapes = '';
  if (q === 4) {
    fillShapes = `<path d="${heartPath}" fill="#ef4757"/>
      <path d="M7.8 6.8 C9.2 5.6 11.1 5.9 11.7 7.1" stroke="#ffc7cc" stroke-width="1.8" stroke-linecap="round" fill="none"/>`;
  } else if (q > 0) {
    const rects =
      q === 1
        ? '<rect x="0" y="0" width="14" height="13.5"/>'
        : q === 2
          ? '<rect x="0" y="0" width="14" height="28"/>'
          : '<rect x="0" y="0" width="14" height="28"/><rect x="14" y="13.5" width="14" height="14.5"/>';
    fillShapes = `<clipPath id="${uid}"><path d="${heartPath}"/></clipPath>
      <g clip-path="url(#${uid})">
        <g fill="#ef4757">${rects}</g>
        <path d="M7.8 6.8 C9.2 5.6 11.1 5.9 11.7 7.1" stroke="#ffc7cc" stroke-width="1.6" stroke-linecap="round" fill="none"/>
      </g>`;
  }

  return `<svg class="km-heart-svg" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <path d="${heartPath}" fill="#3a1c1a" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
    ${fillShapes}
    <path d="${heartPath}" fill="none" stroke="${INK}" stroke-width="2.3" stroke-linejoin="round"/>
    <line x1="14" y1="6.4" x2="14" y2="23.4" stroke="${INK}" stroke-width="0.9" opacity="0.32"/>
    <line x1="4.4" y1="13.5" x2="23.6" y2="13.5" stroke="${INK}" stroke-width="0.9" opacity="0.32"/>
  </svg>`;
}

export function renderCurrencyIconSvg(
  kind:
    | 'supercrystal'
    | 'scarab'
    | 'sp'
    | 'key'
    | 'bosskey'
    | 'medal'
    | 'medal_perfect'
    | 'shield'
    | 'shield_broken',
  size = 20,
): string {
  switch (kind) {
    case 'supercrystal':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 20,9 16,22 8,22 4,9" fill="#23c9b4" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        <polygon points="12,2 16,9 12,19 8,9" fill="#8df5e7" opacity="0.65"/>
      </svg>`;
    case 'scarab':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <ellipse cx="12" cy="13" rx="6.5" ry="8" fill="#f5b83d" stroke="${INK}" stroke-width="2"/>
        <circle cx="12" cy="6.2" r="3" fill="#ffdf7d" stroke="${INK}" stroke-width="1.8"/>
        <line x1="12" y1="9" x2="12" y2="21" stroke="${INK}" stroke-width="1.5"/>
        <path d="M5.5 10 L2.5 8 M18.5 10 L21.5 8 M5.5 15 L2.5 17 M18.5 15 L21.5 17" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>
      </svg>`;
    case 'sp':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 15,8.8 22,9.6 16.8,14.5 18.2,21.6 12,18 5.8,21.6 7.2,14.5 2,9.6 9,8.8" fill="#ffd25a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    case 'key':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="8" cy="12" r="5" fill="#f0d17a" stroke="${INK}" stroke-width="2"/>
        <path d="M13 12 L21 12 M18 12 L18 16 M21 12 L21 15" stroke="${INK}" stroke-width="2.3" stroke-linecap="round"/>
      </svg>`;
    case 'bosskey':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="8,6 13,12 8,18 3,12" fill="#e6536b" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M13 12 L21 12 M17 12 L17 16.5 M20.5 12 L20.5 16" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`;
    case 'medal':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="14" r="7" fill="#d8a24a" stroke="${INK}" stroke-width="2"/>
        <path d="M9 3 L12 8 L15 3" fill="#e0584a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
    case 'medal_perfect':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="14" r="7" fill="#5cd8f1" stroke="${INK}" stroke-width="2"/>
        <polygon points="12,9.5 13.4,12.8 17,13 14.2,15.2 15,18.4 12,16.6 9,18.4 9.8,15.2 7,13 10.6,12.8" fill="#fff8d6"/>
        <path d="M9 3 L12 8 L15 3" fill="#ffd25a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
    case 'shield':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.5 L20 5.5 L19 13 C18.5 17.5 15.5 20.5 12 22 C8.5 20.5 5.5 17.5 5 13 L4 5.5 Z" fill="#ffd25a" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M9 12.2 L11.3 14.5 L15.8 9.2" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    case 'shield_broken':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.5 L20 5.5 L19 13 C18.5 17.5 15.5 20.5 12 22 C8.5 20.5 5.5 17.5 5 13 L4 5.5 Z" fill="#6b514c" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M13 6 L10.5 11.5 L14 13 L11 19" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
  }
}

export function renderPowerIconSvg(power: PowerId, size = 22): string {
  switch (power) {
    case 'Bomb':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11.5" cy="13.5" r="7" fill="#e8584a" stroke="${INK}" stroke-width="2"/>
        <circle cx="9.5" cy="11.5" r="2" fill="#ffc49e"/>
        <path d="M15.5 7.5 C17 5 19 4.5 20.5 5" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
        <circle cx="20.5" cy="5" r="2" fill="#ffd859"/>
      </svg>`;
    case 'Slow':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#5cd8f1" stroke="${INK}" stroke-width="2"/>
        <path d="M12 7 L12 12 L16 14.5" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    case 'Ally':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,3 20,18 12,15 4,18" fill="#f5c65c" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="12" cy="11.5" r="2.2" fill="#30c7a3" stroke="${INK}" stroke-width="1.3"/>
      </svg>`;
  }
}

export function renderSkillIconSvg(skill: SkillId, size = 22): string {
  switch (skill) {
    case 'Boost':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M13 2 L4 14 H11 L10 22 L20 10 H13 Z" fill="#ffb845" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    case 'Dash':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 12 H18 M13 6 L20 12 L13 18" fill="none" stroke="#5cd8f1" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    case 'Supershot':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9" fill="#ff7452" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    case 'Hover':
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 15 C6 12 9 18 12 15 C15 12 18 18 21 15" fill="none" stroke="#30c7a3" stroke-width="2.6" stroke-linecap="round"/>
        <ellipse cx="12" cy="9" rx="6" ry="3.5" fill="#f0e0b0" stroke="${INK}" stroke-width="2"/>
      </svg>`;
  }
}

export function renderHeroShipCrestSvg(size = 64): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 72 72" aria-hidden="true">
    <defs>
      <linearGradient id="km-ship-hull" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#fff4d6"/>
        <stop offset="55%" stop-color="#f0c878"/>
        <stop offset="100%" stop-color="#d48942"/>
      </linearGradient>
    </defs>
    <circle cx="36" cy="36" r="32" fill="rgba(16,160,144,0.16)" stroke="${INK}" stroke-width="2.5"/>
    <path d="M36 10 L58 50 L44 45 L36 55 L28 45 L14 50 Z" fill="url(#km-ship-hull)" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
    <ellipse cx="36" cy="33" rx="6.5" ry="9" fill="#30c7a3" stroke="${INK}" stroke-width="2.5"/>
    <ellipse cx="34.3" cy="30" rx="2.2" ry="3.4" fill="#bffbf0"/>
    <path d="M29 53 L36 62 L43 53 Z" fill="#ffae42" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
  </svg>`;
}
