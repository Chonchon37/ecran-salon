/**
 * Worker « ecran-salon » : les données de l'écran du salon.
 *
 *  /transports      Fil Bleu : horaires prévus + temps réel + alertes (public, open data)
 *  /trajet?lieu=…   Centre Audilab du lieu de travail 💼 + temps en voiture depuis la maison (clé requise)
 *  /agenda          Google Agenda : 14 prochains jours + anniversaires 🎂 + lieux de travail 💼   (clé requise)
 *  /maison          Home Assistant : lumières et scènes                     (clé requise)
 *  /maison/action   Home Assistant : allumer/éteindre, lancer une scène     (clé requise)
 *
 * Réglages à saisir dans Cloudflare (Settings → Variables and Secrets) :
 *  ECRAN_CLE   (secret) mot de passe de l'écran, ajouté à l'adresse du cadre : ?cle=…
 *  GOOGLE_ICS1, GOOGLE_ICS2… (secrets) adresses secrètes au format iCal de tes Google Agenda
 *  HA_URL      (texte)  https://petitgeranium.duckdns.org:65001
 *  TOMTOM_CLE  (secret, facultatif) clé gratuite developer.tomtom.com : trajet du travail avec la circulation
 *  HA_ALERTE   (texte, facultatif) capteur de vigilance Météo-France, par défaut sensor.37_weather_alert
 *  HA_TOKEN    (secret) jeton d'accès longue durée Home Assistant
 *  ADMIN_CLE   (secret, facultatif) mot de passe de la page admin (sinon : ECRAN_CLE)
 *  Liaison KV « REGLAGES » : stockage des réglages modifiés depuis la page admin
 *
 *  /reglages         lecture (clé écran ou admin) / enregistrement POST (clé admin)
 *  /maison/catalogue lumières, automatisations, scènes et scripts disponibles (clé admin)
 */

// Arrêts suivis par le cadre principal (un par quai = une direction). Les autres cadres ont les leurs
// (configuration du cadre dans la page admin). id = clé des réglages (temps de marche…) et des réponses.
const ARRETS_PRINCIPAL = [
  { id: 'A', ligne: 'A', stop: 'TTR:MONC-1T', arret: 'Monconseil', direction: 'Jean Monnet', type: 'tram', couleur: '' },
  { id: '2', ligne: '2', stop: 'TTR:MAJUB-1', arret: 'Maréchal Juin', direction: 'CHU Trousseau', type: 'bus', couleur: '' }
];
const ligneDeRoute = r => /^TTR:LINE:/.test(r) ? r.slice(9) : null;
const ORIGINE_AUTORISEE = '*';   // tu pourras mettre 'https://chonchon37.github.io'
const FLUX_TR = 'https://data.filbleu.fr/ws-tr/gtfs-rt/opendata/trip-updates';
const FLUX_ALERTES = 'https://data.filbleu.fr/ws-tr/gtfs-rt/opendata/service-alerts';
const FLUX_INCIDENTS = 'https://www.filbleu.fr/rss-incident.xml';   // l'info trafic du site filbleu.fr (travaux, déviations…)
const CACHE_SECONDES = 30;   // les écrans redemandent toutes les 30 s
const VERSION = '95';   // à changer à chaque mise à jour du code : vide les caches

// Horaires prévus, format compact : "jours" = n° de grille pour chaque jour depuis "debut",
// chaque ligne "g=" = minutes depuis minuit, écrites en écarts successifs.
const HORAIRES = `
debut=20261018
jusqua=20270101
arret=TTR:MONC-1T
jours=0112213022221304444430440443044444304444456444445644444564444456111103011111
g=341,19,18,19,21,21,14,15,15,15,15,15,17,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,15,19,21,20,20,18,22,20,34,29,29,32
g=279,35,13,16,15,14,5,7,11,6,6,6,10,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,8,9,8,9,8,9,8,9,8,9,8,8,8,9,8,9,8,8,9,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,7,7,7,7,7,7,7,7,7,6,8,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,8,6,7,10,8,10,9,7,7,9,15,15,16,14,15,17,17,30,22,30,33
g=279,35,13,16,15,14,5,7,11,6,6,6,10,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,8,9,8,9,8,9,8,9,8,9,8,8,8,9,8,9,8,8,9,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,8,7,7,7,7,7,7,7,7,7,6,8,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,8,6,7,10,8,10,9,7,7,9
g=278,35,14,16,15,14,12,10,11,9,10,9,9,8,10,10,10,10,9,8,8,9,9,9,10,9,10,10,10,10,10,10,11,9,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,8,9,8,9,8,9,8,9,9,8,6,8,7,7,7,7,7,8,6,7,7,7,7,8,8,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,6,7,5,9,9,8,8,16,15,17,13,15,15,10,20,21,17,23,20,20
g=279,35,13,13,18,14,5,7,5,6,6,6,5,6,6,6,6,6,6,6,6,6,5,6,6,6,6,6,6,6,6,6,6,6,5,6,7,8,7,7,7,7,7,7,7,7,7,7,7,6,7,8,6,7,8,7,7,6,6,7,6,7,7,7,7,7,7,6,7,7,6,8,7,6,7,7,6,7,7,6,7,7,6,7,7,6,7,7,5,6,6,5,6,6,6,6,6,6,6,6,6,6,6,5,7,6,6,6,6,6,6,6,6,6,6,5,6,6,6,6,6,6,6,6,6,6,6,5,6,6,6,10,9,7,7,9,15,15,16,14,15,17,17,30,22,30,33
g=278,35,14,16,15,14,12,10,11,9,10,9,9,8,10,10,10,10,9,8,8,9,9,9,10,9,10,10,10,10,10,10,11,9,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,8,9,8,9,8,9,8,9,9,8,7,7,7,7,7,7,7,8,6,7,7,7,7,8,8,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,6,7,5,9,9,8,8,16,15,17,13,15,15,10,20,21,17,23,20,20
g=341,19,18,19,21,21,14,15,15,15,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,13,12,12,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,18,19,21,20,20,18,22,20,34,26,32,32
arret=TTR:MAJUB-1
jours=0111123011112304444530440453044445304444530444453044445304444530111103011111
g=351,50,30,30,30,29,30,30,30,30,30,30,29,30,30,30,29,30,30,30,31,30,30,30,30,30,31,30,31,30,30,34,26,30,30,30
g=313,32,27,20,14,7,6,8,9,8,9,8,8,8,8,9,8,10,8,9,8,10,9,8,8,9,8,9,8,9,8,9,8,9,8,9,8,9,8,9,9,9,8,8,9,8,8,9,9,8,8,9,8,9,8,9,9,8,9,9,8,9,9,8,8,9,8,9,8,9,8,9,9,8,8,8,8,8,8,9,8,9,8,9,9,8,10,10,10,7,7,13,14,10,16,20,20,17,21,19,26,26,28,29,29
g=313,32,27,20,14,7,6,8,9,8,9,8,8,8,8,9,8,10,8,9,8,10,9,8,8,9,8,9,8,9,8,9,8,9,8,9,8,9,8,9,9,9,8,8,9,8,8,9,9,8,8,9,8,9,8,9,9,8,9,9,8,9,9,8,8,9,8,9,8,9,8,9,9,8,8,8,8,8,8,9,8,9,8,9,9,8,10,10,10,7,7,13,14,10,16,20,20,17,21,19,26,26,28,29,29,60
g=314,19,21,25,24,26,23,15,15,15,15,16,15,14,15,15,15,15,15,15,15,15,15,15,15,15,11,18,12,13,12,13,12,13,12,13,12,13,12,13,12,13,12,13,12,13,12,13,12,13,13,13,12,13,12,13,12,12,12,13,12,14,12,18,14,17,18,19,20,20,16,22,18,22,18
g=313,32,27,20,14,7,6,8,7,9,6,10,5,7,8,8,7,8,7,8,6,9,8,8,8,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,8,7,7,8,7,9,5,8,6,8,7,8,7,8,4,6,8,6,6,9,9,6,8,8,7,13,14,10,16,20,20,17,21,19,26,26,28,29,29
g=313,32,27,20,14,7,6,8,7,9,6,10,5,7,8,8,7,8,7,8,6,9,8,8,8,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,7,8,8,7,7,8,7,9,5,8,6,8,7,8,7,8,4,6,8,6,6,9,9,6,8,8,7,13,14,10,16,20,20,17,21,19,26,26,28,29,29,60
`;

/* ---------------- Horaires prévus ---------------- */
let PREVU = null;
// Horaires à jour publiés chaque semaine par GitHub (outils/horaires.py) ; sinon, ceux écrits ci-dessus
const URL_HORAIRES = 'https://chonchon37.github.io/ecran-salon/horaires.txt';
let HORAIRES_DISTANT = null, HORAIRES_LUS = 0;
async function chargerHoraires() {
  if (Date.now() - HORAIRES_LUS < 3600000) return;
  HORAIRES_LUS = Date.now();
  try {
    // une adresse par jour et par version : les horaires recalculés la nuit (nouveaux arrêts compris) arrivent le matin
    const q = partiesParis(Date.now());
    const r = await fetch(URL_HORAIRES + '?j=' + q.year + q.month + q.day + q.hour + '&v=' + VERSION, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!r.ok) return;
    const t = await r.text(), d = /^debut=(\d{8})$/m.exec(t), j = /^jusqua=(\d{8})$/m.exec(t);
    const p = partiesParis(Date.now()), auj = p.year + p.month + p.day;
    if (d && j && /^arret=/m.test(t) && d[1] <= auj && j[1] > auj && t !== HORAIRES_DISTANT) { HORAIRES_DISTANT = t; PREVU = null; }
  } catch (e) {}
}
function lirePrevus() {
  if (PREVU) return PREVU;
  const res = { arrets: {}, source: HORAIRES_DISTANT ? 'github' : 'integre' };
  let cur = null;
  for (const ligne of (HORAIRES_DISTANT || HORAIRES).trim().split('\n')) {
    const i = ligne.indexOf('='), k = ligne.slice(0, i), v = ligne.slice(i + 1);
    if (k === 'debut' || k === 'jusqua') res[k] = v;
    else if (k === 'arret') { cur = { jours: '', grilles: [] }; res.arrets[v] = cur; }
    else if (k === 'jours') cur.jours = v;
    else if (k === 'g') { let acc = 0; cur.grilles.push(v ? v.split(',').map(d => (acc += +d)) : []); }
  }
  PREVU = res;
  return res;
}

// Décalage Paris/UTC (en minutes) : règle européenne de l'heure d'été
// (de 1 h UTC le dernier dimanche de mars à 1 h UTC le dernier dimanche d'octobre)
function dernierDimanche(annee, mois) {          // mois 1-12, renvoie l'instant à 1 h UTC
  const fin = new Date(Date.UTC(annee, mois, 0));
  return Date.UTC(annee, mois - 1, fin.getUTCDate() - fin.getUTCDay(), 1);
}
const CACHE_ETE = {};
function decalageParis(ms) {
  const an = new Date(ms).getUTCFullYear();
  const e = CACHE_ETE[an] || (CACHE_ETE[an] = [dernierDimanche(an, 3), dernierDimanche(an, 10)]);
  return ms >= e[0] && ms < e[1] ? 120 : 60;
}
function partiesParis(ms) {
  const d = new Date(ms + decalageParis(ms) * 60000), p2 = n => (n < 10 ? '0' : '') + n;
  return { year: String(d.getUTCFullYear()), month: p2(d.getUTCMonth() + 1), day: p2(d.getUTCDate()),
    hour: p2(d.getUTCHours()), minute: p2(d.getUTCMinutes()), second: p2(d.getUTCSeconds()) };
}
function ymd(y, m, d) { const t = new Date(Date.UTC(y, m - 1, d)); return t.toISOString().slice(0, 10).replace(/-/g, ''); }
function joursEntre(a, b) {
  const A = Date.UTC(+a.slice(0, 4), +a.slice(4, 6) - 1, +a.slice(6, 8));
  const B = Date.UTC(+b.slice(0, 4), +b.slice(4, 6) - 1, +b.slice(6, 8));
  return Math.round((B - A) / 86400000);
}

function passagesPrevus(e, maintenant, finFenetre) {
  const P = lirePrevus(), A = P.arrets[e.ligne + '@' + e.stop] || P.arrets[e.stop], out = [];
  if (!A) return out;
  const p = partiesParis(maintenant);
  for (let delta = -1; delta <= 1; delta++) {        // hier (services après minuit), aujourd'hui, demain
    const D = ymd(+p.year, +p.month, +p.day + delta);
    const idx = joursEntre(P.debut, D);
    if (idx < 0 || idx >= A.jours.length) continue;
    const grille = A.grilles[parseInt(A.jours[idx], 36)] || [];
    const minuitUTC = Date.UTC(+D.slice(0, 4), +D.slice(4, 6) - 1, +D.slice(6, 8));
    for (const m of grille) {
      let t = minuitUTC + m * 60000;
      t -= decalageParis(t) * 60000;
      if (t >= maintenant - 60000 && t <= finFenetre) out.push(t);
    }
  }
  return out.sort((a, b) => a - b);
}

/* ---------------- Lecture protobuf minimale (GTFS-RT) ---------------- */
function lecteur(b) {
  let p = 0;
  const varint = () => { let x = 0, m = 1, c; do { c = b[p++]; x += (c & 127) * m; m *= 128; } while (c & 128); return x; };
  function parcourir(debut, fin, fn) {
    p = debut;
    while (p < fin) {
      const cle = varint(), champ = Math.floor(cle / 8), type = cle & 7;
      if (type === 0) fn(champ, varint());
      else if (type === 2) { const l = varint(), a = p; p += l; const retour = p; fn(champ, null, a, a + l); p = retour; }
      else if (type === 1) p += 8;
      else if (type === 5) p += 4;
      else return;
    }
  }
  return parcourir;
}
const DEC = new TextDecoder();

// Économie de temps processeur (limite de 10 ms du forfait gratuit) : le flux contient tout le réseau,
// on repère d'abord où apparaissent nos arrêts et on ne décode que ces trajets-là.
const LATIN1 = new TextDecoder('latin1'), ENC = new TextEncoder();
function chercherOctets(b, motif, sortie) {
  const m = ENC.encode(motif), p0 = m[0];
  for (let i = b.indexOf(p0); i >= 0; i = b.indexOf(p0, i + 1)) {
    let ok = true;
    for (let j = 1; j < m.length; j++) if (b[i + j] !== m[j]) { ok = false; break; }
    if (ok) sortie.push(i);
  }
}
let DIAG_TR = null;   // petit diagnostic renvoyé avec /transports (taille du flux, arrêts trouvés…)
function lirePassagesTR(b, stopsVoulus) {
  const parcourir = lecteur(b), res = {}, positions = [];
  DIAG_TR = { octets: b.length, positions: 0, trajets: 0, decodes: 0, horodatage: 0 };
  // horodatage du flux (FeedHeader.timestamp) : sert à repérer un flux figé
  parcourir(0, b.length, (f, v, a, z) => { if (f === 1 && a !== undefined) parcourir(a, z, (f2, v2) => { if (f2 === 3 && v2) DIAG_TR.horodatage = v2 * 1000; }); });
  for (const st of stopsVoulus) chercherOctets(b, st.slice(st.indexOf(':') + 1), positions);   // « MONC-1T » plutôt que « TTR:… » (plus rare)
  DIAG_TR.positions = positions.length;
  if (!positions.length) return res;
  positions.sort((x, y) => x - y);
  let k = 0;
  parcourir(0, b.length, (f, v, a, z) => {
    if (f !== 2) return;                                   // FeedEntity
    DIAG_TR.trajets++;
    while (k < positions.length && positions[k] < a) k++;
    if (k >= positions.length || positions[k] >= z) return; // aucun de nos arrêts dans ce trajet : on saute
    DIAG_TR.decodes++;
    parcourir(a, z, (f2, v2, a2, z2) => {
      if (f2 !== 3) return;                                // TripUpdate
      let annule = false, route = null; const trouves = [];
      parcourir(a2, z2, (f3, v3, a3, z3) => {
        if (f3 === 1) parcourir(a3, z3, (f4, v4, a4, z4) => { if (f4 === 4 && v4 === 3) annule = true; if (f4 === 5 && a4 !== undefined) route = ligneDeRoute(DEC.decode(b.subarray(a4, z4))); }); // trip CANCELED, route_id
        if (f3 !== 2) return;                              // StopTimeUpdate
        let stop = null, dep = 0, arr = 0, saute = false;
        parcourir(a3, z3, (f4, v4, a4, z4) => {
          if (f4 === 4) stop = DEC.decode(b.subarray(a4, z4));
          else if (f4 === 5 && v4 === 1) saute = true;     // SKIPPED
          else if (f4 === 2 || f4 === 3) parcourir(a4, z4, (f5, v5) => { if (f5 === 2 && v5) { if (f4 === 3) dep = v5; else arr = v5; } });
        });
        if (stop && stopsVoulus.has(stop) && !saute && (dep || arr)) trouves.push([stop, (dep || arr) * 1000]);
      });
      if (!annule) for (const [s, t] of trouves) (res[s] = res[s] || []).push([t, route]);
    });
  });
  return res;
}

let MEMO_ALERTES = null;
function lireAlertes(b, maintenant) {
  // même flux qu'au dernier appel (même instance) : on garde le résultat quelques minutes
  const sig = b.length + ':' + LATIN1.decode(b.subarray(0, 64)) + LATIN1.decode(b.subarray(Math.max(0, b.length - 64)));
  if (MEMO_ALERTES && MEMO_ALERTES.sig === sig && maintenant - MEMO_ALERTES.t < 300000) return MEMO_ALERTES.res;
  const res = lireAlertesBrut(b, maintenant);
  MEMO_ALERTES = { sig, t: maintenant, res };
  return res;
}
function lireAlertesBrut(b, maintenant) {
  const parcourir = lecteur(b), res = {};
  parcourir(0, b.length, (f, v, a, z) => {
    if (f !== 2) return;
    parcourir(a, z, (f2, v2, a2, z2) => {
      if (f2 !== 5) return;                                // Alert
      const lignes = new Set(); let texte = '', active = true, periodes = 0, dedans = false;
      parcourir(a2, z2, (f3, v3, a3, z3) => {
        if (f3 === 1) { periodes++; let s = 0, e = 0; parcourir(a3, z3, (f4, v4) => { if (f4 === 1) s = v4; if (f4 === 2) e = v4; });
          const t = maintenant / 1000; if ((!s || t >= s) && (!e || t <= e)) dedans = true; }
        if (f3 === 5) parcourir(a3, z3, (f4, v4, a4, z4) => {
          if (f4 === 2) { const l = ligneDeRoute(DEC.decode(b.subarray(a4, z4))); if (l) lignes.add(l); }
          if (f4 === 4) lignes.add('@' + DEC.decode(b.subarray(a4, z4)));   // un arrêt précis
        });
        if ((f3 === 10 || f3 === 6) && !texte) parcourir(a3, z3, (f4, v4, a4, z4) => {   // header_text, sinon description
          if (f4 === 1 && !texte) parcourir(a4, z4, (f5, v5, a5, z5) => { if (f5 === 1 && !texte) texte = DEC.decode(b.subarray(a5, z5)); });
        });
      });
      if (periodes && !dedans) active = false;
      if (active && texte) for (const l of lignes) if (!res[l]) res[l] = texte.slice(0, 160);
    });
  });
  return res;
}

/* ---------------- Info trafic du site filbleu.fr (flux RSS) ---------------- */
function decoderXml(t) {
  // le site encode deux fois (« &amp;nbsp; », « &lt;p&gt; ») : on décode en deux passes
  return decoder1(decoder1(t)).replace(/\s*\u274C\uFE0F?\s*/g, '. ').replace(/[\u26A0\uFE0F]/g, '').replace(/\s+/g, ' ').trim();
}
function decoder1(t) {
  return t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#0?39;|&rsquo;|&apos;/g, "'")
    .replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ccedil;/g, 'ç').replace(/&ecirc;/g, 'ê')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
}
// Lignes citées dans un texte : « lignes 2, 10, 72 et N1 », « ligne 2 direction CHU Trousseau, 5… », « Tram A »
function lignesCitees(t) {
  const res = new Set(), re = /\blignes?\s+/gi; let m;
  if (/\btram\s*A\b/i.test(t)) res.add('A');
  while ((m = re.exec(t))) {
    let i = re.lastIndex;
    for (;;) {
      const c = /^([0-9]{1,3}[a-z]?|[A-Z][0-9A-Za-z]{0,3})(?![\wÀ-ÿ])/.exec(t.slice(i));
      if (!c) break;
      res.add(c[1]); i += c[1].length;
      const d = /^\s+direction\s+[^,.;>]*?(?=,|\s+et\s|[.;>]|$)/i.exec(t.slice(i)); if (d) i += d[0].length;
      const sep = /^(\s*,\s*|\s+et\s+)/.exec(t.slice(i)); if (!sep) break;
      i += sep[0].length;
    }
  }
  return res;
}
function nettoyerDetail(t) {
  return t.replace(/\s*(Voir|Consulter) le plan.*$/i, '').replace(/\s*:\s*-\s*/g, ' : ').replace(/\s*-\s+du /g, ', du ').replace(/\.\s*\./g, '.')
    .replace(/([a-zé)])(?=[A-ZÉ][a-zé])/g, '$1. ').replace(/,(?=\S)/g, ', ').replace(/\s*>\s*/g, ' → ').replace(/\s+/g, ' ').trim();
}
let MEMO_INCIDENTS = null;
function lireIncidents(xml, maintenant) {
  if (MEMO_INCIDENTS && MEMO_INCIDENTS.xml === xml && maintenant - MEMO_INCIDENTS.t < 600000) return MEMO_INCIDENTS.res;
  const res = lireIncidentsBrut(xml, maintenant);
  MEMO_INCIDENTS = { xml, t: maintenant, res };
  return res;
}
function lireIncidentsBrut(xml, maintenant) {
  const res = {}, vus = {};
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/g) || [];
  for (const it of items) {
    const champ = n => { const m = new RegExp('<' + n + '[^>]*>([\\s\\S]*?)</' + n + '>').exec(it); return m ? decoderXml(m[1]) : ''; };
    const titre = champ('title'), texte = champ('description'), debut = Date.parse(champ('pubDate')) || 0;
    if (!titre || debut > maintenant + 36 * 3600000) continue;          // plus de 36 h à l'avance : pas encore utile
    const lignes = lignesCitees(titre + ' . ' + texte);
    const court = titre.replace(/^\[[^\]]*\]\s*-\s*/, '').replace(/^[^-]{2,40}\s-\s(?=\S)/, '');   // sans « [Info réseau] - » ni « Tours - »
    const cle = court.toLowerCase();
    for (const l of lignes) {
      if (!res[l]) { res[l] = []; vus[l] = new Set(); }
      if (vus[l].has(cle)) continue;
      vus[l].add(cle);
      res[l].push({
        titre: court.slice(0, 90),
        texte: texte.split(/Arrêt\(s\) de report|Voir le plan|Consulter le plan/i)[0].replace(/([a-zé])\.?\s*$/, '$1.').replace(/:\s*-\s*/g, ' : ').replace(/\s*-\s+du /g, ', du ').replace(/^En raison d[e'’][^,]{0,60},\s*(\S)/i, (m, c) => c.toUpperCase()).trim().slice(0, 200),
        detail: nettoyerDetail(texte.split(/Arrêt\(s\) de report/i)[0]).slice(0, 700),
        report: nettoyerDetail((texte.split(/Arrêt\(s\) de report\s*:?/i)[1] || '')).slice(0, 400),
        debut: debut,
        aVenir: debut > maintenant,
        brut: titre + ' ' + texte     // pour savoir si « ton arrêt » est cité (retiré avant l'envoi)
      });
    }
  }
  return res;
}

/* ---------------- Fusion prévu + temps réel ---------------- */
function fusionner(prevus, reels, maintenant) {
  const utilise = new Array(prevus.length).fill(false), out = [];
  for (const t of reels.sort((x, y) => x - y)) {
    if (t < maintenant - 30000) continue;
    let meilleur = -1, ecart = 1e15;
    for (let i = 0; i < prevus.length; i++) {
      if (utilise[i]) continue;
      const d = t - prevus[i];                      // retard (positif) ou avance (négatif)
      if (d >= -6 * 60000 && d <= 15 * 60000 && Math.abs(d) < ecart) { ecart = Math.abs(d); meilleur = i; }
    }
    if (meilleur >= 0) utilise[meilleur] = true;
    out.push({ t: t, tempsReel: true, retard: meilleur >= 0 ? Math.round((t - prevus[meilleur]) / 60000) : null });
  }
  for (let i = 0; i < prevus.length; i++) if (!utilise[i] && prevus[i] >= maintenant) out.push({ t: prevus[i], tempsReel: false });
  return out.sort((a, b) => a.t - b.t).slice(0, 6);
}

