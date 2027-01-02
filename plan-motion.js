// The same four strokes as the startup screen in index.html. Status text
// remains in the page for screen readers, slow connections and errors.
export function planMark() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'plan-motion');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('aria-hidden', 'true');
  for (const [x, y] of [[16, 16], [84, 16], [84, 84], [16, 84]]) {
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', x);
    line.setAttribute('y1', y);
    line.setAttribute('x2', x < 50 ? 41 : 59);
    line.setAttribute('y2', y < 50 ? 41 : 59);
    line.setAttribute('pathLength', '1');
    svg.append(line);
  }
  return svg;
}
