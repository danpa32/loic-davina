// Pages cadeaux.html et apero.html.
// La liste vient du Google Sheet des mariés (Apps Script, adresse rsvp.url de textes.yml) ;
// chaque participation ou inscription y est renvoyée. Le contenu du Sheet est toujours
// inséré comme texte (textContent), jamais comme HTML.

let LISTES = null;   // dernière liste reçue
let CHOIX = null;    // cadeau ou élément d'apéro ouvert dans la fenêtre

const estCadeaux = () => document.body.dataset.page === 'cadeaux';
const textesPage = () => (estCadeaux() ? T.liste_cadeaux : T.liste_apero);
const chf = n => 'CHF ' + Math.round(n).toLocaleString('fr-CH');

function creer(tag, classe, texte) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texte != null) el.textContent = texte;
  return el;
}

// La dernière liste reçue est gardée dans le navigateur : à la visite suivante, elle
// s'affiche tout de suite, puis la liste à jour la remplace dès qu'elle arrive.
const CLE_LISTES = 'listes-mariage';

function afficherListes(donnees) {
  LISTES = donnees;
  const etat = document.getElementById('etat');
  const elements = estCadeaux() ? LISTES.cadeaux : LISTES.apero;
  etat.textContent = elements.length ? '' : T.listes.vide;
  etat.hidden = elements.length > 0;
  if (estCadeaux()) afficherCadeaux(); else afficherApero();
}

// Le script Google peut échouer au réveil, après un long moment sans visite : on réessaie deux fois.
async function chargerListes(essai = 1) {
  try {
    const r = await fetch(T.rsvp.url + '?listes=1', { cache: 'no-store' });
    const donnees = await r.json();
    if (!donnees.ok) throw new Error(donnees.erreur || 'refusé');
    return donnees;
  } catch (e) {
    if (essai >= 3) throw e;
    await new Promise(ok => setTimeout(ok, 1500 * essai));
    return chargerListes(essai + 1);
  }
}

async function pageListe() {
  const etat = document.getElementById('etat');
  let dejaAffiche = false;
  if (!LISTES) {
    try {
      const garde = JSON.parse(localStorage.getItem(CLE_LISTES));
      if (garde && garde.ok) { afficherListes(garde); dejaAffiche = true; }
    } catch (e) {}
  } else dejaAffiche = true;
  try {
    const donnees = await chargerListes();
    try { localStorage.setItem(CLE_LISTES, JSON.stringify(donnees)); } catch (e) {}
    afficherListes(donnees);
  } catch (e) {
    console.error('Liste :', e);
    if (dejaAffiche) return;   // on garde la liste déjà affichée
    etat.textContent = T.listes.erreur_chargement;
    etat.hidden = false;
  }
}

// ── Cadeaux ──────────────────────────────────────────────────────

function afficherCadeaux() {
  const t = T.liste_cadeaux;
  const grille = document.getElementById('liste-elements');
  grille.replaceChildren(...LISTES.cadeaux.map(c => {
    const carte = creer('article', 'cadeau');
    const photo = creer('div', 'cadeau-photo');
    if (c.photo) {
      const img = creer('img');
      img.src = c.photo; img.alt = c.nom; img.loading = 'lazy';
      img.onerror = () => img.remove();
      photo.append(img);
    }
    carte.append(photo, creer('h3', null, c.nom));
    if (c.description) carte.append(creer('p', 'description', c.description));
    carte.append(creer('p', 'prix', chf(c.prix)));
    if (c.prix > 0) {
      const jauge = creer('div', 'jauge');
      const barre = creer('span');
      barre.style.width = Math.min(100, (c.recu / c.prix) * 100) + '%';
      jauge.append(barre);
      carte.append(jauge, creer('p', 'reunis', chf(c.recu) + ' ' + t.reunis));
    }
    if (c.prix > 0 && c.recu >= c.prix) {
      carte.classList.add('termine');
      carte.append(creer('p', 'termine-texte', t.offert));
    } else {
      const bouton = creer('button', 'bouton', t.bouton);
      bouton.type = 'button';
      bouton.onclick = () => ouvrir(c);
      carte.append(bouton);
    }
    return carte;
  }));
}