async function texteDistant(url) {
  const r = await fetch(url, { cf: { cacheTtl: 300, cacheEverything: true }, headers: { 'User-Agent': 'ecran-salon (cadre photo perso)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function binaire(url) {
  const r = await fetch(url, { cf: { cacheTtl: 15, cacheEverything: true } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

async function construire(liste) {
  const maintenant = Date.now(), fin = maintenant + 2 * 3600000;
  const stops = new Set(liste.map(e => e.stop));
  const [tr, al, inc] = await Promise.allSettled([binaire(FLUX_TR), binaire(FLUX_ALERTES), texteDistant(FLUX_INCIDENTS), chargerHoraires()]);
  const reels = tr.status === 'fulfilled' ? lirePassagesTR(tr.value, stops) : {};
  const alertes = al.status === 'fulfilled' ? lireAlertes(al.value, maintenant) : {};
  let incidents = null;
  if (inc.status === 'fulfilled') { try { incidents = lireIncidents(inc.value, maintenant); } catch (e) {} }
  const lignes = {};
  for (const e of liste) {
    const ici = (reels[e.stop] || []).filter(x => !x[1] || x[1] === e.ligne).map(x => x[0]);
    const inc = incidents ? (incidents[e.ligne] || []).map(x => {
      const o = Object.assign({}, x, { arret: x.brut.indexOf(e.arret) >= 0 }); delete o.brut; return o;
    }).sort((a, b) => (a.aVenir - b.aVenir) || (b.arret - a.arret) || (b.debut - a.debut)) : null;
    lignes[e.id] = {
      passages: fusionner(passagesPrevus(e, maintenant, fin), ici, maintenant),
      perturbation: alertes[e.ligne] || alertes['@' + e.stop] || null,
      incidents: inc,     // null = info trafic indisponible
      prochain: (passagesPrevus(e, fin, maintenant + 30 * 3600000)[0]) || null   // premier passage prévu après la fenêtre de 2 h
    };
  }
  const P = lirePrevus();
  return {
    maj: maintenant,
    // flux reçu, mais vide et figé depuis plus de 15 min (panne côté Fil Bleu) : pas de temps réel
    tempsReelDisponible: tr.status === 'fulfilled' && !(DIAG_TR && !DIAG_TR.trajets && DIAG_TR.horodatage && maintenant - DIAG_TR.horodatage > 15 * 60000),
    diagTempsReel: tr.status === 'fulfilled' ? Object.assign({}, DIAG_TR, { passages: Object.keys(reels).map(s => s + ':' + reels[s].length).join(' ') }) : String(tr.reason && tr.reason.message || tr.reason),
    infoTraficDisponible: !!incidents || al.status === 'fulfilled',
    horairesJusqua: P.jusqua,
    horairesSource: P.source,
    horairesAMettreAJour: joursEntre(ymd(...(() => { const p = partiesParis(maintenant); return [+p.year, +p.month, +p.day]; })()), P.jusqua) < 7,
    // arrêts suivis par ce cadre, dans l'ordre d'affichage ; « horaires » = faux tant que GitHub n'a pas encore calculé ses horaires prévus
    config: liste.map(e => ({ id: e.id, ligne: e.ligne, arret: e.arret, direction: e.direction, type: e.type, couleur: e.couleur || '',
      horaires: !!(P.arrets[e.ligne + '@' + e.stop] || P.arrets[e.stop]) })),
    lignes: lignes
  };
}
// Arrêts suivis par un cadre
async function arretsDuCadre(env, id) {
  if (!id || id === 'principal') return ARRETS_PRINCIPAL;
  const c = (await lireCadres(env)).find(x => x.id === id);
  return c && c.config && c.config.modules && c.config.modules.transports ? (c.config.transports || []) : [];
}

/* =====================================================================
   AGENDA GOOGLE (fichier iCal secret) + ANNIVERSAIRES 🎂
   ===================================================================== */

// Date iCal → composants { y, m, d, h, mi, s, utc, jour }
function lireDateIcs(valeur, params) {
  const v = valeur.trim();
  const jour = /VALUE=DATE(?!-)/.test(params) || /^\d{8}$/.test(v);
  return {
    y: +v.slice(0, 4), m: +v.slice(4, 6), d: +v.slice(6, 8),
    h: jour ? 0 : +v.slice(9, 11), mi: jour ? 0 : +v.slice(11, 13), s: jour ? 0 : +v.slice(13, 15),
    utc: /Z$/.test(v), jour: jour
  };
}
// Composants → instant (ms). Heure « locale » = heure de Paris.
function versMs(c) {
  const t = Date.UTC(c.y, c.m - 1, c.d, c.h, c.mi, c.s);
  if (c.utc) return t;
  return t - decalageParis(t - 2 * 3600000) * 60000;
}
function dureeIso(v) {   // P1D, PT1H30M…
  const m = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/.exec(v || '');
  if (!m) return 0;
  return ((+m[1] || 0) * 7 * 86400 + (+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60 + (+m[5] || 0)) * 1000;
}
function texteIcs(v) { return v.replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim(); }

function lireEvenements(ics, debutFenetreYmd) {
  const evts = [];
  const blocs = ics.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT');
  for (let b = 1; b < blocs.length; b++) {
    const bloc = blocs[b];
    // Tri rapide : un événement unique déjà passé ne nous intéresse pas
    if (bloc.indexOf('RRULE') < 0 && bloc.indexOf('RECURRENCE-ID') < 0) {
      const p = bloc.indexOf('\nDTSTART');
      if (p >= 0) {
        const deux = bloc.indexOf(':', p), date = bloc.slice(deux + 1, deux + 9);
        if (date < debutFenetreYmd && bloc.indexOf('🎂') < 0 && !/\nSUMMARY[^:]*:\s*anniv/i.test(bloc)) {
          // garder quand même les longs événements sur plusieurs jours
          const q = bloc.indexOf('\nDTEND');
          if (q < 0) continue;
          const d2 = bloc.indexOf(':', q);
          if (bloc.slice(d2 + 1, d2 + 9) < debutFenetreYmd) continue;
        }
      }
    }
    const ev = { exdates: [] };
    for (const ligne of bloc.split(/\r?\n/)) {
      if (ligne.startsWith('END:VEVENT')) break;
      const deux = ligne.indexOf(':'); if (deux < 0) continue;
      const tete = ligne.slice(0, deux), valeur = ligne.slice(deux + 1);
      const pv = tete.indexOf(';'), nom = pv < 0 ? tete : tete.slice(0, pv), params = pv < 0 ? '' : tete.slice(pv + 1);
      if (nom === 'DTSTART') ev.debut = lireDateIcs(valeur, params);
      else if (nom === 'DTEND') ev.fin = lireDateIcs(valeur, params);
      else if (nom === 'DURATION') ev.duree = dureeIso(valeur);
      else if (nom === 'SUMMARY') ev.titre = texteIcs(valeur);
      else if (nom === 'LOCATION') ev.lieu = texteIcs(valeur);
      else if (nom === 'RRULE') ev.rrule = valeur;
      else if (nom === 'EXDATE') for (const x of valeur.split(',')) ev.exdates.push(versMs(lireDateIcs(x, params)));
      else if (nom === 'RECURRENCE-ID') ev.recurrence = versMs(lireDateIcs(valeur, params));
      else if (nom === 'UID') ev.uid = valeur;
      else if (nom === 'STATUS') ev.statut = valeur.trim();
    }
    if (!ev.debut) continue;
    const t0 = versMs(ev.debut);
    ev.dureeMs = ev.fin ? Math.max(0, versMs(ev.fin) - t0) : (ev.duree || (ev.debut.jour ? 86400000 : 0));
    evts.push(ev);
  }
  return evts;
}

const JOURS_ICS = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };
function lireRegle(txt) {
  const r = { freq: '', intervalle: 1, compte: 0, jusqua: 0, parJour: [], parJourMois: [], parMois: [] };
  for (const morceau of txt.split(';')) {
    const [k, v] = morceau.split('=');
    if (k === 'FREQ') r.freq = v;
    else if (k === 'INTERVAL') r.intervalle = Math.max(1, +v);
    else if (k === 'COUNT') r.compte = +v;
    else if (k === 'UNTIL') r.jusqua = versMs(lireDateIcs(v, /T/.test(v) ? '' : 'VALUE=DATE')) + (/T/.test(v) ? 0 : 86399999);
    else if (k === 'BYDAY') r.parJour = v.split(',').map(x => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(x); return m ? { n: m[1] ? +m[1] : 0, j: JOURS_ICS[m[2]] } : null; }).filter(Boolean);
    else if (k === 'BYMONTHDAY') r.parJourMois = v.split(',').map(Number);
    else if (k === 'BYMONTH') r.parMois = v.split(',').map(Number);
  }
  return r;
}
// Jours (en n° de jour UTC) d'un mois correspondant à BYDAY / BYMONTHDAY
function joursDuMois(y, m, r, jourDefaut) {
  const nb = new Date(Date.UTC(y, m, 0)).getUTCDate(), res = [];
  if (r.parJour.length) {
    for (const bj of r.parJour) {
      const liste = [];
      for (let d = 1; d <= nb; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === bj.j) liste.push(d);
      if (!bj.n) res.push(...liste);
      else { const d = bj.n > 0 ? liste[bj.n - 1] : liste[liste.length + bj.n]; if (d) res.push(d); }
    }
  } else if (r.parJourMois.length) {
    for (const x of r.parJourMois) { const d = x > 0 ? x : nb + 1 + x; if (d >= 1 && d <= nb) res.push(d); }
  } else if (jourDefaut <= nb) res.push(jourDefaut);
  return res.sort((a, b) => a - b);
}

// Toutes les occurrences d'un événement qui touchent la fenêtre [debut, fin]
function occurrences(ev, debut, fin) {
  const s = ev.debut, res = [];
  const pousser = c => { const t = versMs(c); if (t + Math.max(ev.dureeMs, 1) > debut && t < fin) res.push(t); return t; };
  if (!ev.rrule) { pousser(s); return res; }
  const r = lireRegle(ev.rrule), ex = new Set(ev.exdates);
  const jour0 = Date.UTC(s.y, s.m - 1, s.d) / 86400000;
  let n = 0;
  const essayer = (y, m, d) => {           // renvoie false quand on peut s'arrêter
    const c = { y, m, d, h: s.h, mi: s.mi, s: s.s, utc: s.utc, jour: s.jour };
    if (Date.UTC(y, m - 1, d) / 86400000 < jour0) return true;
    const t = versMs(c);
    if (r.jusqua && t > r.jusqua) return false;
    n++;
    if (r.compte && n > r.compte) return false;
    if (t >= fin) return false;
    if (!ex.has(t)) pousser(c);
    return true;
  };
  const sautPossible = !r.compte;
  const finJour = fin / 86400000 + 2, debutJour = debut / 86400000 - 3;
  if (r.freq === 'DAILY') {
    let k = 0;
    if (sautPossible && debutJour > jour0) k = Math.floor((debutJour - jour0) / r.intervalle);
    for (; ; k++) {
      const jj = jour0 + k * r.intervalle; if (jj > finJour) break;
      const dt = new Date(jj * 86400000);
      if (r.parJour.length && !r.parJour.some(b => b.j === dt.getUTCDay())) continue;
      if (r.parMois.length && r.parMois.indexOf(dt.getUTCMonth() + 1) < 0) continue;
      if (!essayer(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) break;
    }
  } else if (r.freq === 'WEEKLY') {
    const jours = r.parJour.length ? r.parJour.map(b => b.j) : [new Date(jour0 * 86400000).getUTCDay()];
    const lundi0 = jour0 - ((new Date(jour0 * 86400000).getUTCDay() + 6) % 7);
    let k = 0;
    if (sautPossible && debutJour > lundi0) k = Math.floor((debutJour - lundi0) / 7 / r.intervalle);
    let continuer = true;
    for (; continuer; k++) {
      const lundi = lundi0 + k * 7 * r.intervalle; if (lundi > finJour) break;
      const ordre = jours.map(j => (j + 6) % 7).sort((a, b) => a - b);
      for (const o of ordre) {
        const dt = new Date((lundi + o) * 86400000);
        if (!essayer(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) { continuer = false; break; }
      }
    }
  } else if (r.freq === 'MONTHLY') {
    let k = 0;
    const moisDebut = new Date(debut).getUTCFullYear() * 12 + new Date(debut).getUTCMonth() - 1;
    const mois0 = s.y * 12 + (s.m - 1);
    if (sautPossible && moisDebut > mois0) k = Math.floor((moisDebut - mois0) / r.intervalle);
    let continuer = true;
    for (; continuer; k++) {
      const mm = mois0 + k * r.intervalle, y = Math.floor(mm / 12), m = mm % 12 + 1;
      if (Date.UTC(y, m - 1, 1) > fin + 86400000) break;
      for (const d of joursDuMois(y, m, r, s.d)) if (!essayer(y, m, d)) { continuer = false; break; }
    }
  } else if (r.freq === 'YEARLY') {
    let k = 0;
    const anDebut = new Date(debut).getUTCFullYear() - 1;
    if (sautPossible && anDebut > s.y) k = Math.floor((anDebut - s.y) / r.intervalle);
    let continuer = true;
    for (; continuer; k++) {
      const y = s.y + k * r.intervalle;
      if (Date.UTC(y, 0, 1) > fin + 86400000) break;
      const moisListe = r.parMois.length ? r.parMois : [s.m];
      for (const m of moisListe) {
        const jours = (r.parJour.length || r.parJourMois.length) ? joursDuMois(y, m, r, s.d) : (s.d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? [s.d] : []);
        for (const d of jours) if (!essayer(y, m, d)) { continuer = false; break; }
        if (!continuer) break;
      }
    }
  }
  return res;
}

function ymdParis(ms) { const p = partiesParis(ms); return p.year + p.month + p.day; }
function minuitParis(ms) {
  const p = partiesParis(ms);
  return versMs({ y: +p.year, m: +p.month, d: +p.day, h: 0, mi: 0, s: 0, utc: false });
}

const MEMO_ICS = {};
async function construireAgenda(env) {
  // Tous les agendas déclarés : GOOGLE_ICS, GOOGLE_ICS1, GOOGLE_ICS2… (autant que tu veux)
  const cles = Object.keys(env).filter(k => /^GOOGLE_ICS\d*$/.test(k) && env[k]).sort();
  const adresses = cles.map(k => env[k]);
  if (!adresses.length) throw new Error('Aucun agenda : ajoute un agenda Google dans la page admin');
  const reponses = await Promise.allSettled(adresses.map(u => fetch(u, { cf: { cacheTtl: 300 } }).then(r => { if (!r.ok) throw new Error('Google Agenda a répondu ' + r.status); return r.text(); })));
  const sources = [];
  reponses.forEach((x, i) => { if (x.status === 'fulfilled') sources.push({ cle: cles[i], texte: x.value, nom: ((/X-WR-CALNAME:(.*)/.exec(x.value) || [])[1] || '').trim() }); });
  if (!sources.length) throw new Error(String(reponses[0].reason && reponses[0].reason.message || 'agendas illisibles'));
  const agendasEnErreur = reponses.length - sources.length;
  const maintenant = Date.now(), aujourdhui = minuitParis(maintenant);
  const finAgenda = aujourdhui + 46 * 86400000,   // 6 semaines : l'accueil complète avec les événements suivants quand les 2 semaines sont calmes
        finAnniv = aujourdhui + 367 * 86400000;
  let evts = [];
  for (const src of sources) {
    // fichier identique au dernier appel : on réutilise la lecture (le découpage du fichier iCal coûte cher)
    const m = MEMO_ICS[src.cle], debutF = ymdParis(aujourdhui - 40 * 86400000);
    const liste = m && m.texte === src.texte && m.debut === debutF ? m.liste : lireEvenements(src.texte, debutF);
    MEMO_ICS[src.cle] = { texte: src.texte, debut: debutF, liste };
    for (const e of liste) e.agenda = src.cle;
    evts = evts.concat(liste);
  }

  // Occurrences modifiées (RECURRENCE-ID) : elles remplacent l'occurrence d'origine
  const remplacees = {};
  for (const e of evts) if (e.recurrence && e.uid) (remplacees[e.uid] = remplacees[e.uid] || new Set()).add(e.recurrence);

  const agenda = [], anniversaires = [], travail = [];
  for (const e of evts) {
    const titre = e.titre || '(sans titre)';
    // anniversaire : titre qui commence par 🎂, ou par « Anniversaire » / « Anniv » (ex. « Anniversaire Camille »)
    // (seulement les événements « toute la journée » : un anniversaire à une heure précise est une fête où l'on est invité → agenda)
    const estAnniv = !!(e.debut && e.debut.jour) && (titre.indexOf('🎂') === 0 || /^anniv(ersaire)?\b\.?/i.test(titre));
    if (e.statut === 'CANCELLED') continue;
    const fenetreFin = estAnniv ? finAnniv : finAgenda;
    let liste = occurrences(e, aujourdhui, fenetreFin);
    if (!e.recurrence && e.uid && remplacees[e.uid]) liste = liste.filter(t => !remplacees[e.uid].has(t));
    for (const t of liste) {
      if (estAnniv) {
        let nom = titre.replace(/^🎂\s*/, '').replace(/^anniv(ersaire)?\.?\s*(de\s+|d['’]\s*|:\s*|-\s*)?/i, '');
        const an = /\b(19\d\d|20\d\d)\b/.exec(nom);
        nom = nom.replace(/\(?\b(19\d\d|20\d\d)\b\)?/, '').replace(/\s{2,}/g, ' ').trim();
        anniversaires.push({ nom: nom, date: t, annee: an ? +an[1] : 0 });
      } else if (titre.indexOf('💼') >= 0) {
        // 💼 = lieu de travail (de Flo) : mis à part, n'apparaît pas dans l'agenda
        const lieu = developperLieu(titre.replace(/💼\uFE0F?/g, '').replace(/\s{2,}/g, ' ').trim()) || e.lieu || 'Travail';
        travail.push({ debut: t, fin: t + e.dureeMs, journee: !!e.debut.jour, lieu: lieu, adresse: e.lieu || '' });
      } else {
        agenda.push({ debut: t, fin: t + e.dureeMs, journee: !!e.debut.jour, titre: titre, agenda: e.agenda });
      }
    }
  }
  agenda.sort((a, b) => a.debut - b.debut);
  // même événement présent dans deux agendas (invitation partagée) : on ne le garde qu'une fois
  // (s'il est dans deux agendas différents, il est marqué « commun »)
  const dejaVu = new Map();
  for (let i = agenda.length - 1; i >= 0; i--) {
    const k = agenda[i].debut + '|' + agenda[i].titre, autre = dejaVu.get(k);
    if (autre) { if (autre.agenda !== agenda[i].agenda) autre.agenda = 'commun'; agenda.splice(i, 1); }
    else dejaVu.set(k, agenda[i]);
  }
  anniversaires.sort((a, b) => a.date - b.date);
  travail.sort((a, b) => a.debut - b.debut);
  for (let i = travail.length - 1; i > 0; i--) if (travail[i].debut === travail[i - 1].debut && travail[i].lieu === travail[i - 1].lieu) travail.splice(i, 1);
  // un anniversaire n'apparaît qu'une fois (le prochain)
  const vus = new Set(), annivUniques = [];
  for (const a of anniversaires) { if (vus.has(a.nom)) continue; vus.add(a.nom); annivUniques.push(a); }
  return { maj: maintenant, aujourdhui: aujourdhui, agendas: sources.map(x => ({ cle: x.cle, nom: x.nom })), agendasEnErreur: agendasEnErreur, evenements: agenda.slice(0, 200), anniversaires: annivUniques.slice(0, 12), travail: travail.slice(0, 60) };
}

// Abréviations des lieux de travail 💼 écrites dans l'agenda → nom complet (affichage et recherche du centre)
const ABREVIATIONS_LIEUX = { spdc: 'Saint-Pierre-des-Corps', cdl: 'Château-du-Loir' };
function developperLieu(t) {
  return String(t || '').replace(/[A-Za-zÀ-ÿ]+/g, m => ABREVIATIONS_LIEUX[m.toLowerCase()] || m);
}

/* =====================================================================
   TRAJET : centre Audilab du lieu de travail 💼 et temps en voiture
   (OpenStreetMap pour trouver le centre, IGN pour l'itinéraire ; résultats gardés en cache)
   ===================================================================== */
const DOMICILE = { lon: 0.69727, lat: 47.418379 };   // 144 rue du Pas Notre-Dame, Tours
async function enCache(cle, secondes, calcul) {
  const cache = caches.default, req = new Request('https://cache.ecran-salon.local/v' + VERSION + '/' + encodeURIComponent(cle));
  const deja = await cache.match(req);
  if (deja) return deja.json();
  const val = await calcul();
  if (val) await cache.put(req, new Response(JSON.stringify(val), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + secondes } }));
  return val;
}
function distanceKm(lon1, lat1, lon2, lat2) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
// Distance à vol d'oiseau depuis la maison (km) : un centre trop loin est forcément une erreur d'homonyme
function kmDomicile(lon, lat) {
  const r = Math.PI / 180, dLat = (lat - DOMICILE.lat) * r, dLon = (lon - DOMICILE.lon) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(DOMICILE.lat * r) * Math.cos(lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
const RAYON_KM = 120;
// Adresse précise (champ « Lieu » de l'événement) → coordonnées, via la Base Adresse Nationale
async function geocoderAdresse(adresseBrute) {
  // « Audilab / Audioprothésiste Amboise, 13 Pl. Saint-Denis, 37400 Amboise, France » → « 13 Pl. Saint-Denis, 37400 Amboise »
  const tous = adresseBrute.split(',').map(x => x.trim()).filter(x => x && !/^france$/i.test(x));
  const morceaux = tous.slice();
  while (morceaux.length > 1 && !/\d/.test(morceaux[0])) morceaux.shift();
  const adresse = morceaux.join(', ').slice(0, 150);
  const r = await fetch('https://api-adresse.data.gouv.fr/search/?limit=5&lat=' + DOMICILE.lat + '&lon=' + DOMICILE.lon + '&q=' + encodeURIComponent(adresse));
  if (!r.ok) return null;
  const f = ((await r.json()).features || []).filter(x => x.properties.score > 0.4 && kmDomicile(x.geometry.coordinates[0], x.geometry.coordinates[1]) < RAYON_KM)[0];
  // Adresse sans rue (« CCAL Intermarché, 37800 Sainte-Maure-de-Touraine ») : la Base Adresse ne trouve que la commune ;
  // on cherche alors le lieu nommé (magasin, centre commercial…) dans OpenStreetMap, près de cette commune
  if (f && f.properties.type === 'municipality') {
    const ville = f.properties.city, lon0 = f.geometry.coordinates[0], lat0 = f.geometry.coordinates[1];
    const noms = tous.filter(x => !/\d{5}/.test(x)).map(x => x.replace(/^(c\.?c\.?a?\.?l\.?|centre commercial|galerie( marchande)?|zone commerciale|za[ce]?)\s+/i, '').trim()).filter(x => x.length > 2);
    for (const n of noms.reverse()) {
      try {
        const o = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=fr&q=' + encodeURIComponent(n + ' ' + ville),
          { headers: { 'User-Agent': 'ecran-salon/1.0 (cadre photo familial, Tours)', 'Accept-Language': 'fr' } });
        if (!o.ok) continue;
        const L = await o.json(), x = (Array.isArray(L) ? L : []).find(e => distanceKm(lon0, lat0, +e.lon, +e.lat) < 10);
        if (x) return { nom: ville, adresse: n + ', ' + ville, lon: +x.lon, lat: +x.lat, approx: false };
      } catch (e) {}
    }
  }
  return f ? { nom: f.properties.city, adresse: f.properties.label, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], approx: false } : null;
}
async function trouverCentre(lieu) {
  const mots = lieu.split(/\s+/).filter(Boolean), essais = [];
  for (const q of ['Audilab ' + lieu, 'Audilab ' + mots[0], 'Audilab ' + mots[0] + ' Tours']) if (essais.indexOf(q) < 0) essais.push(q);
  for (const q of essais) {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=fr&addressdetails=1&viewbox=-0.4,48.2,1.8,46.6&q=' + encodeURIComponent(q),
      { headers: { 'User-Agent': 'ecran-salon/1.0 (cadre photo familial, Tours)', 'Accept-Language': 'fr' } });
    if (!r.ok) continue;
    const L = await r.json();
    const x = (Array.isArray(L) ? L : []).find(e => /audilab/i.test((e.name || '') + ' ' + (e.display_name || '')) && kmDomicile(+e.lon, +e.lat) < RAYON_KM);
    if (x) {
      const a = x.address || {}, ville = a.village || a.town || a.city || a.municipality || '';
      const rue = [a.house_number, a.road || a.pedestrian || a.square].filter(Boolean).join(' ');
      return { nom: 'Audilab ' + (ville || mots[0]), adresse: [rue, ville].filter(Boolean).join(', '), lon: +x.lon, lat: +x.lat, approx: false };
    }
  }
  // Pas de centre trouvé : à défaut, la commune de ce nom la plus proche de la maison (temps approximatif)
  const b = await fetch('https://api-adresse.data.gouv.fr/search/?type=municipality&limit=20&autocomplete=1&q=' + encodeURIComponent(mots[0]));
  if (b.ok) {
    const F = ((await b.json()).features || []).map(f => ({ f, km: kmDomicile(f.geometry.coordinates[0], f.geometry.coordinates[1]) }))
      .filter(x => x.km < RAYON_KM).sort((p, q) => p.km - q.km);
    if (F.length) { const f = F[0].f; return { nom: f.properties.city, adresse: f.properties.city + ' (' + f.properties.postcode + ')', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], approx: true }; }
  }
  return null;
}
async function itineraire(c) {
  try {
    const r = await fetch('https://data.geopf.fr/navigation/itineraire?resource=bdtopo-osrm&profile=car&optimization=fastest&getSteps=false&getBbox=false&timeUnit=minute&distanceUnit=kilometer' +
      '&start=' + DOMICILE.lon + ',' + DOMICILE.lat + '&end=' + c.lon + ',' + c.lat);
    if (r.ok) { const j = await r.json(); if (isFinite(j.duration)) return { minutes: Math.round(j.duration), km: Math.round(j.distance), source: 'IGN' }; }
  } catch (e) {}
  try {
    const o = await fetch('https://router.project-osrm.org/route/v1/driving/' + DOMICILE.lon + ',' + DOMICILE.lat + ';' + c.lon + ',' + c.lat + '?overview=false',
      { headers: { 'User-Agent': 'ecran-salon/1.0 (cadre photo familial, Tours)' } });
    if (o.ok) { const j = await o.json(), R = j.routes && j.routes[0]; if (R) return { minutes: Math.round(R.duration / 60), km: Math.round(R.distance / 1000), source: 'OSRM' }; }
  } catch (e) {}
  // Dernier recours : estimation d'après la distance à vol d'oiseau (route ≈ 1,3 × la distance, 55 km/h de moyenne)
  const km = kmDomicile(c.lon, c.lat) * 1.3;
  return { minutes: Math.round(km / 55 * 60) + 3, km: Math.round(km), source: 'estimation' };
}
// Avec le trafic (TomTom, clé gratuite TOMTOM_CLE) : heure de départ pour arriver à l'heure voulue.
// Pour demain : trafic habituel de ce jour-là ; le matin même : trafic en direct, recalculé toutes les 10 min.
function isoParis(ms) {
  const p = partiesParis(ms), dec = decalageParis(ms);
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':00+0' + (dec / 60) + ':00';
}
async function trajetTrafic(env, c, arriveeMs) {
  const r = await fetch('https://api.tomtom.com/routing/1/calculateRoute/' + DOMICILE.lat + ',' + DOMICILE.lon + ':' + c.lat + ',' + c.lon +
    '/json?key=' + encodeURIComponent(env.TOMTOM_CLE) + '&traffic=true&travelMode=car&routeType=fastest&arriveAt=' + encodeURIComponent(isoParis(arriveeMs)));
  if (!r.ok) throw new Error('TomTom a répondu ' + r.status);
  const j = await r.json(), S = j.routes && j.routes[0] && j.routes[0].summary;
  if (!S) throw new Error('itinéraire TomTom introuvable');
  return { minutes: Math.round(S.travelTimeInSeconds / 60), km: Math.round(S.lengthInMeters / 1000), depart: Date.parse(S.departureTime),
    retard: Math.round((S.trafficDelayInSeconds || 0) / 60), source: 'TomTom', calcule: Date.now() };
}
async function construireTrajet(lieuBrut, adresseBrute, arriveeBrute, env) {
  const lieu = texte(lieuBrut, 80).replace(/\s+puis\s+.*$/i, ''), adresse = texte(adresseBrute, 160);
  if (!lieu && !adresse) throw new Error('lieu manquant');
  // L'adresse de l'événement (si elle est remplie) est prioritaire sur la recherche du centre Audilab
  let centre = adresse ? await enCache('adresse2:' + adresse.toLowerCase(), 30 * 86400, () => geocoderAdresse(adresse)) : null;
  if (!centre && lieu) centre = await enCache('centre:' + lieu.toLowerCase(), 30 * 86400, () => trouverCentre(lieu));
  if (!centre) return { lieu, trouve: false };
  // une estimation n'est gardée qu'une heure (on retentera un vrai itinéraire)
  let route = await enCache('route:' + centre.lat.toFixed(4) + ',' + centre.lon.toFixed(4), 7 * 86400, async () => { const x = await itineraire(centre); return x.source === 'estimation' ? null : x; });
  if (!route) route = await itineraire(centre);
  // Heure d'arrivée voulue (« 2026-10-27T08:50 », heure de Paris) + clé TomTom : on tient compte de la circulation
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(arriveeBrute || '');
  if (m && env && env.TOMTOM_CLE) {
    const arr = versMs({ y: +m[1], m: +m[2], d: +m[3], h: +m[4], mi: +m[5], s: 0, utc: false }), dans = arr - Date.now();
    if (dans > 0 && dans < 8 * 86400000) {
      try {
        const t = await enCache('trafic:' + centre.lat.toFixed(4) + ',' + centre.lon.toFixed(4) + ':' + arriveeBrute, dans < 3 * 3600000 ? 290 : 3 * 3600, () => trajetTrafic(env, centre, arr));
        if (t) return { lieu, trouve: true, centre: { nom: centre.nom, adresse: centre.adresse, approx: centre.approx }, minutes: t.minutes, km: t.km, depart: t.depart, retard: t.retard, source: t.source, calcule: t.calcule };
      } catch (e) {}
    }
  }
  return { lieu, trouve: true, centre: { nom: centre.nom, adresse: centre.adresse, approx: centre.approx || route.source === 'estimation' }, minutes: route.minutes, km: route.km, source: route.source };
}

/* =====================================================================
   HOME ASSISTANT
   ===================================================================== */
function haUrl(env, chemin) {
  if (!env.HA_URL || !env.HA_TOKEN) throw new Error('HA_URL ou HA_TOKEN manquant dans les réglages du Worker');
  return env.HA_URL.replace(/\/+$/, '') + chemin;
}
// Lumières masquées par défaut (les « segments » des rubans LED)
const LUMIERES_MASQUEES = /segment/i;

/* =====================================================================
   RÉGLAGES (modifiables depuis la page admin, stockés dans Cloudflare KV)
   ===================================================================== */
const SLIDES_CONNUES = { accueil: 'Accueil', meteo: 'Météo', transports: 'Transports', agenda: 'Agenda', maison: 'Maison', anniversaires: 'Anniversaires', travail: 'Travail', musique: 'Musique', cinema: 'Cinéma' };
const REGLAGES_DEFAUT = {
  rotation: {
    pause: 90,
    slides: [
      { id: 'accueil', actif: true, duree: 40 }, { id: 'meteo', actif: true, duree: 30 },
      { id: 'transports', actif: true, duree: 30 }, { id: 'agenda', actif: true, duree: 30 },
      { id: 'maison', actif: true, duree: 30 }, { id: 'anniversaires', actif: true, duree: 30 },
      { id: 'travail', actif: false, onglet: true, duree: 30 },
      { id: 'musique', actif: false, onglet: true, duree: 30 },
      { id: 'cinema', actif: false, onglet: false, duree: 40 }   // à activer cadre par cadre
    ],
    // Écran fixe selon l'heure (jours : 0 = dimanche … 6 = samedi)
    plages: [{ debut: '07:00', fin: '09:00', jours: [1, 2, 3, 4, 5], page: 'transports' }]
  },
  theme: { mode: 'auto', style: 'organique', nuitDebut: 19, nuitFin: 7 },
  veille: { actif: true, debut: '23:00', fin: '07:00', reveil: 120 },
  // Accueil selon le moment de la journée : tuiles affichées et « demain d'abord » (agenda + météo)
  accueil: {
    // Tuiles de l'accueil, dans l'ordre : largeur l (1-4 colonnes) et hauteur h (1-3 rangées)
    disposition: [
      { id: 'date', l: 1, h: 1 }, { id: 'transports', l: 2, h: 1 }, { id: 'anniversaires', l: 1, h: 1 },
      { id: 'meteo', l: 1, h: 2 }, { id: 'agenda', l: 3, h: 1.5 }, { id: 'maison', l: 3, h: 0.5 },
      { id: 'travail', l: 1, h: 0.5 }, { id: 'musique', l: 2, h: 1, off: true }
    ],
    moments: [
    { nom: 'Soir', debut: '21:00', fin: '05:00', tuiles: { meteo: true, transports: false, anniversaires: true, agenda: true, maison: true }, demain: true }
  ] },
  transports: { A: { actif: true, marche: 7 }, '2': { actif: true, marche: 9 } },
  agenda: { personnes: { moi: 'Nico', flo: 'Flo' }, agendas: { GOOGLE_ICS1: 'flo', GOOGLE_ICS2: 'moi', GOOGLE_ICS3: 'nous' } },
  maison: { lumieres: [], modes: ['automation.apero', 'automation.all_cine', 'special.tout_eteindre'], noms: { 'automation.apero': 'Apéro', 'automation.all_cine': 'Ciné' } },
  // Musique (enceintes Google) : favoris lancés par l'Assistant Google ; {enceinte} = nom de l'enceinte choisie
  musique: { favoris: [
    { nom: 'Titres likés', commande: 'Joue mes titres likés sur Spotify sur {enceinte}' },
    { nom: 'Daily Mix', commande: 'Joue mon Daily Mix 1 sur Spotify sur {enceinte}' },
    { nom: 'Découvertes', commande: 'Joue Découvertes de la semaine sur Spotify sur {enceinte}' },
    { nom: 'FIP', commande: 'Mets la radio FIP sur {enceinte}' }
  ], masques: [] },
  message: '',
  dechets: []   // collecte des déchets : [{ type: 'ordures'|'tri'|'verre'|'vegetaux'|'encombrants'|'autre', nom, jour: 0-6 (0 = dimanche) }]
};
const entier = (v, min, max, defaut) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut; };
const texte = (v, max) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, max);

// Ne garde que des valeurs valides : rien d'autre ne peut être enregistré
function nettoyerReglages(r) {
  r = r && typeof r === 'object' ? r : {};
  const D = REGLAGES_DEFAUT, res = {};
  const rot = r.rotation || {};
  const vues = new Set(), slides = [];
  for (const s of Array.isArray(rot.slides) ? rot.slides : []) {
    if (!s || !SLIDES_CONNUES[s.id] || vues.has(s.id)) continue;
    vues.add(s.id);
    const actif = s.actif !== false;
    // onglet = page visible dans la barre du bas même si elle n'est pas dans la rotation
    slides.push({ id: s.id, actif: actif, onglet: actif || (s.onglet === undefined ? false : !!s.onglet), duree: entier(s.duree, 5, 600, 30) });
  }
  for (const s of D.rotation.slides) if (!vues.has(s.id)) slides.push(Object.assign({}, s));
  if (!slides.some(s => s.actif)) slides[0].actif = true;
  const heure = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : null;
  const plages = [];
  for (const p of Array.isArray(rot.plages) ? rot.plages : (rot.plages === undefined ? D.rotation.plages : [])) {
    if (!p || !SLIDES_CONNUES[p.page]) continue;
    const debut = heure(p.debut), fin = heure(p.fin);
    if (!debut || !fin || debut === fin) continue;
    const jours = [...new Set((Array.isArray(p.jours) ? p.jours : []).map(Number).filter(j => j >= 0 && j <= 6 && Number.isInteger(j)))].sort();
    if (jours.length) plages.push({ debut, fin, jours, page: p.page });
    if (plages.length >= 8) break;
  }
  res.rotation = { pause: entier(rot.pause, 10, 600, D.rotation.pause), slides: slides, plages: plages };
  const th = r.theme || {};
  res.theme = {
    mode: ['auto', 'soleil', 'jour', 'nuit'].indexOf(th.mode) >= 0 ? th.mode : 'auto',
    style: ['organique', 'pixel', 'classique'].indexOf(th.style) >= 0 ? th.style : 'organique',
    nuitDebut: entier(th.nuitDebut, 0, 23, D.theme.nuitDebut), nuitFin: entier(th.nuitFin, 0, 23, D.theme.nuitFin)
  };
  const ve = r.veille || {};
  const hv = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v)) ? String(v) : null;
  res.veille = {
    actif: ve.actif === undefined ? D.veille.actif : !!ve.actif,
    debut: hv(ve.debut) || D.veille.debut, fin: hv(ve.fin) || D.veille.fin,
    reveil: entier(ve.reveil, 15, 1800, D.veille.reveil)
  };
  if (res.veille.debut === res.veille.fin) res.veille.actif = false;
  const acc = r.accueil || {};
  let brutsMoments = acc.moments;
  if (!Array.isArray(brutsMoments)) {
    // ancien réglage « accueil du soir » → un moment « Soir »
    const so = acc.soir;
    brutsMoments = so ? (so.actif === false ? [] : [{ nom: 'Soir', debut: so.debut, fin: so.fin, tuiles: { transports: !!so.transports }, demain: true }]) : D.accueil.moments;
  }
  const TUILES = ['date', 'meteo', 'transports', 'anniversaires', 'agenda', 'maison', 'travail', 'musique'];
  // Disposition : par défaut, ou propre à un moment (les tuiles absentes sont ajoutées, retirées pour un moment)
  const nettoyerDispo = (liste, absentesRetirees) => {
    const dispo = [], vuesT = new Set();
    for (const t of Array.isArray(liste) ? liste : []) {
      if (!t || !TUILES.includes(t.id) || vuesT.has(t.id)) continue;
      vuesT.add(t.id);
      const h = Math.round(Number(t.h) * 2) / 2;   // par demi-rangée : 0,5 à 3
      const tu = { id: t.id, l: entier(t.l, 1, 4, 1), h: isFinite(h) ? Math.min(3, Math.max(0.5, h)) : 1 };
      if (t.off) tu.off = true;   // tuile retirée de l'écran (gardée dans la liste pour pouvoir la remettre)
      dispo.push(tu);
    }
    for (const t of D.accueil.disposition) if (!vuesT.has(t.id)) dispo.push(Object.assign({}, t, absentesRetirees || t.off ? { off: true } : {}));
    return dispo;
  };
  const dispo = nettoyerDispo(acc.disposition, false);
  res.accueil = { disposition: dispo, moments: [] };
  for (const m of brutsMoments) {
    if (!m) continue;
    const debut = hv(m.debut), fin = hv(m.fin);
    if (!debut || !fin || debut === fin) continue;
    const t = m.tuiles || {}, tuiles = {};
    for (const k of TUILES) tuiles[k] = t[k] !== false;
    const mo = { nom: texte(m.nom, 20) || 'Moment', debut, fin, tuiles, demain: !!m.demain };
    if (Array.isArray(m.disposition) && m.disposition.length) mo.disposition = nettoyerDispo(m.disposition, true);
    res.accueil.moments.push(mo);
    if (res.accueil.moments.length >= 6) break;
  }
  const tr = r.transports || {};
  res.transports = {};
  // arrêts du cadre principal (A, 2) + ceux des autres cadres (id « 55-VOCEB-1 »…)
  const idsTr = Object.keys(D.transports).concat(Object.keys(tr).filter(k => !D.transports[k] && /^[\w-]{1,30}$/.test(k)).slice(0, 8));
  for (const l of idsTr) {
    const x = tr[l] || {};
    res.transports[l] = { actif: x.actif !== false, marche: entier(x.marche, 0, 60, D.transports[l] ? D.transports[l].marche : 5) };
  }
  const ag = r.agenda || {}, pers = ag.personnes || {};
  res.agenda = {
    personnes: { moi: texte(pers.moi, 20) || D.agenda.personnes.moi, flo: texte(pers.flo, 20) || D.agenda.personnes.flo },
    agendas: Object.assign({}, D.agenda.agendas)
  };
  const agd = ag.agendas && typeof ag.agendas === 'object' ? ag.agendas : {};
  for (const k of Object.keys(agd)) if (/^GOOGLE_ICS\d*$/.test(k) && ['moi', 'flo', 'nous'].indexOf(agd[k]) >= 0) res.agenda.agendas[k] = agd[k];
  const ma = r.maison || {};
  res.maison = {
    lumieres: (Array.isArray(ma.lumieres) ? ma.lumieres : []).filter(x => /^light\.[a-z0-9_]+$/.test(x)).slice(0, 8),
    eteindre: (Array.isArray(ma.eteindre) ? ma.eteindre : []).filter(x => /^light\.[a-z0-9_]+$/.test(x)).slice(0, 30),
    capteur: typeof ma.capteur === 'string' && /^sensor\.[a-z0-9_]+$/.test(ma.capteur.trim()) ? ma.capteur.trim() : '',
    modes: (Array.isArray(ma.modes) ? ma.modes : D.maison.modes).filter(x => /^(automation|scene|script)\.[a-z0-9_]+$/.test(x) || x === 'special.tout_eteindre').slice(0, 5),
    noms: {}
  };
  const noms = ma.noms && typeof ma.noms === 'object' ? ma.noms : D.maison.noms;
  for (const id of res.maison.modes) { const n = texte(noms[id], 24); if (n) res.maison.noms[id] = n; }
  const mu = r.musique || {};
  res.musique = { favoris: [], masques: [] };
  for (const f of Array.isArray(mu.favoris) ? mu.favoris : D.musique.favoris) {
    const nom = texte(f && f.nom, 24), commande = texte(f && f.commande, 160);
    if (nom && commande) res.musique.favoris.push({ nom, commande });
    if (res.musique.favoris.length >= 8) break;
  }
  res.musique.masques = (Array.isArray(mu.masques) ? mu.masques : []).filter(x => /^media_player\.[a-z0-9_]+$/.test(x)).slice(0, 20);
  res.musique.preferee = typeof mu.preferee === 'string' && /^(media_player\.[a-z0-9_]+|sonos:[\w:.-]+|spotify:[\w:.-]+)$/.test(mu.preferee) ? mu.preferee : '';
  res.message = texte(r.message, 140);
  const TYPES_DECHETS = ['ordures', 'tri', 'verre', 'vegetaux', 'encombrants', 'autre'];
  res.dechets = (Array.isArray(r.dechets) ? r.dechets : []).map(d => ({
    type: TYPES_DECHETS.indexOf(d && d.type) >= 0 ? d.type : 'autre', nom: texte(d && d.nom, 30), jour: entier(d && d.jour, 0, 6, 1)
  })).filter(d => d.nom).slice(0, 6);
  return res;
}
/* =====================================================================
   PLUSIEURS CADRES : chaque cadre (famille) a ses propres mémoires
   ===================================================================== */
const ETATS = {};
function E(env) {
  const id = env.CADRE || 'principal';
  return ETATS[id] || (ETATS[id] = { REGLAGES_MEMOIRE: null, REGLAGES_LUS: 0, MODELE_KO_JUSQUA: 0, MODELE_ERREUR: '', MAISON_MEMO: null, LUMIERES_CONNUES: null,
    MODES_SIGNALES: false, CONFIGS_AUTO: {}, MUSIQUE_MEMO: null, IMAGES_MUSIQUE: {}, SPOTIFY_JETON: {}, SPOTIFY_LISTES: {} });
}
// clé du KV propre à un cadre (le cadre « principal » garde les anciennes clés)
function cleKV(env, nom) { return env.CADRE && env.CADRE !== 'principal' ? nom + ':' + env.CADRE : nom; }

async function lireReglages(env) {
  if (E(env).REGLAGES_MEMOIRE && Date.now() - E(env).REGLAGES_LUS < 30000) return E(env).REGLAGES_MEMOIRE;
  let brut = null;
  if (env.REGLAGES) { try { brut = await env.REGLAGES.get(cleKV(env, 'reglages'), 'json'); } catch (e) {} }
  const res = { reglages: nettoyerReglages(brut ? brut.reglages : REGLAGES_DEFAUT), maj: brut ? brut.maj : 0, stockage: !!env.REGLAGES };
  E(env).REGLAGES_MEMOIRE = res; E(env).REGLAGES_LUS = Date.now();
  return res;
}
async function ecrireReglages(env, corps) {
  if (!env.REGLAGES) throw new Error('Stockage des réglages non configuré (liaison KV « REGLAGES » manquante)');
  const propre = nettoyerReglages(corps), maj = Date.now();
  await env.REGLAGES.put(cleKV(env, 'reglages'), JSON.stringify({ reglages: propre, maj: maj }));
  E(env).REGLAGES_MEMOIRE = { reglages: propre, maj: maj, stockage: true }; E(env).REGLAGES_LUS = Date.now();
  return E(env).REGLAGES_MEMOIRE;
}

/* =====================================================================
   HOME ASSISTANT (suite)
   ===================================================================== */
async function etatsHA(env) {
  const r = await fetch(haUrl(env, '/api/states'), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } });
  if (!r.ok) throw new Error('Home Assistant a répondu ' + r.status);
  return r.json();
}
function lumiere(e) {
  const b = e.attributes && e.attributes.brightness;
  return { id: e.entity_id, nom: e.attributes.friendly_name, allumee: e.state === 'on', dispo: e.state !== 'unavailable', luminosite: e.state === 'on' && b ? Math.round(b / 2.55) : null };
}
const NOM_SPECIAL = { 'special.tout_eteindre': 'Tout éteindre' };

