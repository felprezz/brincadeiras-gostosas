/* ========== Lógica do Jogo (sorteio, compatibilidade, decks) ========== */

import { shuffle } from './utils.js';
import { state, saveState } from './state.js';

/* Helper: elemento aleatório de um array */
function rand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Retorna os alvos elegíveis para um dado ator,
 * filtrando por orientação sexual.
 */
export function eligibleTargets(actor) {
  const others = state.players.filter(p => p.active && p.id !== actor.id);
  if (actor.orientation === 'hetero') return others.filter(o => o.gender && o.gender !== actor.gender);
  if (actor.orientation === 'homo') return others.filter(o => o.gender && o.gender === actor.gender);
  return others;
}

/**
 * Verifica se um desafio é compatível com ator e alvo.
 */
export function challengeCompatible(ch, actor, target, isPublic = false) {
  if (ch.actorGender && ch.actorGender !== 'any' && ch.actorGender !== actor.gender) return false;
  if (ch.targetGender && ch.targetGender !== 'any' && ch.targetGender !== target.gender) return false;
  if (isPublic || !ch.allowSelf) {
    if (actor.id === target.id) return false;
  }

  if (!isPublic && Array.isArray(ch.toys) && ch.toys.length > 0) {
    const availToys = Array.isArray(state.selectedToys) ? state.selectedToys : [];
    for (let i = 0; i < ch.toys.length; i++) {
      if (!availToys.includes(ch.toys[i])) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Inicializa o deck (baralho embaralhado) para uma categoria (modo a sós).
 * Separa desafios por peso (w1 = prioridade, w2 = normal).
 */
export function initDeckForCategory(cat) {
  if (!cat) return;
  const key = String(cat);
  const allInCategory = state.challenges.filter(c => (c.category || state.categories[0]) === cat);
  const w1 = allInCategory.filter(c => Number(c.weight) === 1).map(c => c.id);
  const w2 = allInCategory.filter(c => Number(c.weight) !== 1).map(c => c.id);
  state.categoryDecks[key] = {
    w1: shuffle(w1),
    w2: shuffle(w2),
  };
  saveState();
}

/**
 * Inicializa o deck único para o modo em público.
 */
export function initPublicDeck() {
  const w1 = state.publicChallenges.filter(c => Number(c.weight) === 1).map(c => c.id);
  const w2 = state.publicChallenges.filter(c => Number(c.weight) !== 1).map(c => c.id);
  state.publicDeck = {
    w1: shuffle(w1),
    w2: shuffle(w2),
  };
  saveState();
}

function popCompatibleFromPool(poolArr, sourceList, actor, target, isPublic) {
  if (!Array.isArray(poolArr)) return null;
  for (let i = 0; i < poolArr.length; i++) {
    const cid = poolArr[i];
    const ch = sourceList.find(x => x.id === cid);
    if (!ch) continue;
    if (challengeCompatible(ch, actor, target, isPublic)) {
      poolArr.splice(i, 1);
      return ch;
    }
  }
  return null;
}

/**
 * Sorteia uma rodada (ator + alvo + desafio) de acordo com o modo ativo (solo ou public).
 * Prioriza desafios de peso 1 (w1) antes dos de peso 2 (w2).
 * Retorna { actor, target, challenge } ou null se não encontrar combinação válida.
 */
export function pickRound() {
  const activePlayers = state.players.filter(p => p.active);
  if (activePlayers.length < 2) return null;

  const total = state.players.length;
  if (total === 0) return null;

  const isPublic = state.gameMode === 'public';
  let start = (typeof state.nextActorIndex === 'number') ? state.nextActorIndex % total : 0;

  let currentCategory = null;
  let deckKey = null;

  if (isPublic) {
    if (!state.publicDeck || (!state.publicDeck.w1.length && !state.publicDeck.w2.length)) {
      initPublicDeck();
    }
  } else {
    currentCategory = state.categories[state.currentCategoryIndex];
    if (!currentCategory) return null;
    deckKey = String(currentCategory);
    if (!state.categoryDecks[deckKey]) {
      initDeckForCategory(currentCategory);
    }
  }

  for (let trial = 0; trial < total; trial++) {
    const idx = (start + trial) % total;
    const actor = state.players[idx];
    if (!actor || !actor.active) continue;

    const targets = eligibleTargets(actor);
    if (!targets.length) continue;

    const target = rand(targets);
    const sourceList = isPublic ? state.publicChallenges : state.challenges;
    const deck = isPublic ? state.publicDeck : state.categoryDecks[deckKey];

    let chosen = popCompatibleFromPool(deck?.w1, sourceList, actor, target, isPublic);
    if (!chosen) {
      chosen = popCompatibleFromPool(deck?.w2, sourceList, actor, target, isPublic);
    }

    if (!chosen && isPublic) {
      initPublicDeck();
      chosen = popCompatibleFromPool(state.publicDeck.w1, sourceList, actor, target, true)
        || popCompatibleFromPool(state.publicDeck.w2, sourceList, actor, target, true);
    }

    if (!chosen) {
      const pool = sourceList.filter(ch =>
        (isPublic || (ch.category || '') === currentCategory) && challengeCompatible(ch, actor, target, isPublic)
      );
      if (pool.length) chosen = rand(pool);
    }

    if (chosen) {
      state.nextActorIndex = (idx + 1) % total;
      saveState();
      return { actor, target, challenge: chosen };
    }
  }

  return null;
}
