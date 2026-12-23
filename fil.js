// Section « Les lieux » : le fil rouge qui suit le défilement, et l'accès au dîner.

// Le fil « scroll path » : sa pointe suit une ligne fixe de l'écran ; il se dessine en descendant et se rembobine en remontant.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const parcours = document.getElementById('parcours');
  const svg = document.getElementById('fil');
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const LIGNE = .62;          // la pointe se tient à 62 % de la hauteur de l'écran
  let traces = [], pointe = null, principal = null, trace = 0, dernier = 0, anim = 0;

  const boite = sel => {
    const r = parcours.querySelector(sel).getBoundingClientRect(), p = parcours.getBoundingClientRect();
    const x = r.left - p.left, y = r.top - p.top;
    return { g: x, d: x + r.width, h: y, b: y + r.height, cx: x + r.width / 2, cy: y + r.height / 2 };
  };
  const pt = (x, y) => ({ x, y });

  // Le tracé est une suite de segments (droites et courbes de Bézier) que l'on échantillonne
  // soi-même : c'est bien plus rapide que de demander au navigateur des centaines de points,
  // et le fil se redessine sans à-coup quand une carte se déplie.
  let segs = [];
  const M = a => { segs = [{ type: 'M', p: a }]; };
  const L = b => segs.push({ type: 'L', p: b });
  const B = (c1, c2, b) => segs.push({ type: 'C', c1, c2, p: b });
  // Courbe douce vers b ; ta / tb : tangente au départ / à l'arrivée ('h' ou 'v').
  const C = (a, b, ta = 'v', tb = 'v', k = .6) => {
    const dx = b.x - a.x, dy = b.y - a.y;
    B(ta === 'h' ? pt(a.x + dx * k, a.y) : pt(a.x, a.y + dy * k), tb === 'h' ? pt(b.x - dx * k, b.y) : pt(b.x, b.y - dy * k), b);
  };
  const r1 = v => Math.round(v * 10) / 10;
  const chemin = () => segs.map(s => s.type === 'C'
    ? `C${r1(s.c1.x)},${r1(s.c1.y)} ${r1(s.c2.x)},${r1(s.c2.y)} ${r1(s.p.x)},${r1(s.p.y)}`
    : `${s.type}${r1(s.p.x)},${r1(s.p.y)}`).join(' ');
  // Points le long du tracé, tous les ~6 px : [longueur, x, y].
  function echantillons() {
    const pts = [];
    let prec = segs[0].p, lg = 0;
    pts.push([0, prec.x, prec.y]);
    for (const s of segs.slice(1)) {
      const a = prec, n = s.type === 'L' ? 1 : Math.max(8, Math.ceil((Math.hypot(s.c1.x - a.x, s.c1.y - a.y) + Math.hypot(s.c2.x - s.c1.x, s.c2.y - s.c1.y) + Math.hypot(s.p.x - s.c2.x, s.p.y - s.c2.y)) / 6));
      let q0 = a;
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const q = s.type === 'L' ? s.p : pt(
          u * u * u * a.x + 3 * u * u * t * s.c1.x + 3 * u * t * t * s.c2.x + t * t * t * s.p.x,
          u * u * u * a.y + 3 * u * u * t * s.c1.y + 3 * u * t * t * s.c2.y + t * t * t * s.p.y);
        lg += Math.hypot(q.x - q0.x, q.y - q0.y);
        pts.push([lg, q.x, q.y]);
        q0 = q;
      }
      prec = s.p;
    }
    return pts;
  }

  function nouveau(d, cls) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    p.setAttribute('class', cls);
    svg.appendChild(p);
    return p;
  }
  // Table « longueur → hauteur de défilement », pour savoir jusqu'où dessiner.
  // Les passages horizontaux « coûtent » aussi du défilement, sinon ils apparaîtraient d'un coup.
  function preparer(p, pts) {
    const lg = pts[pts.length - 1][0];
    p.setAttribute('pathLength', lg);   // les tirets se comptent dans nos unités
    let cumul = 0, y0 = pts[0][2], y1 = y0;
    const cles = pts.map((q, i) => {
      if (i) { const r = pts[i - 1]; cumul += Math.abs(q[2] - r[2]) + .8 * Math.abs(q[1] - r[1]); }
      y1 = Math.max(y1, q[2]);
      return cumul;
    });
    const table = pts.map((q, i) => [q[0], y0 + (y1 - y0) * cles[i] / (cumul || 1), q[1], q[2]]);
    p.style.strokeDasharray = `${lg} ${lg}`;
    return { el: p, lg, table };
  }
  // Point atteint pour une hauteur de défilement : [longueur, x, y], interpolé entre deux échantillons.
  function pointA(t, y) {
    const tb = t.table;
    if (y <= tb[0][1]) return [0, tb[0][2], tb[0][3]];
    for (let i = 1; i < tb.length; i++) {
      if (tb[i][1] > y) {
        const a = tb[i - 1], b = tb[i], f = (y - a[1]) / ((b[1] - a[1]) || 1);
        return [a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
      }
    }
    const z = tb[tb.length - 1];
    return [t.lg, z[2], z[3]];
  }

  function dessiner() {
    if (document.body.classList.contains('chargement')) return;
    const w = parcours.clientWidth, h = parcours.clientHeight;

    // Ordre du fil sur ordinateur (serpentin) et sur téléphone (ordre de la page).
    const ordi = ['.ceremonie', '.etape-cortege', '.cliche-1', '.apero', '.cliche-2', '.diner'];
    const tel  = ['.ceremonie', '.etape-cortege', '.cliche-1', '.apero', '.cliche-2', '.diner'];
    const bs = (w > 760 ? ordi : tel).map(boite);
    const noeuds = [];
    const premier = bs[0], dernier = bs[bs.length - 1];
    const debut = pt(premier.cx, premier.h - 70);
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
      M(p[0]);
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
        B(pt(b.x + (c.x - a.x) * k, b.y + (c.y - a.y) * k), pt(c.x - (e.x - b.x) * k, c.y - (e.y - b.y) * k), c);
      }
    } else {
      // téléphone : il serpente d'un bord à l'autre entre deux blocs
      M(debut); L(pt(premier.cx, premier.cy));
      for (let i = 1; i < bs.length; i++) {
        const a = pt(bs[i - 1].cx, bs[i - 1].b), z = pt(bs[i].cx, bs[i].h);
        const milieu = pt(i % 2 ? w * .9 : w * .1, (a.y + z.y) / 2);
        L(a); C(a, milieu, 'v', 'v', .9); C(milieu, z, 'v', 'v', .9); L(pt(bs[i].cx, bs[i].cy));
      }
    }
    const d = chemin(), pts = echantillons();

    // Le SVG est reconstruit d'un coup, déjà dessiné jusqu'au bon endroit : pas d'image vide.
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.textContent = '';
    nouveau(d, 'trace-fond');   // ombre pointillée : on devine le chemin qui reste à parcourir
    principal = preparer(nouveau(d, 'principal'), pts);
    traces = [principal];
    noeuds.forEach(c => { const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', c.x); e.setAttribute('cy', c.y); e.setAttribute('r', 4); e.setAttribute('class', 'noeud'); e.dataset.y = c.y; svg.appendChild(e); });
    pointe = document.createElementNS(NS, 'circle'); pointe.setAttribute('r', 4.5); pointe.setAttribute('class', 'pointe'); svg.appendChild(pointe);
    if (!trace) trace = lecture() === Infinity ? 1e9 : Math.min(lecture(), 0);
    poser();
    if (!anim) anim = requestAnimationFrame(avancer);
  }
  // Un seul redessin par image, quelle que soit la cause (carte dépliée, fenêtre, polices…).
  let redessin = 0;
  const redessiner = () => { if (!redessin) redessin = requestAnimationFrame(() => { redessin = 0; dessiner(); }); };

  // Hauteur de lecture : 62 % de l'écran, qui glisse vers le bas en fin de page pour finir le fil.
  function lecture() {
    if (calme.matches) return Infinity;
    const ih = innerHeight, reste = document.documentElement.scrollHeight - scrollY - ih;
    const t = Math.max(0, Math.min(1, 1 - reste / (ih * .6)));
    return ih * (LIGNE + (1 - LIGNE) * t) - parcours.getBoundingClientRect().top;
  }
  // Le fil rattrape la cible en douceur (12 % de l'écart par image), et se rembobine un peu plus vite.
  function avancer() {
    if (!principal) { anim = 0; return; }   // pas encore dessiné : dessiner() relancera l'animation
    const y = lecture();
    const maintenant = performance.now(), dt = Math.min(64, maintenant - (dernier || maintenant)); dernier = maintenant;
    if (calme.matches) trace = y; else {
      const ecart = y - trace, vitesse = 1600 * (ecart < 0 ? 1.5 : 1) * dt / 1000;
      trace += Math.sign(ecart) * Math.min(Math.abs(ecart) * (ecart < 0 ? .18 : .12), vitesse || Infinity);
      if (Math.abs(ecart) < .5) trace = y;
    }
    poser();
    anim = Math.abs(y - trace) > .5 ? requestAnimationFrame(avancer) : (dernier = 0, 0);
  }
  // Applique l'avancement « trace » au fil, aux nœuds et à la pointe.
  function poser() {
    const [l, x, y] = pointA(principal, trace);
    principal.el.style.strokeDashoffset = principal.lg - l;
    svg.querySelectorAll('.noeud').forEach(n => n.classList.toggle('atteint', +n.dataset.y <= trace));
    pointe.setAttribute('cx', x); pointe.setAttribute('cy', y);
    pointe.style.opacity = l > 0 && l < principal.lg && !calme.matches ? 1 : 0;
  }
  addEventListener('scroll', () => { if (!anim) anim = requestAnimationFrame(avancer); }, { passive: true });
  addEventListener('resize', () => { if (!anim) anim = requestAnimationFrame(avancer); });
  new ResizeObserver(redessiner).observe(parcours);
  document.addEventListener('textes-poses', redessiner);   // envoyé par site.js
  document.fonts && document.fonts.ready.then(redessiner);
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