// Seulement les lumières et les modes choisis, via un modèle Home Assistant (bien plus léger que /api/states en entier)
async function etatsUtiles(env, modes, lumieresChoisies) {
  const tpl = "{% set ns = namespace(o=[]) %}" +
    "{% for s in states.light %}{% set ns.o = ns.o + [{'entity_id': s.entity_id, 'state': s.state, 'attributes': {'friendly_name': s.attributes.get('friendly_name'), 'brightness': s.attributes.get('brightness')}}] %}{% endfor %}" +
    "{% for id in " + JSON.stringify(modes.filter(x => !x.startsWith('special.'))) + " %}{% if states(id) != 'unknown' or state_attr(id, 'friendly_name') %}" +
    "{% set ns.o = ns.o + [{'entity_id': id, 'state': states(id), 'attributes': {'friendly_name': state_attr(id, 'friendly_name'), 'last_triggered': (state_attr(id, 'last_triggered').isoformat() if state_attr(id, 'last_triggered') else none)}}] %}{% endif %}{% endfor %}" +
    "{{ ns.o | tojson }}";
  if (Date.now() > E(env).MODELE_KO_JUSQUA) {
    try {
      const r = await fetch(haUrl(env, '/api/template'), { method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ template: tpl }) });
      const texte = await r.text();
      if (r.ok) {
        const L = JSON.parse(texte);
        if (Array.isArray(L)) return completerModes(env, L, modes);
      }
      E(env).MODELE_ERREUR = 'HTTP ' + r.status + ' : ' + texte.slice(0, 300);
    } catch (e) { E(env).MODELE_ERREUR = String(e.message || e); }
    console.log('Modèle Home Assistant refusé — ' + E(env).MODELE_ERREUR);
    E(env).MODELE_KO_JUSQUA = Date.now() + 10 * 60000;   // on ne réessaie pas avant 10 min
  }
  // Repli léger : une petite requête par entité choisie (bien moins coûteux que tout l'état de Home Assistant)
  // sans lumières choisies : la liste des lumières est relevée une fois par heure dans l'état complet
  if (!lumieresChoisies.length && E(env).LUMIERES_CONNUES && Date.now() - E(env).LUMIERES_CONNUES.t < 3600000) lumieresChoisies = E(env).LUMIERES_CONNUES.ids;
  if (!lumieresChoisies.length) {
    const tous = await etatsHA(env);
    E(env).LUMIERES_CONNUES = { t: Date.now(), ids: tous.filter(e => e.entity_id.startsWith('light.')).map(e => e.entity_id) };
    return tous;
  }
  const ids = lumieresChoisies.concat(modes.filter(x => !x.startsWith('special.')));
  if (ids.length <= 40) {
    const h = { Authorization: 'Bearer ' + env.HA_TOKEN };
    const L = await Promise.all(ids.map(id => fetch(haUrl(env, '/api/states/' + id), { headers: h }).then(r => r.ok ? r.json() : null).catch(() => null)));
    return L.filter(Boolean);
  }
  return etatsHA(env);   // dernier recours : tout l'état de Home Assistant
}
// Modes (automatisations, scènes…) absents du modèle : lus un par un (petites requêtes)
async function completerModes(env, L, modes) {
  const vus = {}; for (const e of L) vus[e.entity_id] = true;
  const manquants = modes.filter(x => !x.startsWith('special.') && !vus[x]);
  if (!manquants.length) return L;
  if (!E(env).MODES_SIGNALES) { console.log('Modes absents du modèle Home Assistant : ' + manquants.join(', ')); E(env).MODES_SIGNALES = true; }
  const h = { Authorization: 'Bearer ' + env.HA_TOKEN };
  const R = await Promise.all(manquants.map(id => fetch(haUrl(env, '/api/states/' + id), { headers: h }).then(r => r.ok ? r.json() : null).catch(() => null)));
  return L.concat(R.filter(Boolean));
}
async function construireMaison(env) {
  // plusieurs pages interrogent /maison toutes les 30 s : une réponse récente (moins de 10 s) est réutilisée
  if (E(env).MAISON_MEMO && Date.now() - E(env).MAISON_MEMO.t < 10000) return E(env).MAISON_MEMO.res;
  const res = await construireMaisonFrais(env);
  E(env).MAISON_MEMO = { t: Date.now(), res: res };
  return res;
}
// Température (et humidité, si un capteur voisin « _humidity » existe) de l'intérieur, choisie dans l'admin
async function interieur(env, id) {
  if (!id) return null;
  const hum = id.replace(/_temp(erature)?$/, '_humidity');
  const tpl = "{% set e = states['" + id + "'] %}{{ {'t': states('" + id + "'), 'h': (states('" + hum + "') if '" + hum + "' != '" + id + "' else 'unknown'), 'maj': (as_timestamp(e.last_updated) if e else none)} | tojson }}";
  try {
    const r = await fetch(haUrl(env, '/api/template'), { method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ template: tpl }) });
    if (!r.ok) return null;
    const j = JSON.parse(await r.text()), t = parseFloat(j.t), h = parseFloat(j.h);
    if (isNaN(t)) return null;
    return { temp: Math.round(t * 10) / 10, humidite: isNaN(h) ? null : Math.round(h), maj: j.maj ? Math.round(j.maj * 1000) : null };
  } catch (e) { return null; }
}
// Un mode choisi dans l'admin a disparu de Home Assistant (automatisation recréée, ex. all_apero_v2 → apero_v3) :
// on cherche une automatisation ou une scène du même nom (« [ALL] Apéro » ≈ « Apéro ») et on met les réglages à jour
async function reparerModes(env, R, absents) {
  if (Date.now() - (E(env).REPARE_MODES_T || 0) < 10 * 60000) return false;
  E(env).REPARE_MODES_T = Date.now();
  const tpl = "{% set ns = namespace(o=[]) %}{% for s in states.automation | list + states.scene | list + states.script | list %}{% set ns.o = ns.o + [[s.entity_id, s.attributes.get('friendly_name') or '']] %}{% endfor %}{{ ns.o | tojson }}";
  let L = [];
  try {
    const r = await fetch(haUrl(env, '/api/template'), { method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ template: tpl }) });
    if (r.ok) L = JSON.parse(await r.text());
  } catch (e) { return false; }
  const simple = t => nomSimple(String(t || '').replace(/\[[^\]]*\]/g, ''));
  const M = R.reglages.maison;
  let change = false;
  for (const id of absents) {
    const cible = simple(M.noms[id] || id.split('.')[1].replace(/^(all|tous)_/, '').replace(/_v\d+$/, '').replace(/_/g, ' '));
    if (!cible) continue;
    const cands = L.filter(x => simple(x[1]) === cible && M.modes.indexOf(x[0]) < 0);
    // plusieurs candidats : on préfère celui qui touche toute la maison ([ALL])
    const c = cands.length === 1 ? cands[0] : cands.find(x => /^\[(all|tous)\]/i.test(x[1]));
    if (!c) continue;
    M.modes = M.modes.map(x => x === id ? c[0] : x);
    if (M.noms[id]) { M.noms[c[0]] = M.noms[id]; delete M.noms[id]; }
    change = true;
  }
  if (change) await ecrireReglages(env, R.reglages).catch(() => null);
  return change;
}
async function construireMaisonFrais(env, deja) {
  let R = await lireReglages(env), etats = await etatsUtiles(env, R.reglages.maison.modes, R.reglages.maison.lumieres);
  if (!deja) {
    const vus = {}; for (const e of etats) vus[e.entity_id] = 1;
    const absents = R.reglages.maison.modes.filter(id => !id.startsWith('special.') && !vus[id]);
    if (absents.length && await reparerModes(env, R, absents)) return construireMaisonFrais(env, true);
  }
  const parId = {}; for (const e of etats) parId[e.entity_id] = e;
  const choix = R.reglages.maison;
  let lumieres;
  if (choix.lumieres.length) {
    lumieres = choix.lumieres.map(id => parId[id]).filter(e => e && e.attributes && e.attributes.friendly_name).map(lumiere);
  } else {
    lumieres = etats.filter(e => e.entity_id.startsWith('light.') && e.attributes && e.attributes.friendly_name && !LUMIERES_MASQUEES.test(e.attributes.friendly_name)).map(lumiere);
    lumieres.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  }
  const scenes = [];
  for (const id of choix.modes) {
    const e = parId[id];
    if (!e && !NOM_SPECIAL[id]) continue;
    const t = e && e.attributes && (e.attributes.last_triggered || (id.startsWith('scene.') && e.state !== 'unknown' ? e.state : null));
    scenes.push({ id: id, nom: choix.noms[id] || NOM_SPECIAL[id] || e.attributes.friendly_name || id, derniere: t ? Date.parse(t) || null : null });
  }
  return { maj: Date.now(), lumieres: lumieres, scenes: scenes, interieur: await interieur(env, choix.capteur) };
}
/* Vigilance Météo-France, lue dans Home Assistant (intégration Météo-France : capteur « … Weather alert ») */
const COULEURS_VIGI = { vert: 1, jaune: 2, orange: 3, rouge: 4 };
const ALERTE_PAR_DEFAUT = 'sensor.37_weather_alert';
/* Vigilance officielle Météo-France (API « Bulletin Vigilance », clé MF_VIGILANCE_CLE) :
   niveaux, horaires de chaque phénomène pour le département, et textes du bulletin départemental quand il existe */
