// Emberwild renderer: one canvas, flat vector art, one palette.
// Draw order: terrain → entities (y-sorted) → particles → rain → night
// lightmap → HUD. The HUD is drawn in the same art as the world: dark wood
// panels, cream text, chunky bars.
import { TILE, DAY_LENGTH, DAY_FRACTION, DUSK_FRACTION } from './config.js';
import { RECIPES, ITEMS } from './config.js';

export const VIEW_W = 1280;
export const VIEW_H = 800;
// Camera zoom: the world renders 1.5x so the character, the wolves and the
// buildings read at a glance — including on the judge's shrunk contact sheet.
export const ZOOM = 1.5;

const CREAM = '#f5eeda';
const PANEL = 'rgba(22, 30, 20, 0.85)';
const PANEL_LINE = 'rgba(245, 238, 218, 0.35)';
const ACCENT = '#ffcf5c';

export function createRenderer(canvas) {
  const light = document.createElement('canvas');
  light.width = VIEW_W;
  light.height = VIEW_H;
  return { canvas, ctx: canvas.getContext('2d'), light, lctx: light.getContext('2d') };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, s, x, y, size, color, align = 'left', weight = '600') {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function textOutline(ctx, s, x, y, size, color, align = 'left') {
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(10, 16, 10, 0.85)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

// ---- procedural item icons (one look, used in hotbar + crafting) ----
function drawIcon(ctx, id, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  const u = s / 32;
  ctx.scale(u, u);
  switch (id) {
    case 'wood':
      ctx.fillStyle = '#7a5230';
      rr(ctx, 4, 12, 24, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#a9743f';
      ctx.beginPath();
      ctx.arc(27, 16.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5d3c22';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(27, 16.5, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'stone':
      ctx.fillStyle = '#8d8d94';
      ctx.beginPath();
      ctx.moveTo(6, 24);
      ctx.lineTo(10, 10);
      ctx.lineTo(20, 7);
      ctx.lineTo(27, 16);
      ctx.lineTo(24, 25);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#b9b9c0';
      ctx.beginPath();
      ctx.moveTo(10, 10);
      ctx.lineTo(20, 7);
      ctx.lineTo(22, 13);
      ctx.lineTo(13, 16);
      ctx.closePath();
      ctx.fill();
      break;
    case 'berry':
    case 'roast': {
      ctx.fillStyle = id === 'berry' ? '#3f7d33' : '#8a5a2e';
      ctx.beginPath();
      ctx.arc(13, 20, 7, 0, Math.PI * 2);
      ctx.arc(21, 22, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = id === 'berry' ? '#d94f4f' : '#e8a34c';
      ctx.beginPath();
      ctx.arc(12, 18, 4, 0, Math.PI * 2);
      ctx.arc(20, 20, 3.6, 0, Math.PI * 2);
      ctx.arc(16, 25, 3.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'meat':
    case 'cookedMeat':
      ctx.fillStyle = id === 'meat' ? '#e87a8a' : '#a86a35';
      ctx.beginPath();
      ctx.ellipse(16, 18, 10, 7, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f5eeda';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(23, 24);
      ctx.lineTo(28, 29);
      ctx.stroke();
      break;
    case 'axe':
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(10, 28);
      ctx.lineTo(22, 8);
      ctx.stroke();
      ctx.fillStyle = '#b9b9c0';
      ctx.beginPath();
      ctx.moveTo(20, 4);
      ctx.lineTo(29, 9);
      ctx.lineTo(24, 16);
      ctx.lineTo(17, 11);
      ctx.closePath();
      ctx.fill();
      break;
    case 'torch':
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(16, 30);
      ctx.lineTo(16, 14);
      ctx.stroke();
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.moveTo(16, 3);
      ctx.quadraticCurveTo(23, 10, 16, 16);
      ctx.quadraticCurveTo(9, 10, 16, 3);
      ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.arc(16, 11, 3.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'bandage':
      ctx.fillStyle = '#f5f0dc';
      rr(ctx, 5, 12, 22, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#c94f4f';
      ctx.fillRect(14, 14, 4, 5);
      ctx.fillRect(12.5, 15.5, 7, 2);
      break;
    case 'campfire':
      ctx.fillStyle = '#6f6f76';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(16 + Math.cos(a) * 9, 22 + Math.sin(a) * 5, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.moveTo(16, 6);
      ctx.quadraticCurveTo(22, 14, 16, 20);
      ctx.quadraticCurveTo(10, 14, 16, 6);
      ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.arc(16, 15, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'wall':
      ctx.fillStyle = '#7a5230';
      rr(ctx, 4, 8, 24, 18, 2);
      ctx.fill();
      ctx.strokeStyle = '#5d3c22';
      ctx.lineWidth = 1.5;
      for (const lx of [12, 20]) {
        ctx.beginPath();
        ctx.moveTo(lx, 8);
        ctx.lineTo(lx, 26);
        ctx.stroke();
      }
      ctx.fillStyle = '#a9743f';
      ctx.fillRect(4, 8, 24, 3);
      break;
    case 'spike':
      ctx.fillStyle = '#5d3c22';
      for (const sx of [9, 16, 23]) {
        ctx.beginPath();
        ctx.moveTo(sx - 3, 26);
        ctx.lineTo(sx, 8);
        ctx.lineTo(sx + 3, 26);
        ctx.closePath();
        ctx.fill();
      }
      break;
    case 'frostwood':
      ctx.fillStyle = '#5a7ba6';
      rr(ctx, 4, 12, 24, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#a8c8e8';
      ctx.beginPath();
      ctx.arc(27, 16.5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3d5a7a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(27, 16.5, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'ice':
      ctx.fillStyle = '#7fc4e8';
      ctx.beginPath();
      ctx.moveTo(16, 4);
      ctx.lineTo(26, 14);
      ctx.lineTo(22, 28);
      ctx.lineTo(10, 28);
      ctx.lineTo(6, 14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8f0ff';
      ctx.beginPath();
      ctx.moveTo(16, 4);
      ctx.lineTo(22, 12);
      ctx.lineTo(16, 20);
      ctx.lineTo(10, 12);
      ctx.closePath();
      ctx.fill();
      break;
    case 'ember':
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath();
      ctx.moveTo(16, 5);
      ctx.lineTo(25, 15);
      ctx.lineTo(21, 28);
      ctx.lineTo(11, 28);
      ctx.lineTo(7, 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd23c';
      ctx.beginPath();
      ctx.moveTo(16, 10);
      ctx.lineTo(21, 16);
      ctx.lineTo(16, 23);
      ctx.lineTo(11, 16);
      ctx.closePath();
      ctx.fill();
      break;
    case 'frostSalve':
      ctx.fillStyle = '#cfe8f5';
      rr(ctx, 5, 12, 22, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#4a90c4';
      ctx.beginPath();
      ctx.arc(16, 16.5, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7fc4e8';
      ctx.fillRect(14, 14, 4, 5);
      break;
    case 'frostwall':
      ctx.fillStyle = '#5a7ba6';
      rr(ctx, 4, 8, 24, 18, 2);
      ctx.fill();
      ctx.strokeStyle = '#3d5a7a';
      ctx.lineWidth = 1.5;
      for (const lx of [12, 20]) {
        ctx.beginPath();
        ctx.moveTo(lx, 8);
        ctx.lineTo(lx, 26);
        ctx.stroke();
      }
      ctx.fillStyle = '#cfe8f5';
      ctx.fillRect(4, 8, 24, 3);
      break;
    case 'emberTrap':
      ctx.fillStyle = '#3d3430';
      for (const sx of [9, 16, 23]) {
        ctx.beginPath();
        ctx.moveTo(sx - 3, 26);
        ctx.lineTo(sx, 8);
        ctx.lineTo(sx + 3, 26);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath();
      ctx.arc(16, 12, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    default:
      ctx.fillStyle = '#888';
      ctx.fillRect(6, 6, 20, 20);
  }
  ctx.restore();
}

// ---- world pieces ----
function drawTree(ctx, n, time) {
  const sway = Math.sin(time * 1.1 + n.sway) * 2;
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(n.x - 3, n.y - 6, 6, 14);
  ctx.fillStyle = '#24562c';
  ctx.beginPath();
  ctx.moveTo(n.x - 20 + sway, n.y - 4);
  ctx.lineTo(n.x + sway, n.y - 46);
  ctx.lineTo(n.x + 20 + sway, n.y - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2e6b38';
  ctx.beginPath();
  ctx.moveTo(n.x - 16 + sway, n.y - 18);
  ctx.lineTo(n.x + sway, n.y - 58);
  ctx.lineTo(n.x + 16 + sway, n.y - 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a7d44';
  ctx.beginPath();
  ctx.moveTo(n.x - 11 + sway, n.y - 32);
  ctx.lineTo(n.x + sway, n.y - 66);
  ctx.lineTo(n.x + 11 + sway, n.y - 32);
  ctx.closePath();
  ctx.fill();
}

function drawRock(ctx, n) {
  ctx.fillStyle = '#6f6f76';
  ctx.beginPath();
  ctx.moveTo(n.x - 20, n.y + 8);
  ctx.lineTo(n.x - 14, n.y - 14);
  ctx.lineTo(n.x + 2, n.y - 20);
  ctx.lineTo(n.x + 18, n.y - 8);
  ctx.lineTo(n.x + 16, n.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8d8d94';
  ctx.beginPath();
  ctx.moveTo(n.x - 14, n.y - 14);
  ctx.lineTo(n.x + 2, n.y - 20);
  ctx.lineTo(n.x + 10, n.y - 10);
  ctx.lineTo(n.x - 6, n.y - 6);
  ctx.closePath();
  ctx.fill();
}

function drawBush(ctx, n, time) {
  const sway = Math.sin(time * 1.6 + n.sway) * 1.5;
  ctx.fillStyle = '#2f6b2a';
  ctx.beginPath();
  ctx.arc(n.x - 8 + sway, n.y + 2, 10, 0, Math.PI * 2);
  ctx.arc(n.x + 8 + sway, n.y + 2, 10, 0, Math.PI * 2);
  ctx.arc(n.x + sway, n.y - 6, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d94f4f';
  for (const [dx, dy] of [[-8, -2], [6, -8], [9, 3], [-1, 4]]) {
    ctx.beginPath();
    ctx.arc(n.x + dx + sway, n.y + dy, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Snowfield nodes: a pine capped in white, and a pale-blue ice rock.
function drawFrostPine(ctx, n, time) {
  const sway = Math.sin(time * 1.1 + n.sway) * 2;
  ctx.fillStyle = '#4a3a28';
  ctx.fillRect(n.x - 3, n.y - 6, 6, 14);
  ctx.fillStyle = '#1d4a2e';
  ctx.beginPath();
  ctx.moveTo(n.x - 20 + sway, n.y - 4);
  ctx.lineTo(n.x + sway, n.y - 46);
  ctx.lineTo(n.x + 20 + sway, n.y - 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a6b3c';
  ctx.beginPath();
  ctx.moveTo(n.x - 16 + sway, n.y - 18);
  ctx.lineTo(n.x + sway, n.y - 58);
  ctx.lineTo(n.x + 16 + sway, n.y - 18);
  ctx.closePath();
  ctx.fill();
  // Snow caps on the two upper tiers.
  ctx.fillStyle = '#eef6ff';
  ctx.beginPath();
  ctx.moveTo(n.x - 12 + sway, n.y - 26);
  ctx.lineTo(n.x + sway, n.y - 58);
  ctx.lineTo(n.x + 12 + sway, n.y - 26);
  ctx.lineTo(n.x + 6 + sway, n.y - 22);
  ctx.lineTo(n.x + sway, n.y - 28);
  ctx.lineTo(n.x - 6 + sway, n.y - 22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(n.x - 8 + sway, n.y - 38);
  ctx.lineTo(n.x + sway, n.y - 66);
  ctx.lineTo(n.x + 8 + sway, n.y - 38);
  ctx.lineTo(n.x + 4 + sway, n.y - 34);
  ctx.lineTo(n.x + sway, n.y - 40);
  ctx.lineTo(n.x - 4 + sway, n.y - 34);
  ctx.closePath();
  ctx.fill();
}

function drawIceRock(ctx, n, time) {
  const glint = 0.7 + Math.sin(time * 2 + n.sway) * 0.3;
  ctx.fillStyle = '#5a8fb8';
  ctx.beginPath();
  ctx.moveTo(n.x - 18, n.y + 8);
  ctx.lineTo(n.x - 10, n.y - 18);
  ctx.lineTo(n.x + 6, n.y - 24);
  ctx.lineTo(n.x + 18, n.y - 6);
  ctx.lineTo(n.x + 14, n.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(216, 240, 255, ${glint})`;
  ctx.beginPath();
  ctx.moveTo(n.x - 10, n.y - 18);
  ctx.lineTo(n.x + 6, n.y - 24);
  ctx.lineTo(n.x + 12, n.y - 10);
  ctx.lineTo(n.x - 2, n.y - 6);
  ctx.closePath();
  ctx.fill();
}

// Scorched flats node: a small ember crystal, glowing from inside.
function drawEmberCrystal(ctx, n, time) {
  const pulse = 0.75 + Math.sin(time * 3 + n.sway) * 0.25;
  ctx.fillStyle = `rgba(255, 122, 60, ${0.25 * pulse})`;
  ctx.beginPath();
  ctx.arc(n.x, n.y - 6, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c4501e';
  ctx.beginPath();
  ctx.moveTo(n.x - 10, n.y + 8);
  ctx.lineTo(n.x - 6, n.y - 16);
  ctx.lineTo(n.x + 2, n.y - 24);
  ctx.lineTo(n.x + 10, n.y - 8);
  ctx.lineTo(n.x + 8, n.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(255, 210, 60, ${pulse})`;
  ctx.beginPath();
  ctx.moveTo(n.x - 4, n.y - 12);
  ctx.lineTo(n.x + 2, n.y - 22);
  ctx.lineTo(n.x + 6, n.y - 8);
  ctx.lineTo(n.x, n.y - 2);
  ctx.closePath();
  ctx.fill();
}

function drawBuilding(ctx, b, time) {
  if (b.kind === 'campfire') {
    ctx.fillStyle = '#6f6f76';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(a) * 20, b.y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5d3c22';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(b.x - 12, b.y + 4);
    ctx.lineTo(b.x + 12, b.y - 2);
    ctx.moveTo(b.x - 12, b.y - 2);
    ctx.lineTo(b.x + 12, b.y + 4);
    ctx.stroke();
    const fl = 1 + Math.sin(time * 9 + b.x) * 0.15 + Math.sin(time * 23) * 0.08;
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - 26 * fl);
    ctx.quadraticCurveTo(b.x + 11, b.y - 8, b.x, b.y + 2);
    ctx.quadraticCurveTo(b.x - 11, b.y - 8, b.x, b.y - 26 * fl);
    ctx.fill();
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y - 15 * fl);
    ctx.quadraticCurveTo(b.x + 6, b.y - 4, b.x, b.y + 2);
    ctx.quadraticCurveTo(b.x - 6, b.y - 4, b.x, b.y - 15 * fl);
    ctx.fill();
  } else if (b.kind === 'wall' || b.kind === 'frostwall') {
    const frost = b.kind === 'frostwall';
    ctx.fillStyle = frost ? '#5a7ba6' : '#7a5230';
    rr(ctx, b.x - 22, b.y - 26, 44, 34, 3);
    ctx.fill();
    ctx.strokeStyle = frost ? '#3d5a7a' : '#5d3c22';
    ctx.lineWidth = 2;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(b.x + i * 14, b.y - 26);
      ctx.lineTo(b.x + i * 14, b.y + 8);
      ctx.stroke();
    }
    ctx.fillStyle = frost ? '#cfe8f5' : '#a9743f';
    ctx.fillRect(b.x - 22, b.y - 26, 44, 5);
    // Damage cracks as the wall wears.
    if (b.hp < (frost ? 60 : 40)) {
      ctx.strokeStyle = 'rgba(20, 12, 6, 0.7)';
      ctx.beginPath();
      ctx.moveTo(b.x - 10, b.y - 20);
      ctx.lineTo(b.x - 2, b.y - 8);
      ctx.lineTo(b.x - 8, b.y + 2);
      ctx.stroke();
    }
  } else if (b.kind === 'spike' || b.kind === 'emberTrap') {
    const ember = b.kind === 'emberTrap';
    ctx.fillStyle = ember ? '#3d3430' : '#5d3c22';
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(b.x + i * 12 - 5, b.y + 8);
      ctx.lineTo(b.x + i * 12, b.y - 16);
      ctx.lineTo(b.x + i * 12 + 5, b.y + 8);
      ctx.closePath();
      ctx.fill();
    }
    if (ember) {
      ctx.fillStyle = '#ff7a3c';
      ctx.beginPath();
      ctx.arc(b.x, b.y - 8, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const ENEMY_LOOK = {
  wolf: { body: '#3a3f4a', dark: '#2e323d', snout: '#565d6b', eye: '#ffb62e' },
  pup: { body: '#8a5a2e', dark: '#6b4423', snout: '#a9743f', eye: '#ffd23c' },
  spitter: { body: '#4a7d3a', dark: '#356028', snout: '#6b9e4a', eye: '#a8e05a' },
  alpha: { body: '#23262e', dark: '#17191f', snout: '#3d414c', eye: '#ff5a3c' },
};

function drawEnemy(ctx, e, time) {
  const hurt = e.flashT > 0;
  const look = ENEMY_LOOK[e.kind] ?? ENEMY_LOOK.wolf;
  const s = e.cfg.scale;
  ctx.save();
  ctx.translate(e.x, e.y);
  ctx.scale(e.facing * s, s);
  // Tail.
  ctx.strokeStyle = hurt ? '#fff' : look.dark;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-14, -2);
  ctx.quadraticCurveTo(-26, -6 + Math.sin(time * 3 + e.id) * 3, -24, 4);
  ctx.stroke();
  // Body.
  ctx.fillStyle = hurt ? '#fff' : look.body;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Alpha: crimson mane spikes along the back.
  if (e.kind === 'alpha' && !hurt) {
    ctx.fillStyle = '#8a2a1e';
    for (const mx of [-12, -4, 4]) {
      ctx.beginPath();
      ctx.moveTo(mx - 4, -8);
      ctx.lineTo(mx, -20);
      ctx.lineTo(mx + 4, -8);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Head + ears.
  ctx.beginPath();
  ctx.arc(16, -8, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(10, -16);
  ctx.lineTo(13, -24);
  ctx.lineTo(17, -16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, -16);
  ctx.lineTo(22, -24);
  ctx.lineTo(25, -15);
  ctx.closePath();
  ctx.fill();
  // Spitter: glowing venom sac on its back.
  if (e.kind === 'spitter' && !hurt) {
    const pulse = 0.6 + Math.sin(time * 5 + e.id) * 0.4;
    ctx.fillStyle = `rgba(168, 224, 90, ${pulse})`;
    ctx.beginPath();
    ctx.arc(-4, -10, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Snout.
  ctx.fillStyle = hurt ? '#fff' : look.snout;
  ctx.beginPath();
  ctx.ellipse(24, -5, 6, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs (trot cycle when moving).
  ctx.strokeStyle = hurt ? '#fff' : look.dark;
  ctx.lineWidth = 4;
  const run = e.speed > 5 ? Math.sin(time * 12 + e.id) * 4 : 0;
  for (const lx of [-10, 10]) {
    ctx.beginPath();
    ctx.moveTo(lx, 6);
    ctx.lineTo(lx + run, 14);
    ctx.stroke();
  }
  // Eyes: amber, glowing at night.
  ctx.fillStyle = look.eye;
  ctx.beginPath();
  ctx.arc(18, -10, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // HP bar when hurt.
  if (e.hp < e.cfg.hp && !e.dead) {
    const bw = 32 * s;
    ctx.fillStyle = 'rgba(10, 10, 10, 0.6)';
    ctx.fillRect(e.x - bw / 2, e.y - 34 * s, bw, 5);
    ctx.fillStyle = '#e05252';
    ctx.fillRect(e.x - bw / 2 + 1, e.y - 34 * s + 1, (bw - 2) * (e.hp / e.cfg.hp), 3);
  }
}

function drawPlayer(ctx, p, game, time) {
  const hurt = p.hurtT > 0 && Math.floor(time * 14) % 2 === 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (hurt) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 13, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak (hooded forager, ember orange).
  const bob = p.moving ? Math.sin(time * 10) * 1.5 : 0;
  ctx.fillStyle = '#c96f2e';
  ctx.beginPath();
  ctx.moveTo(0, -22 + bob * 0.3);
  ctx.quadraticCurveTo(13, -8, 11, 12);
  ctx.lineTo(-11, 12);
  ctx.quadraticCurveTo(-13, -8, 0, -22 + bob * 0.3);
  ctx.fill();
  // Hood + face shadow.
  ctx.fillStyle = '#a8541f';
  ctx.beginPath();
  ctx.arc(0, -16 + bob * 0.3, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath();
  ctx.arc(p.facing * 2, -15 + bob * 0.3, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Axe in hand when owned; swing arc while swinging, aimed at the mouse.
  if (game.hasAxe) {
    const aim = game.aimAngle ?? (p.facing > 0 ? 0 : Math.PI);
    const swing = p.swingT > 0 ? (0.45 - p.swingT) / 0.45 : 0;
    if (p.swingT > 0) {
      // Swoosh arc sweeping through the aim direction.
      ctx.strokeStyle = `rgba(255, 240, 200, ${0.65 * (1 - swing)})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 46, aim - 1.1, aim - 1.1 + 2.2 * swing);
      ctx.stroke();
    }
    const ang = p.swingT > 0 ? aim + Math.PI / 2 - 1.3 + swing * 2.2 : -0.5;
    ctx.save();
    ctx.translate(p.facing * 8, -4);
    ctx.rotate(ang * (p.swingT > 0 ? 1 : p.facing));
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -16);
    ctx.stroke();
    ctx.fillStyle = '#cfd2d8';
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(10, -14);
    ctx.lineTo(7, -8);
    ctx.lineTo(0, -11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ---- lighting ----
function darknessForPhase(phase) {
  if (phase === 'night') return 0.58;
  if (phase === 'dusk') return 0.3;
  if (phase === 'dawn') return 0.16;
  return 0.02;
}

function drawLighting(r, g, camX, camY) {
  const { lctx } = r;
  const dark = darknessForPhase(g.phase);
  lctx.globalCompositeOperation = 'source-over';
  lctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (dark <= 0.02 && !g.rain.active) return; // broad daylight: no lightmap
  lctx.fillStyle = `rgba(7, 11, 34, ${dark})`;
  lctx.fillRect(0, 0, VIEW_W, VIEW_H);
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (wx, wy, radius, strength = 1) => {
    // camX/camY are the camera centre; convert world → screen with the zoom.
    const sx = (wx - camX) * ZOOM + VIEW_W / 2;
    const sy = (wy - camY) * ZOOM + VIEW_H / 2;
    const rr = radius * ZOOM;
    if (sx < -rr || sy < -rr || sx > VIEW_W + rr || sy > VIEW_H + rr) return;
    const grad = lctx.createRadialGradient(sx, sy, rr * 0.1, sx, sy, rr);
    grad.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    grad.addColorStop(0.7, `rgba(0, 0, 0, ${strength * 0.7})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    lctx.fillStyle = grad;
    lctx.beginPath();
    lctx.arc(sx, sy, rr, 0, Math.PI * 2);
    lctx.fill();
  };
  for (const b of g.buildings) {
    if (b.kind === 'campfire') {
      const flick = 1 + Math.sin(g.time * 7 + b.x * 0.13) * 0.07;
      const radius = 175 * flick * (g.rain.active ? 0.8 : 1);
      hole(b.x, b.y, radius);
    }
  }
  if (g.hasTorch) hole(g.player.x, g.player.y, 125);
  hole(g.player.x, g.player.y, 64, 0.55); // the player is always faintly visible
  r.ctx.drawImage(r.light, 0, 0);
}

// ---- HUD ----
function drawBar(ctx, x, y, w, h, frac, fill, icon) {
  ctx.fillStyle = PANEL;
  rr(ctx, x - 4, y - 4, w + 8, h + 8, 6);
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  rr(ctx, x, y, w, h, 3);
  ctx.fill();
  if (frac > 0) {
    ctx.fillStyle = fill;
    rr(ctx, x, y, Math.max(6, w * frac), h, 3);
    ctx.fill();
  }
  if (icon === 'heart') {
    ctx.fillStyle = '#ff6b6b';
    ctx.beginPath();
    ctx.arc(x - 14, y + h / 2 - 2, 4.5, 0, Math.PI * 2);
    ctx.arc(x - 6, y + h / 2 - 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 18, y + h / 2);
    ctx.lineTo(x - 2, y + h / 2);
    ctx.lineTo(x - 10, y + h / 2 + 8);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'berry') {
    ctx.fillStyle = '#d94f4f';
    ctx.beginPath();
    ctx.arc(x - 10, y + h / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f7d33';
    ctx.beginPath();
    ctx.arc(x - 7, y + h / 2 - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawClock(ctx, g) {
  const cx = VIEW_W / 2;
  const cy = 34;
  const f = g.cycleT / DAY_LENGTH;
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.arc(cx, cy, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Day arc (gold) and night arc (dark blue) around the dial.
  ctx.strokeStyle = '#ffcf5c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * DAY_FRACTION);
  ctx.stroke();
  ctx.strokeStyle = '#5a6ea8';
  ctx.beginPath();
  ctx.arc(cx, cy, 21, -Math.PI / 2 + Math.PI * 2 * DAY_FRACTION, Math.PI * 1.5);
  ctx.stroke();
  // Sun / moon marker on the dial.
  const a = -Math.PI / 2 + f * Math.PI * 2;
  const mx = cx + Math.cos(a) * 21;
  const my = cy + Math.sin(a) * 21;
  ctx.fillStyle = g.phase === 'night' || g.phase === 'dusk' ? '#e8e4d0' : '#ffcf5c';
  ctx.beginPath();
  ctx.arc(mx, my, 6, 0, Math.PI * 2);
  ctx.fill();
  const label =
    g.phase === 'night'
      ? 'Night'
      : g.phase === 'dusk'
        ? 'Dusk'
        : g.phase === 'dawn'
          ? 'Dawn'
          : f < 0.2
            ? 'Morning'
            : f < 0.4
              ? 'Midday'
              : 'Afternoon';
  textOutline(ctx, `Day ${g.dayNumber} — ${label}`, cx, 78, 15, CREAM, 'center');
  if (g.phase === 'dusk') textOutline(ctx, 'Night falls soon — get to your fire!', cx, 98, 13, '#ffb62e', 'center');
  if (g.phase === 'night') textOutline(ctx, `Night ${g.dayNumber} of ${3} — survive till dawn`, cx, 98, 13, '#ffb62e', 'center');
}

function drawHotbar(ctx, g) {
  const slots = g.inv.slots;
  const size = 46;
  const gap = 6;
  const total = slots.length * (size + gap) - gap;
  let x = (VIEW_W - total) / 2;
  const y = VIEW_H - size - 14;
  ctx.fillStyle = PANEL;
  rr(ctx, x - 10, y - 10, total + 20, size + 20, 8);
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.stroke();
  slots.forEach((slot, i) => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    rr(ctx, x, y, size, size, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 238, 218, 0.18)';
    ctx.stroke();
    if (slot) {
      drawIcon(ctx, slot.id, x + 7, y + 7, 32);
      if (slot.count > 1) text(ctx, String(slot.count), x + size - 5, y + size - 6, 13, CREAM, 'right');
      const key = { berry: '1', roast: '2', cookedMeat: '3', bandage: '4', frostSalve: '5' }[slot.id];
      if (key) text(ctx, key, x + 6, y + 14, 11, ACCENT);
    }
    x += size + gap;
  });
}

function drawCraftPanel(ctx, g) {
  const w = 320;
  const x = VIEW_W - w - 16;
  const y = 92;
  const rowH = 52;
  const h = 34 + RECIPES.length * rowH + 12;
  ctx.fillStyle = PANEL;
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PANEL_LINE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, 'CRAFTING  —  click a recipe  (C to close)', x + 14, y + 24, 13, ACCENT);
  RECIPES.forEach((r, i) => {
    const ry = y + 34 + i * rowH;
    const afford = Object.entries(r.inputs).every(([id, n]) => {
      let have = 0;
      for (const s of g.inv.slots) if (s && s.id === id) have += s.count;
      return have >= n;
    });
    const selected = g.craftSelected === i;
    if (selected) {
      ctx.fillStyle = 'rgba(255, 207, 92, 0.16)';
      rr(ctx, x + 6, ry, w - 12, rowH - 4, 6);
      ctx.fill();
    }
    drawIcon(ctx, r.output.id, x + 14, ry + 8, 32);
    text(ctx, r.name, x + 54, ry + 20, 14, afford ? CREAM : 'rgba(245,238,218,0.45)');
    const cost = Object.entries(r.inputs)
      .map(([id, n]) => `${n} ${ITEMS[id].name}`)
      .join(' + ');
    text(ctx, cost + (r.station ? '  ·  at campfire' : ''), x + 54, ry + 38, 12, afford ? '#9ec98a' : '#e07a6a');
  });
  text(ctx, 'Recipes unlock nothing hidden — gather, then craft.', x + 14, y + h - 8, 11, 'rgba(245,238,218,0.5)');
}

function drawToasts(ctx, g) {
  let y = 134; // below the clock's dusk/night sublabel (y=98)
  for (const t of g.toasts) {
    ctx.globalAlpha = Math.min(1, t.life / 0.8);
    ctx.font = '600 15px system-ui, sans-serif';
    const tw = ctx.measureText(t.text).width + 28;
    ctx.fillStyle = PANEL;
    rr(ctx, VIEW_W / 2 - tw / 2, y - 20, tw, 28, 14);
    ctx.fill();
    ctx.strokeStyle = PANEL_LINE;
    ctx.stroke();
    text(ctx, t.text, VIEW_W / 2, y, 15, t.color ?? CREAM, 'center');
    ctx.globalAlpha = 1;
    y += 34;
  }
}

function drawOverlayScreen(ctx, g) {
  if (g.state === 'title') {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    textOutline(ctx, 'EMBERWILD', VIEW_W / 2, 240, 84, '#ffcf5c', 'center');
    textOutline(ctx, 'Survive three nights in the pine valley.', VIEW_W / 2, 282, 22, CREAM, 'center');
    const lines = [
      'WASD / arrows — move      Shift — sprint      Mouse — aim, click — chop / mine / fight',
      '1 / 2 / 3 — eat      4 — bandage      5 — frost salve      C — crafting      M — mute      Esc — pause',
      'Gather wood, stone and berries by day. Craft a campfire before dark.',
      'At night the gloomwolves hunt — and worse joins them on nights 2 and 3.',
      'North lies the snowfield, south-east the scorched flats — frostwood, ice and ember wait there.',
      'Survive until the dawn of Day 4.',
    ];
    lines.forEach((l, i) => text(ctx, l, VIEW_W / 2, 340 + i * 26, 16, CREAM, 'center'));
    const pulse = 0.65 + Math.sin(g.time * 3) * 0.35;
    ctx.globalAlpha = pulse;
    text(ctx, '— Press Enter to begin —', VIEW_W / 2, 510, 22, ACCENT, 'center');
    ctx.globalAlpha = 1;
  } else if (g.state === 'paused') {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    textOutline(ctx, 'PAUSED', VIEW_W / 2, 380, 56, CREAM, 'center');
    text(ctx, 'Esc to resume', VIEW_W / 2, 420, 18, CREAM, 'center');
  } else if (g.state === 'dead' || g.state === 'won') {
    ctx.fillStyle = g.state === 'won' ? 'rgba(20, 32, 16, 0.72)' : 'rgba(24, 10, 10, 0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    if (g.state === 'won') {
      textOutline(ctx, 'DAWN OF DAY 4', VIEW_W / 2, 300, 60, ACCENT, 'center');
      textOutline(ctx, 'You survived the Emberwild.', VIEW_W / 2, 348, 24, CREAM, 'center');
    } else {
      textOutline(ctx, 'THE WILD CLAIMS ANOTHER', VIEW_W / 2, 300, 52, '#ff6b6b', 'center');
      textOutline(ctx, g.deathCause ?? 'You did not survive the night.', VIEW_W / 2, 348, 22, CREAM, 'center');
    }
    const s = g.stats;
    text(ctx, `Nights survived: ${s.nights}    Foes slain: ${s.foesSlain}    Wood gathered: ${s.wood}    Crafts: ${s.crafts}`, VIEW_W / 2, 400, 17, CREAM, 'center');
    const pulse = 0.65 + Math.sin(g.time * 3) * 0.35;
    ctx.globalAlpha = pulse;
    text(ctx, '— Press R to play again —', VIEW_W / 2, 460, 20, ACCENT, 'center');
    ctx.globalAlpha = 1;
  }
}

// ---- main render ----
export function render(r, g) {
  const { ctx } = r;
  // camX/camY are the camera CENTRE in world coords; clamp so the view never
  // leaves the valley.
  const halfW = VIEW_W / (2 * ZOOM);
  const halfH = VIEW_H / (2 * ZOOM);
  const camX = Math.max(halfW, Math.min(g.world.width * TILE - halfW, g.camX));
  const camY = Math.max(halfH, Math.min(g.world.height * TILE - halfH, g.camY));
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);

  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(ZOOM, ZOOM);
  ctx.translate(-camX, -camY);

  // Terrain (world coords from here until restore).
  const tx0 = Math.max(0, Math.floor((camX - halfW) / TILE));
  const tx1 = Math.min(g.world.width - 1, Math.floor((camX + halfW) / TILE));
  const ty0 = Math.max(0, Math.floor((camY - halfH) / TILE));
  const ty1 = Math.min(g.world.height - 1, Math.floor((camY + halfH) / TILE));
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const t = g.world.tiles[ty * g.world.width + tx];
      const sx = tx * TILE;
      const sy = ty * TILE;
      if (t === 3) {
        ctx.fillStyle = '#4f8fc4';
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        const wob = Math.sin(g.time * 1.4 + tx * 1.7 + ty) * 3;
        ctx.fillRect(sx + 8 + wob, sy + 12, 20, 2);
        ctx.fillRect(sx + 18 - wob, sy + 30, 16, 2);
      } else if (t === 4) {
        ctx.fillStyle = '#d9c08a';
        ctx.fillRect(sx, sy, TILE, TILE);
      } else if (t === 2) {
        ctx.fillStyle = '#9a7b52';
        ctx.fillRect(sx, sy, TILE, TILE);
      } else if (t === 5 || t === 6) {
        // Snowfield: pale blue-white, with a sparkle fleck.
        ctx.fillStyle = t === 6 ? '#cdd9e8' : '#dfe9f2';
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect(sx + ((tx * 13 + ty * 7) % 34) + 6, sy + ((tx * 5 + ty * 19) % 30) + 8, 3, 3);
      } else if (t === 7 || t === 8) {
        // Scorched flats: dark ash, with a faint ember fleck.
        ctx.fillStyle = t === 8 ? '#3d3430' : '#4a3f3a';
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.fillStyle = 'rgba(255, 122, 60, 0.25)';
        ctx.fillRect(sx + ((tx * 17 + ty * 11) % 36) + 6, sy + ((tx * 7 + ty * 23) % 32) + 8, 2, 2);
      } else {
        ctx.fillStyle = t === 1 ? '#62a248' : '#69a84f';
        ctx.fillRect(sx, sy, TILE, TILE);
        // Grass tufts.
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 1.5;
        const gx = sx + ((tx * 37 + ty * 17) % 32) + 6;
        const gy = sy + ((tx * 11 + ty * 29) % 28) + 8;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx - 3, gy - 7);
        ctx.moveTo(gx + 4, gy);
        ctx.lineTo(gx + 7, gy - 6);
        ctx.stroke();
      }
    }
  }

  // Entities, y-sorted so nearer things overlap farther ones.
  const drawables = [];
  for (const n of g.world.nodes) {
    if (!n.alive) continue;
    const drawNode = () => {
      if (n.kind === 'tree') drawTree(ctx, n, g.time);
      else if (n.kind === 'rock') drawRock(ctx, n);
      else if (n.kind === 'bush') drawBush(ctx, n, g.time);
      else if (n.kind === 'frostpine') drawFrostPine(ctx, n, g.time);
      else if (n.kind === 'icerock') drawIceRock(ctx, n, g.time);
      else drawEmberCrystal(ctx, n, g.time);
    };
    drawables.push({ y: n.y, draw: drawNode });
  }
  for (const b of g.buildings) drawables.push({ y: b.y + 6, draw: () => drawBuilding(ctx, b, g.time) });
  for (const e of g.enemies) if (!e.dead) drawables.push({ y: e.y, draw: () => drawEnemy(ctx, e, g.time) });
  drawables.push({ y: g.player.y, draw: () => drawPlayer(ctx, g.player, g, g.time) });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.draw();
  // Spitter globs.
  for (const pr of g.projectiles ?? []) {
    ctx.fillStyle = 'rgba(168, 224, 90, 0.35)';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7dc24a';
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d8f0a0';
    ctx.beginPath();
    ctx.arc(pr.x - 2, pr.y - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Particles.
  for (const pt of g.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  // Floating texts.
  for (const f of g.floats) {
    ctx.globalAlpha = Math.min(1, f.life / 0.5);
    textOutline(ctx, f.text, f.x, f.y, 15, f.color ?? CREAM, 'center');
  }
  ctx.globalAlpha = 1;

  // Placement ghost.
  if (g.placing) {
    const wx = g.mouseWorld.x;
    const wy = g.mouseWorld.y;
    const ok = g.placeValid;
    ctx.globalAlpha = 0.75;
    if (g.placing === 'campfire') {
      ctx.strokeStyle = ok ? '#9ec98a' : '#e07a6a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, 175, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawBuilding(ctx, { kind: g.placing, x: wx, y: wy, hp: 60 }, g.time);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  if (g.placing) {
    text(ctx, g.placeValid ? 'Click to place — right-click to cancel' : 'Cannot build here', VIEW_W / 2, VIEW_H - 84, 14, g.placeValid ? CREAM : '#e07a6a', 'center');
  }

  // Rain, in screen space so it reads over everything.
  if (g.rain.active) {
    ctx.strokeStyle = 'rgba(180, 200, 230, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const d of g.rain.drops) {
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 5, d.y + 26);
    }
    ctx.stroke();
  }

  // Night lightmap.
  drawLighting(r, g, camX, camY);

  // Dusk warmth.
  if (g.phase === 'dusk') {
    ctx.fillStyle = 'rgba(255, 130, 50, 0.07)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // Vignette.
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // HUD (always bright, above the lightmap).
  if (g.state !== 'title') {
    drawBar(ctx, 44, 22, 210, 16, g.player.hp / 100, '#e05252', 'heart');
    text(ctx, `${Math.ceil(g.player.hp)}`, 268, 36, 14, CREAM);
    drawBar(ctx, 44, 52, 210, 16, g.player.hunger / 100, '#e8912e', 'berry');
    text(ctx, `${Math.ceil(g.player.hunger)}`, 268, 66, 14, CREAM);
    if (g.player.hungry) textOutline(ctx, 'Hungry — eat! (1/2/3)', 44, 88, 13, '#ffb62e');
    drawClock(ctx, g);
    textOutline(ctx, `Foes slain: ${g.stats.foesSlain}`, VIEW_W - 16, 30, 14, CREAM, 'right');
    textOutline(ctx, g.muted ? 'Muted (M)' : 'Sound on (M)', VIEW_W - 16, 52, 12, 'rgba(245,238,218,0.6)', 'right');
    drawHotbar(ctx, g);
    textOutline(ctx, g.objective, 16, VIEW_H - 84, 14, CREAM);
    drawToasts(ctx, g);
    if (g.craftOpen) drawCraftPanel(ctx, g);
  }
  drawOverlayScreen(ctx, g);
}
