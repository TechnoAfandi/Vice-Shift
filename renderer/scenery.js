// Background artwork, drawn for this app: a made-up beach town at dusk.
(() => {
  const flamingo = `<g class="bird"><path class="line" stroke-width="7" d="M35 80C14 72 12 52 26 44 40 36 38 18 26 16"/><circle cx="25" cy="17" r="7"/><path class="beak" d="M20 13 8 23l3 6 13-7z"/></g>
    <path d="M30 78c4-20 32-24 48-12 12 8 18 18 21 26-15 2-37 8-53 4-12-3-18-8-16-18z"/><path class="line" stroke-width="3" d="M56 95v57h-8M62 95l14 23-18 8"/>`;
  const palm = 'M0 0C3-40 1-72-8-104l6-2C8-74 12-40 10 0zM-5-104c-14-18-32-20-46-10 16-3 30 0 46 10zm0 0c-10-26-24-36-40-36 15 8 26 20 40 36zm0 0c-3-28 6-42 22-50-8 18-12 32-22 50zm0 0c12-22 28-26 46-18-18 0-32 7-46 18zm0 0c18-8 34-2 42 14-13-10-26-14-42-14zm0 0c-14 0-26 10-30 26 9-13 17-20 30-26z';
  // x, width, height, neon colour, style
  const hotels = [[10, 120, 96, 't', 'step'], [142, 90, 142, 'p', 'fin'], [246, 150, 84, 'o', 'round'], [420, 104, 168, 't', 'step'], [540, 130, 104, 'p', 'round'], [690, 84, 150, 'o', 'fin'], [790, 140, 92, 't', 'step'], [946, 100, 132, 'p', 'fin'], [1060, 134, 88, 'o', 'round']];
  const G = 220;
  const building = ([x, w, h, c, style]) => {
    const y = G - h;
    const mid = x + w / 2;
    let s = '';
    if (style === 'step') s = `<path d="M${x} ${G}V${y + 26}h${w * .2}V${y + 12}h${w * .15}V${y}h${w * .3}v12h${w * .15}v14h${w * .2}V${G}z"/><path class="neon ${c}" d="M${mid} ${y - 16}V${y + 30}M${mid - 9} ${y + 4}V${y + 30}M${mid + 9} ${y + 4}V${y + 30}"/>`;
    if (style === 'fin') s = `<path d="M${x} ${G}V${y + 18}h${w - 24}V${y}h14v18h10V${G}z"/><path class="neon ${c}" d="M${x + w - 17} ${y + 6}V${y + h * .55}M${x} ${y + 24}h${w - 30}"/>`;
    if (style === 'round') s = `<path d="M${x} ${G}V${y + 30}q0-30 30-30h${w - 60}q30 0 30 30V${G}z"/><path class="neon ${c}" d="M${x + 4} ${y + 34}q0-28 28-28h${w - 64}q28 0 28 28"/>`;
    for (let r = y + 42; r < G - 18; r += 20) {
      for (let k = x + 12; k < x + w - 28; k += 18) if (Math.random() < .55) s += `<rect class="win${Math.random() < .3 ? ' blink' : ''}" style="animation-delay:-${(Math.random() * 9).toFixed(1)}s" x="${k}" y="${r}" width="9" height="8" rx="1"/>`;
    }
    return s;
  };

  document.querySelector('.skyline').innerHTML = `
    <div class="lights"><i></i><i></i></div>
    <div class="heli"><svg viewBox="0 0 90 90"><path class="lamp" d="M20 30-14 90h44z"/><path d="M8 20C8 12 18 8 30 8c10 0 16 6 18 10l34-4v4l-32 6c-4 6-14 8-22 8C16 32 8 28 8 20zM28 3h3v6h-3zM14 36h32v2H14zM20 31h2v6h-2zM36 31h2v6h-2z"/><path class="rotor" d="M1 1h58v2H1z"/><circle class="blip" cx="82" cy="13" r="2.5"/></svg></div>
    <svg class="town" viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice">${hotels.map(building).join('')}
      ${[[136, 1], [408, .85], [532, 1.1], [782, .9], [1054, 1.05]].map(([x, k]) => `<path class="tree" transform="translate(${x} ${G}) scale(${k})" d="${palm}"/>`).join('')}</svg>
    <svg class="flamingo" viewBox="0 0 100 156">${flamingo}</svg><svg class="flamingo small" viewBox="0 0 100 156">${flamingo}</svg>`;

  document.querySelector('.water').innerHTML = `<svg class="boat" viewBox="0 0 130 30"><path d="M42 14h54l32-5c-6 11-13 15-21 15H50z"/><path d="m78 14 9-9h7l-3 9z"/><path class="wake" d="M0 22h40M10 26h44M18 17h20"/></svg>`;
  document.querySelector('.gulls').innerHTML = [[0, 0, 1], [26, 12, .8], [-22, 16, .7]].map(([x, y, k]) => `<svg viewBox="0 0 30 12" style="left:${x + 24}px;top:${y}px;width:${22 * k}px"><path d="M1 8Q8 0 15 8 22 0 29 8"/></svg>`).join('');
})();