const MF_PHENOMENES = { 1: 'Vent violent', 2: 'Pluie-inondation', 3: 'Orages', 4: 'Crues', 5: 'Neige-verglas', 6: 'Canicule', 7: 'Grand froid', 8: 'Avalanches', 9: 'Vagues-submersion' };
const MF_COULEURS = { 1: 'vert', 2: 'jaune', 3: 'orange', 4: 'rouge' };
// Consigne officielle de Météo-France pour chaque couleur (guide de la vigilance)
const MF_CONSIGNES = {
  jaune: 'Soyez attentifs. Tenez-vous au courant de l\'évolution de la situation.',
  orange: 'Soyez très vigilants. Tenez-vous au courant de l\'évolution de la situation et suivez les conseils de sécurité émis par les pouvoirs publics.',
  rouge: 'Une vigilance absolue s\'impose. Respectez impérativement les consignes de sécurité émises par les pouvoirs publics.'
};
async function mfVigilance(env, chemin) {
  const r = await fetch('https://public-api.meteofrance.fr/public/DPVigilance/v1/' + chemin, { headers: { apikey: env.MF_VIGILANCE_CLE, accept: 'application/json' } });
  if (!r.ok) throw new Error('Météo-France ' + r.status + (r.status === 401 ? ' (clé expirée ou invalide)' : ''));
  return r.json();
}
// « 23 h », « demain 6 h », « jeudi 14 h 30 » (heure de Paris)
function heureParis(iso, maintenant) {
  const fmt = d => { const p = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit', weekday: 'long', hourCycle: 'h23' }).formatToParts(d), v = k => (p.find(x => x.type === k) || {}).value || '';
    return { j: Date.UTC(+v('year'), +v('month') - 1, +v('day')) / 86400000, h: +v('hour'), m: v('minute'), wd: v('weekday') }; };
  const d = fmt(new Date(iso)), n = fmt(maintenant || new Date()), ecart = d.j - n.j;
  const heure = d.h + ' h' + (d.m && d.m !== '00' ? ' ' + d.m : '');
  return (ecart === 0 ? '' : ecart === 1 ? 'demain ' : d.wd + ' ') + heure;
}
async function construireVigilanceMF(env) {
  const dep = String(env.DEPARTEMENT || '37');
  const carte = await mfVigilance(env, 'cartevigilance/encours');
  const periodes = (carte.product && carte.product.periods) || [];
  const parPh = {};
  for (const per of periodes) {
    const doms = (per.timelaps && per.timelaps.domain_ids) || [];
    const d = doms.find(x => String(x.domain_id) === dep);
    if (!d) continue;
    for (const ph of d.phenomenon_items || []) {
      const id = Number(ph.phenomenon_id), nom = MF_PHENOMENES[id] || ('Phénomène ' + id);
      const P = parPh[id] || (parPh[id] = { nom, couleur: 1, debut: null, fin: null });
      P.couleur = Math.max(P.couleur, Number(ph.phenomenon_max_color_id) || 1);
      for (const t of ph.timelaps_items || []) {
        if (Number(t.color_id) < 2) continue;
        if (!P.debut || t.begin_time < P.debut) P.debut = t.begin_time;
        if (!P.fin || t.end_time > P.fin) P.fin = t.end_time;
      }
    }
  }
  // textes officiels du bulletin de suivi départemental (publié en orange et rouge, parfois en jaune) :
  // bloc_items[].text_items[].term_items[].subdivision_text[] { bold_text, text[] }
  const textes = {}, conseils = {}; let situation = '';
  try {
    const tx = await mfVigilance(env, 'textesvigilance/encours');
    const blocs = ((tx.product && tx.product.text_bloc_items) || []).filter(b => String(b.domain_id) === dep);
    for (const b of blocs) for (const it of b.bloc_items || []) for (const ti of it.text_items || []) {
      const morceaux = [].concat(...(ti.term_items || []).map(t => t.subdivision_text || []), ti.subdivision_text || []);
      for (const sd of morceaux) {
        const txt = (sd.text || []).join(' ').replace(/\s+/g, ' ').trim();
        if (!txt) continue;
        const titre = String(sd.bold_text || ''), hz = nomSimple(ti.hazard_name || '');
        if (/conseil/i.test(titre)) conseils[hz] = (conseils[hz] ? conseils[hz] + ' ' : '') + txt;
        else if (it.type_group === 'SITUATION') { if (/situation|faits/i.test(titre)) situation = (situation ? situation + ' ' : '') + txt; }
        else textes[hz] = (textes[hz] ? textes[hz] + ' ' : '') + txt;
      }
    }
  } catch (e) {}
  const pour = (table, nom) => { const n = nomSimple(nom).split(' ')[0]; const k = Object.keys(table).find(x => x && (x.indexOf(n) >= 0 || n.indexOf(x.split(' ')[0]) >= 0)); return k ? table[k] : ''; };
  const now = Date.now(), phenomenes = [];
  for (const id in parPh) {
    const P = parPh[id];
    if (P.couleur < 2 || !P.fin || Date.parse(P.fin) < now) continue;
    const debut = Date.parse(P.debut) <= now ? null : P.debut;
    const periode = debut ? 'de ' + heureParis(debut) + ' à ' + heureParis(P.fin) : 'jusqu\'à ' + heureParis(P.fin);
    phenomenes.push({ nom: P.nom, niveau: MF_COULEURS[P.couleur], periode, conseil: pour(conseils, P.nom) || pour(textes, P.nom), aVenir: !!debut });
  }
  phenomenes.sort((a, b) => COULEURS_VIGI[b.niveau] - COULEURS_VIGI[a.niveau]);
  const niveau = phenomenes.length ? phenomenes[0].niveau : 'vert';
  return { maj: Date.now(), trouve: true, source: 'meteofrance', departement: dep, niveau, phenomenes, consigne: MF_CONSIGNES[niveau] || '', situation, miseAJourMF: carte.product && carte.product.update_time };
}
async function construireVigilance(env) {
  const h = { Authorization: 'Bearer ' + env.HA_TOKEN };
  let e = null;
  // capteur trouvé la dernière fois : on le relit directement (évite de parcourir toutes les entités)
  const r = await fetch(haUrl(env, '/api/states/' + (E(env).VIGI_ENTITE || env.HA_ALERTE || ALERTE_PAR_DEFAUT)), { headers: h });
  if (r.ok) e = await r.json();
  else {
    // pas trouvé sous ce nom : on cherche le capteur d'alerte parmi toutes les entités
    const tous = await etatsHA(env);
    e = tous.find(x => /^sensor\..*weather_alert/.test(x.entity_id)) ||
        tous.find(x => x.entity_id.startsWith('sensor.') && COULEURS_VIGI[String(x.state).toLowerCase()] && x.attributes && /m[ée]t[ée]o.?france/i.test(x.attributes.attribution || '')) || null;
  }
  if (!e) return { maj: Date.now(), trouve: false };
  E(env).VIGI_ENTITE = e.entity_id;
  const phenomenes = [];
  for (const k in e.attributes || {}) {
    const v = String(e.attributes[k]).toLowerCase();
    if (COULEURS_VIGI[v] && k !== 'friendly_name') phenomenes.push({ nom: k, niveau: v });
  }
  phenomenes.sort((a, b) => COULEURS_VIGI[b.niveau] - COULEURS_VIGI[a.niveau]);
  let niveau = String(e.state).toLowerCase();
  if (!COULEURS_VIGI[niveau]) niveau = phenomenes.length ? phenomenes[0].niveau : 'inconnu';
  return { maj: Date.now(), trouve: true, entite: e.entity_id, niveau: niveau, phenomenes: phenomenes };
}
// Liste de tout ce qui peut être choisi dans la page admin
async function catalogueMaison(env) {
  const etats = await etatsHA(env), res = { lumieres: [], modes: [{ id: 'special.tout_eteindre', nom: 'Tout éteindre (intégré)', type: 'intégré' }] };
  for (const e of etats) {
    const nom = e.attributes && e.attributes.friendly_name;
    if (!nom) continue;
    const domaine = e.entity_id.split('.')[0];
    if (domaine === 'light') res.lumieres.push({ id: e.entity_id, nom: nom, segment: LUMIERES_MASQUEES.test(nom), dispo: e.state !== 'unavailable' });
    else if (domaine === 'automation' || domaine === 'scene' || domaine === 'script') res.modes.push({ id: e.entity_id, nom: nom, type: { automation: 'automatisation', scene: 'scène', script: 'script' }[domaine] });
  }
  const tri = (a, b) => a.nom.localeCompare(b.nom, 'fr');
  res.lumieres.sort(tri); res.modes.sort((a, b) => a.type === 'intégré' ? -1 : b.type === 'intégré' ? 1 : tri(a, b));
  return res;
}
/* Automatisations « bascule » : lecture de leur configuration (gardée 10 min) */
async function configAutomatisation(env, id) {
  const m = E(env).CONFIGS_AUTO[id];
  if (m && Date.now() - m.t < 600000) return m.c;
  const h = { Authorization: 'Bearer ' + env.HA_TOKEN };
  const e = await fetch(haUrl(env, '/api/states/' + id), { headers: h }).then(r => r.ok ? r.json() : null).catch(() => null);
  const cid = e && e.attributes && e.attributes.id;
  const c = cid ? await fetch(haUrl(env, '/api/config/automation/config/' + cid), { headers: h }).then(r => r.ok ? r.json() : null).catch(() => null) : null;
  E(env).CONFIGS_AUTO[id] = { t: Date.now(), c: c };
  return c;
}
// Une seule action « choose » dont une branche éteint et dont la branche « sinon » allume : on joue la branche « sinon »
async function jouerBrancheAllumage(env, id) {
  const c = await configAutomatisation(env, id);
  const A = c && (c.actions || c.action);
  if (!Array.isArray(A) || A.length !== 1 || !A[0].choose || !A[0].default) return false;
  const eteint = JSON.stringify(A[0].choose).indexOf('turn_off') >= 0;
  if (!eteint) return false;
  await executerActions(env, A[0].default);
  return true;
}
async function executerActions(env, liste) {
  for (const etape of [].concat(liste || [])) {
    if (etape.parallel) { await Promise.all([].concat(etape.parallel).map(x => executerActions(env, x))); continue; }
    if (etape.sequence) { await executerActions(env, etape.sequence); continue; }
    const nom = etape.action || etape.service;
    if (!nom || nom.indexOf('.') < 0) continue;
    const corps = Object.assign({}, etape.target || {}, etape.data || {});
    const r = await fetch(haUrl(env, '/api/services/' + nom.replace('.', '/')), {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(corps)
    }).catch(e => null);
    if ((!r || !r.ok) && !etape.continue_on_error) throw new Error('Home Assistant a refusé ' + nom);
  }
}
/* ---------- Musique : enceintes Google (intégration Cast de Home Assistant), Spotify compris ---------- */
const TPL_MUSIQUE = "{% set so = integration_entities('sonos') %}{% set ns = namespace(o=[]) %}{% for s in states.media_player %}{% if s.state not in ['unavailable', 'unknown'] or s.attributes.get('friendly_name') %}" +
  "{% set a = s.attributes %}{% set ns.o = ns.o + [{'id': s.entity_id, 'nom': a.get('friendly_name'), 'etat': s.state, 'titre': a.get('media_title'), " +
  "'artiste': a.get('media_artist') or a.get('media_album_artist'), 'app': a.get('app_name') or a.get('source'), 'sonos': s.entity_id in so, 'tv': (a.get('source') in ['TV', 'HDMI', 'Optical', 'Optique']) or ('htastream' in (a.get('media_content_id') or '')), 'volume': a.get('volume_level'), 'image': a.get('entity_picture'), " +
  "'duree': a.get('media_duration'), 'position': a.get('media_position'), " +
  "'majPos': (as_timestamp(a.get('media_position_updated_at')) if a.get('media_position_updated_at') else none)}] %}{% endif %}{% endfor %}{{ ns.o | tojson }}";
const PRINCIPALE_MUSIQUE = 'media_player.maison';
async function construireMusique(env) {
  if (E(env).MUSIQUE_MEMO && Date.now() - E(env).MUSIQUE_MEMO.t < 4000) return E(env).MUSIQUE_MEMO.res;
  const R = await lireReglages(env), masques = R.reglages.musique.masques;
  const r = await fetch(haUrl(env, '/api/template'), { method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ template: TPL_MUSIQUE }) });
  const t = await r.text();
  if (!r.ok) throw new Error('Home Assistant : ' + t.slice(0, 160));
  // Les lecteurs créés par Spotcast ou l'intégration Spotify (appareils Spotify Connect, pas des enceintes) sont ignorés
  const BRUT = JSON.parse(t).filter(x => !/spotcast|^media_player\.spotify/i.test(x.id) && !/^spotcast\b/i.test(String(x.nom || '')));
  const HS = x => x.etat === 'unavailable' || x.etat === 'unknown';
  const TOUS = BRUT.filter(x => !HS(x));
  // Toutes les enceintes Google (Hub compris) : pour régler le volume du groupe « Maison » enceinte par enceinte.
  // Une enceinte injoignable par Home Assistant (hors doublons « _2 ») empêche ce réglage un par un : on passe alors par le groupe.
  // (les enceintes Sonos ne font pas partie du groupe Google « Maison » : leur volume reste indépendant)
  E(env).ENCEINTES = TOUS.filter(x => !x.sonos).map(x => x.id).filter(i => !/freebox/.test(i));
  E(env).ENCEINTES_HS = BRUT.filter(x => HS(x) && !/freebox|_\d+$/.test(x.id) && x.id !== PRINCIPALE_MUSIQUE).map(x => x.id);
  // Volume affiché pour « Maison » : la moyenne des enceintes qu'on règle (celui que Home Assistant donne pour le groupe ne suit pas)
  const membres = TOUS.filter(x => x.id !== PRINCIPALE_MUSIQUE && !x.sonos && !/freebox/.test(x.id) && typeof x.volume === 'number');
  const volMaison = membres.length ? membres.reduce((a, x) => a + x.volume, 0) / membres.length : null;
  const L = TOUS.filter(x => masques.indexOf(x.id) < 0 && !/freebox|^media_player\.hub/.test(x.id));
  const lecteurs = L.map(x => {
    let v = null;
    if (x.image) { E(env).IMAGES_MUSIQUE[x.id] = x.image; const m = /[?&]cache=([^&]+)/.exec(x.image); v = m ? m[1] : String(x.titre || '').length + '-' + (x.titre || ''); }
    return { id: x.id, nom: x.nom || x.id, sonos: !!x.sonos, tv: !!x.tv, etat: x.etat, titre: x.titre || '', artiste: x.artiste || '', app: x.app || '', volume: x.id === PRINCIPALE_MUSIQUE && volMaison !== null ? Math.round(volMaison * 100) : (typeof x.volume === 'number' ? Math.round(x.volume * 100) : null),
      image: v, duree: x.duree || 0, position: x.position || 0, majPos: x.majPos ? Math.round(x.majPos * 1000) : 0 };
  });
  lecteurs.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  // Comptes Spotify connectés (prénoms de l'agenda), chacun avec ses playlists
  const comptes = [];
  for (const c of COMPTES_SPOTIFY) {
    const pl = await playlistsSpotify(env, c).catch(() => null);
    if (pl) comptes.push({ id: c, nom: R.reglages.agenda.personnes[c] || c, playlists: pl.map(p => ({ nom: p.nom, image: p.image })) });
  }
  const res = { maj: Date.now(), lecteurs, favoris: R.reglages.musique.favoris.map(f => f.nom), spotify: comptes.length > 0, spotifyConfigure: !!env.SPOTIFY_ID,
    comptes, playlists: comptes.length ? comptes[0].playlists : [] };
  E(env).MUSIQUE_MEMO = { t: Date.now(), res };
  return res;
}
// Pochette d'un titre cherchée sur Spotify (« artiste|titre »), gardée en mémoire
const POCHETTES_CHERCHEES = {};
async function pochetteSpotify(env, cle) {
  if (POCHETTES_CHERCHEES[cle] !== undefined) return POCHETTES_CHERCHEES[cle];
  const [artiste, titre] = cle.split('|');
  let url = null;
  for (const k of COMPTES_SPOTIFY) {
    if (!(await jetonSpotify(env, k).catch(() => null))) continue;
    const q = 'track:' + titre.replace(/"/g, '') + (artiste ? ' artist:' + artiste.replace(/"/g, '') : '');
    const r = await spotify(env, k, '/search?type=track&limit=1&q=' + encodeURIComponent(q)).catch(() => null);
    if (r && r.ok) { const j = await r.json(); const t = j.tracks && j.tracks.items && j.tracks.items[0]; url = t && t.album && t.album.images && t.album.images.length ? t.album.images[0].url : null; }
    break;
  }
  POCHETTES_CHERCHEES[cle] = url;
  return url;
}
async function pochetteMusique(env, id, v) {
  let chemin = E(env).IMAGES_MUSIQUE[id];
  // pochette d'un autre morceau en mémoire dans cette instance : on relit l'état avant de répondre
  if (/^(sonos|spotify):/.test(id) && v && (E(env).IMAGES_V || {})[id] !== v) chemin = null;
  if (/^(sonos|spotify):/.test(id)) {   // pochette Sonos ou Spotify : adresse publique du service de musique
    // adresse gardée en mémoire par une autre instance du serveur : on relit l'état des enceintes
    if (!chemin) { E(env).MUSIQUE_MEMO = null; await (/^sonos:/.test(id) ? construireSonos(env) : construireSpotify(env)).catch(() => null); chemin = E(env).IMAGES_MUSIQUE[id]; }
    if (chemin && /^cherche:/.test(chemin)) chemin = await pochetteSpotify(env, chemin.slice(8));
    if (!chemin) return new Response('', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
    const r = await fetch(chemin), sur = !v || (E(env).IMAGES_V || {})[id] === v;
    return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': sur ? 'public, max-age=86400' : 'no-store', 'Access-Control-Allow-Origin': '*' } });
  }
  if (!chemin) { const e = await fetch(haUrl(env, '/api/states/' + id), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } }).then(r => r.ok ? r.json() : null).catch(() => null); chemin = e && e.attributes && e.attributes.entity_picture; }
  if (!chemin) return new Response('', { status: 404 });
  const r = await fetch(/^https?:/.test(chemin) ? chemin : haUrl(env, chemin), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } });
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' } });
}
/* ---------- Sonos (API Control de Sonos, dans le cloud : pas besoin de Home Assistant) ----------
   Secrets du Worker : SONOS_ID et SONOS_SECRET (intégration « Control » créée sur developer.sonos.com,
   adresse de retour : SONOS_RETOUR). Chaque cadre connecte son propre compte Sonos depuis la page admin. */
