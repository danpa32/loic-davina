// QR-facture suisse (Swiss Payment Code, version 0200) pour la cagnotte des mariés.
// Le contenu suit la norme SIX : IBAN, titulaire avec adresse structurée, montant en CHF,
// sans référence (NON) et avec la mention en message libre. Les apps bancaires suisses
// la lisent et pré-remplissent le virement.
// Dessin : bibliothèque qrcode-generator (niveau de correction M, exigé par la norme),
// avec la croix suisse au centre.

// Caractères admis par la norme : on remplace les tirets typographiques et on retire le reste.
function texteQR(v, max) {
  return String(v || '')
    .replace(/[–—]/g, '-').replace(/[’‘]/g, "'").replace(/[«»“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFFĀ-ſ]/g, '')
    .trim().slice(0, max);
}

// « Route du Village 23 » → rue « Route du Village », numéro « 23 ».
function separerRue(adresse) {
  const m = texteQR(adresse, 100).match(/^(.*?)[\s,]+(\d+\s?[a-zA-Z]?)$/);
  return m ? [m[1], m[2]] : [texteQR(adresse, 70), ''];
}

function contenuQR(p, montant) {
  const [rue, numero] = separerRue(p.rue);
  const vide = n => Array(n).fill('');
  return [
    'SPC', '0200', '1',
    texteQR(p.iban, 34).replace(/\s/g, '').toUpperCase(),
    'S', texteQR(p.titulaire, 70), texteQR(rue, 70), texteQR(numero, 16), texteQR(p.npa, 16), texteQR(p.localite, 35), 'CH',
    ...vide(7),                       // créancier final (inutilisé)
    Number(montant).toFixed(2), 'CHF',
    ...vide(7),                       // débiteur (laissé à l'app de l'invité)
    'NON', '',                        // pas de référence
    texteQR(p.reference, 140),
    'EPD'
  ].join('\r\n');
}

// IBAN accepté par une QR-facture sans référence : suisse ou liechtensteinois, 21 caractères,
// clé de contrôle juste, et pas un QR-IBAN (IID 30000–31999, qui exige une référence QR).
function ibanQR(iban) {
  const v = String(iban || '').replace(/\s/g, '').toUpperCase();
  if (!/^(CH|LI)\d{7}[0-9A-Z]{12}$/.test(v)) return false;
  const iid = Number(v.slice(4, 9));
  if (iid >= 30000 && iid <= 31999) return false;
  const chiffres = (v.slice(4) + v.slice(0, 4)).replace(/[A-Z]/g, l => l.charCodeAt(0) - 55);
  let reste = 0;
  for (const c of chiffres) reste = (reste * 10 + Number(c)) % 97;
  return reste === 1;
}

// Tout ce qu'il faut pour une QR-facture valable.
function qrPossible(p) {
  return Boolean(ibanQR(p.iban) && p.titulaire && p.npa && p.localite);
}

function matriceQR(contenu) {
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
  const qr = qrcode(0, 'M');
  qr.addData(contenu, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  const m = [];
  for (let r = 0; r < n; r++) { m.push([]); for (let c = 0; c < n; c++) m[r].push(qr.isDark(r, c)); }
  return m;
}

// La croix suisse fait 7 mm dans un code de 46 mm (norme SIX), bordure blanche comprise.
function croixSuisse(taille) {
  const blanc = taille * 7 / 46, noir = taille * 6 / 46;
  const bras = noir * 6 / 32, longueur = noir * 20 / 32, c = taille / 2;
  return { c, blanc, noir, bras, longueur };
}

function svgQR(contenu) {
  const m = matriceQR(contenu), n = m.length, marge = 2, t = n + marge * 2;
  let chemin = '';
  m.forEach((ligne, r) => ligne.forEach((noir, c) => { if (noir) chemin += `M${c + marge} ${r + marge}h1v1h-1z`; }));
  const x = croixSuisse(n);
  x.c += marge;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges" role="img" aria-label="Code de virement">
    <rect width="${t}" height="${t}" fill="#fff"/><path d="${chemin}" fill="#000"/>
    <rect x="${x.c - x.blanc / 2}" y="${x.c - x.blanc / 2}" width="${x.blanc}" height="${x.blanc}" fill="#fff"/>
    <rect x="${x.c - x.noir / 2}" y="${x.c - x.noir / 2}" width="${x.noir}" height="${x.noir}" fill="#000"/>
    <rect x="${x.c - x.bras / 2}" y="${x.c - x.longueur / 2}" width="${x.bras}" height="${x.longueur}" fill="#fff"/>
    <rect x="${x.c - x.longueur / 2}" y="${x.c - x.bras / 2}" width="${x.longueur}" height="${x.bras}" fill="#fff"/>
  </svg>`;
}

// Image PNG du code, pour l'importer dans l'app bancaire depuis le téléphone.
function telechargerQR(contenu, nomFichier) {
  const m = matriceQR(contenu), n = m.length, marge = 4, echelle = 12, t = (n + marge * 2) * echelle;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = t;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, t, t);
  g.fillStyle = '#000';
  m.forEach((ligne, r) => ligne.forEach((noir, c) => { if (noir) g.fillRect((c + marge) * echelle, (r + marge) * echelle, echelle, echelle); }));
  const codeT = n * echelle, decalage = marge * echelle, x = croixSuisse(codeT);
  const carre = (cx, cy, l, h, couleur) => { g.fillStyle = couleur; g.fillRect(decalage + cx - l / 2, decalage + cy - h / 2, l, h); };
  carre(x.c, x.c, x.blanc, x.blanc, '#fff');
  carre(x.c, x.c, x.noir, x.noir, '#000');
  carre(x.c, x.c, x.bras, x.longueur, '#fff');
  carre(x.c, x.c, x.longueur, x.bras, '#fff');
  canvas.toBlob(blob => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nomFichier;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, 'image/png');
}
