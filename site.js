// Code commun : index.html et rsvp.html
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
  poser('[data-placeholder]', el => { const v = lire(base, el.dataset.placeholder); if (v != null) el.placeholder = v; el.removeAttribute('data-placeholder'); });
  poser('[data-aria-label]', el => { const v = lire(base, el.dataset.ariaLabel); if (v != null) el.setAttribute('aria-label', v); el.removeAttribute('data-aria-label'); });
}

fetch('textes.yml', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
  .then(txt => {
    T = jsyaml.load(txt);
    // Pendant la période des réponses, l'accueil envoie d'abord vers la page RSVP.
    // Un lien avec ancre (#programme, #accueil…) montre le site complet sans détour.
    if (document.body.dataset.page === 'site' && T.site.accueil === 'rsvp' && !location.hash) {
      // En ligne, GitHub Pages sert rsvp.html à l'adresse /rsvp ; en local il faut le .html.
      location.replace(location.hostname.endsWith('loic-davina.ch') ? 'rsvp' : 'rsvp.html');
      return;
    }
    document.title = T.site.titre_onglet;
    remplir(document.body, T);
    document.body.classList.remove('chargement');
    if (typeof pageListe === 'function') pageListe();
    document.dispatchEvent(new Event('textes-poses'));
  })
  .catch(e => { console.error('textes.yml :', e); document.body.classList.add('erreur'); });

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
    const lien = document.getElementById('vers-programme');
    if (lien) lien.hidden = true;
  } catch (e) {
    console.error('RSVP :', e);
    erreur.innerHTML = T.rsvp.erreur;
    erreur.hidden = false;
    bouton.disabled = false;
    bouton.textContent = non ? T.rsvp.bouton_non : T.rsvp.bouton_oui;
  }
}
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
