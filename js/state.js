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
  timerEnabled: true,
  timerMinutes: 1,
  timerSeconds: 0,
  selectedToys: []
};

export function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function mergeChallenges(existingList, builtins, withCategory) {
  if (!existingList.length) {
    return builtins.map(c => {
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
    if (!t) return;

    if (mapTextToIndex.has(t)) {
      const idx = mapTextToIndex.get(t);
      const exist = existingList[idx];
      if ((exist.actorGender || 'any') !== (b.actorGender || 'any') || (exist.targetGender || 'any') !== (b.targetGender || 'any')) {
        exist.actorGender = b.actorGender || exist.actorGender || 'any';
        exist.targetGender = b.targetGender || exist.targetGender || 'any';
      }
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
      if (typeof state.timerEnabled === 'undefined') state.timerEnabled = true;
      if (typeof state.timerMinutes === 'undefined') state.timerMinutes = 1;
      if (typeof state.timerSeconds === 'undefined') state.timerSeconds = 0;
      if (!Array.isArray(state.publicChallenges)) state.publicChallenges = [];
      if (!state.publicDeck || typeof state.publicDeck !== 'object') state.publicDeck = { w1: [], w2: [] };
      if (!state.gameMode) state.gameMode = 'solo';
      if (!state.challengesScope) state.challengesScope = 'solo';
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
    }
  }

  // Garante que as categorias existam
  if (!state.categories || !state.categories.length) {
    state.categories = DEFAULT_CATEGORIES.slice();
  }

  state.challenges = mergeChallenges(state.challenges, BUILTIN_CHALLENGES, true);
  state.publicChallenges = mergeChallenges(state.publicChallenges, BUILTIN_PUBLIC_CHALLENGES, false);
  saveState();
}
