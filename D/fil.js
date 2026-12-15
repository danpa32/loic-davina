// Section « Les lieux » : le fil rouge qui suit le défilement, et l'accès au dîner.

// Le fil « scroll path » : sa pointe suit une ligne fixe de l'écran ; il se dessine en descendant et se rembobine en remontant.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const parcours = document.getElementById('parcours');
  const svg = document.getElementById('fil');
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const LIGNE = .62;          // la pointe se tient à 62 % de la hauteur de l'écran
  let traces = [], pointe = null, principal = null, trace = 0, cible = 0, dernier = 0, anim = 0;

  const boite = sel => {
    const r = parcours.querySelector(sel).getBoundingClientRect(), p = parcours.getBoundingClientRect();
    const x = r.left - p.left, y = r.top - p.top;
    return { g: x, d: x + r.width, h: y, b: y + r.height, cx: x + r.width / 2, cy: y + r.height / 2 };
  };
  const pt = (x, y) => ({ x, y });
  // Courbe douce de a vers b ; ta / tb : tangente au départ / à l'arrivée ('h' ou 'v').
  const C = (a, b, ta = 'v', tb = 'v', k = .6) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const c1 = ta === 'h' ? pt(a.x + dx * k, a.y) : pt(a.x, a.y + dy * k);
    const c2 = tb === 'h' ? pt(b.x - dx * k, b.y) : pt(b.x, b.y - dy * k);
    return ` C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;
  };
  const L = b => ` L${b.x},${b.y}`;
  const M = a => `M${a.x},${a.y}`;

  function nouveau(d, cls) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('class', cls);
    svg.appendChild(p);
    return p;
  }
  // Pour chaque tracé : table « longueur → hauteur », pour savoir jusqu'où dessiner.
  function preparer(p) {
    const lg = p.getTotalLength(), pas = 6, table = [];
    // Clé de défilement : les passages horizontaux « coûtent » aussi du défilement,
    // sinon ils apparaîtraient d'un coup. La clé reste répartie entre le haut et le bas du fil.
    const pts = [];
    for (let l = 0; l < lg; l += pas) pts.push([l, p.getPointAtLength(l)]);
    pts.push([lg, p.getPointAtLength(lg)]);
    let cumul = 0, y0 = pts[0][1].y, y1 = y0;
    const cles = pts.map(([l, q], i) => {
      if (i) { const r = pts[i - 1][1]; cumul += Math.abs(q.y - r.y) + .8 * Math.abs(q.x - r.x); }
      y1 = Math.max(y1, q.y);
      return cumul;
    });
    pts.forEach(([l], i) => table.push([l, y0 + (y1 - y0) * cles[i] / (cumul || 1)]));
    p.style.strokeDasharray = `${lg} ${lg}`;
    p.style.strokeDashoffset = lg;
    return { el: p, lg, table };
  }
  function longueurA(t, y) {
    for (const [l, py] of t.table) if (py > y) return l;
    return t.lg;
  }

  function dessiner() {
    if (document.body.classList.contains('chargement')) return;
    const w = parcours.clientWidth, h = parcours.clientHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.textContent = '';
    traces = [];

    // Ordre du fil sur ordinateur (serpentin) et sur téléphone (ordre de la page).
    const ordi = ['.ceremonie', '.cliche-1', '.etape-cortege', '.apero', '.cliche-2', '.diner'];
    const tel  = ['.ceremonie', '.etape-cortege', '.cliche-1', '.apero', '.cliche-2', '.diner'];
    const bs = (w > 760 ? ordi : tel).map(boite);
    const noeuds = [];
    const premier = bs[0], dernier = bs[bs.length - 1];
    const debut = pt(premier.cx, premier.h - 70);
    let d = M(debut) + L(pt(premier.cx, premier.cy));
    if (w > 760) {
      // Courbe arrondie qui passe par le centre de chaque bloc (spline de Catmull-Rom).
      // Passage par la colonne de droite, vide, à côté de la cérémonie et de l'apéro : le fil part bien à droite.
      const droite = w * .8;
      const p = [debut];
      bs.forEach((x, i) => {
        p.push(pt(x.cx, x.cy));
        if (ordi[i] === '.ceremonie' || ordi[i] === '.apero') p.push(pt(droite, x.cy + (x.b - x.h) * .25));
      });
      p.push(pt(dernier.cx, dernier.b + 40));
      noeuds.push(p[p.length - 1]);
      const k = .4;    // plus grand = virages plus amples
      d = M(p[0]);
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
        d += ` C${b.x + (c.x - a.x) * k},${b.y + (c.y - a.y) * k} ${c.x - (e.x - b.x) * k},${c.y - (e.y - b.y) * k} ${c.x},${c.y}`;
      }
    } else {
      // téléphone : il serpente d'un bord à l'autre entre deux blocs
      for (let i = 1; i < bs.length; i++) {
        const a = pt(bs[i - 1].cx, bs[i - 1].b), z = pt(bs[i].cx, bs[i].h);
        const milieu = pt(i % 2 ? w * .9 : w * .1, (a.y + z.y) / 2);
        d += L(a) + C(a, milieu, 'v', 'v', .9) + C(milieu, z, 'v', 'v', .9) + L(pt(bs[i].cx, bs[i].cy));
      }
    }
    const raccourcis = [];
    // ombre pointillée : on devine le chemin qui reste à parcourir
    nouveau(d, 'trace-fond');
    raccourcis.forEach(r => traces.push(preparer(nouveau(r, 'raccourci'))));
    principal = preparer(nouveau(d, 'principal'));
    traces.push(principal);
    noeuds.forEach(c => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', c.x); e.setAttribute('cy', c.y); e.setAttribute('r', 4); e.setAttribute('class', 'noeud'); e.dataset.y = c.y; svg.appendChild(e); });
    pointe = document.createElementNS(NS, 'circle'); pointe.setAttribute('r', 4.5); pointe.setAttribute('class', 'pointe'); svg.appendChild(pointe);
    if (!trace) trace = lecture() === Infinity ? 1e9 : Math.min(lecture(), 0);
    cancelAnimationFrame(anim); anim = requestAnimationFrame(avancer);
  }

  // Hauteur de lecture : 62 % de l'écran, qui glisse vers le bas en fin de page pour finir le fil.
  function lecture() {
    if (calme.matches) return Infinity;
    const ih = innerHeight, reste = document.documentElement.scrollHeight - scrollY - ih;
    const t = Math.max(0, Math.min(1, 1 - reste / (ih * .6)));
    return ih * (LIGNE + (1 - LIGNE) * t) - parcours.getBoundingClientRect().top;
  }
  // Le fil rattrape la cible en douceur (12 % de l'écart par image), et se rembobine un peu plus vite.
  function avancer() {
    if (!principal) return;
    const y = lecture();
    const maintenant = performance.now(), dt = Math.min(64, maintenant - (dernier || maintenant)); dernier = maintenant;
    if (calme.matches) trace = y; else {
      const ecart = y - trace, vitesse = 1600 * (ecart < 0 ? 1.5 : 1) * dt / 1000;
      trace += Math.sign(ecart) * Math.min(Math.abs(ecart) * (ecart < 0 ? .18 : .12), vitesse || Infinity);
      if (Math.abs(ecart) < .5) trace = y;
    }
    traces.forEach(t => { t.el.style.strokeDashoffset = t.lg - longueurA(t, trace); });
    svg.querySelectorAll('.noeud').forEach(n => n.classList.toggle('atteint', +n.dataset.y <= trace));
    const l = longueurA(principal, trace), p = principal.el.getPointAtLength(l);
    pointe.setAttribute('cx', p.x); pointe.setAttribute('cy', p.y);
    pointe.style.opacity = l > 0 && l < principal.lg && !calme.matches ? 1 : 0;
    anim = Math.abs(y - trace) > .5 ? requestAnimationFrame(avancer) : (dernier = 0, 0);
  }
  addEventListener('scroll', () => { if (!anim) anim = requestAnimationFrame(avancer); }, { passive: true });
  addEventListener('resize', () => { if (!anim) anim = requestAnimationFrame(avancer); });
  new ResizeObserver(() => requestAnimationFrame(dessiner)).observe(parcours);
  document.addEventListener('textes-poses', () => requestAnimationFrame(dessiner));   // envoyé par site.js
  document.fonts && document.fonts.ready.then(() => requestAnimationFrame(dessiner));
  parcours.addEventListener('toggle', () => requestAnimationFrame(dessiner), true);
})();

// Accès au dîner (démonstration : le mot de passe est lisible dans la page).
document.getElementById('acces-diner').addEventListener('submit', e => {
  e.preventDefault();
  const champ = document.getElementById('code');
  if (champ.value.trim().toUpperCase() === 'OLIVE') {
    document.getElementById('diner-ouvert').hidden = false;
    document.getElementById('acces-diner').hidden = true;
  } else { champ.value = ''; champ.placeholder = 'Code incorrect'; }
});
