/* ========== Gerenciamento de Estado (localStorage) ========== */

import { STORAGE_KEY, uid, inferCategoryFromText } from './utils.js';
import { DEFAULT_CATEGORIES, BUILTIN_CHALLENGES, BUILTIN_PUBLIC_CHALLENGES } from './data.js';

export let state = {
  players: [],
  categories: [],
  challenges: [],
  publicChallenges: [],
  nextActorIndex: 0,
  currentCategoryIndex: 0,
  categoryDecks: {},
  publicDeck: { w1: [], w2: [] },
  gameMode: 'solo',       // 'solo' | 'public'
  challengesScope: 'solo', // 'solo' | 'public'
  // Timer config
  timerEnabled: false,
  timerInPublic: false,
  timerMinutes: 1,
  timerSeconds: 0,
  selectedToys: [],
  publicNoticeAccepted: false,
  seenHowTo: false,
  // Versão do formato de estado, usada para migrações pontuais.
  stateVersion: 2,
  // Textos de desafios padrão removidos/editados pelo usuário.
  // Evita que o merge com os builtins os recrie no próximo carregamento.
  deletedBuiltinSolo: [],
  deletedBuiltinPublic: []
};

export function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function mergeChallenges(existingList, builtins, withCategory, deletedTexts = []) {
  if (!Array.isArray(existingList)) existingList = [];

  const deleted = new Set(
    (Array.isArray(deletedTexts) ? deletedTexts : [])
      .map(t => (t || '').trim())
      .filter(Boolean)
  );

  if (!existingList.length) {
    return builtins
      .filter(c => !deleted.has((c.text || '').trim()))
      .map(c => {
        const weight = (typeof c.weight !== 'undefined') ? c.weight : 2;
        if (withCategory) {
          const inferred = inferCategoryFromText(c.text);
          const category = c.category || inferred || DEFAULT_CATEGORIES[1];
          return Object.assign({ id: uid('c'), allowSelf: !!c.allowSelf }, c, { category, weight });
        }
        return Object.assign({ id: uid('pc') }, c, { weight });
      });
  }

  const mapTextToIndex = new Map();
  existingList.forEach((c, i) => mapTextToIndex.set((c.text || '').trim(), i));

  builtins.forEach(b => {
    const t = (b.text || '').trim();
    if (!t || deleted.has(t)) return;

    if (mapTextToIndex.has(t)) {
      const idx = mapTextToIndex.get(t);
      const exist = existingList[idx];
      // Preenche apenas o que estiver faltando. Assim, edições feitas pelo
      // usuário em desafios padrão não são sobrescritas no próximo load.
      if (!exist.actorGender) exist.actorGender = b.actorGender || 'any';
      if (!exist.targetGender) exist.targetGender = b.targetGender || 'any';
      if (typeof exist.weight === 'undefined') exist.weight = (typeof b.weight !== 'undefined') ? b.weight : 2;
      if (withCategory && (!exist.category || !exist.category.length)) {
        exist.category = inferCategoryFromText(exist.text) || (b.category || DEFAULT_CATEGORIES[1]);
      }
    } else {
      const weight = (typeof b.weight !== 'undefined') ? b.weight : 2;
      if (withCategory) {
        const inferred = inferCategoryFromText(b.text);
        const category = b.category || inferred || DEFAULT_CATEGORIES[1];
        existingList.push(Object.assign({ id: uid('c'), allowSelf: false }, b, { category, weight }));
      } else {
        existingList.push(Object.assign({ id: uid('pc') }, b, { weight }));
      }
    }
  });

  return existingList;
}

/** Marca um texto de desafio padrão como removido, para não ressuscitar no merge. */
export function markBuiltinDeleted(text, isPublic = false) {
  const t = (text || '').trim();
  if (!t) return;

  const builtins = isPublic ? BUILTIN_PUBLIC_CHALLENGES : BUILTIN_CHALLENGES;
  if (!builtins.some(b => (b.text || '').trim() === t)) return;

  const arr = isPublic ? state.deletedBuiltinPublic : state.deletedBuiltinSolo;
  if (!arr.includes(t)) arr.push(t);
}

/** Marca como removidos todos os builtins ausentes de uma lista importada. */
export function markBuiltinsDeletedNotIn(texts, isPublic = false) {
  const present = new Set(
    (Array.isArray(texts) ? texts : [])
      .map(t => (t || '').trim())
      .filter(Boolean)
  );
  const builtins = isPublic ? BUILTIN_PUBLIC_CHALLENGES : BUILTIN_CHALLENGES;
  const arr = isPublic ? state.deletedBuiltinPublic : state.deletedBuiltinSolo;

  builtins.forEach(b => {
    const t = (b.text || '').trim();
    if (t && !present.has(t) && !arr.includes(t)) arr.push(t);
  });
}

/**
 * Inicializa o estado a partir do localStorage, mesclando com os desafios builtin.
 * Deve ser chamado uma vez na inicialização do app.
 */
export function initState() {
  const s = localStorage.getItem(STORAGE_KEY);
  if (s) {
    try {
      const parsed = JSON.parse(s);
      Object.assign(state, parsed);
      if (typeof state.timerEnabled === 'undefined') state.timerEnabled = false;
      if (typeof state.timerInPublic === 'undefined') state.timerInPublic = false;
      if (typeof state.timerMinutes === 'undefined') state.timerMinutes = 1;
      if (typeof state.timerSeconds === 'undefined') state.timerSeconds = 0;
      if (!Array.isArray(state.publicChallenges)) state.publicChallenges = [];
      if (!state.publicDeck || typeof state.publicDeck !== 'object') state.publicDeck = { w1: [], w2: [] };
      if (!state.gameMode) state.gameMode = 'solo';
      if (!state.challengesScope) state.challengesScope = 'solo';
      if (!Array.isArray(state.selectedToys)) state.selectedToys = [];
      if (typeof state.publicNoticeAccepted === 'undefined') state.publicNoticeAccepted = false;
      if (typeof state.seenHowTo === 'undefined') state.seenHowTo = false;
      if (!Array.isArray(state.deletedBuiltinSolo)) state.deletedBuiltinSolo = [];
      if (!Array.isArray(state.deletedBuiltinPublic)) state.deletedBuiltinPublic = [];
      // Migração: versões antigas iniciavam com o cronômetro ligado por padrão.
      // A partir da v2 ele só é ativado manualmente nas configurações.
      if (!state.stateVersion || state.stateVersion < 2) {
        state.timerEnabled = false;
        state.stateVersion = 2;
      }
    } catch (e) {
      state.players = [];
      state.categories = DEFAULT_CATEGORIES.slice();
      state.challenges = [];
      state.publicChallenges = [];
      state.nextActorIndex = 0;
      state.currentCategoryIndex = 0;
      state.categoryDecks = {};
      state.publicDeck = { w1: [], w2: [] };
      state.selectedToys = [];
      state.publicNoticeAccepted = false;
      state.seenHowTo = false;
      state.timerEnabled = false;
      state.timerInPublic = false;
      state.stateVersion = 2;
      state.deletedBuiltinSolo = [];
      state.deletedBuiltinPublic = [];
    }
  }

  // Garante que as categorias existam
  if (!state.categories || !state.categories.length) {
    state.categories = DEFAULT_CATEGORIES.slice();
  }

  state.challenges = mergeChallenges(state.challenges, BUILTIN_CHALLENGES, true, state.deletedBuiltinSolo);
  state.publicChallenges = mergeChallenges(state.publicChallenges, BUILTIN_PUBLIC_CHALLENGES, false, state.deletedBuiltinPublic);
  saveState();
}