const SONOS_RETOUR = 'https://ecran-salon.nico-michon37.workers.dev/sonos/retour';
const SONOS_API = 'https://api.ws.sonos.com/control/api/v1';
const ETATS_SONOS = { PLAYBACK_STATE_PLAYING: 'playing', PLAYBACK_STATE_BUFFERING: 'playing', PLAYBACK_STATE_PAUSED: 'paused', PLAYBACK_STATE_IDLE: 'idle' };
async function jetonSonos(env) {
  if (!env.SONOS_ID || !env.SONOS_SECRET || !env.REGLAGES) return null;
  const m = E(env).SONOS_JETON;
  if (m && m.exp > Date.now() + 60000) return m.acces;
  const k = await env.REGLAGES.get(cleKV(env, 'sonos'), 'json').catch(() => null);
  if (!k) return null;
  if (k.exp > Date.now() + 60000) { E(env).SONOS_JETON = k; return k.acces; }
  const r = await fetch('https://api.sonos.com/login/v3/oauth/access', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(env.SONOS_ID + ':' + env.SONOS_SECRET) },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(k.refresh)
  });
  if (!r.ok) return null;
  const j = await r.json();
  const n = { refresh: j.refresh_token || k.refresh, acces: j.access_token, exp: Date.now() + (j.expires_in || 86400) * 1000, foyer: k.foyer };
  await env.REGLAGES.put(cleKV(env, 'sonos'), JSON.stringify(n));
  E(env).SONOS_JETON = n;
  return n.acces;
}
const CLE_CACHE_SONOS = (env, quoi) => 'https://cache.ecran-salon.local/v' + VERSION + '/sonos-' + quoi + '-' + (env.CADRE || 'principal');
async function sonos(env, chemin, options) {
  // quota Sonos dépassé (20 000 appels/jour) : on arrête d'appeler pendant 15 min, pour toutes les instances
  if (E(env).SONOS_PAUSE > Date.now()) throw new Error('Sonos 429 : quota du jour atteint, nouvel essai dans quelques minutes');
  try { const p = await caches.default.match(CLE_CACHE_SONOS(env, 'pause')); if (p) { E(env).SONOS_PAUSE = Date.now() + 60000; throw new Error('Sonos 429 : quota du jour atteint, nouvel essai dans quelques minutes'); } } catch (e) { if (/429/.test(e.message)) throw e; }
  const jeton = await jetonSonos(env);
  if (!jeton) throw new Error('Sonos n\'est pas connecté');
  const o = options || {};
  const r = await fetch(SONOS_API + chemin, { method: o.method || 'GET', headers: { Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' }, body: o.body ? JSON.stringify(o.body) : undefined });
  if (r.status === 429) {
    E(env).SONOS_PAUSE = Date.now() + 900000;
    await caches.default.put(CLE_CACHE_SONOS(env, 'pause'), new Response('1', { headers: { 'Cache-Control': 'max-age=900' } })).catch(() => null);
  }
  if (!r.ok) throw new Error('Sonos ' + r.status + ' : ' + (await r.text()).slice(0, 120));
  const t = await r.text();
  return t ? JSON.parse(t) : {};
}
async function foyerSonos(env) {
  if (E(env).SONOS_FOYER) return E(env).SONOS_FOYER;
  const j = await sonos(env, '/households');
  const h = j.households && j.households[0];
  if (!h) throw new Error('Aucun système Sonos sur ce compte');
  return (E(env).SONOS_FOYER = h.id);
}
// Sonos : une enceinte par pièce + « Partout » (toutes les pièces regroupées)
// identifiants : sonos:p:<joueur> pour une pièce, sonos:tous pour toutes ; les anciens sonos:<groupe> restent acceptés
async function etatGroupesSonos(env) {
  const hh = await foyerSonos(env), g = await sonos(env, '/households/' + hh + '/groups');
  return { hh, groupes: g.groups || [], joueurs: g.players || [] };
}
async function construireSonos(env, force) {
  const maintenant = Date.now();
  if (!force && E(env).MUSIQUE_MEMO && E(env).MUSIQUE_MEMO.res && E(env).MUSIQUE_MEMO.res.source === 'sonos' && maintenant - E(env).MUSIQUE_MEMO.t < 8000) return E(env).MUSIQUE_MEMO.res;
  // état partagé entre les instances du serveur (Sonos limite à 20 000 appels par jour)
  if (!force) {
    try {
      const c = await caches.default.match(CLE_CACHE_SONOS(env, 'etat'));
      if (c) {
        const j = await c.json();
        Object.assign(E(env).IMAGES_MUSIQUE, j.images || {}); E(env).IMAGES_V = Object.assign(E(env).IMAGES_V || {}, j.imagesV || {});
        for (const l of j.res.lecteurs) if (l.etat === 'playing' && l.majPos) { l.position = Math.min(l.duree || 1e9, l.position + (maintenant - l.majPos) / 1000); l.majPos = maintenant; }
        E(env).MUSIQUE_MEMO = { t: maintenant, res: j.res };
        return j.res;
      }
    } catch (e) {}
  }
  const { hh, groupes, joueurs } = await etatGroupesSonos(env);
  // mémoire longue (1 h) : dernière lecture connue de chaque groupe, pour ne pas tout redemander
  let prec = {};
  try { const p = await caches.default.match(CLE_CACHE_SONOS(env, 'prec')); if (p) prec = await p.json(); } catch (e) {}
  const infos = {}, prec2 = {};
  await Promise.all(groupes.map(async x => {
    const st = x.playbackState || '', p = prec[x.id];
    const enLecture = /PLAYING|BUFFERING/.test(st), enPause = /PAUSED/.test(st);
    let meta = p ? p.meta : {}, vol = p ? p.vol : {}, lec = { playbackState: st, positionMillis: p ? p.pos : 0 };
    // en lecture : titre + volume à chaque relevé ; en pause : toutes les 5 min ; à l'arrêt : rien
    if (enLecture || (enPause && (!p || maintenant - p.t > 300000))) {
      [meta, vol] = await Promise.all([sonos(env, '/groups/' + x.id + '/playbackMetadata').catch(() => meta), sonos(env, '/groups/' + x.id + '/groupVolume').catch(() => vol)]);
      const piste = meta && meta.currentItem && meta.currentItem.track && meta.currentItem.track.name;
      // position : relue seulement quand le morceau change, sinon calculée
      if (!p || p.piste !== piste || !enLecture) lec = await sonos(env, '/groups/' + x.id + '/playback').catch(() => lec);
      else lec.positionMillis = p.pos + (p.etat === 'PLAYING' ? maintenant - p.t : 0);
      prec2[x.id] = { t: maintenant, meta, vol, pos: lec.positionMillis || 0, piste, etat: enLecture ? 'PLAYING' : st };
    } else if (p) prec2[x.id] = Object.assign({}, p, { etat: st });
    infos[x.id] = { x, meta: meta || {}, vol: vol || {}, lec };
  }));
  caches.default.put(CLE_CACHE_SONOS(env, 'prec'), new Response(JSON.stringify(prec2), { headers: { 'Cache-Control': 'max-age=3600' } })).catch(() => null);
  const fiche = (id, nom, inf, volume) => {
    const meta = inf ? inf.meta : {}, lec = inf ? inf.lec : {}, it = meta.currentItem || {}, tr = it.track || {};
    let image = null;
    let img = tr.imageUrl || (meta.container && meta.container.imageUrl) || (tr.images && tr.images[0] && tr.images[0].url);
    // adresse locale (enceinte sur le réseau de la maison) : injoignable d'ici
    if (img && /^https?:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/.test(img)) img = null;
    // pas de pochette fournie par Sonos : on la cherchera sur Spotify (titre + artiste)
    if (!img && tr.name && env.SPOTIFY_ID) img = 'cherche:' + ((tr.artist && tr.artist.name) || '') + '|' + tr.name;
    if (img && (/^https?:\/\//.test(img) || /^cherche:/.test(img))) { image = 'p2-' + String(tr.name || '').length + '-' + (tr.name || ''); E(env).IMAGES_MUSIQUE[id] = img; (E(env).IMAGES_V || (E(env).IMAGES_V = {}))[id] = image; }
    const ni = (meta.nextItem && meta.nextItem.track) || null;
    const suivant = ni && ni.name ? { titre: String(ni.name).slice(0, 80), artiste: String((ni.artist && ni.artist.name) || '').slice(0, 60), image: ni.imageUrl && /^https:/.test(ni.imageUrl) ? ni.imageUrl : null } : null;
    return { id, nom, sonos: true, suivant, etat: inf ? (ETATS_SONOS[lec.playbackState || inf.x.playbackState] || 'idle') : 'idle', titre: tr.name || meta.streamInfo || (meta.container && meta.container.name) || (inf && /PLAYING/.test(lec.playbackState || inf.x.playbackState || '') ? 'Lecture en cours' : ''), artiste: (tr.artist && tr.artist.name) || (!tr.name && meta.container && meta.container.service && meta.container.service.name) || '',
      app: (meta.container && meta.container.service && meta.container.service.name) || (tr.service && tr.service.name) || 'Sonos',
      volume: typeof volume === 'number' ? volume : null, image, duree: tr.durationMillis ? tr.durationMillis / 1000 : 0,
      position: lec && lec.positionMillis ? lec.positionMillis / 1000 : 0, majPos: Date.now() };
  };
  const groupeDe = p => groupes.find(x => (x.playerIds || []).indexOf(p) >= 0);
  const seuls = [];
  for (const p of joueurs) {
    const gr = groupeDe(p.id), inf = gr && infos[gr.id], seul = gr && (gr.playerIds || []).length === 1;
    // pièce regroupée avec d'autres : on montre ce qui joue, et son volume à elle
    let v = inf && inf.vol.volume;
    seuls.push(fiche('sonos:p:' + p.id, p.name, inf, v));
  }
  seuls.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const lecteurs = seuls.slice();
  if (joueurs.length > 1) {
    const tout = groupes.find(x => (x.playerIds || []).length === joueurs.length);
    lecteurs.unshift(Object.assign(fiche('sonos:tous', 'Partout', tout && infos[tout.id], tout && infos[tout.id].vol.volume), { partout: true }));
  }
  // Favoris et listes de lecture Sonos (relus toutes les 10 min)
  if (!E(env).SONOS_LISTES || Date.now() - E(env).SONOS_LISTES.t > 600000) {
    const [f, p] = await Promise.all([sonos(env, '/households/' + hh + '/favorites').catch(() => ({})), sonos(env, '/households/' + hh + '/playlists').catch(() => ({}))]);
    E(env).SONOS_LISTES = { t: Date.now(), favoris: (f.items || []).map(x => ({ id: x.id, nom: x.name, image: x.imageUrl || '' })), playlists: (p.playlists || []).map(x => ({ id: x.id, nom: x.name })) };
  }
  const L = E(env).SONOS_LISTES;
  const comptes = L.playlists.length ? [{ id: 'sonos', nom: 'Sonos', playlists: L.playlists.map(x => ({ nom: x.nom, image: '' })) }] : [];
  // Spotify connecté au cadre : ses playlists aussi, jouées sur les enceintes Sonos (Spotify Connect)
  let alerteSpotify = '';
  if (env.CADRE_INFO && env.CADRE_INFO.spotify && env.SPOTIFY_ID) {
    const R = await lireReglages(env), P = R.reglages.agenda.personnes;
    for (const k of COMPTES_SPOTIFY) {
      if (!(await jetonSpotify(env, k).catch(() => null))) continue;
      const pl = await playlistsSpotify(env, k).catch(() => null);
      const nom = P[k] && !/^(moi|ma moitié)$/i.test(P[k]) ? 'Spotify · ' + P[k] : 'Spotify';
      if (pl) comptes.unshift({ id: k, nom, playlists: pl.map(x => ({ nom: x.nom, image: x.image })) });
      else alerteSpotify = 'Spotify ne donne pas les playlists de ce compte : vérifie qu\'il est ajouté dans l\'appli Spotify (developer.spotify.com → User Management).';
    }
  }
  const res = { maj: Date.now(), source: 'sonos', alerteSpotify, lecteurs, favoris: L.favoris.map(x => x.nom), spotify: false, spotifyConfigure: false, comptes, playlists: comptes.length ? comptes[0].playlists : [] };
  E(env).MUSIQUE_MEMO = { t: Date.now(), res };
  // en lecture : relevé toutes les 30 s, ou juste après la fin du morceau en cours ; sinon toutes les minutes
  const restes = lecteurs.filter(l => l.etat === 'playing' && l.duree).map(l => l.duree - l.position);
  const ttl = lecteurs.some(l => l.etat === 'playing') ? Math.round(Math.max(6, Math.min(30, restes.length ? Math.min.apply(null, restes) + 3 : 30))) : 60;
  const ids = lecteurs.map(l => l.id), images = {}, imagesV = {};
  for (const id of ids) { if (E(env).IMAGES_MUSIQUE[id]) images[id] = E(env).IMAGES_MUSIQUE[id]; if ((E(env).IMAGES_V || {})[id]) imagesV[id] = E(env).IMAGES_V[id]; }
  caches.default.put(CLE_CACHE_SONOS(env, 'etat'), new Response(JSON.stringify({ res, images, imagesV }), { headers: { 'Cache-Control': 'max-age=' + ttl } })).catch(() => null);
  return res;
}
// Groupe Sonos à piloter pour un identifiant ; « lancer » : la pièce choisie joue seule, « Partout » regroupe toutes les pièces
async function groupeSonos(env, id, lancer) {
  if (!/^sonos:(p:|tous$)/.test(id)) return id.slice(6);   // ancien identifiant de groupe
  const { hh, groupes, joueurs } = await etatGroupesSonos(env);
  const tous = joueurs.map(p => p.id);
  if (id === 'sonos:tous') {
    const deja = groupes.find(x => (x.playerIds || []).length === tous.length);
    if (deja) return deja.id;
    // on part du groupe qui joue (la musique continue partout), sinon du premier
    const base = groupes.find(x => /PLAYING/.test(x.playbackState || '')) || groupes[0];
    const r = await sonos(env, '/groups/' + base.id + '/groups/setGroupMembers', { method: 'POST', body: { playerIds: tous } });
    return (r.group && r.group.id) || base.id;
  }
  const p = id.slice(8), gr = groupes.find(x => (x.playerIds || []).indexOf(p) >= 0);
  if (!gr) throw new Error('Enceinte introuvable');
  if (!lancer || (gr.playerIds || []).length === 1) return gr.id;
  const r = await sonos(env, '/households/' + hh + '/groups/createGroup', { method: 'POST', body: { playerIds: [p] } });
  return (r.group && r.group.id) || gr.id;
}
async function actionSonos(env, c) {
  const id = String(c.id || '');
  caches.default.delete(CLE_CACHE_SONOS(env, 'etat')).catch(() => null);
  if (!/^sonos:[\w:.-]+$/.test(id)) return { ok: false, erreur: 'Enceinte inconnue' };
  E(env).MUSIQUE_MEMO = null;
  const ok = p => p.then(() => ({ ok: true }), e => ({ ok: false, erreur: String(e.message || e) }));
  if (c.action === 'playlist' && COMPTES_SPOTIFY.indexOf(c.compte) >= 0) return await spotifySurSonos(env, id, c);
  const L0 = E(env).SONOS_LISTES || { favoris: [], playlists: [] };
  if (c.action === 'lancer' && !L0.favoris[parseInt(c.favori, 10)]) return { ok: false, erreur: 'Favori inconnu' };
  if (c.action === 'playlist' && !L0.playlists[parseInt(c.index, 10)]) return { ok: false, erreur: 'Liste inconnue' };
  let g;
  try { g = '/groups/' + await groupeSonos(env, id, c.action === 'lancer' || c.action === 'playlist'); }
  catch (e) { return { ok: false, erreur: String(e.message || e) }; }
  if (c.action === 'lecture') return ok(sonos(env, g + '/playback/togglePlayPause', { method: 'POST' }));
  if (c.action === 'suivant') return ok(sonos(env, g + '/playback/skipToNextTrack', { method: 'POST' }));
  if (c.action === 'precedent') return ok(sonos(env, g + '/playback/skipToPreviousTrack', { method: 'POST' }));
  if (c.action === 'stop') return ok(sonos(env, g + '/playback/pause', { method: 'POST' }));
  if (c.action === 'volume') {
    const v = Math.min(100, Math.max(0, Math.round(Number(c.valeur) || 0)));
    // une pièce dans un groupe : son volume à elle seulement
    if (/^sonos:p:/.test(id)) {
      const { groupes } = await etatGroupesSonos(env).catch(() => ({ groupes: [] }));
      const gr = groupes.find(x => (x.playerIds || []).indexOf(id.slice(8)) >= 0);
      if (gr && (gr.playerIds || []).length > 1) return ok(sonos(env, '/players/' + id.slice(8) + '/playerVolume', { method: 'POST', body: { volume: v } }));
    }
    return ok(sonos(env, g + '/groupVolume', { method: 'POST', body: { volume: v } }));
  }
  const L = E(env).SONOS_LISTES || { favoris: [], playlists: [] };
  if (c.action === 'lancer') {
    const f = L.favoris[parseInt(c.favori, 10)];
    if (!f) return { ok: false, erreur: 'Favori inconnu' };
    return ok(sonos(env, g + '/favorites', { method: 'POST', body: { favoriteId: f.id, playOnCompletion: true, action: 'REPLACE' } }));
  }
  if (c.action === 'playlist') {
    const p = L.playlists[parseInt(c.index, 10)];
    if (!p) return { ok: false, erreur: 'Liste inconnue' };
    return ok(sonos(env, g + '/playlists', { method: 'POST', body: { playlistId: p.id, playOnCompletion: true, action: 'REPLACE', playModes: { shuffle: c.aleatoire !== false } } }));
  }
  return { ok: false, erreur: 'Action inconnue' };
}
// Playlist Spotify sur une pièce Sonos (ou « Partout ») : on regroupe côté Sonos, puis Spotify joue sur l'enceinte qui mène le groupe
async function spotifySurSonos(env, id, c) {
  const compte = c.compte, Lp = await playlistsSpotify(env, compte).catch(() => null), pl = Lp && Lp[parseInt(c.index, 10)];
  if (!pl) return { ok: false, erreur: 'Playlist inconnue' };
  let gid;
  try { gid = await groupeSonos(env, id, true); } catch (e) { return { ok: false, erreur: String(e.message || e) }; }
  const { groupes, joueurs } = await etatGroupesSonos(env);
  const gr = groupes.find(x => x.id === gid) || {}, chef = joueurs.find(p => p.id === gr.coordinatorId) || joueurs.find(p => (gr.playerIds || []).indexOf(p.id) >= 0);
  if (!chef) return { ok: false, erreur: 'Enceinte introuvable' };
  const simple = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  let dev = null;
  for (let essai = 0; essai < 2 && !dev; essai++) {
    const rd = await spotify(env, compte, '/me/player/devices');
    if (rd && rd.status === 403) return { ok: false, erreur: 'Spotify refuse ce compte (à ajouter dans User Management)' };
    const d = rd && rd.ok ? await rd.json() : { devices: [] };
    dev = (d.devices || []).find(x => simple(x.name) === simple(chef.name)) || (d.devices || []).find(x => simple(x.name).indexOf(simple(chef.name)) >= 0);
    if (!dev && essai === 0) await attendre(1500);
  }
  if (!dev) return { ok: false, erreur: 'Spotify ne voit pas l\'enceinte « ' + chef.name + ' » : ouvre une fois Spotify sur ton téléphone et choisis cette enceinte' };
  const corps = await corpsPlaylist(env, compte, pl, c.aleatoire !== false);
  const r = await spotify(env, compte, '/me/player/play?device_id=' + encodeURIComponent(dev.id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const ok = !!r && (r.ok || r.status === 204);
  if (ok) await melangeSpotify(env, compte, dev.id, c.aleatoire !== false).catch(() => null);
  E(env).MUSIQUE_MEMO = null;
  return ok ? { ok: true } : { ok: false, erreur: 'Spotify a refusé (' + (r ? r.status : '?') + ')' };
}
async function connexionSonos(env) {
  if (!env.SONOS_ID) return new Response('SONOS_ID manquant dans les réglages du Worker', { status: 503 });
  const etat = (env.CADRE || 'principal') + '.' + crypto.randomUUID();
  await env.REGLAGES.put('sonos-etat', etat, { expirationTtl: 900 });
  const q = new URLSearchParams({ client_id: env.SONOS_ID, response_type: 'code', redirect_uri: SONOS_RETOUR, scope: 'playback-control-all', state: etat });
  return Response.redirect('https://api.sonos.com/login/v3/oauth?' + q.toString(), 302);
}
async function retourSonos(envBase, url) {
  const page = (titre, texte) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;padding:40px;background:#16100D;color:#F6EDE4"><h1>' + titre + '</h1><p>' + texte + '</p></body>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const attendu = await envBase.REGLAGES.get('sonos-etat');
  if (!attendu || url.searchParams.get('state') !== attendu) return page('Lien expiré', 'Recommence la connexion depuis la page admin.');
  if (url.searchParams.get('error')) return page('Connexion refusée', 'Sonos a répondu : ' + String(url.searchParams.get('error')).replace(/[<>]/g, ''));
  const r = await fetch('https://api.sonos.com/login/v3/oauth/access', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(envBase.SONOS_ID + ':' + envBase.SONOS_SECRET) },
    body: 'grant_type=authorization_code&code=' + encodeURIComponent(url.searchParams.get('code') || '') + '&redirect_uri=' + encodeURIComponent(SONOS_RETOUR)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) return page('Échec', 'Sonos n\'a pas donné de jeton (' + String(j.error_description || j.error || r.status).replace(/[<>]/g, '') + ').');
  const idCadre = attendu.split('.')[0], env = await envCadre(envBase, idCadre);
  if (!env) return page('Cadre introuvable', 'Ce cadre a été supprimé.');
  await env.REGLAGES.put(cleKV(env, 'sonos'), JSON.stringify({ refresh: j.refresh_token, acces: j.access_token, exp: Date.now() + (j.expires_in || 86400) * 1000 }));
  await env.REGLAGES.delete('sonos-etat');
  // le cadre sait désormais que sa musique passe par Sonos
  if (idCadre !== 'principal') {
    const L = (await lireCadres(envBase)).slice(), c = L.find(x => x.id === idCadre);
    if (c) { c.config = c.config || {}; c.config.sonos = true; c.config.modules = Object.assign({}, c.config.modules, { musique: true }); await ecrireCadres(envBase, L); }
  } else await envBase.REGLAGES.put('sonos-principal', '1');
  delete ETATS[idCadre];
  return page('Sonos est connecté ✓', 'Les enceintes Sonos vont apparaître sur l\'écran (onglet et tuile Musique). Tu peux fermer cette page.');
}
async function deconnexionSonos(env) {
  await env.REGLAGES.delete(cleKV(env, 'sonos'));
  if (env.CADRE && env.CADRE !== 'principal') {
    const L = (await lireCadres(env)).slice(), c = L.find(x => x.id === env.CADRE);
    if (c && c.config) { delete c.config.sonos; await ecrireCadres(env, L); }
  } else await env.REGLAGES.delete('sonos-principal');
  delete ETATS[env.CADRE || 'principal'];
  return { ok: true };
}
const avecSonos = env => !!(env.CADRE_INFO && env.CADRE_INFO.sonos);
// Source de la musique d'un cadre : Sonos, sinon Home Assistant (enceintes Google), sinon Spotify seul (Spotify Connect)
const sourceMusique = env => avecSonos(env) ? 'sonos' : env.HA_URL ? 'ha' : (env.CADRE_INFO && env.CADRE_INFO.spotify && env.SPOTIFY_ID) ? 'spotify' : '';

/* ---------- Spotify seul : les appareils Spotify Connect du compte (enceintes, téléphone, ordinateur…) ---------- */
async function compteSpotifyActif(env) {
  for (const c of COMPTES_SPOTIFY) if (await jetonSpotify(env, c)) return c;
  return null;
}
async function construireSpotify(env, restreints) {
  if (!restreints && E(env).MUSIQUE_MEMO && E(env).MUSIQUE_MEMO.res && E(env).MUSIQUE_MEMO.res.source === 'spotify' && Date.now() - E(env).MUSIQUE_MEMO.t < 4000) return E(env).MUSIQUE_MEMO.res;
  const R = await lireReglages(env), c = await compteSpotifyActif(env);
  if (!c) throw new Error('Spotify n\'est plus connecté');
  const [rd, rp] = await Promise.all([spotify(env, c, '/me/player/devices'), spotify(env, c, '/me/player')]);
  const d = rd && rd.ok ? await rd.json() : { devices: [] }, p = rp && rp.status === 200 ? await rp.json() : null;
  // « restreints » : on montre aussi l'enceinte qui joue même si Spotify ne la laisse pas piloter (ex. Sonos)
  const lecteurs = (d.devices || []).filter(x => x.id && (!x.is_restricted || (restreints && p && p.device && p.device.id === x.id))).map(x => {
    const id = 'spotify:' + x.id, actifIci = p && p.device && p.device.id === x.id, it = actifIci && p.item || {};
    let image = null;
    const img = it.album && it.album.images && it.album.images.length ? it.album.images[0].url : null;
    if (img) { image = 'p2-' + String(it.name || '').length + '-' + (it.name || ''); E(env).IMAGES_MUSIQUE[id] = img; (E(env).IMAGES_V || (E(env).IMAGES_V = {}))[id] = image; }
    return { id, nom: x.name, etat: actifIci ? (p.is_playing ? 'playing' : 'paused') : 'idle', titre: it.name || '', artiste: (it.artists || []).map(a => a.name).join(', '),
      app: 'Spotify', volume: typeof x.volume_percent === 'number' ? x.volume_percent : null, image, duree: it.duration_ms ? it.duration_ms / 1000 : 0,
      position: actifIci && p.progress_ms ? p.progress_ms / 1000 : 0, majPos: Date.now() };
  });
  // enceinte qui joue mais absente de la liste (Spotify cache souvent les Sonos) : on la montre quand même
  if (restreints && p && p.item && !lecteurs.some(l => l.etat !== 'idle')) {
    const it = p.item, id = 'spotify:' + ((p.device && p.device.id) || 'actif');
    let image = null;
    const img = it.album && it.album.images && it.album.images.length ? it.album.images[0].url : null;
    if (img) { image = 'p2-' + String(it.name || '').length + '-' + (it.name || ''); E(env).IMAGES_MUSIQUE[id] = img; (E(env).IMAGES_V || (E(env).IMAGES_V = {}))[id] = image; }
    lecteurs.push({ id, nom: (p.device && p.device.name) || 'Spotify', etat: p.is_playing ? 'playing' : 'paused', titre: it.name || '', artiste: (it.artists || []).map(a => a.name).join(', '),
      app: 'Spotify', volume: p.device && typeof p.device.volume_percent === 'number' ? p.device.volume_percent : null, image, duree: it.duration_ms ? it.duration_ms / 1000 : 0,
      position: p.progress_ms ? p.progress_ms / 1000 : 0, majPos: Date.now() });
  }
  lecteurs.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const comptes = [];
  for (const k of COMPTES_SPOTIFY) {
    const pl = await playlistsSpotify(env, k).catch(() => null);
    if (pl) comptes.push({ id: k, nom: R.reglages.agenda.personnes[k] || k, playlists: pl.map(x => ({ nom: x.nom, image: x.image })) });
  }
  const res = { maj: Date.now(), source: 'spotify', lecteurs, favoris: [], spotify: true, spotifyConfigure: true, comptes, playlists: comptes.length ? comptes[0].playlists : [] };
  // Spotify refuse ce compte (ex. appli en « mode développement » : le compte doit être ajouté dans le tableau de bord Spotify)
  if (rd && !rd.ok) {
    let msg = ''; try { const e = await rd.clone().json(); msg = e && e.error && e.error.message || ''; } catch (e) {}
    res.spotifyStatut = rd.status; res.spotifyMessage = String(msg).slice(0, 200);
    if (rd.status === 403) res.alerte = 'Spotify refuse ce compte : il faut l\'ajouter dans l\'appli Spotify du cadre (developer.spotify.com → User Management), puis relancer la connexion.';
    else if (rd.status !== 429) res.alerte = 'Spotify ne répond pas (' + rd.status + ').';
  }
  if (!restreints) E(env).MUSIQUE_MEMO = { t: Date.now(), res };
  return res;
}
async function actionSpotify(env, c) {
  const id = String(c.id || '');
  if (!/^spotify:[\w-]+$/.test(id)) return { ok: false, erreur: 'Appareil inconnu' };
  const dev = encodeURIComponent(id.slice(8)), k = await compteSpotifyActif(env);
  if (!k) return { ok: false, erreur: 'Spotify n\'est plus connecté' };
  E(env).MUSIQUE_MEMO = null;
  const appel = async (methode, chemin, corps) => {
    const r = await spotify(env, k, chemin, { method: methode, headers: { 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
    return { ok: !!r && (r.ok || r.status === 204), statut: r ? r.status : 0 };
  };
  if (c.action === 'lecture') {
    const rp = await spotify(env, k, '/me/player'), p = rp && rp.status === 200 ? await rp.json() : null;
    return p && p.is_playing && p.device && p.device.id === id.slice(8) ? appel('PUT', '/me/player/pause') : appel('PUT', '/me/player/play?device_id=' + dev);
  }
  if (c.action === 'suivant') return appel('POST', '/me/player/next?device_id=' + dev);
  if (c.action === 'precedent') return appel('POST', '/me/player/previous?device_id=' + dev);
  if (c.action === 'stop') return appel('PUT', '/me/player/pause?device_id=' + dev);
  if (c.action === 'volume') return appel('PUT', '/me/player/volume?device_id=' + dev + '&volume_percent=' + Math.min(100, Math.max(0, Math.round(Number(c.valeur) || 0))));
  if (c.action === 'playlist') {
    const compte = COMPTES_SPOTIFY.indexOf(c.compte) >= 0 ? c.compte : k;
    const L = await playlistsSpotify(env, compte), pl = L && L[parseInt(c.index, 10)];
    if (!pl) return { ok: false, erreur: 'Playlist inconnue' };
    const corps = await corpsPlaylist(env, compte, pl, c.aleatoire !== false);
    const res = await appel('PUT', '/me/player/play?device_id=' + dev, corps);
    await melangeSpotify(env, compte, decodeURIComponent(dev), c.aleatoire !== false);
    return res;
  }
  return { ok: false, erreur: 'Action inconnue' };
}

/* ---------- Connexion depuis le cadre : QR code → lien court (15 min) vers Sonos ou Spotify ---------- */
async function lienConnexion(envBase, cadre) {
  const t = nouvelleCle(16);
  await envBase.REGLAGES.put('lien:' + t, cadre, { expirationTtl: 900 });
  const base = 'https://ecran-salon.nico-michon37.workers.dev/m/' + t + '/';
  return { sonos: envBase.SONOS_ID ? base + 'sonos' : null, spotify: envBase.SPOTIFY_ID ? base + 'spotify' : null, agenda: base + 'agenda', expire: Date.now() + 900000 };
}
async function suivreLien(envBase, url, request) {
  const m = /^\/m\/([A-Z0-9]{16})\/(sonos|spotify|agenda)$/.exec(url.pathname);
  const page = (titre, texte) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;padding:40px;background:#16100D;color:#F6EDE4"><h1>' + titre + '</h1><p>' + texte + '</p></body>', { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (!m) return page('Lien invalide', 'Scanne de nouveau le code affiché sur le cadre.');
  const cadre = await envBase.REGLAGES.get('lien:' + m[1]);
  if (!cadre) return page('Lien expiré', 'Le code n\'est valable que 15 minutes : scanne celui qui est affiché maintenant sur le cadre.');
  const env = await envCadre(envBase, cadre);
  if (!env) return page('Cadre introuvable', 'Ce cadre a été supprimé.');
  if (m[2] === 'agenda') return await pageAgendaTelephone(envBase, env, cadre, m[1], request);
  return m[2] === 'sonos' ? connexionSonos(env) : connexionSpotify(env, new URL('https://x/?compte=moi'));
}

/* ---------- Ajouter un agenda Google depuis le téléphone (QR code de l'onglet Agenda) ---------- */
function pageTelephone(titre, corps, statut) {
  return new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + titre + '</title>' +
    '<style>body{font-family:system-ui,sans-serif;margin:0;padding:28px 22px 40px;background:#16100D;color:#F6EDE4;line-height:1.45}h1{font-size:26px;margin:0 0 10px}' +
    'p,li{font-size:16px;color:#D8CABB}ol{padding-left:20px}b{color:#F6EDE4}label{display:block;font-weight:700;margin:18px 0 6px}' +
    'input,select{width:100%;box-sizing:border-box;font-size:16px;padding:13px 14px;border-radius:14px;border:1px solid #4A3B31;background:#231A15;color:#F6EDE4}' +
    'button,.bouton{display:block;width:100%;margin-top:24px;padding:15px;border:0;border-radius:28px;background:#E9A15B;color:#1E140E;font-size:17px;font-weight:800;text-align:center;text-decoration:none}' +
    '.carte{background:#231A15;border-radius:20px;padding:16px 18px;margin-top:16px}.err{background:#5A1F17;color:#FFD9D0;border-radius:14px;padding:12px 14px;margin-top:16px}</style>' +
    '<body>' + corps + '</body></html>', { status: statut || 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function pageAgendaTelephone(envBase, env, cadre, jeton, request) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const R = await lireReglages(env), P = R.reglages.agenda.personnes;
  const principal = cadre === 'principal';
  const liste = principal ? ((await configPrincipal(envBase)).agendas || []) : (((await lireCadres(envBase)).find(x => x.id === cadre) || {}).config || {}).agendas || [];
  let erreur = '', nom = '', qui = 'nous', adresse = '';
  if (request && request.method === 'POST') {
    const f = await request.formData().catch(() => null);
    nom = String(f && f.get('nom') || '').trim().slice(0, 30);
    qui = ['moi', 'flo', 'nous'].indexOf(String(f && f.get('qui'))) >= 0 ? String(f.get('qui')) : 'nous';
    adresse = String(f && f.get('adresse') || '').trim().replace(/^webcal:\/\//i, 'https://');
    if (!/^https:\/\/[^\s]+$/.test(adresse)) erreur = 'Colle l\'adresse complète, qui commence par https:// (ou webcal://).';
    else if (liste.length >= 6) erreur = 'Ce cadre a déjà 6 agendas : c\'est le maximum.';
    else if (liste.some(a => a.url === adresse)) erreur = 'Cet agenda est déjà sur le cadre.';
    else {
      let texte = '';
      try { const r = await fetch(adresse, { redirect: 'follow' }); texte = r.ok ? (await r.text()).slice(0, 200000) : ''; if (!r.ok) erreur = 'Google a répondu ' + r.status + ' : vérifie que c\'est bien l\'adresse « secrète » au format iCal.'; }
      catch (e) { erreur = 'Adresse injoignable : vérifie le lien copié.'; }
      if (!erreur && texte.indexOf('BEGIN:VCALENDAR') < 0) erreur = 'Ce lien n\'est pas un agenda au format iCal (il doit finir par .ics).';
      if (!erreur) {
        if (!nom) nom = ((/X-WR-CALNAME:(.*)/.exec(texte) || [])[1] || 'Agenda').trim().slice(0, 30);
        let cle;
        if (principal) {
          const cp = await configPrincipal(envBase); cp.agendas = (cp.agendas || []).concat([{ nom, url: adresse }]);
          await envBase.REGLAGES.put('config-principal', JSON.stringify(cp)); cle = 'GOOGLE_ICS' + (50 + cp.agendas.length);
        } else {
          const L = (await lireCadres(envBase)).slice(), c = L.find(x => x.id === cadre);
          c.config = c.config || {}; c.config.agendas = (c.config.agendas || []).concat([{ nom, url: adresse }]);
          await ecrireCadres(envBase, L); cle = 'GOOGLE_ICS' + c.config.agendas.length;
        }
        // couleur de l'agenda : la personne choisie
        const reg = JSON.parse(JSON.stringify(R.reglages)); reg.agenda.agendas[cle] = qui;
        await ecrireReglages(env, reg);
        delete ETATS[cadre];
        try { await caches.default.delete(new Request('https://cache.ecran-salon.local/v' + VERSION + '/agenda-' + cadre)); } catch (e) {}
        return pageTelephone('Agenda ajouté', '<h1>C\'est fait ✓</h1><p><b>' + esc(nom) + '</b> est ajouté au cadre. Il apparaît dans l\'onglet Agenda d\'ici quelques secondes.</p>' +
          (liste.length + 1 < 6 ? '<a class="bouton" href="./agenda">Ajouter un autre agenda</a>' : ''));
      }
    }
  }
  const opt = (v, t) => '<option value="' + v + '"' + (qui === v ? ' selected' : '') + '>' + esc(t) + '</option>';
  return pageTelephone('Ajouter un agenda', '<h1>Ajouter un agenda Google</h1>' +
    '<div class="carte"><p style="margin:0 0 6px"><b>Où trouver l\'adresse ?</b></p><ol style="margin:0">' +
    '<li>Ouvre <a style="color:#E9A15B" href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noopener">calendar.google.com</a> dans le navigateur (sur téléphone : menu ⋮ → « Version pour ordinateur »).</li>' +
    '<li>À gauche, choisis l\'agenda, puis descends jusqu\'à <b>« Adresse secrète au format iCal »</b>.</li>' +
    '<li>Copie-la, reviens ici et colle-la ci-dessous.</li></ol></div>' +
    (erreur ? '<div class="err">' + esc(erreur) + '</div>' : '') +
    '<form method="post"><label for="adresse">Adresse secrète au format iCal</label>' +
    '<input id="adresse" name="adresse" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value="' + esc(adresse) + '" required>' +
    '<label for="nom">Nom affiché (facultatif)</label><input id="nom" name="nom" maxlength="30" placeholder="ex. Agenda de Claire" value="' + esc(nom) + '">' +
    '<label for="qui">À qui est cet agenda ?</label><select id="qui" name="qui">' + opt('moi', P.moi) + opt('flo', P.flo) + opt('nous', 'Commun') + '</select>' +
    '<button type="submit">Ajouter au cadre</button></form>' +
    '<p style="font-size:14px;margin-top:20px">L\'adresse reste privée : elle est gardée sur le serveur du cadre et n\'est jamais affichée. Ce lien est valable 15 minutes.</p>', erreur ? 400 : 200);
}

/* ---------- Applications Sonos et Spotify : clés saisies dans Cloudflare OU dans la page admin ----------
   Les variables du Worker (SONOS_ID…) restent prioritaires ; sinon on prend celles enregistrées dans le KV (« apps »). */
// [variable, secrète ?]
const APPS = {
  sonos: [['SONOS_ID', false], ['SONOS_SECRET', true]],
  spotify: [['SPOTIFY_ID', false], ['SPOTIFY_SECRET', true]],
  tomtom: [['TOMTOM_CLE', true]],
  meteofrance: [['MF_VIGILANCE_CLE', true]]   // API « Bulletin Vigilance » de Météo-France (portail-api.meteofrance.fr)
};
let APPS_MEMO = null;
const appCloudflare = (env, a) => APPS[a].every(([k]) => !!env[k]);
async function avecApps(env) {
  if (!env.REGLAGES) return env;
  if (!APPS_MEMO || Date.now() - APPS_MEMO.t > 60000) APPS_MEMO = { t: Date.now(), v: (await env.REGLAGES.get('apps', 'json').catch(() => null)) || {} };
  const e = Object.assign({}, env);
  for (const a in APPS) {
    const k = APPS_MEMO.v[a];
    if (k && APPS[a].every(([n]) => k[n]) && !appCloudflare(env, a)) for (const [n] of APPS[a]) e[n] = k[n];
  }
  return e;
}
async function gererApps(envBase, corps) {
  const v = (await envBase.REGLAGES.get('apps', 'json').catch(() => null)) || {};
  if (corps) {
    for (const a in APPS) {
      const n = corps[a]; if (!n) continue;
      const anc = v[a] || {}, nv = {};
      for (const [k, secret] of APPS[a]) {
        const x = String(n[k] || '').trim();
        nv[k] = secret && (/^••••/.test(x) || !x) ? (anc[k] || '') : x.slice(0, 4000);   // (les jetons Météo-France font ~1 700 caractères)
      }
      if (APPS[a].every(([k]) => !nv[k] && !(n[k] || '').trim())) delete v[a]; else v[a] = nv;
    }
    await envBase.REGLAGES.put('apps', JSON.stringify(v));
    APPS_MEMO = null;
  }
  const res = {};
  for (const a in APPS) {
    // champs = ce qui est enregistré dans l'admin (secours) ; cloudflare = ce qui sert en priorité, s'il existe
    const cf = appCloudflare(envBase, a), adm = v[a] || {}, champs = {}, cloudflare = {};
    for (const [k, secret] of APPS[a]) { champs[k] = secret ? masquer(adm[k]) : (adm[k] || ''); if (cf) cloudflare[k] = secret ? masquer(envBase[k]) : envBase[k]; }
    res[a] = { source: cf ? 'cloudflare' : (APPS[a].every(([k]) => adm[k]) ? 'admin' : ''), secours: cf && APPS[a].every(([k]) => adm[k]), champs, cloudflare: cf ? cloudflare : null };
  }
  res.retours = { sonos: SONOS_RETOUR, spotify: SPOTIFY_RETOUR };
  return res;
}

/* ---------- Connexions du cadre principal saisies dans l'admin (en plus de celles de Cloudflare) ---------- */
// KV « config-principal » : { agendas: [{ nom, url }], ha: { url, token, alerte } }
async function configPrincipal(env) {
  return env.REGLAGES ? ((await env.REGLAGES.get('config-principal', 'json').catch(() => null)) || {}) : {};
}

/* ---------- Bilan des connexions d'un cadre (page admin, Réglages) ---------- */
async function bilanConnexions(env) {
  const res = [], MOD = env.CADRE_INFO.modules, essai = async (fn) => { try { return await fn(); } catch (e) { return { etat: 'erreur', detail: String(e.message || e).slice(0, 160) }; } };
  const ajoute = (id, nom, ou, r) => res.push(Object.assign({ id, nom, ou }, r));
  const delai = (u, o) => fetch(u, Object.assign({ signal: AbortSignal.timeout(8000) }, o || {}));
  // Agendas Google : chaque adresse iCal
  const cles = Object.keys(env).filter(k => /^GOOGLE_ICS\d*$/.test(k) && env[k]).sort();
  if (!cles.length) ajoute('agenda', 'Agendas Google', 'agenda', { etat: 'absent', detail: 'Aucun agenda : ajoute une adresse iCal secrète.' });
  for (const k of cles) ajoute('agenda-' + k, 'Agenda Google n°' + (+k.slice(10) > 50 ? +k.slice(10) - 50 + ' (ajouté dans l\'admin)' : (k.slice(10) || '0')), 'agenda', await essai(async () => {
    const r = await delai(env[k], { cf: { cacheTtl: 300 } }); const t = await r.text();
    if (!r.ok || t.indexOf('BEGIN:VCALENDAR') < 0) return { etat: 'erreur', detail: 'Google Agenda a répondu ' + r.status + ' : vérifie l\'adresse secrète iCal.' };
    const m = /X-WR-CALNAME:(.*)/.exec(t), n = (t.match(/BEGIN:VEVENT/g) || []).length;
    return { etat: 'ok', detail: (m ? '« ' + m[1].trim().slice(0, 40) + ' » · ' : '') + n + ' événement' + (n > 1 ? 's' : '') };
  }));
  // Home Assistant
  if (env.HA_URL) {
    ajoute('ha', 'Home Assistant', 'maison', await essai(async () => {
      const r = await delai(haUrl(env, '/api/'), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } });
      return r.ok ? { etat: 'ok', detail: env.HA_URL.replace(/^https?:\/\//, '') } : { etat: 'erreur', detail: r.status === 401 ? 'Jeton refusé (401) : crée un nouveau jeton longue durée.' : 'Home Assistant a répondu ' + r.status };
    }));
    ajoute('vigilance', 'Vigilance Météo-France', 'maison', await essai(async () => {
      const v = await construireVigilance(env);
      return v.trouve ? { etat: 'ok', detail: 'niveau ' + v.niveau + ' (' + v.entite + ')' } : { etat: 'absent', detail: 'Aucun capteur de vigilance : ajoute l\'intégration Météo-France dans Home Assistant.' };
    }));
  } else if (MOD.maison) ajoute('ha', 'Home Assistant', 'maison', { etat: 'absent', detail: 'Pas configuré : lumières et vigilance indisponibles.' });
  // Musique
  if (MOD.musique) {
    if (avecSonos(env)) ajoute('sonos', 'Sonos', 'maison', await essai(async () => { E(env).SONOS_FOYER = null; const hh = await foyerSonos(env); const g = await sonos(env, '/households/' + hh + '/groups'); return { etat: 'ok', detail: (g.groups || []).map(x => x.name).join(', ') || 'aucune enceinte' }; }));
    else if (!env.HA_URL) ajoute('sonos', 'Sonos', env.SONOS_ID ? 'maison' : 'apps', { etat: 'absent', detail: env.SONOS_ID ? 'Compte Sonos pas encore connecté (onglet Maison).' : 'Application Sonos pas encore créée (Mes cadres → Applications).' });
    if (!sourceMusique(env) && env.SPOTIFY_ID) ajoute('spotify', 'Spotify', 'maison', { etat: 'absent', detail: 'Aucune musique connectée : scanne le QR code de l\'onglet Musique du cadre, ou « Connecter » dans l\'onglet Maison.' });
    if (sourceMusique(env) === 'ha' || sourceMusique(env) === 'spotify') for (const c of COMPTES_SPOTIFY) {
      if (!env.SPOTIFY_ID) { ajoute('spotify', 'Spotify', 'maison', { etat: 'absent', detail: 'Application Spotify pas encore créée.' }); break; }
      const R = await lireReglages(env), nom = R.reglages.agenda.personnes[c] || c;
      ajoute('spotify-' + c, 'Spotify · ' + nom, 'maison', await essai(async () => (await jetonSpotify(env, c)) ? { etat: 'ok', detail: 'connecté' } : { etat: 'absent', detail: 'pas connecté (facultatif)' }));
    }
  }
  // Transports Fil Bleu
  if (MOD.transports) ajoute('filbleu', 'Fil Bleu temps réel', 'transports', await essai(async () => {
    const r = await delai(FLUX_TR, { cf: { cacheTtl: 15 } }); await chargerHoraires(); const P = lirePrevus();
    return r.ok ? { etat: 'ok', detail: 'flux en ligne · horaires prévus jusqu\'au ' + P.jusqua.slice(6, 8) + '/' + P.jusqua.slice(4, 6) } : { etat: 'erreur', detail: 'Fil Bleu a répondu ' + r.status };
  }));
  // Météo (Open-Meteo, sans clé)
  const L = env.CADRE_INFO.lieu;
  ajoute('meteo', 'Météo · ' + L.nom, 'cadre', await essai(async () => {
    const r = await delai('https://api.open-meteo.com/v1/forecast?latitude=' + L.lat + '&longitude=' + L.lon + '&current=temperature_2m');
    const j = await r.json(); return r.ok ? { etat: 'ok', detail: Math.round(j.current.temperature_2m) + ' °C en ce moment' } : { etat: 'erreur', detail: 'Open-Meteo a répondu ' + r.status };
  }));
  // Trajet du travail (TomTom)
  if (MOD.travail) ajoute('tomtom', 'Trafic TomTom (trajet travail)', 'apps', env.TOMTOM_CLE ? { etat: 'ok', detail: 'clé présente' } : { etat: 'absent', detail: 'Sans clé : durée sans la circulation.' });
  return res;
}

/* ---------- Spotify : mes playlists (connexion OAuth faite une fois, jeton gardé dans le KV) ---------- */
// Secrets du Worker : SPOTIFY_ID et SPOTIFY_SECRET (application créée sur developer.spotify.com)
const SPOTIFY_RETOUR = 'https://ecran-salon.nico-michon37.workers.dev/spotify/retour';
const SPOTIFY_DROITS = 'playlist-read-private playlist-read-collaborative user-read-playback-state user-modify-playback-state user-library-read';
// Deux comptes possibles : « moi » et « flo » (prénoms réglés dans l'admin) ; un jeton par compte
const COMPTES_SPOTIFY = ['moi', 'flo'];
async function jetonSpotify(env, compte) {
  if (!env.SPOTIFY_ID || !env.SPOTIFY_SECRET || !env.REGLAGES) return null;
  const m = E(env).SPOTIFY_JETON[compte];
  if (m && m.exp > Date.now() + 60000) return m.acces;
  const k = await env.REGLAGES.get(cleKV(env, 'spotify-' + compte), 'json').catch(() => null);
  if (!k || !k.refresh) return null;
  if (k.acces && k.exp > Date.now() + 60000) { E(env).SPOTIFY_JETON[compte] = k; return k.acces; }
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(env.SPOTIFY_ID + ':' + env.SPOTIFY_SECRET) },
    body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(k.refresh)
  });
  if (!r.ok) return null;
  const j = await r.json();
  const n = { refresh: j.refresh_token || k.refresh, acces: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  await env.REGLAGES.put(cleKV(env, 'spotify-' + compte), JSON.stringify(n));
  E(env).SPOTIFY_JETON[compte] = n;
  return n.acces;
}
// Limite de requêtes Spotify (429) : on se met en pause le temps demandé (partagé entre les instances du Worker),
// pour ne pas prolonger le blocage — qui toucherait aussi Spotcast s'il utilise la même appli Spotify
const REQ_PAUSE_SPOTIFY = new Request('https://cache.ecran-salon.local/spotify-pause');
async function spotify(env, compte, chemin, options) {
  if (E(env).SPOTIFY_PAUSE && Date.now() < E(env).SPOTIFY_PAUSE) return null;
  try { const m = await caches.default.match(REQ_PAUSE_SPOTIFY); if (m) { const t = parseInt(await m.text(), 10); if (Date.now() < t) { E(env).SPOTIFY_PAUSE = t; return null; } } } catch (e) {}
  const j = await jetonSpotify(env, compte);
  if (!j) return null;
  const r = await fetch('https://api.spotify.com/v1' + chemin, Object.assign({}, options || {}, { headers: Object.assign({ Authorization: 'Bearer ' + j }, (options && options.headers) || {}) }));
  if (r.status === 429) {
    const s = Math.min(3600, Math.max(5, parseInt(r.headers.get('Retry-After') || '30', 10) || 30)), t = Date.now() + s * 1000;
    E(env).SPOTIFY_PAUSE = t;
    try { await caches.default.put(REQ_PAUSE_SPOTIFY, new Response(String(t), { headers: { 'Cache-Control': 'max-age=' + s } })); } catch (e) {}
  }
  return r;
}
// Mes playlists (gardées 30 min) : nom, petite pochette, adresse Spotify
async function playlistsSpotify(env, compte) {
  const m = E(env).SPOTIFY_LISTES[compte];
  if (m && Date.now() - m.t < 1800000) return m.l;
  const r = await spotify(env, compte, '/me/playlists?limit=50');
  if (!r || !r.ok) return null;
  const j = await r.json(), l = [{ nom: 'Titres likés', image: null, uri: 'aimes' }];
  for (const p of j.items || []) {
    if (!p || !p.uri) continue;
    const im = imageAuMoins(p.images, 160);   // assez nette pour les vignettes, sans charger le 640 px
    l.push({ nom: String(p.name || 'Playlist').slice(0, 40), image: im, uri: p.uri });
  }
  E(env).SPOTIFY_LISTES[compte] = { t: Date.now(), l };
  return l;
}
async function connexionSpotify(env, url) {
  if (!env.SPOTIFY_ID) return new Response('SPOTIFY_ID manquant dans les réglages du Worker', { status: 503 });
  const compte = COMPTES_SPOTIFY.indexOf(url.searchParams.get('compte')) >= 0 ? url.searchParams.get('compte') : 'moi';
  const etat = (env.CADRE || 'principal') + '.' + compte + '.' + crypto.randomUUID();
  await env.REGLAGES.put('spotify-etat', etat, { expirationTtl: 900 });
  const q = new URLSearchParams({ client_id: env.SPOTIFY_ID, response_type: 'code', redirect_uri: SPOTIFY_RETOUR, scope: SPOTIFY_DROITS, state: etat, show_dialog: 'true' });   // toujours demander : permet de choisir un autre compte
  return Response.redirect('https://accounts.spotify.com/authorize?' + q.toString(), 302);
}
async function retourSpotify(envBase, url) {
  let env = envBase;
  const page = (titre, texte) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;padding:40px;background:#16100D;color:#F6EDE4"><h1>' + titre + '</h1><p>' + texte + '</p></body>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const attendu = await env.REGLAGES.get('spotify-etat');
  if (!attendu || url.searchParams.get('state') !== attendu) return page('Lien expiré', 'Recommence la connexion depuis la page admin.');
  if (url.searchParams.get('error')) return page('Connexion refusée', 'Spotify a répondu : ' + String(url.searchParams.get('error')).replace(/[<>]/g, ''));
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(env.SPOTIFY_ID + ':' + env.SPOTIFY_SECRET) },
    body: 'grant_type=authorization_code&code=' + encodeURIComponent(url.searchParams.get('code') || '') + '&redirect_uri=' + encodeURIComponent(SPOTIFY_RETOUR)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.refresh_token) return page('Échec', 'Spotify n\'a pas donné de jeton (' + String(j.error_description || j.error || r.status).replace(/[<>]/g, '') + ').');
  const morceaux = attendu.split('.'), compte = morceaux[1];
  env = await envCadre(envBase, morceaux[0]);
  if (!env) return page('Cadre introuvable', 'Ce cadre a été supprimé.');
  await env.REGLAGES.put(cleKV(env, 'spotify-' + compte), JSON.stringify({ refresh: j.refresh_token, acces: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }));
  await env.REGLAGES.delete('spotify-etat');
  delete E(env).SPOTIFY_JETON[compte]; delete E(env).SPOTIFY_LISTES[compte];
  if (morceaux[0] !== 'principal') {   // cadre d'une famille : sa musique peut passer par Spotify (sans Home Assistant)
    const L = (await lireCadres(envBase)).slice(), c = L.find(x => x.id === morceaux[0]);
    if (c) { c.config = c.config || {}; c.config.spotify = true; c.config.modules = Object.assign({}, c.config.modules, { musique: true }); await ecrireCadres(envBase, L); delete ETATS[c.id]; }
  }
  return page('Spotify est connecté ✓', 'La musique va apparaître sur l\'écran d\'ici quelques secondes. Tu peux fermer cette page.');
}
// Lancer une playlist : directement par Spotify si l'enceinte est visible, sinon par l'Assistant Google
// Noms comparés sans accents, majuscules ni ponctuation (« Salle d'eau » = « salle d eau »)
function nomSimple(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
const attendre = ms => new Promise(r => setTimeout(r, ms));
// Appareils Spotify Connect visibles ; on mémorise l'identifiant de chaque enceinte vue (une enceinte Google
// au repos disparaît souvent de cette liste, mais Spotify accepte parfois encore de jouer sur son identifiant)
async function appareilsSpotify(env, compte) {
  const rd = await spotify(env, compte, '/me/player/devices');
  const liste = rd && rd.ok ? ((await rd.json()).devices || []).filter(x => x.id) : [];
  if (liste.length && env.REGLAGES) {
    const cle = cleKV(env, 'spotify-appareils:' + compte);
    let memo = {}; try { memo = (await env.REGLAGES.get(cle, 'json')) || {}; } catch (e) {}
    let change = false;
    for (const x of liste) { const n = nomSimple(x.name); if (memo[n] !== x.id) { memo[n] = x.id; change = true; } }
    if (change) { try { await env.REGLAGES.put(cle, JSON.stringify(memo)); } catch (e) {} }
  }
  return liste;
}
// Corps de lecture Spotify ; en aléatoire : départ sur un titre au hasard (la lecture aléatoire est activée juste après)
async function corpsPlaylist(env, compte, p, aleatoire) {
  if (p.uri !== 'aimes') {
    const corps = { context_uri: p.uri }, m = /^spotify:playlist:(\w+)/.exec(p.uri);
    if (aleatoire && m) {
      const r = await spotify(env, compte, '/playlists/' + m[1] + '?fields=tracks.total');
      const n = r && r.ok ? ((await r.json()).tracks || {}).total || 0 : 0;
      if (n > 1) corps.offset = { position: Math.floor(Math.random() * n) };
    }
    return corps;
  }
  const t = await spotify(env, compte, '/me/tracks?limit=50'); const tj = t && t.ok ? await t.json() : { items: [] };
  const uris = (tj.items || []).map(x => x.track && x.track.uri).filter(Boolean);
  if (aleatoire) for (let i = uris.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = uris[i]; uris[i] = uris[j]; uris[j] = x; }
  return { uris };
}
async function melangeSpotify(env, compte, idAppareil, aleatoire) {
  await spotify(env, compte, '/me/player/shuffle?state=' + (aleatoire ? 'true' : 'false') + (idAppareil ? '&device_id=' + encodeURIComponent(idAppareil) : ''), { method: 'PUT' }).catch(() => null);
}
async function lancerPlaylist(env, compte, lecteurId, nomEnceinte, p, aleatoire) {
  const ctx = p.uri === 'aimes' ? null : p.uri, essais = [];
  const noms = [nomSimple(nomEnceinte), nomSimple(lecteurId.replace('media_player.', '').replace(/_/g, ' '))];
  // Sonos : l'entité s'appelle « salon_salon » (pièce + nom), l'appareil Spotify Connect juste « Salon »
  const sansDoublon = noms[1].split(' ').filter((m, i, t) => t.indexOf(m) === i).join(' ');
  if (noms.indexOf(sansDoublon) < 0) noms.push(sansDoublon);
  const corps = await corpsPlaylist(env, compte, p, aleatoire);
  const jouer = async idAppareil => {
    const r = await spotify(env, compte, '/me/player/play?device_id=' + encodeURIComponent(idAppareil), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
    const ok = !!(r && (r.ok || r.status === 204));
    if (ok) await melangeSpotify(env, compte, idAppareil, aleatoire);
    return ok;
  };
  const chercher = async () => (await appareilsSpotify(env, compte)).find(x => noms.indexOf(nomSimple(x.name)) >= 0);
  // 1. l'enceinte est visible par Spotify (déjà allumée sur Spotify) : on joue directement
  let cible = await chercher();
  if (cible) { if (await jouer(cible.id)) return { ok: true, par: 'spotify' }; essais.push('spotify:refus'); }
  else essais.push('spotify:absente');
  // 2. enceinte au repos : on essaie son identifiant mémorisé
  if (!cible && env.REGLAGES) {
    let memo = {}; try { memo = (await env.REGLAGES.get(cleKV(env, 'spotify-appareils:' + compte), 'json')) || {}; } catch (e) {}
    const idMemo = memo[noms[0]] || memo[noms[1]];
    if (idMemo) { if (await jouer(idMemo)) return { ok: true, par: 'spotify-memoire' }; essais.push('memoire:refus'); }
  }
  // 3. Home Assistant avec Spotcast (HACS) : il réveille Spotify sur l'enceinte Google et lance la playlist
  //    (version actuelle : spotcast.play_media / play_liked_songs ; ancienne : spotcast.start)
  if (env.HA_URL && env.HA_TOKEN) {
    const ha = (service, donnees) => fetch(haUrl(env, '/api/services/' + service), {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(donnees)
    }).catch(() => null);
    const detail = async r => { if (!r) return 'injoignable'; let t = ''; try { t = (await r.text()).replace(/\s+/g, ' ').slice(0, 160); } catch (e) {} return r.status + (t ? ' ' + t : ''); };
    // plusieurs formes d'appel : avec l'aléatoire en option, puis sans option (selon la version de Spotcast,
    // une option inconnue fait échouer tout l'appel), puis l'aléatoire activé ensuite par l'API Spotify
    const variantes = [{ shuffle: !!aleatoire, random: !!aleatoire }, null, aleatoire ? { random: true } : undefined].filter(v => v !== undefined);
    let r = null;
    // Spotcast « en erreur » dans Home Assistant (ex. : limite de requêtes Spotify dépassée au démarrage) : on le recharge
    const reparerSpotcast = async () => {
      const hdr = { Authorization: 'Bearer ' + env.HA_TOKEN };
      const l = await fetch(haUrl(env, '/api/config/config_entries/entry?domain=spotcast'), { headers: hdr }).then(x => x.ok ? x.json() : []).catch(() => []);
      let fait = false;
      for (const e of l) if (e.state && e.state !== 'loaded') {
        const rr = await fetch(haUrl(env, '/api/config/config_entries/entry/' + e.entry_id + '/reload'), { method: 'POST', headers: hdr }).catch(() => null);
        essais.push('spotcast-recharge:' + e.state + '>' + (rr ? rr.status : 'injoignable')); fait = fait || !!(rr && rr.ok);
      }
      if (fait) await attendre(4000);
      return fait;
    };
    await reparerSpotcast();
    for (const d of variantes) {
      const donnees = { media_player: { entity_id: lecteurId } };
      if (ctx) donnees.spotify_uri = ctx;
      if (d) donnees.data = d;
      r = await ha(ctx ? 'spotcast/play_media' : 'spotcast/play_liked_songs', donnees);
      if (r && r.ok) {
        if (!d && aleatoire) { await attendre(3000); const a = await chercher(); await melangeSpotify(env, compte, a ? a.id : null, true); }
        return { ok: true, par: 'spotcast' };
      }
      essais.push('spotcast:' + await detail(r));
      if (r && r.status === 400 && /not found|unknown|n.existe/i.test(essais[essais.length - 1]) && !d) break;
    }
    r = await ha('spotcast/start', ctx ? { entity_id: lecteurId, uri: ctx } : { entity_id: lecteurId });
    if (r && r.ok) {
      if (ctx) return { ok: true, par: 'spotcast-ancien' };
      for (let k = 0; k < 3; k++) { await attendre(2500); cible = await chercher(); if (cible && await jouer(cible.id)) return { ok: true, par: 'spotcast+spotify' }; }
      essais.push('spotcast-ancien:sans-appareil');
    } else essais.push('spotcast-ancien:' + (r ? r.status : 'injoignable'));
    try { await env.REGLAGES.put(cleKV(env, 'diag-musique'), JSON.stringify({ quand: new Date().toISOString(), lecteurId, essais })); } catch (e) {}
  }
  // 4. dernier recours : demander à l'Assistant Google
  const commande = (p.uri === 'aimes' ? 'Joue mes titres likés sur Spotify' : 'Joue la playlist ' + p.nom + ' sur Spotify') + (aleatoire ? ' en mode aléatoire' : '') + ' sur ' + nomEnceinte;
  const r = await fetch(haUrl(env, '/api/services/google_assistant_sdk/send_text_command'), {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ command: commande })
  });
  // vérification : l'enceinte joue-t-elle quelque chose ? (un groupe Google met parfois 10 s à démarrer)
  let joue = false;
  for (let k = 0; k < 6 && !joue; k++) {
    await attendre(2500);
    const e = await fetch(haUrl(env, '/api/states/' + lecteurId), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } }).then(x => x.ok ? x.json() : null).catch(() => null);
    joue = !!(e && e.state === 'playing');
  }
  return { ok: r.ok && joue, par: 'assistant', commande, essais, erreur: joue ? undefined : messageEchec(nomEnceinte, essais) };
}
// Message lisible sur le cadre, avec la raison donnée par Spotcast quand il y en a une
function messageEchec(nom, essais) {
  const sc = essais.filter(e => /^spotcast:/.test(e)).pop();
  if (!sc) return 'Spotify ne voit pas « ' + nom + ' » au repos';
  if (/^spotcast:400 .*(not found|unknown service)/i.test(sc) || /^spotcast:404/.test(sc)) return 'Spotify ne voit pas « ' + nom + ' » au repos (Spotcast absent de Home Assistant)';
  const m = /"message"\s*:\s*"([^"]{3,110})/.exec(sc);
  return 'Spotcast n\'a pas pu lancer « ' + nom + ' »' + (m ? ' : ' + m[1] : ' (erreur ' + sc.slice(9, 12) + ')');
}
// Radios en direct (flux publics), lancées sur une enceinte par Home Assistant
const RADIOS = [
  { nom: 'FIP', url: 'https://icecast.radiofrance.fr/fip-hifi.aac' },
  { nom: 'France Inter', url: 'https://icecast.radiofrance.fr/franceinter-hifi.aac' },
  { nom: 'Nova', url: 'https://novazz.ice.infomaniak.ch/novazz-128.mp3' },
  { nom: 'France Culture', url: 'https://icecast.radiofrance.fr/franceculture-hifi.aac' },
  { nom: 'Mouv\'', url: 'https://icecast.radiofrance.fr/mouv-hifi.aac' },
  { nom: 'FIP Groove', url: 'https://icecast.radiofrance.fr/fipgroove-hifi.aac' },
];
// File d'attente Spotify (3 prochains titres) du compte qui joue ; gardée 15 s pour ménager l'API Spotify
// Plus petite image Spotify d'au moins « min » px (les listes ne précisent pas toujours la taille)
function imageAuMoins(images, min) {
  if (!images || !images.length) return null;
  const ok = images.filter(i => i && i.url && (!i.width || i.width >= min)).sort((a, b) => (a.width || 9999) - (b.width || 9999));
  return (ok[0] || images[0]).url || null;
}
async function fileSpotify(env, compteVoulu) {
  const m = E(env).FILE_MEMO;
  if (m && Date.now() - m.t < 15000 && m.c === (compteVoulu || '')) return m.r;
  let res = { file: [] };
  const comptes = COMPTES_SPOTIFY.indexOf(compteVoulu) >= 0 ? [compteVoulu].concat(COMPTES_SPOTIFY.filter(c => c !== compteVoulu)) : COMPTES_SPOTIFY;
  for (const c of comptes) {
    const r = await spotify(env, c, '/me/player/queue').catch(() => null);
    if (!r || !r.ok) continue;
    const j = await r.json().catch(() => null);
    if (!j || !j.currently_playing) continue;
    const titre = x => ({ titre: String(x.name || '').slice(0, 80), artiste: (x.artists || x.show && [x.show] || []).map(a => a.name).join(', ').slice(0, 60),
      image: imageAuMoins((x.album && x.album.images) || x.images, 60) });
    res = { compte: c, courant: j.currently_playing.name || '', file: (j.queue || []).slice(0, 7).map(titre) };
    break;
  }
  E(env).FILE_MEMO = { t: Date.now(), c: compteVoulu || '', r: res };
  return res;
}
// Dernière playlist ou radio lancée depuis le cadre (pour « Reprendre » quand rien ne joue)
async function lireDerniere(env) {
  const m = E(env).DERNIERE_MEMO;
  if (m && Date.now() - m.t < 60000) return m.v;
  const v = await env.REGLAGES.get(cleKV(env, 'musique-derniere'), 'json').catch(() => null);
  E(env).DERNIERE_MEMO = { t: Date.now(), v };
  return v;
}
async function noterDerniere(env, corps) {
  let v = null;
  if (corps.action === 'radio') { const r = RADIOS[parseInt(corps.radio, 10)]; if (r) v = { radio: parseInt(corps.radio, 10), nom: r.nom }; }
  if (corps.action === 'playlist') {
    const compte = COMPTES_SPOTIFY.indexOf(corps.compte) >= 0 ? corps.compte : 'moi';
    const L = await playlistsSpotify(env, compte).catch(() => null), p = L && L[parseInt(corps.index, 10)];
    if (p) v = { compte, uri: p.uri, nom: p.nom, image: p.image || null };
  }
  if (!v) return;
  v.quand = Date.now();
  E(env).DERNIERE_MEMO = { t: Date.now(), v };
  await env.REGLAGES.put(cleKV(env, 'musique-derniere'), JSON.stringify(v)).catch(() => null);
}
// « Reprendre » : retrouve la place actuelle de la playlist dans la liste du compte (elle peut avoir bougé)
async function avecDerniere(env, res) {
  if (!res || res.absent) return res;
  const d = await lireDerniere(env).catch(() => null);
  if (d && d.uri) {
    const L = await playlistsSpotify(env, d.compte).catch(() => null), i = L ? L.findIndex(p => p.uri === d.uri) : -1;
    res.derniere = i >= 0 ? { compte: d.compte, index: i, nom: d.nom, image: d.image } : null;
  } else if (d && typeof d.radio === 'number' && sourceMusique(env) === 'ha') res.derniere = { radio: d.radio, nom: d.nom };
  res.radios = sourceMusique(env) === 'ha' ? RADIOS.map(r => r.nom) : [];
  // Enceinte préférée (admin) : affichée par défaut et en premier sur l'onglet Musique
  try { const R = await lireReglages(env); res.preferee = R.reglages.musique.preferee || ''; } catch (e) {}
  return res;
}
async function actionMusique(env, c) {
  const id = String(c.id || '');
  if (!/^media_player\.[a-z0-9_]+$/.test(id)) return { ok: false, erreur: 'Enceinte inconnue' };
  const appel = (service, donnees) => fetch(haUrl(env, '/api/services/' + service), {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ entity_id: id }, donnees || {}))
  }).then(r => ({ ok: r.ok, statut: r.status }));
  E(env).MUSIQUE_MEMO = null;
  if (c.action === 'lecture') return appel('media_player/media_play_pause');
  if (c.action === 'suivant') return appel('media_player/media_next_track');
  if (c.action === 'precedent') return appel('media_player/media_previous_track');
  if (c.action === 'stop') return appel('media_player/media_stop');
  if (c.action === 'volume') {
    const niveau = Math.min(1, Math.max(0, Number(c.valeur) / 100));
    // « Maison » est le groupe Google de toutes les enceintes : régler le groupe ne fait que décaler chaque
    // enceinte en gardant leurs écarts. On règle donc chaque enceinte au même niveau, et pas le groupe
    // (son volume affiché devient la moyenne, donc ce même niveau).
    if (id === PRINCIPALE_MUSIQUE && !E(env).ENCEINTES) await construireMusique(env).catch(() => null);
    if (id === PRINCIPALE_MUSIQUE) {
      if (!E(env).ENCEINTES) await construireMusique(env).catch(() => null);
      const ids = (E(env).ENCEINTES || []).filter(i => i !== id);
      if (!ids.length) ids.push(id);
      E(env).MUSIQUE_MEMO = null;
      return fetch(haUrl(env, '/api/services/media_player/volume_set'), {
        method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ entity_id: ids, volume_level: niveau })
      }).then(r => ({ ok: r.ok, statut: r.status, enceintes: ids.length }));
    }
    return appel('media_player/volume_set', { volume_level: niveau });
  }
  if (c.action === 'radio') {
    const r = RADIOS[parseInt(c.radio, 10)];
    if (!r) return { ok: false, erreur: 'Radio inconnue' };
    return appel('media_player/play_media', { media_content_id: r.url, media_content_type: 'music', extra: { title: r.nom, metadata: { metadataType: 0, title: r.nom } } });
  }
  if (c.action === 'playlist') {
    const compte = COMPTES_SPOTIFY.indexOf(c.compte) >= 0 ? c.compte : 'moi';
    const L = await playlistsSpotify(env, compte), p = L && L[parseInt(c.index, 10)];
    if (!p) return { ok: false, erreur: 'Playlist inconnue' };
    const e = await fetch(haUrl(env, '/api/states/' + id), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } }).then(r => r.ok ? r.json() : null).catch(() => null);
    return lancerPlaylist(env, compte, id, (e && e.attributes && e.attributes.friendly_name) || id.replace('media_player.', ''), p, c.aleatoire !== false);
  }
  if (c.action === 'lancer') {
    const R = await lireReglages(env), f = R.reglages.musique.favoris[parseInt(c.favori, 10)];
    if (!f) return { ok: false, erreur: 'Favori inconnu' };
    const e = await fetch(haUrl(env, '/api/states/' + id), { headers: { Authorization: 'Bearer ' + env.HA_TOKEN } }).then(r => r.ok ? r.json() : null).catch(() => null);
    const nom = (e && e.attributes && e.attributes.friendly_name) || id.replace('media_player.', '').replace(/_/g, ' ');
    const commande = f.commande.indexOf('{enceinte}') >= 0 ? f.commande.replace('{enceinte}', nom) : f.commande + ' sur ' + nom;
    const r = await fetch(haUrl(env, '/api/services/google_assistant_sdk/send_text_command'), {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ command: commande })
    });
    return { ok: r.ok, statut: r.status, commande };
  }
  return { ok: false, erreur: 'Action inconnue' };
}
async function actionMaison(env, corps) {
  const id = String(corps.id || ''), R = await lireReglages(env);
  let service, donnees = { entity_id: id };
  if (corps.action === 'basculer' && /^light\.[a-z0-9_]+$/.test(id)) service = '/api/services/light/toggle';
  else if (corps.action === 'scene' && R.reglages.maison.modes.indexOf(id) >= 0) {     // seuls les modes choisis sont autorisés
    if (id === 'special.tout_eteindre') {   // les lumières choisies dans l'admin, sinon toutes celles de la maison
      const L = R.reglages.maison.eteindre || [];
      service = '/api/services/light/turn_off'; donnees = { entity_id: L.length ? L : 'all' };
    }
    else if (id.startsWith('automation.')) {
      // Automatisation « interrupteur » (si allumé → tout éteindre, sinon → allumer) : depuis l'écran,
      // on veut toujours le mode, donc on joue directement la branche « sinon » quand elle existe
      if (await jouerBrancheAllumage(env, id)) return { ok: true, direct: true };
      service = '/api/services/automation/trigger'; donnees = { entity_id: id, skip_condition: true };
    }
    else if (id.startsWith('scene.')) service = '/api/services/scene/turn_on';
    else if (id.startsWith('script.')) service = '/api/services/script/turn_on';
  }
  if (!service) throw new Error('Action refusée');
  const r = await fetch(haUrl(env, service), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.HA_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(donnees)
  });
  if (!r.ok) throw new Error('Home Assistant a répondu ' + r.status);
  return { ok: true };
}

