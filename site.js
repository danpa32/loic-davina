// Code commun à toutes les pages (index = page d'entrée, accueil = site complet, rsvp, cadeaux, apero)
let T = {};

// Lit une valeur dans les textes : "lieux.diner.nom", ou "." pour la valeur elle-même.
function lire(base, chemin) {
  if (chemin === '.') return base;
  return chemin.split('.').reduce((o, k) => (o == null ? undefined : o[k]), base);
}

// Remplit une zone de la page avec un objet de textes.
function remplir(zone, base) {
  // Les listes d'abord : chaque élément de la liste clone le <template>.
  zone.querySelectorAll('[data-liste]').forEach(el => {
    if (el.closest('template')) return;
    const parent = el.parentElement.closest('[data-liste], [data-dans]');
    if (parent && parent !== zone && zone.contains(parent)) return;
    const modele = el.querySelector(':scope > template');
    const items = lire(base, el.dataset.liste) || [];
    items.forEach(item => {
      const copie = modele.content.cloneNode(true);
      const tmp = document.createElement('div'); tmp.appendChild(copie);
      remplir(tmp, item);
      el.append(...tmp.childNodes);
    });
    el.removeAttribute('data-liste');
  });
  // Les blocs qui changent de base (data-dans).
  zone.querySelectorAll('[data-dans]').forEach(el => {
    if (el.closest('template')) return;
    const nouvelleBase = lire(base, el.dataset.dans);
    el.removeAttribute('data-dans');
    remplir(el, nouvelleBase);
  });
  // Les textes simples et attributs.
  const poser = (sel, fn) => zone.querySelectorAll(sel).forEach(el => {
    if (el.closest('template')) return;
    fn(el);
  });
  poser('[data-t]', el => { const v = lire(base, el.dataset.t); if (v != null) el.innerHTML = v; el.removeAttribute('data-t'); });
  poser('[data-href]', el => { const v = lire(base, el.dataset.href); if (v != null) { el.href = v; if (!v.startsWith('#')) { el.target = '_blank'; el.rel = 'noopener'; } } el.removeAttribute('data-href'); });
  // Image de fond facultative (photo ronde des contacts) : rien si la valeur manque.
  poser('[data-fond]', el => { const v = lire(base, el.dataset.fond); if (v) { el.style.backgroundImage = 'url("' + encodeURI(v) + '")'; el.classList.add('avec-photo'); } el.removeAttribute('data-fond'); });
  // Photo avec cadrage réglable (lieux.photos dans textes.yml) : image, description, cadrage, zoom.
  poser('[data-photo]', el => {
    const p = lire(base, el.dataset.photo);
    if (p && p.image) {
      el.src = p.image;
      el.alt = p.description || '';
      const c = p.cadrage || '50% 50%';
      el.style.objectPosition = c;
      el.style.transformOrigin = c;
      const z = Number(p.zoom) || 1;
      if (z !== 1) el.style.transform = 'scale(' + z + ')';
    }
    el.removeAttribute('data-photo');
  });
  poser('[data-placeholder]', el => { const v = lire(base, el.dataset.placeholder); if (v != null) el.placeholder = v; el.removeAttribute('data-placeholder'); });
  poser('[data-aria-label]', el => { const v = lire(base, el.dataset.ariaLabel); if (v != null) el.setAttribute('aria-label', v); el.removeAttribute('data-aria-label'); });
}

fetch('textes.yml', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then(txt => {
    T = jsyaml.load(txt);
    // Page d'entrée (loic-davina.ch, l'adresse du QR code) : pendant la période des réponses
    // on arrive sur /rsvp, ensuite sur /accueil. Un lien avec ancre (#lieux…) va toujours au site complet.
    if (document.body.dataset.page === 'entree') {
      const versSite = T.site.accueil !== 'rsvp' || location.hash;
      location.replace(versSite ? 'accueil' + location.hash : 'rsvp');
      return;
    }
    document.title = T.site.titre_onglet;
    remplir(document.body, T);
    document.body.classList.remove('chargement');
    if (typeof pageListe === 'function') pageListe();
    document.dispatchEvent(new Event('textes-poses'));
    allerALancre();
  })
  .catch(e => { console.error('textes.yml :', e); document.body.classList.add('erreur'); });

// Une adresse avec ancre (/accueil#lieux) : le navigateur saute à la section avant que les textes
// soient posés, puis tout ce qui se remplit au-dessus la repousse plus bas. On refait donc le saut
// une fois la page remplie, puis quand les polices sont chargées (elles changent encore les hauteurs).
function allerALancre() {
  const cible = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!cible) return;
  const sauter = () => cible.scrollIntoView({ block: 'start' });
  requestAnimationFrame(sauter);
  if (document.fonts) document.fonts.ready.then(() => requestAnimationFrame(sauter));
}

