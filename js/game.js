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

function playersCompatible(actor, target) {
  if (!actor || !target) return false;
  if (actor.id === target.id) return false;
  if (actor.orientation === 'hetero') return !!actor.gender && !!target.gender && actor.gender !== target.gender;
  if (actor.orientation === 'homo') return !!actor.gender && !!target.gender && actor.gender === target.gender;
  return true; // bi/indefinido
}

function pairOrientationCompatible(a, b) {
  return playersCompatible(a, b) && playersCompatible(b, a);
}

function challengeParticipantCount(ch) {
  const explicit = Number(ch?.participantCount);
  if (explicit === 3) return 3;
  const text = String(ch?.text || '');
  if (text.includes('{player2}')) return 3;
  return 2;
}

function hasRequiredToys(ch, isPublic) {
  if (isPublic || !Array.isArray(ch.toys) || ch.toys.length === 0) return true;
  const availToys = Array.isArray(state.selectedToys) ? state.selectedToys : [];
  return ch.toys.every(t => availToys.includes(t));
}

function isAnalChallenge(ch) {
  if (!ch) return false;
  if (ch.anal) return true;
  const text = String(ch.text || '').toLowerCase();
  return /\b(cu|ânus|anus|anal|plug)\b/i.test(text);
}

/**
 * Verifica se um desafio é compatível com ator e alvo(s).
 * Para desafios de 3 pessoas, target2 é obrigatório.
 */
export function challengeCompatible(ch, actor, target, target2 = null, isPublic = false) {
  const count = challengeParticipantCount(ch);

  if (ch.actorGender && ch.actorGender !== 'any' && ch.actorGender !== actor.gender) return false;
  if (ch.targetGender && ch.targetGender !== 'any' && ch.targetGender !== target.gender) return false;
  if (!pairOrientationCompatible(actor, target)) return false;

  if (count === 3) {
    if (!target2) return false;
    if (target2.id === actor.id || target2.id === target.id) return false;
    if (ch.target2Gender && ch.target2Gender !== 'any' && ch.target2Gender !== target2.gender) return false;
    // Respeita orientação/sexo nas interações entre os envolvidos (3 pessoas).
    if (!pairOrientationCompatible(actor, target2)) return false;
    if (!pairOrientationCompatible(target, target2)) return false;
  } else {
    if (target2) return false; // caminho 2p não deve carregar alvo2
  }

  if (!isPublic && !state.allowAnal && isAnalChallenge(ch)) return false;
  if (!hasRequiredToys(ch, isPublic)) return false;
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

function pickTargetsForChallenge(ch, actor, activePlayers) {
  const count = challengeParticipantCount(ch);
  const others = activePlayers.filter(p => p.id !== actor.id);
  const targets1 = others.filter(p => {
    if (ch.targetGender && ch.targetGender !== 'any' && ch.targetGender !== p.gender) return false;
    return pairOrientationCompatible(actor, p);
  });
  if (!targets1.length) return null;

  if (count === 2) {
    return { target: rand(targets1), target2: null };
  }

  // 3 pessoas: escolhe alvo1 e depois alvo2 válido/distinto.
  // Exige compatibilidade de orientação/sexo entre todos os envolvidos.
  const t1Options = shuffle(targets1);
  for (const t1 of t1Options) {
    const targets2 = others.filter(p => {
      if (p.id === t1.id) return false;
      if (ch.target2Gender && ch.target2Gender !== 'any' && ch.target2Gender !== p.gender) return false;
      if (!pairOrientationCompatible(actor, p)) return false;
      if (!pairOrientationCompatible(t1, p)) return false;
      return true;
    });
    if (targets2.length) {
      return { target: t1, target2: rand(targets2) };
    }
  }
  return null;
}

function popCompatibleFromPool(poolArr, sourceList, actor, activePlayers, isPublic) {
  if (!Array.isArray(poolArr)) return null;
  for (let i = 0; i < poolArr.length; i++) {
    const cid = poolArr[i];
    const ch = sourceList.find(x => x.id === cid);
    if (!ch) continue;
    const picked = pickTargetsForChallenge(ch, actor, activePlayers);
    if (!picked) continue;
    if (challengeCompatible(ch, actor, picked.target, picked.target2, isPublic)) {
      poolArr.splice(i, 1);
      return { challenge: ch, target: picked.target, target2: picked.target2 };
    }
  }
  return null;
}

/**
 * Sorteia uma rodada (ator + alvo(s) + desafio) de acordo com o modo ativo (solo ou public).
 * Prioriza desafios de peso 1 (w1) antes dos de peso 2 (w2).
 * Suporta desafios de 2 ou 3 pessoas (máx. 3 no desafio, mesmo com mais jogadores ativos).
 * Retorna { actor, target, target2, challenge } ou null se não encontrar combinação válida.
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

    const sourceList = isPublic ? state.publicChallenges : state.challenges;
    const deck = isPublic ? state.publicDeck : state.categoryDecks[deckKey];

    let chosen = popCompatibleFromPool(deck?.w1, sourceList, actor, activePlayers, isPublic);
    if (!chosen) {
      chosen = popCompatibleFromPool(deck?.w2, sourceList, actor, activePlayers, isPublic);
    }

    if (!chosen && isPublic) {
      initPublicDeck();
      chosen = popCompatibleFromPool(state.publicDeck.w1, sourceList, actor, activePlayers, true)
        || popCompatibleFromPool(state.publicDeck.w2, sourceList, actor, activePlayers, true);
    }

    if (!chosen) {
      const pool = (sourceList || []).filter(ch => {
        if (!isPublic && (ch.category || '') !== currentCategory) return false;
        const picked = pickTargetsForChallenge(ch, actor, activePlayers);
        if (!picked) return false;
        return challengeCompatible(ch, actor, picked.target, picked.target2, isPublic);
      });
      if (pool.length) {
        const challenge = rand(pool);
        const picked = pickTargetsForChallenge(challenge, actor, activePlayers);
        if (picked) chosen = { challenge, target: picked.target, target2: picked.target2 };
      }
    }

    if (chosen) {
      state.nextActorIndex = (idx + 1) % total;
      saveState();
      return { actor, target: chosen.target, target2: chosen.target2 || null, challenge: chosen.challenge };
    }
  }

  return null;
}