/* =====================================================================
   AIGUILLAGE
   ===================================================================== */
function repondre(objet, statut, entetes) {
  return new Response(JSON.stringify(objet), { status: statut || 200, headers: entetes });
}
/* =====================================================================
   CINÉMAS STUDIO (Tours) : séances des 10 prochains jours, lues sur la grille publique du site (une page par semaine)
   ===================================================================== */
const STUDIO = 'https://www.studiocine.com/';
const MOIS_FR = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const sansAccent = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function texteHtml(s) {
  const N = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', iuml: 'ï', euml: 'ë', ucirc: 'û', ugrave: 'ù', oelig: 'œ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—' };
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => N[n] || m).replace(/\s+/g, ' ').trim();
}
// Une page de la grille → { debut: 'AAAA-MM-JJ', suivante: n° de semaine, films: [...] }
function lireGrilleStudio(html) {
  const T = /Semaine du\s+(\d+)\S*\s+(\S+)\s+(\d{4})/i.exec(texteHtml((/<title>([^<]*)/i.exec(html) || [])[1]));
  if (!T) return null;
  const mois0 = MOIS_FR[sansAccent(T[2])], annee = +T[3], films = [];
  const ids = [...html.matchAll(/Week_id=(\d+)/g)].map(m => +m[1]);
  for (const b of html.split('listing_mod_prog_semaine block').slice(1)) {
    const h2 = /<h2>([\s\S]*?)<\/h2>/.exec(b); if (!h2) continue;
    const fin = b.indexOf('infos_seances'), tete = fin > 0 ? b.slice(0, fin) : b, d = /Dur[ée]+e<\/span>\s*:\s*(\d+):(\d+)/i.exec(tete);
    const legendes = [...tete.matchAll(/<p class="legende_film"[^>]*>([\s\S]*?)<\/p>/g)].map(m => texteHtml(m[1]).replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean);
    const f = { id: (/fiche-film\/([^".#?]+)/.exec(b) || [])[1] || texteHtml(h2[1]), titre: texteHtml(h2[1]), real: texteHtml((/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(tete) || [])[1]).replace(/^de\s+/i, '').replace(/^films?\s+d.animation\s+(?:de\s+|d.)/i, '').replace(/[\s,]+$/, ''),
      duree: d ? d[1] * 60 + +d[2] : 0, genre: legendes.find(x => !/public|couleur|noir et blanc|ans\b/i.test(x)) || '', age: ((/partir de\s+(\d+)/i.exec(legendes.join(' ')) || [])[1] | 0),
      image: (/<img src="(assets\/images\/[^"]+)"/.exec(tete) || [])[1] || '', seances: [] };
    for (const li of (fin > 0 ? b.slice(fin) : '').split('<div class="jour">').slice(1)) {
      const j = /^\s*\S+\s+(\d+)\S*\s+([^\s<]+)/.exec(texteHtml(li.slice(0, li.indexOf('</div>')))); if (!j) continue;
      const mois = MOIS_FR[sansAccent(j[2])]; if (!mois) continue;
      const jour = (annee + (mois < mois0 ? 1 : 0)) + '-' + String(mois).padStart(2, '0') + '-' + String(j[1]).padStart(2, '0');
      for (const s of li.split('btn_seance').slice(1)) {
        const h = />\s*(\d{1,2})h(\d\d)/.exec(s); if (!h) continue;
        f.seances.push([jour, h[1].padStart(2, '0') + ':' + h[2], /picto_seance VF/.test(s) ? 'VF' : 'VO']);
      }
    }
    films.push(f);
  }
  return { semaine: T[0], ids, films };
}
async function construireCinema(env) {
  const lire = async chemin => {
    const r = await fetch(STUDIO + 'grille-des-programmes.html' + chemin, { headers: { 'User-Agent': 'Mozilla/5.0 (cadre familial ecran-salon)', 'Accept-Language': 'fr' } });
    if (!r.ok) throw new Error('Cinémas Studio ' + r.status);
    return lireGrilleStudio(await r.text());
  };
  try {
    const p1 = await lire(''); if (!p1 || !p1.films.length) throw new Error('Grille des Studio illisible');
    const pages = [p1]; let n = Math.max(0, ...p1.ids);
    // la première page ne pointe que vers la semaine suivante ; deux semaines d'avance suffisent pour 10 jours
    for (let i = 0; i < 2 && n; i++, n++) { const p = await lire('?Week_id=' + n).catch(() => null); if (!p || !p.films.length || pages.some(x => x.semaine === p.semaine)) break; pages.push(p); }
    const auj = new Date(Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }), t0 = Date.parse(auj + 'T12:00:00Z');
    const jours = []; for (let i = 0; i < 11; i++) jours.push(new Date(t0 + i * 86400000).toISOString().slice(0, 10));
    const films = new Map();
    for (const p of pages) for (const f of p.films) {
      const g = films.get(f.id) || Object.assign({}, f, { seances: [] });
      for (const s of f.seances) if (jours.indexOf(s[0]) >= 0 && !g.seances.some(x => x[0] === s[0] && x[1] === s[1] && x[2] === s[2])) g.seances.push(s);
      films.set(f.id, g);
    }
    const res = { maj: Date.now(), lieu: 'Cinémas Studio', films: [...films.values()].filter(f => f.seances.length) };
    res.films.forEach(f => f.seances.sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)));
    await env.REGLAGES.put('cinema-studio', JSON.stringify(res)).catch(() => null);
    return res;
  } catch (e) {
    // site injoignable : dernier programme connu, plutôt qu'une page vide
    const v = await env.REGLAGES.get('cinema-studio', 'json').catch(() => null);
    if (v) return Object.assign(v, { ancien: true });
    throw e;
  }
}
// Affiche servie par le Worker (certificats récents que le vieil Android du cadre ne connaît pas toujours)
async function afficheCinema(chemin) {
  const vide = () => new Response('', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } });
  if (!/^assets\/images\/[\w%.\/-]+\.(png|jpe?g|webp|gif)$/i.test(chemin) || chemin.indexOf('..') >= 0) return vide();
  const r = await fetch(STUDIO + chemin, { cf: { cacheTtl: 604800, cacheEverything: true } });
  if (!r.ok || !/^image\//.test(r.headers.get('Content-Type') || '')) return vide();
  return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type'), 'Cache-Control': 'public, max-age=604800', 'Access-Control-Allow-Origin': '*' } });
}

