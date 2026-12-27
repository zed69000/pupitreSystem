// Prises alternées : chaque coup prend l'enregistrement suivant ; le joueur aussi ; les instruments d'un autre morceau quittent la mémoire
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOYAU, Pupitre } from '../src/pupitre.js';
import { Banques, emballer } from '../src/pupitre-banques.js';

const SR = 44100, ton = n => Int16Array.from({ length: 2000 }, () => n), zone = (s, tours) => ({ lo: 0, hi: 127, vlo: 0, vhi: 127, root: 60, cents: 0, echelle: 100, sr: SR, s, bA: -1, bB: -1, mode: 0, att: 0, dec: 0.001, sus: 1, rel: 0.01, gain: 1, pan: 0, fc: 20000, excl: 0, touche: -1, ...(tours ? { tour: s, tours } : {}) });
const jeu = tours => ({ nom: 't', gain: 1, zones: [0, 1, 2].map(s => zone(s, tours)), ech: [ton(4000), ton(8000), ton(16000)] });
const P = { bpm: 120, humain: 0, salle: { niveau: 0 }, instruments: { a: { type: 'ech', ech: 'x', note: 60, verb: 0, vol: 0.5, courbe: 0, dynamique: 0, desaccord: 0 } }, sections: { A: { mesures: 1, notes: [0, 4, 8, 12].map(p => ['a', 0, p, 60, 1, 1]) } }, forme: ['A'] };
const niveaux = (K, Q) => { const r = K.rendre(Q, 'A', 'tout', SR); return [0, 1, 2, 3].map(i => Math.abs(r.L[Math.round(i * 0.5 * SR) + 900] || 0)); };

test('quatre coups : prises 1, 2, 3, puis de nouveau 1', () => {
  const K = NOYAU(); K.poserJeu('x', jeu(3)); const n = niveaux(K, P);
  assert.ok(n[1] / n[0] > 1.8 && n[1] / n[0] < 2.2, 'deuxième prise'); assert.ok(n[2] / n[0] > 3.6 && n[2] / n[0] < 4.4, 'troisième prise'); assert.ok(Math.abs(n[3] / n[0] - 1) < 0.1, 'retour à la première');
});
test('note du joueur : la prise demandée est jouée, et sa clé la distingue', () => {
  const K = NOYAU(); K.poserJeu('x', jeu(3)); const v = p => { const r = K.rendre(K.partitionNote(P, 'a', 60, 1, 1, p), 'n', '*', SR); return Math.abs(r.L[900]); };
  assert.ok(v(1) / v(0) > 1.8 && v(2) / v(0) > 3.6); assert.equal(K.cleNote('a', 60, 1, 1), K.cleNote('a', 60, 1, 1, 0)); assert.notEqual(K.cleNote('a', 60, 1, 1, 1), K.cleNote('a', 60, 1, 1, 0));
});
test('garder : les instruments du morceau précédent sont retirés', async () => {
  const la = new Map(), B = new Banques({ reel: {}, banque: (k, j) => j ? la.set(k, 1) : la.delete(k), associer() {} }); B.source = { jeu: async () => jeu(3) };
  const Q = (b, p) => ({ instruments: { i: { type: 'ech', banque: b, prog: p } }, sections: {} }), o = { niveaux: false, garder: b => b < 200 };
  await B.equiper(Q(0, 5), o); await B.equiper(Q(201, 1), o); await B.equiper(Q(202, 1), o);
  assert.deepEqual([...la.keys()], ['gm:0:5', 'gm:202:1']); assert.equal(B.etat.jeux, 2); assert.ok(emballer(jeu(3)).byteLength > 0);
});
test('deux chargements croisés : le premier est rejeté, le second aboutit, personne n\'attend pour toujours', async () => {
  const Pp = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }), nd = x => Object.assign({ connect(n) { return n; }, disconnect() {} }, x);
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', destination: nd({}), resume() {}, createGain: () => nd({ gain: Pp() }), createDynamicsCompressor: () => nd({ threshold: Pp(), knee: Pp(), ratio: Pp(), attack: Pp(), release: Pp() }), createBuffer: (c, n, sr) => ({ duration: n / sr, copyToChannel() {} }) };
  const Q = n => ({ bpm: 120, salle: { niveau: 0 }, instruments: { k: { type: 'kick' } }, sections: { A: { mesures: n, notes: [['k', 0, 0, 36, 1, 1]] }, B: { mesures: n, notes: [['k', 0, 4, 36, 1, 1]] } }, forme: ['A', 'B'] });
  for (const qualite of ['haute', 'auto']) {      // « auto » mesure d'abord la vitesse : les deux chargements se croisent aussi pendant la mesure
    const p = new Pupitre(ctx, { workers: 0 }), fin = c => Promise.race([c.then(() => 'prêt', e => e.message), new Promise(r => setTimeout(r, 8000, 'bloqué').unref())]);
    const a = fin(p.charger(Q(1), { qualite })); if (qualite === 'haute') await null; await null; const b = fin(p.charger(Q(2), { qualite }));
    assert.deepEqual([await a, await b], ['remplacé', 'prêt'], qualite);
  }
});