function presence() {
  const non = document.querySelector('input[name="p"][value="non"]').checked;
  document.getElementById('details').hidden = non;
  document.querySelector('input[name="email"]').required = !non;
  // Les lignes des accompagnants cachées ne doivent pas bloquer l'envoi.
  document.querySelectorAll('#accompagnants input[required]').forEach(c => { c.disabled = non; });
  document.getElementById('envoi').textContent = non ? T.rsvp.bouton_non : T.rsvp.bouton_oui;
}
// Personnes qui accompagnent : une ligne prénom / nom / enfant par personne.
function ajouterPersonne() {
  const liste = document.getElementById('accompagnants');
  if (liste.children.length >= (T.rsvp.max_personnes || 9)) return;
  const ligne = document.getElementById('modele-personne').content.firstElementChild.cloneNode(true);
  remplir(ligne, T.rsvp);
  // Le nom de famille de la personne qui répond est proposé d'office.
  ligne.querySelector('.p-nom').value = document.getElementById('form').nom.value.trim();
  liste.append(ligne);
  ligne.querySelector('.p-prenom').focus();
  majPersonnes();
}
function majPersonnes() {
  const liste = document.getElementById('accompagnants');
  document.querySelector('.ajouter-personne').hidden = liste.children.length >= (T.rsvp.max_personnes || 9);
}
function personnes() {
  return [...document.querySelectorAll('#accompagnants .personne')].map(l => ({
    prenom: l.querySelector('.p-prenom').value.trim(),
    nom: l.querySelector('.p-nom').value.trim(),
    enfant: l.querySelector('.p-enfant').checked
  })).filter(p => p.prenom || p.nom);
}
// Envoie la réponse au Google Sheet des mariés (via Apps Script, voir apps-script/rsvp.gs).
// Sans adresse rsvp.url dans textes.yml, la réponse n'est envoyée nulle part (mode maquette).
async function envoyer() {
  const form = document.getElementById('form');
  const non = form.p.value === 'non';
  const erreur = document.getElementById('erreur-envoi');
  const bouton = document.getElementById('envoi');
  const reponse = {
    prenom: form.prenom.value.trim(),
    nom: form.nom.value.trim(),
    email: form.email.value.trim(),
    presence: non ? 'non' : 'oui',
    personnes: non ? [] : personnes(),
    regime: non ? '' : form.regime.value.trim(),
    message: form.message.value.trim(),
    site_web: form.site_web.value
  };
  erreur.hidden = true;
  bouton.disabled = true;
  bouton.textContent = T.rsvp.envoi_en_cours;
  try {
    if (T.rsvp.url) {
      // text/plain : requête « simple », sans pré-vérification CORS, que Apps Script accepte.
      const r = await fetch(T.rsvp.url, { method: 'POST', body: JSON.stringify(reponse) });
      const resultat = await r.json();
      if (!resultat.ok) throw new Error(resultat.erreur || 'refusé');
    } else {
      console.warn('rsvp.url est vide : réponse non enregistrée', reponse);
    }
    if (reponse.email) memoriserInvite(reponse);
    document.getElementById('merci-texte').innerHTML = non ? T.rsvp.merci_non : T.rsvp.merci_oui;
    form.style.display = 'none';
    document.getElementById('merci').style.display = 'block';
  } catch (e) {
    console.error('RSVP :', e);
    erreur.innerHTML = T.rsvp.erreur;
    erreur.hidden = false;
    bouton.disabled = false;
    bouton.textContent = non ? T.rsvp.bouton_non : T.rsvp.bouton_oui;
  }
}
// Page RSVP : vérifier si une personne a déjà répondu (elle-même ou comme accompagnant).
async function verifierInscription() {
  const form = document.getElementById('verif');
  const D = T.rsvp.deja;
  const sortie = document.getElementById('verif-resultat');
  const bouton = document.getElementById('verif-bouton');
  const prenom = form.prenom.value.trim(), nom = form.nom.value.trim();
  bouton.disabled = true;
  bouton.textContent = D.en_cours;
  sortie.hidden = true;
  sortie.classList.remove('ok');
  try {
    let trouve = false;
    if (T.rsvp.url) {
      const r = await fetch(T.rsvp.url, { method: 'POST', body: JSON.stringify({ type: 'verifier', prenom, nom }) });
      const resultat = await r.json();
      if (!resultat.ok) throw new Error(resultat.erreur || 'refusé');
      trouve = resultat.trouve;
    }
    const echapper = t => t.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    sortie.innerHTML = trouve ? D.trouve.replace('{prenom}', echapper(prenom)) : D.pas_trouve;
    sortie.classList.toggle('ok', trouve);
  } catch (e) {
    console.error('Vérification :', e);
    sortie.innerHTML = D.erreur;
  }
  sortie.hidden = false;
  bouton.disabled = false;
  bouton.textContent = D.bouton_verifier;
}
// Si la personne a déjà répondu depuis ce navigateur, son nom est proposé d'office.
document.addEventListener('textes-poses', () => {
  const f = document.getElementById('verif');
  if (!f) return;
  const i = inviteMemorise();
  if (i.prenom) f.prenom.value = i.prenom;
  if (i.nom) f.nom.value = i.nom;
});

function repondre() {
  document.getElementById('reponse').innerHTML = T.maries.quiz.reponse;
}

// Garde prénom, nom et e-mail dans le navigateur pour pré-remplir les autres formulaires.
function memoriserInvite(p) {
  try { localStorage.setItem('invite', JSON.stringify({ prenom: p.prenom, nom: p.nom, email: p.email })); } catch (e) {}
}
function inviteMemorise() {
  try { return JSON.parse(localStorage.getItem('invite')) || {}; } catch (e) { return {}; }
}
