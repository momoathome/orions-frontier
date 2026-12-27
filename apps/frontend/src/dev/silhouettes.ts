// Dev-only sheet to judge the outlines: /src/dev/silhouettes.html on the dev server. No page links
// it and the build starts from index.html, so it never ships.
import { requireSpacecraft } from '@orions-frontier/game-config';
import {
  silhouetteKeys,
  silhouetteLength,
  silhouetteOutline,
  type SilhouetteKey,
} from '../shared/lib/ship-silhouettes.js';

const SVG = 'http://www.w3.org/2000/svg';
const ATTACKER = { edge: '#ff9f1c', hull: '#33261a' };
const DEFENDER = { edge: '#5aa9ff', hull: '#1a2b42' };
/** From this size on a ship shows a dark hull with a coloured edge instead of a flat colour. */
const HULL_MIN_PX = 28;
const PROPORTION_ZOOM = 3;
/** Smallest and largest CORE_RADIUS of a station on the map. */
const STATION_RADII = [22, 64];

function svg(width: number, height: number, shape: SVGElement): SVGSVGElement {
  const root = document.createElementNS(SVG, 'svg');
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));
  root.setAttribute('viewBox', `${-width / 2} ${-height / 2} ${width} ${height}`);
  root.append(shape);
  return root;
}

function ship(key: SilhouetteKey, px: number, side: typeof ATTACKER): SVGSVGElement {
  const outline = silhouetteOutline(key, px);
  const polygon = document.createElementNS(SVG, 'polygon');
  polygon.setAttribute('points', outline.join(' '));
  polygon.setAttribute('fill', px >= HULL_MIN_PX ? side.hull : side.edge);
  polygon.setAttribute('stroke', side.edge);
  polygon.setAttribute('stroke-width', px >= HULL_MIN_PX ? '1.2' : '0');
  return svg(px, 2 * Math.max(...outline.map(([, y]) => Math.abs(y))), polygon);
}

function row(...children: (Node | string)[]): HTMLDivElement {
  const element = document.createElement('div');
  element.append(...children);
  return element;
}

for (const key of silhouetteKeys) {
  const length = document.createElement('span');
  length.textContent = `length ${silhouetteLength(key)}`;
  const large = row(ship(key, 130, ATTACKER));
  large.style.height = '140px';
  const card = document.createElement('article');
  card.append(
    row(requireSpacecraft(key).name, length),
    large,
    row(...[48, 24, 16].map((px) => ship(key, px, px === 24 ? DEFENDER : ATTACKER)))
  );
  document.querySelector('#ships')?.append(card);
}

const figure = (drawing: SVGSVGElement, label: string) => {
  const element = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  element.append(drawing, caption);
  document.querySelector('#scale')?.append(element);
};
for (const key of silhouetteKeys) {
  figure(ship(key, silhouetteLength(key) * PROPORTION_ZOOM, DEFENDER), requireSpacecraft(key).name);
}
for (const radius of STATION_RADII) {
  const px = radius * PROPORTION_ZOOM;
  const circle = document.createElementNS(SVG, 'circle');
  circle.setAttribute('r', String(px - 1));
  circle.setAttribute('fill', '#24364d');
  circle.setAttribute('stroke', '#9fb4cc');
  figure(svg(px * 2, px * 2, circle), 'Station');
}