// ── Apéro ────────────────────────────────────────────────────────

function afficherApero() {
  const t = T.liste_apero;
  const liste = document.getElementById('liste-elements');
  liste.replaceChildren(...LISTES.apero.map(a => {
    const ligne = creer('article', 'plateau');
    const infos = creer('div', 'plateau-infos');
    infos.append(creer('h3', null, a.element));
    if (a.quantite) {
      const parPlace = Math.round((a.quantite / a.places) * 10) / 10;
      infos.append(creer('p', 'detail', `${a.quantite} ${t.au_total} · ${parPlace.toLocaleString('fr-CH')} ${t.par_place}`));
    }
    if (a.precision) infos.append(creer('p', 'precision', a.precision));
    if (a.aides && a.aides.length) infos.append(creer('p', 'aides', t.avec + ' ' + listeFrancaise(a.aides)));

    const places = creer('div', 'plateau-places');
    const pastilles = creer('div', 'pastilles');
    pastilles.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < a.places; i++) pastilles.append(creer('span', i < a.places - a.restantes ? 'prise' : ''));
    places.append(pastilles, creer('small', null, `${a.restantes} ${a.restantes > 1 ? t.libres : t.libre} ${a.places}`));

    ligne.append(infos, places);
    if (a.restantes > 0) {
      const bouton = creer('button', 'bouton ligne', t.bouton);
      bouton.type = 'button';
      bouton.onclick = () => ouvrir(a);
      ligne.append(bouton);
    } else {
      ligne.classList.add('termine');
      ligne.append(creer('p', 'termine-texte', t.complet));
    }
    return ligne;
  }));
}

// ── Fenêtre de participation / inscription ───────────────────────

function ouvrir(element) {
  CHOIX = element;
  const fenetre = document.getElementById('fenetre');
  const form = document.getElementById('form-liste');
  form.reset();
  const invite = inviteMemorise();
  ['prenom', 'nom', 'email'].forEach(k => { if (invite[k]) form[k].value = invite[k]; });
  document.getElementById('fenetre-nom').textContent = estCadeaux() ? element.nom : element.element;
  if (!estCadeaux()) {
    const champ = document.getElementById('places');
    champ.max = element.restantes;
    champ.value = 1;
  }
  document.getElementById('erreur-liste').hidden = true;
  form.hidden = false;
  document.getElementById('merci-liste').hidden = true;
  const bouton = document.getElementById('envoi-liste');
  bouton.disabled = false;
  bouton.textContent = textesPage().envoyer;
  fenetre.showModal();
}

function fermer() {
  document.getElementById('fenetre').close();
}

async function envoyerListe() {
  const form = document.getElementById('form-liste');
  const erreur = document.getElementById('erreur-liste');
  const bouton = document.getElementById('envoi-liste');
  const envoi = {
    type: estCadeaux() ? 'cadeau' : 'apero',
    id: CHOIX.id,
    prenom: form.prenom.value.trim(),
    nom: form.nom.value.trim(),
    email: form.email.value.trim(),
    site_web: form.site_web.value
  };
  if (estCadeaux()) {
    envoi.montant = form.montant.value;
    envoi.message = form.message.value.trim();
  } else {
    envoi.places = document.getElementById('places').value;
  }
  erreur.hidden = true;
  bouton.disabled = true;
  bouton.textContent = T.listes.envoi_en_cours;
  try {
    const r = await fetch(T.rsvp.url, { method: 'POST', body: JSON.stringify(envoi) });
    const resultat = await r.json();
    if (!resultat.ok) {
      const e = new Error(resultat.erreur || 'refusé');
      e.complet = resultat.erreur === 'complet';
      throw e;
    }
    memoriserInvite(envoi);
    form.hidden = true;
    if (estCadeaux()) afficherPaiement(resultat.paiement || {}, envoi.montant);
    document.getElementById('merci-liste').hidden = false;
    pageListe();
  } catch (e) {
    console.error('Envoi :', e);
    erreur.textContent = e.complet ? T.liste_apero.erreur_complet : T.listes.erreur_envoi;
    erreur.hidden = false;
    bouton.disabled = false;
    bouton.textContent = textesPage().envoyer;
    if (e.complet) pageListe();
  }
}