async function avecCache(cle, secondes, fabriquer, entetes, ctx) {
  const cache = caches.default, req = new Request('https://cache.ecran-salon.local/v' + VERSION + '/' + cle);
  const enCache = await cache.match(req);
  if (enCache) return new Response(enCache.body, { headers: entetes });
  const corps = JSON.stringify(await fabriquer());
  ctx.waitUntil(cache.put(req, new Response(corps, { headers: { 'Cache-Control': 'max-age=' + secondes } })));
  return new Response(corps, { headers: entetes });
}

/* =====================================================================
   REGISTRE DES CADRES (plusieurs familles, un seul Worker)
   Le cadre « principal » garde ses secrets dans les réglages du Worker (ECRAN_CLE, GOOGLE_ICS…, HA_…).
   Les autres cadres sont décrits dans le KV (clé « cadres ») : nom, clés, ville, modules, agendas, Home Assistant.
   ===================================================================== */
const MODULES = ['maison', 'musique', 'transports', 'travail'];
let CADRES_MEMO = null, CADRES_LUS = 0;
async function lireCadres(env) {
  if (CADRES_MEMO && Date.now() - CADRES_LUS < 30000) return CADRES_MEMO;
  let l = null;
  if (env.REGLAGES) { try { l = await env.REGLAGES.get('cadres', 'json'); } catch (e) {} }
  CADRES_MEMO = Array.isArray(l) ? l : []; CADRES_LUS = Date.now();
  return CADRES_MEMO;
}
// Code à 5 caractères du cadre principal (en plus de son ancienne clé ECRAN_CLE)
let CODE_PRINCIPAL = null, CODE_LU = 0;
async function codePrincipal(env, regenerer) {
  if (!regenerer && CODE_PRINCIPAL && Date.now() - CODE_LU < 30000) return CODE_PRINCIPAL;
  let c = null;
  if (!regenerer && env.REGLAGES) { try { c = await env.REGLAGES.get('code-principal'); } catch (e) {} }
  if (!c && env.REGLAGES) { c = nouvelleCle(5); await env.REGLAGES.put('code-principal', c); }
  CODE_PRINCIPAL = c; CODE_LU = Date.now();
  return c;
}
// Un même code ne doit servir qu'une fois (tous cadres confondus)
async function codeLibre(env) {
  const pris = (await lireCadres(env)).map(c => c.cle).concat([await codePrincipal(env)]);
  let c; do { c = nouvelleCle(5); } while (pris.indexOf(c) >= 0);
  return c;
}
async function ecrireCadres(env, liste) {
  await env.REGLAGES.put('cadres', JSON.stringify(liste));
  CADRES_MEMO = liste; CADRES_LUS = Date.now();
}
// Clés lisibles, sans caractères ambigus (0/O, 1/I/L)
function nouvelleCle(n) {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', o = new Uint8Array(n);
  crypto.getRandomValues(o);
  let r = ''; for (let i = 0; i < n; i++) r += A[o[i] % A.length];
  return r;
}
function egalite(a, b) {   // comparaison à temps constant
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const LIEU_PRINCIPAL = { nom: 'Tours Nord', lat: 47.418, lon: 0.688 };
// L'environnement d'un cadre : celui du Worker pour le principal, sinon reconstruit depuis le registre
async function envCadre(env, id) {
  if (!id || id === 'principal') {
    const sonosP = env.REGLAGES ? !!(await env.REGLAGES.get('sonos-principal').catch(() => null)) : false;
    const cp = await configPrincipal(env), extra = {};
    (cp.agendas || []).forEach((a, i) => { if (a && a.url) extra['GOOGLE_ICS' + (51 + i)] = a.url; });   // après ceux de Cloudflare
    if (!env.HA_URL && cp.ha && cp.ha.url && cp.ha.token) { extra.HA_URL = cp.ha.url; extra.HA_TOKEN = cp.ha.token; if (cp.ha.alerte) extra.HA_ALERTE = cp.ha.alerte; }
    return Object.assign({}, env, extra, { CADRE: 'principal', CADRE_INFO: { id: 'principal', nom: env.NOM_CADRE || 'Écran du salon', lieu: LIEU_PRINCIPAL, modules: { maison: true, musique: true, transports: true, travail: true }, sonos: sonosP } });
  }
  const c = (await lireCadres(env)).find(x => x.id === id);
  if (!c) return null;
  const e = {};
  for (const k of Object.keys(env)) if (!/^(GOOGLE_ICS\d*|HA_URL|HA_TOKEN|HA_ALERTE|TOMTOM_CLE|ECRAN_CLE)$/.test(k)) e[k] = env[k];
  const cfg = c.config || {};
  (cfg.agendas || []).forEach((a, i) => { if (a && a.url) e['GOOGLE_ICS' + (i + 1)] = a.url; });
  if (cfg.ha && cfg.ha.url && cfg.ha.token) { e.HA_URL = cfg.ha.url; e.HA_TOKEN = cfg.ha.token; if (cfg.ha.alerte) e.HA_ALERTE = cfg.ha.alerte; }
  e.CADRE = c.id;
  e.CADRE_INFO = { id: c.id, nom: c.nom, lieu: cfg.lieu || LIEU_PRINCIPAL, modules: Object.assign({ maison: false, musique: false, transports: false, travail: false }, cfg.modules || {}), sonos: !!cfg.sonos, spotify: !!cfg.spotify };
  return e;
}
// Qui appelle ? super-admin (toi), admin d'une famille, ou un écran
async function identifier(env, cle, cadreDemande) {
  const superCle = env.ADMIN_CLE || env.ECRAN_CLE;
  if (egalite(cle, superCle)) return { role: 'super', cadre: cadreDemande || 'principal' };
  if (egalite(cle, env.ECRAN_CLE)) return { role: 'ecran', cadre: 'principal' };
  if (cle.length === 5) cle = cle.toUpperCase();   // code saisi sur le cadre : majuscules ou minuscules
  if (env.REGLAGES && cle.length === 5 && egalite(cle, await codePrincipal(env))) return { role: 'ecran', cadre: 'principal' };
  for (const c of await lireCadres(env)) {
    if (egalite(cle, c.cle)) return { role: 'ecran', cadre: c.id };
    if (egalite(cle, c.cleAdmin)) return { role: 'admin', cadre: c.id };
  }
  return null;
}
// Ce que l'admin voit d'un cadre : jamais les secrets en clair
function masquer(t) { t = String(t || ''); return t ? '••••' + t.slice(-4) : ''; }
function vueCadre(c, avecCles) {
  const cfg = c.config || {};
  const v = { id: c.id, nom: c.nom, cree: c.cree, lieu: cfg.lieu || null, modules: cfg.modules || {},
    agendas: (cfg.agendas || []).map((a, i) => ({ cle: 'GOOGLE_ICS' + (i + 1), nom: a.nom || '', url: masquer(a.url) })),
    ha: cfg.ha && cfg.ha.url ? { url: cfg.ha.url, token: masquer(cfg.ha.token), alerte: cfg.ha.alerte || '' } : null,
    transports: cfg.transports || [], sonos: !!cfg.sonos, spotify: !!cfg.spotify };
  v.cle = c.cle;   // code de l'écran : visible par l'admin de la famille (il en a besoin pour brancher son cadre)
  if (avecCles) v.cleAdmin = c.cleAdmin;
  return v;
}
// Modification de la configuration d'un cadre (champs vides ou masqués = inchangés)
function appliquerConfig(c, n) {
  const cfg = c.config = c.config || {};
  if (typeof n.nom === 'string' && n.nom.trim()) c.nom = n.nom.trim().slice(0, 40);
  if (n.lieu && isFinite(n.lieu.lat) && isFinite(n.lieu.lon)) cfg.lieu = { nom: String(n.lieu.nom || '').slice(0, 60), lat: Math.round(n.lieu.lat * 1e4) / 1e4, lon: Math.round(n.lieu.lon * 1e4) / 1e4 };
  if (n.modules) { cfg.modules = {}; for (const m of MODULES) cfg.modules[m] = !!n.modules[m]; cfg.modules.travail = false; }
  if (Array.isArray(n.agendas)) {
    const anciens = cfg.agendas || [];
    cfg.agendas = n.agendas.slice(0, 6).map((a, i) => {
      const url = String(a.url || '').trim(), garde = /^••••/.test(url) || !url;
      return { nom: String(a.nom || '').slice(0, 30), url: garde ? (anciens[i] && anciens[i].url) || '' : url };
    }).filter(a => a.url && /^https:\/\/calendar\.google\.com\/|^https:\/\//.test(a.url));
  }
  if (Array.isArray(n.transports)) {
    const vus = new Set();
    cfg.transports = n.transports.slice(0, 6).map(e => {
      const ligne = String(e.ligne || '').trim().slice(0, 5), stop = String(e.stop || '').trim().slice(0, 40);
      if (!/^[0-9A-Za-z]+$/.test(ligne) || !/^TTR:[\w-]+$/.test(stop)) return null;
      const id = (ligne + '-' + stop.slice(4)).replace(/[^\w-]/g, '').slice(0, 30);
      if (vus.has(id)) return null; vus.add(id);
      return { id, ligne, stop, arret: String(e.arret || '').slice(0, 40), direction: String(e.direction || '').slice(0, 40),
        type: e.type === 'tram' ? 'tram' : 'bus', couleur: /^[0-9a-fA-F]{6}$/.test(e.couleur || '') ? e.couleur : '' };
    }).filter(Boolean);
  }
  if (n.ha === null) delete cfg.ha;
  else if (n.ha) {
    const url = String(n.ha.url || '').trim().replace(/\/+$/, ''), jeton = String(n.ha.token || '').trim();
    cfg.ha = { url: url, token: /^••••/.test(jeton) || !jeton ? (cfg.ha && cfg.ha.token) || '' : jeton, alerte: String(n.ha.alerte || '').trim().slice(0, 80) };
    if (!cfg.ha.url) delete cfg.ha;
  }
}
async function gererCadres(env, corps) {
  const L = (await lireCadres(env)).slice();
  if (corps.action === 'creer') {
    const c = { id: nouvelleCle(8).toLowerCase(), nom: String(corps.nom || 'Nouveau cadre').trim().slice(0, 40) || 'Nouveau cadre', cle: await codeLibre(env), cleAdmin: nouvelleCle(12), cree: Date.now(),
      config: { modules: { maison: false, musique: false, transports: false, travail: false }, agendas: [] } };
    appliquerConfig(c, corps);
    L.push(c); await ecrireCadres(env, L);
    // réglages de départ de la famille : prénoms neutres, tous les agendas « ensemble », pas de modes domotique
    const init = JSON.parse(JSON.stringify(REGLAGES_DEFAUT));
    init.agenda = { personnes: { moi: String(corps.prenom1 || 'Moi').slice(0, 20), flo: String(corps.prenom2 || 'Ma moitié').slice(0, 20) }, agendas: {} };
    for (let i = 1; i <= 6; i++) init.agenda.agendas['GOOGLE_ICS' + i] = 'nous';
    init.maison = { lumieres: [], modes: ['special.tout_eteindre'], noms: {} };
    init.message = '';
    await env.REGLAGES.put('reglages:' + c.id, JSON.stringify({ reglages: nettoyerReglages(init), maj: Date.now() }));
    return { ok: true, cadre: vueCadre(c, true) };
  }
  if (corps.id === 'principal' && corps.action === 'cles') { await codePrincipal(env, true); return { ok: true }; }
  const c = L.find(x => x.id === corps.id);
  if (!c) return { ok: false, erreur: 'Cadre introuvable' };
  if (corps.action === 'cles') { c.cle = await codeLibre(env); c.cleAdmin = nouvelleCle(12); await ecrireCadres(env, L); return { ok: true, cadre: vueCadre(c, true) }; }
  if (corps.action === 'supprimer') {
    await ecrireCadres(env, L.filter(x => x.id !== c.id));
    for (const k of ['reglages:' + c.id, 'spotify-moi:' + c.id, 'spotify-flo:' + c.id]) { try { await env.REGLAGES.delete(k); } catch (e) {} }
    delete ETATS[c.id];
    return { ok: true };
  }
  return { ok: false, erreur: 'Action inconnue' };
}
// Essais de code ratés par adresse IP (15 min), pour empêcher de deviner les codes
async function lireEssais(ip) {
  try { const r = await caches.default.match(new Request('https://cache.ecran-salon.local/essais/' + encodeURIComponent(ip))); return r ? parseInt(await r.text(), 10) || 0 : 0; } catch (e) { return 0; }
}
async function noterEssai(ip, n) {
  try { await caches.default.put(new Request('https://cache.ecran-salon.local/essais/' + encodeURIComponent(ip)), new Response(String(n + 1), { headers: { 'Cache-Control': 'max-age=900' } })); } catch (e) {}
}
// Dernière visite de chaque écran (cache, sans écriture dans le KV)
async function noterVisite(cadre) {
  try { await caches.default.put(new Request('https://cache.ecran-salon.local/vu/' + cadre), new Response(String(Date.now()), { headers: { 'Cache-Control': 'max-age=2592000' } })); } catch (e) {}
}
async function lireVisite(cadre) {
  try { const r = await caches.default.match(new Request('https://cache.ecran-salon.local/vu/' + cadre)); return r ? parseInt(await r.text(), 10) : 0; } catch (e) { return 0; }
}

export default {
  async fetch(request, envBrut, ctx) {
    const envBase = await avecApps(envBrut);   // clés Sonos / Spotify du Worker, sinon celles saisies dans l'admin
    let env = envBase;
    const entetes = {
      'Access-Control-Allow-Origin': ORIGINE_AUTORISEE,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    };
    const url = new URL(request.url), chemin = url.pathname.replace(/\/+$/, '') || '/';
    if (request.method === 'OPTIONS') return new Response(null, { headers: entetes });
    try {
      if (chemin === '/spotify/retour') return await retourSpotify(env, url);
      if (chemin === '/sonos/retour') return await retourSonos(env, url);
      if (chemin.indexOf('/m/') === 0) return await suivreLien(envBase, url, request);
      if (chemin === '/transports') {
        // sans code : le cadre principal ; avec le code d'un cadre : ses propres arrêts
        const c = url.searchParams.get('cle'), qui = c ? await identifier(envBase, c, url.searchParams.get('cadre')) : null;
        const cadre = qui ? qui.cadre : 'principal', liste = await arretsDuCadre(envBase, cadre);
        return await avecCache('transports-' + cadre + '-' + liste.map(e => e.id).join('.'), CACHE_SECONDES, () => construire(liste), entetes, ctx);
      }
      // Arrêts suivis par tous les cadres : lu par GitHub (outils/horaires.py) pour calculer les horaires prévus
      if (chemin === '/transports/arrets') {
        const vus = {}, L = ARRETS_PRINCIPAL.slice();
        for (const c of await lireCadres(envBase)) if (c.config && c.config.modules && c.config.modules.transports) L.push(...(c.config.transports || []));
        for (const e of L) vus[e.ligne + '@' + e.stop] = { ligne: e.ligne, stop: e.stop };
        return repondre({ arrets: Object.values(vus) }, 200, entetes);
      }

      // Tout le reste est privé
      const cle = url.searchParams.get('cle') || '';
      if (!env.ECRAN_CLE) return repondre({ erreur: 'ECRAN_CLE manquant dans les réglages du Worker' }, 503, entetes);
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      const essais = await lireEssais(ip);
      if (essais >= 30) return repondre({ erreur: 'Trop d\'essais : réessaie dans 15 minutes' }, 429, entetes);
      const qui = await identifier(envBase, cle, url.searchParams.get('cadre'));
      if (!qui) { ctx.waitUntil(noterEssai(ip, essais)); return repondre({ erreur: 'Code ou clé incorrect' }, 401, entetes); }
      const estSuper = qui.role === 'super', estAdmin = estSuper || qui.role === 'admin';
      env = await envCadre(envBase, qui.cadre);
      if (!env) return repondre({ erreur: 'Cadre introuvable' }, 404, entetes);
      const MOD = env.CADRE_INFO.modules;
      // dernière visite : un écran (ou le cadre principal, dont la clé sert aussi d'admin : il ajoute &ecran=1)
      if ((qui.role === 'ecran' || url.searchParams.get('ecran') === '1') && chemin === '/reglages') ctx.waitUntil(noterVisite(env.CADRE));

      // Gestion des cadres : réservée au super-admin
      if (chemin === '/connexions') return repondre(estAdmin ? { connexions: await bilanConnexions(env) } : { erreur: 'Clé admin requise' }, estAdmin ? 200 : 403, entetes);
      if (chemin === '/apps') {
        if (!estSuper) return repondre({ erreur: 'Réservé à l\'administrateur principal' }, 403, entetes);
        let corps = null;
        if (request.method === 'POST') { try { corps = JSON.parse(await request.text()); } catch (e) { corps = {}; } }
        return repondre(await gererApps(envBrut, corps), 200, entetes);
      }
      if (chemin === '/cadres' && request.method === 'GET') {
        if (!estSuper) return repondre({ erreur: 'Réservé à l\'administrateur principal' }, 403, entetes);
        const L = await lireCadres(envBase), liste = [];
        liste.push({ id: 'principal', nom: envBase.NOM_CADRE || 'Écran du salon', principal: true, cle: await codePrincipal(envBase), lieu: LIEU_PRINCIPAL, modules: { maison: true, musique: true, transports: true, travail: true }, vu: await lireVisite('principal') });
        for (const c of L) liste.push(Object.assign(vueCadre(c, true), { vu: await lireVisite(c.id) }));
        return repondre({ cadres: liste }, 200, entetes);
      }
      if (chemin === '/cadres' && request.method === 'POST') {
        if (!estSuper) return repondre({ erreur: 'Réservé à l\'administrateur principal' }, 403, entetes);
        let corps = {};
        try { corps = JSON.parse(await request.text()); } catch (e) {}
        return repondre(await gererCadres(envBase, corps), 200, entetes);
      }
      // Configuration du cadre (ville, modules, agendas, Home Assistant) : admin de la famille ou super-admin
      if (chemin === '/cadre/config') {
        if (!estAdmin) return repondre({ erreur: 'Clé admin requise' }, 403, entetes);
        if (env.CADRE === 'principal') {
          // le principal garde ses connexions Cloudflare ; l'admin peut ajouter des agendas, et Home Assistant si Cloudflare n'en a pas
          const cp = await configPrincipal(envBase);
          if (request.method === 'POST') {
            let corps = {};
            try { corps = JSON.parse(await request.text()); } catch (e) {}
            const faux = { config: { agendas: cp.agendas || [], ha: cp.ha } };
            appliquerConfig(faux, { agendas: corps.agendas, ha: envBrut.HA_URL ? undefined : corps.ha });
            cp.agendas = faux.config.agendas; if (faux.config.ha) cp.ha = faux.config.ha; else delete cp.ha;
            await envBase.REGLAGES.put('config-principal', JSON.stringify(cp));
            delete ETATS.principal;
          }
          return repondre({ principal: true, nom: env.CADRE_INFO.nom, lieu: LIEU_PRINCIPAL, modules: MOD, cle: await codePrincipal(envBase),
            agendasCloudflare: Object.keys(envBrut).filter(k => /^GOOGLE_ICS\d*$/.test(k) && envBrut[k]).sort(),
            agendas: (cp.agendas || []).map((a, i) => ({ cle: 'GOOGLE_ICS' + (51 + i), nom: a.nom || '', url: masquer(a.url) })),
            ha: envBrut.HA_URL ? { source: 'cloudflare', url: envBrut.HA_URL, token: masquer(envBrut.HA_TOKEN), alerte: envBrut.HA_ALERTE || '' }
              : cp.ha ? { url: cp.ha.url, token: masquer(cp.ha.token), alerte: cp.ha.alerte || '' } : null, transports: [] }, 200, entetes);
        }
        const L = (await lireCadres(envBase)).slice(), c = L.find(x => x.id === env.CADRE);
        if (request.method === 'POST') {
          let corps = {};
          try { corps = JSON.parse(await request.text()); } catch (e) {}
          appliquerConfig(c, corps);
          await ecrireCadres(envBase, L);
          delete ETATS[c.id];
        }
        return repondre(vueCadre(c, estSuper), 200, entetes);
      }
      // Modules désactivés pour ce cadre
      if ((chemin === '/maison' || chemin === '/maison/action' || chemin === '/maison/catalogue' || (chemin === '/vigilance' && !env.MF_VIGILANCE_CLE)) && !env.HA_URL) return repondre({ erreur: 'Home Assistant n\'est pas configuré pour ce cadre', absent: true }, 200, entetes);
      if (chemin === '/musique/lien') return repondre(await lienConnexion(envBase, env.CADRE), 200, entetes);
      // pas encore de source de musique : l'écran affiche les QR codes pour connecter Sonos ou Spotify
      if (chemin.indexOf('/musique') === 0 && !sourceMusique(env)) return repondre({ erreur: 'Aucune musique connectée pour ce cadre', absent: true, connecter: { sonos: !!env.SONOS_ID, spotify: !!env.SPOTIFY_ID }, lecteurs: [], favoris: [], comptes: [] }, 200, entetes);
      if (chemin === '/trajet' && !MOD.travail) return repondre({ trouve: false, erreur: 'Module travail désactivé' }, 200, entetes);

      if (chemin === '/trajet') return repondre(await construireTrajet(url.searchParams.get('lieu') || '', url.searchParams.get('adresse') || '', url.searchParams.get('arrivee') || '', env).catch(e => ({ trouve: false, erreur: String(e.message || e) })), 200, entetes);
      if (chemin === '/agenda/lien') return repondre(await lienConnexion(envBase, env.CADRE), 200, entetes);
      // pas encore d'agenda : l'écran affiche un QR code pour en ajouter un depuis le téléphone
      if (chemin === '/agenda' && !Object.keys(env).some(k => /^GOOGLE_ICS\d*$/.test(k) && env[k])) return repondre({ erreur: 'Aucun agenda', absent: true, evenements: [], anniversaires: [], travail: [], agendas: [] }, 200, entetes);
      if (chemin === '/agenda') return await avecCache('agenda-' + env.CADRE, 600, () => construireAgenda(env), entetes, ctx);
      if (chemin === '/maison') return repondre(await construireMaison(env), 200, entetes);
      if (chemin === '/spotify/connexion') return estAdmin ? await connexionSpotify(env, url) : repondre({ erreur: 'Clé admin requise' }, 403, entetes);
      if (chemin === '/sonos/connexion') return estAdmin ? await connexionSonos(env) : repondre({ erreur: 'Clé admin requise' }, 403, entetes);
      if (chemin === '/sonos/deconnexion' && request.method === 'POST') return repondre(estAdmin ? await deconnexionSonos(env) : { erreur: 'Clé admin requise' }, estAdmin ? 200 : 403, entetes);
      if (chemin === '/musique') {
        const src = sourceMusique(env);
        if (src === 'sonos') {
          // compte Sonos connecté mais sans enceintes : on le dit, et on repropose les QR codes (autre compte, ou Spotify)
          const s = await construireSonos(env).catch(e => ({ erreurSonos: String(e && e.message || e) }));
          // Sonos sans enceinte mais Spotify connecté : on bascule sur Spotify
          if (s.erreurSonos && !/429/.test(s.erreurSonos) && env.CADRE_INFO && env.CADRE_INFO.spotify && env.SPOTIFY_ID) {
            const sp = await construireSpotify(env).catch(() => null);
            // seulement si Spotify voit au moins une enceinte (sinon on garderait un écran vide en cachant l'erreur Sonos)
            if (sp && sp.lecteurs && sp.lecteurs.length) return repondre(await avecDerniere(env, Object.assign(sp, { erreurSonos: s.erreurSonos })), 200, entetes);
          }
          // quota Sonos atteint : on montre au moins ce que joue le compte Spotify (titre, pochette, progression)
          if (s.erreurSonos && /429/.test(s.erreurSonos) && env.CADRE_INFO && env.CADRE_INFO.spotify && env.SPOTIFY_ID) {
            const sp = await construireSpotify(env, true).catch(() => null);
            if (sp && sp.lecteurs && sp.lecteurs.some(l => l.etat !== 'idle')) return repondre(await avecDerniere(env, Object.assign(sp, { erreurSonos: s.erreurSonos })), 200, entetes);
          }
          if (s.erreurSonos) return repondre({ erreur: s.erreurSonos, absent: true, alerte: /429/.test(s.erreurSonos) ? 'Sonos limite le nombre de demandes par jour et le cadre a dépassé cette limite : la musique revient toute seule dès que Sonos la remet à zéro.' : /Aucun système/.test(s.erreurSonos) ? 'Le compte Sonos connecté n\'a aucune enceinte. Scanne le code Sonos et connecte-toi avec le compte qui gère les enceintes de la maison.' : 'Sonos ne répond pas : ' + s.erreurSonos,
            connecter: { sonos: !!env.SONOS_ID, spotify: !!env.SPOTIFY_ID }, lecteurs: [], favoris: [], comptes: [] }, 200, entetes);
          return repondre(await avecDerniere(env, s), 200, entetes);
        }
        return repondre(await avecDerniere(env, await (src === 'spotify' ? construireSpotify(env) : construireMusique(env))), 200, entetes);
      }
      if (chemin === '/musique/file') {
        const F = await fileSpotify(env, url.searchParams.get('compte') || '');
        // Sonos qui ne passe pas par Spotify Connect : Spotify ne voit pas la file, Sonos donne au moins le titre suivant
        if (!F.file.length && sourceMusique(env) === 'sonos') {
          const S = await construireSonos(env).catch(() => null), L = S && S.lecteurs.find(l => l.etat === 'playing' && l.suivant && !l.partout) || S && S.lecteurs.find(l => l.etat === 'playing' && l.suivant);
          if (L) {
            const s = Object.assign({}, L.suivant);
            if (!s.image && env.SPOTIFY_ID) s.image = await pochetteSpotify(env, s.artiste + '|' + s.titre).catch(() => null);
            return repondre({ source: 'sonos', courant: L.titre, file: [s] }, 200, entetes);
          }
        }
        return repondre(F, 200, entetes);
      }
      if (chemin === '/musique/pochette') return await pochetteMusique(env, url.searchParams.get('id') || '', url.searchParams.get('v') || '');
      if (chemin === '/musique/action' && request.method === 'POST') {
        let corps = {};
        try { corps = JSON.parse(await request.text()); } catch (e) {}
        const cible = String(corps.id || '');
        // Passer directement à un titre de la file d'attente : « suivant » n fois sur le compte Spotify qui joue
        if (corps.action === 'file') {
          const n = Math.min(7, Math.max(1, parseInt(corps.n, 10) || 1)), F = await fileSpotify(env, corps.compte || '');
          let ok = false, erreur = '';
          if (F.compte) {
            ok = true;
            for (let i = 0; i < n && ok; i++) {
              const r = await spotify(env, F.compte, '/me/player/next', { method: 'POST' });
              ok = !!(r && (r.ok || r.status === 204));
              if (!ok) erreur = r ? 'Spotify a refusé (' + r.status + ')' : 'Spotify ne répond pas';
              if (i < n - 1 && ok) await attendre(450);
            }
          }
          // Spotify refuse ou ne voit rien : on passe les titres par Home Assistant sur l'enceinte qui joue
          // enceinte Sonos (Spotify n'a pas le droit de la piloter) : on passe les titres par Sonos
          if (!ok && /^sonos:/.test(cible)) {
            ok = true;
            for (let i = 0; i < n && ok; i++) { const r = await actionSonos(env, { action: 'suivant', id: cible }); ok = !!(r && r.ok); if (i < n - 1 && ok) await attendre(600); }
            if (ok) erreur = ''; else if (!erreur) erreur = 'L\'enceinte n\'a pas changé de titre';
          }
          if (!ok && /^media_player\./.test(cible)) {
            ok = true;
            for (let i = 0; i < n && ok; i++) { const r = await actionMusique(env, { action: 'suivant', id: cible }); ok = !!(r && r.ok); if (i < n - 1 && ok) await attendre(700); }
            if (!ok && !erreur) erreur = 'L\'enceinte n\'a pas changé de titre';
          }
          if (!ok && !erreur) erreur = 'Rien ne joue sur Spotify';
          E(env).FILE_MEMO = null; E(env).MUSIQUE_MEMO = null;
          return repondre(ok ? { ok } : { ok, erreur }, 200, entetes);
        }
        const rep = await (/^sonos:/.test(cible) ? actionSonos(env, corps) : /^spotify:/.test(cible) ? actionSpotify(env, corps) : actionMusique(env, corps));
        if (rep && rep.ok !== false && (corps.action === 'playlist' || corps.action === 'radio')) await noterDerniere(env, corps).catch(() => null);
        return repondre(rep, 200, entetes);
      }
      if (chemin === '/cinema') return await avecCache('cinema', 7200, () => construireCinema(env), entetes, ctx);
      if (chemin === '/cinema/affiche') return await afficheCinema(url.searchParams.get('src') || '');
      if (chemin === '/vigilance') return await avecCache('vigilance-' + env.CADRE, 300, async () => {
        // Météo-France en direct si la clé est là (repli sur Home Assistant en cas d'échec)
        if (env.MF_VIGILANCE_CLE) { try { return await construireVigilanceMF(env); } catch (e) { if (!env.HA_URL) return { maj: Date.now(), trouve: false, erreur: String(e.message || e) }; } }
        return construireVigilance(env);
      }, entetes, ctx);
      if (chemin === '/maison/action' && request.method === 'POST') {
        let corps = {};
        try { corps = JSON.parse(await request.text()); } catch (e) {}
        E(env).MAISON_MEMO = null;
        return repondre(await actionMaison(env, corps), 200, entetes);
      }
      if (chemin === '/reglages' && request.method === 'GET') {
        const R = await lireReglages(env);
        return repondre({ reglages: R.reglages, maj: R.maj, stockage: R.stockage, admin: estAdmin, super: estSuper, cadre: { id: env.CADRE, nom: env.CADRE_INFO.nom, lieu: env.CADRE_INFO.lieu, modules: MOD, ha: !!env.HA_URL, vigilance: !!(env.MF_VIGILANCE_CLE || env.HA_URL), sonos: avecSonos(env), sonosConfigure: !!env.SONOS_ID, musique: sourceMusique(env) } }, 200, entetes);
      }
      // Réservé à l'admin
      if (chemin === '/reglages' && request.method === 'POST') {
        if (!estAdmin) return repondre({ erreur: 'Clé admin requise' }, 403, entetes);
        let corps = null;
        try { corps = JSON.parse(await request.text()); } catch (e) {}
        if (!corps) return repondre({ erreur: 'Réglages illisibles' }, 400, entetes);
        const R = await ecrireReglages(env, corps);
        return repondre({ ok: true, reglages: R.reglages, maj: R.maj }, 200, entetes);
      }
      if (chemin === '/maison/catalogue') {
        if (!estAdmin) return repondre({ erreur: 'Clé admin requise' }, 403, entetes);
        return repondre(await catalogueMaison(env), 200, entetes);
      }
      return repondre({ ok: true, adresses: ['/transports', '/agenda', '/maison', '/musique', '/vigilance', '/reglages'] }, 200, entetes);
    } catch (e) {
      return repondre({ erreur: String(e.message || e) }, 502, entetes);
    }
  }
};