// Après une participation : Twint et virement (QR-facture + IBAN), avec boutons « Copier ».
function afficherPaiement(p, montant) {
  const t = T.liste_cadeaux;
  const zone = document.getElementById('paiement');
  const blocs = [];

  if (p.twint) {
    const bloc = creer('div', 'moyen');
    bloc.append(creer('p', 'kicker', t.par_twint), ligneCopiable(t.twint, numeroTwint(p.twint)), ligneCopiable(t.reference, p.reference));
    blocs.push(bloc);
  }
  if (p.iban) {
    const bloc = creer('div', 'moyen');
    bloc.append(creer('p', 'kicker', t.par_banque));
    if (qrPossible(p)) {
      const contenu = contenuQR(p, montant);
      const qr = creer('div', 'qr-facture');
      qr.innerHTML = svgQR(contenu);   // SVG construit par nous, à partir de texte nettoyé
      const aide = creer('p', 'qr-aide', t.qr_aide);
      const bouton = creer('button', 'bouton ligne', t.telecharger);
      bouton.type = 'button';
      bouton.onclick = () => telechargerQR(contenu, 'cadeau-loic-davina.png');
      bloc.append(qr, aide, bouton);
    }
    bloc.append(ligneCopiable(t.iban, p.iban), ligneCopiable(t.titulaire, p.titulaire, false), ligneCopiable(t.reference, p.reference));
    blocs.push(bloc);
  }
  if (!blocs.length) blocs.push(creer('p', null, t.paiement_absent));
  zone.replaceChildren(...blocs);
}

// Google Sheets avale le « + » d'un numéro : on le remet (079… → +41 79…, 41… → +41…).
function numeroTwint(n) {
  let v = String(n || '').replace(/[^\d+]/g, '');
  if (!v) return '';
  if (v.startsWith('00')) v = '+' + v.slice(2);
  else if (v.startsWith('0')) v = '+41' + v.slice(1);
  else if (!v.startsWith('+')) v = '+' + v;
  const m = v.match(/^\+41(\d{2})(\d{3})(\d{2})(\d{2})$/);
  return m ? `+41 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : v;
}

function ligneCopiable(etiquette, valeur, copiable = true) {
  const ligne = creer('div', 'copiable');
  if (!valeur) return ligne;
  ligne.append(creer('span', 'etiquette', etiquette), creer('span', 'valeur', valeur));
  if (copiable && navigator.clipboard) {
    const bouton = creer('button', 'copier', T.liste_cadeaux.copier);
    bouton.type = 'button';
    bouton.onclick = async () => {
      try {
        await navigator.clipboard.writeText(valeur);
        bouton.textContent = T.liste_cadeaux.copie;
        setTimeout(() => { bouton.textContent = T.liste_cadeaux.copier; }, 1800);
      } catch (e) { console.error('Copie :', e); }
    };
    ligne.append(bouton);
  }
  return ligne;
}

// « Rowena », « Rowena et Marc », « Rowena, Marc et Léa »
function listeFrancaise(noms) {
  return noms.length < 2 ? noms.join('') : noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1];
}

// Boutons − et + du nombre de places (apéro), dans les limites du champ.
function compter(id, pas) {
  const champ = document.getElementById(id);
  const min = Number(champ.min) || 0, max = champ.max === '' ? Infinity : Number(champ.max);
  champ.value = Math.max(min, Math.min(max, (Number(champ.value) || 0) + pas));
}
