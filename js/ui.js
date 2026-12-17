/* ========== UI: Renderização, Modais, Navegação ========== */

import { escapeHtml, uid, insertAtCursor, unifyArticlesForPlayerPlaceholders, TOY_OPTIONS } from './utils.js';
import { DEFAULT_CATEGORIES } from './data.js';
import { state, saveState, markBuiltinDeleted } from './state.js';
import { challengeCompatible } from './game.js';

/* ---------- Referências DOM ---------- */
const screens = {
  home: document.getElementById('screenHome'),
  play: document.getElementById('screenPlay'),
  config: document.getElementById('screenConfig'),
  challenges: document.getElementById('screenChallenges'),
  categories: document.getElementById('screenCategories'),
  timerSettings: document.getElementById('screenTimerSettings') // New timer screen
};

const btnBack = document.getElementById('btnBack');
const nextLevelBar = document.getElementById('nextLevelBar');
const currentCategoryPillWrap = document.getElementById('currentCategoryPillWrap');
const challengesScreenTitle = document.getElementById('challengesScreenTitle');
const challengeCategoryFilterWrap = document.getElementById('challengeCategoryFilterWrap');
const overlay = document.getElementById('overlay');
const modal = document.getElementById('modal');
const playersList = document.getElementById('playersList');
const challengesList = document.getElementById('challengesList');
const categoriesList = document.getElementById('categoriesList');
const currentCategoryPill = document.getElementById('currentCategoryPill');
const resultCard = document.getElementById('resultCard');
const resultActor = document.getElementById('resultActor');
const resultChallenge = document.getElementById('resultChallenge');
const revealActorName = document.getElementById('revealActorName');
const btnReveal = document.getElementById('btnReveal');
const publicChallengesNotice = document.getElementById('publicChallengesNotice');

/* ---------- Mapeamento de cores por categoria ----------
   Fria (leve) → Quente (pesado):
   Aquecimento → Amarelo
   Preliminares → Lavender
   Masturbação → Rosé entre lavanda e coral
   Oral → Coral
   Submissão → Laranja-vermelho
   Pesado → Vermelho
*/
const CATEGORY_COLORS = {
  aquecimento:  { color: '#E8E07B', text: '#111114', dim: 'rgba(232, 224, 123, 0.12)', glow: 'rgba(232, 224, 123, 0.15)' },
  preliminares: { color: '#C9B8E8', text: '#111114', dim: 'rgba(201, 184, 232, 0.12)', glow: 'rgba(201, 184, 232, 0.15)' },
  masturbacao:  { color: '#D99DA2', text: '#111114', dim: 'rgba(217, 157, 162, 0.14)', glow: 'rgba(217, 157, 162, 0.15)' },
  oral:         { color: '#E8825C', text: '#111114', dim: 'rgba(232, 130, 92, 0.12)',  glow: 'rgba(232, 130, 92, 0.15)' },
  submissao:    { color: '#E06040', text: '#ffffff', dim: 'rgba(224, 96, 64, 0.12)',   glow: 'rgba(224, 96, 64, 0.15)' },
  pesado:       { color: '#E04040', text: '#ffffff', dim: 'rgba(224, 64, 64, 0.12)',   glow: 'rgba(224, 64, 64, 0.15)' },
};

/** Normaliza nome de categoria para key de lookup */
function normalizeCategoryKey(cat) {
  if (!cat) return 'preliminares';
  const n = cat.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (n.includes('aquecimento')) return 'aquecimento';
  if (n.includes('preliminar')) return 'preliminares';
  if (n.includes('masturba')) return 'masturbacao';
  if (n.includes('oral')) return 'oral';
  if (n.includes('submiss')) return 'submissao';
  if (n.includes('pesado')) return 'pesado';
  return 'preliminares';
}

/** Retorna classe CSS para badge de categoria */
function categoryClass(cat) {
  return 'cat-' + normalizeCategoryKey(cat);
}

/** Retorna as cores de uma categoria */
function getCategoryColors(cat) {
  const key = normalizeCategoryKey(cat);
  return CATEGORY_COLORS[key] || CATEGORY_COLORS.preliminares;
}

/** Retorna label legível para gênero */
function genderLabel(g) {
  if (g === 'M') return '♂';
  if (g === 'F') return '♀';
  return '⚤';
}

/* ---------- Navegação ---------- */
export let historyStack = ['home'];

export function showScreen(name) {
  Object.entries(screens).forEach(([key, s]) => {
    if (!s) return;
    const isActive = key === name;
    s.classList.toggle('active', isActive);
    s.setAttribute('aria-hidden', isActive ? 'false' : 'true');
  });

  // Botão voltar: visível em todas exceto home
  if (name === 'home') {
    btnBack.classList.remove('visible');
  } else {
    btnBack.classList.add('visible');
  }

  const isPublicPlay = name === 'play' && state.gameMode === 'public';

  // Mostra "Próximo nível" e pílula de categoria apenas no modo "a sós"
  nextLevelBar.style.display = (name === 'play' && !isPublicPlay) ? 'flex' : 'none';
  if (currentCategoryPillWrap) {
    currentCategoryPillWrap.style.display = isPublicPlay ? 'none' : 'block';
  }

  historyStack.push(name);
}

export function goBack() {
  const current = historyStack[historyStack.length - 1];
  if (current === 'play') {
    historyStack = ['home'];
    showScreen('home');
    return;
  }
  historyStack.pop();
  const prev = historyStack.pop() || 'home';
  showScreen(prev);
}

/* ---------- Modal base ---------- */
export function openModalInner(contentHtml) {
  overlay.style.display = 'block';
  modal.style.display = 'block';
  modal.innerHTML = `<div class="modal-content">${contentHtml}</div>`;
}

export function closeModal() {
  overlay.style.display = 'none';
  modal.style.display = 'none';
  modal.innerHTML = '';
}

overlay.addEventListener('click', closeModal);

/* ---------- Diálogos no estilo do app (substituem alert/confirm/prompt) ---------- */
const appDialogOverlay = document.getElementById('appDialogOverlay');
const appDialog = document.getElementById('appDialog');

function closeAppDialog() {
  appDialogOverlay.style.display = 'none';
  appDialog.style.display = 'none';
  appDialog.innerHTML = '';
  appDialog.removeAttribute('role');
  appDialog.removeAttribute('aria-modal');
  appDialog.removeAttribute('aria-labelledby');
}

function openAppDialog(options = {}) {
  const {
    title = 'Aviso',
    message = '',
    mode = 'alert',
    confirmText = 'OK',
    cancelText = 'Cancelar',
    value = '',
    placeholder = '',
    danger = false
  } = options;

  const isPrompt = mode === 'prompt';
  const isConfirm = mode === 'confirm';
  const cancelValue = isPrompt ? null : (isConfirm ? false : undefined);

  return new Promise(resolve => {
    const html = `
      <h3 id="appDlgTitle">${escapeHtml(title)}</h3>
      <div id="appDlgMsg" class="dialog-message">${escapeHtml(message).replace(/\n/g, '<br>')}</div>
      ${isPrompt ? `<input id="appDlgInput" class="dialog-input" type="text" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" />` : ''}
      <div class="modal-actions-right">
        ${(isConfirm || isPrompt) ? `<button id="appDlgCancel" class="btn-ghost-small" type="button">${escapeHtml(cancelText)}</button>` : ''}
        <button id="appDlgOk" class="btn-primary-small${danger ? ' dialog-danger' : ''}" type="button">${escapeHtml(confirmText)}</button>
      </div>
    `;
    appDialogOverlay.style.display = 'block';
    appDialog.style.display = 'block';
    appDialog.innerHTML = `<div class="modal-content">${html}</div>`;
    appDialog.setAttribute('role', (isConfirm || isPrompt) ? 'dialog' : 'alertdialog');
    appDialog.setAttribute('aria-modal', 'true');
    appDialog.setAttribute('aria-labelledby', 'appDlgTitle');

    let finished = false;
    const finish = result => {
      if (finished) return;
      finished = true;
      document.removeEventListener('keydown', onKey);
      appDialogOverlay.removeEventListener('click', onOverlay);
      closeAppDialog();
      resolve(result);
    };
    const onKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(cancelValue);
      }
    };
    const onOverlay = () => finish(cancelValue);

    document.addEventListener('keydown', onKey);
    appDialogOverlay.addEventListener('click', onOverlay);

    const okBtn = document.getElementById('appDlgOk');
    const cancelBtn = document.getElementById('appDlgCancel');
    const input = document.getElementById('appDlgInput');

    okBtn.addEventListener('click', () => {
      if (isPrompt) finish(input ? input.value : '');
      else finish(isConfirm ? true : undefined);
    });
    if (cancelBtn) cancelBtn.addEventListener('click', () => finish(cancelValue));
    if (input) {
      input.focus();
      input.select();
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          okBtn.click();
        }
      });
    } else {
      okBtn.focus();
    }
  });
}

export function appAlert(message, options = {}) {
  return openAppDialog({ mode: 'alert', title: 'Aviso', ...options, message });
}

export function appConfirm(message, options = {}) {
  return openAppDialog({ mode: 'confirm', title: 'Confirmar', ...options, message });
}

export function appPrompt(message, options = {}) {
  return openAppDialog({ mode: 'prompt', title: 'Digite', ...options, message });
}

/* ---------- Pill da categoria atual (com cores!) ---------- */
export function updateCurrentCategoryPill() {
  const cat = state.categories[state.currentCategoryIndex] || '—';
  const colors = getCategoryColors(cat);
  currentCategoryPill.textContent = cat;
  currentCategoryPill.style.setProperty('--result-cat-color', colors.color);
  currentCategoryPill.style.setProperty('--result-cat-dim', colors.dim);
  currentCategoryPill.style.color = colors.color;
  currentCategoryPill.style.background = colors.dim;
  updatePlayCategoryProgress(state.gameMode === 'public' ? null : cat);
}

function updatePlayCategoryProgress(category) {
  const wrap = document.getElementById('playCategoryProgress');
  const fill = document.getElementById('playCategoryProgressFill');
  const track = wrap?.querySelector('.category-progress-track');
  if (!wrap || !fill || !track) return;

  const isPublic = state.gameMode === 'public';
  if (isPublic || !category) {
    wrap.style.display = 'none';
    return;
  }

  wrap.style.display = 'block';
  const info = getCategoryProgress(category);
  const colors = getCategoryColors(category);

  fill.style.width = `${info.pct}%`;
  fill.className = 'category-progress-fill';
  fill.style.background = colors.color;
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', String(info.pct));
}

/**
 * Aplica as cores da categoria ao result card, botões e pill da tela de sorteio.
 */
export function applyCategoryColorsToPlayScreen(category) {
  const colors = getCategoryColors(category);
  const playScreen = document.getElementById('screenPlay');

  // Set CSS custom properties on the play screen
  playScreen.style.setProperty('--result-cat-color', colors.color);
  playScreen.style.setProperty('--result-cat-text', colors.text);
  playScreen.style.setProperty('--result-cat-dim', colors.dim);
  playScreen.style.setProperty('--result-cat-glow', colors.glow);

  // Apply to category pill
  updateCurrentCategoryPill();
  updatePlayCategoryProgress(category);
}

/* ---------- Renderizar resultado do sorteio ---------- */
export function renderResult(r) {
  resultActor.textContent = r.actor.name;
  resultActor.className = 'result-actor titan-font';
  let text = r.challenge.text || '';
  text = unifyArticlesForPlayerPlaceholders(text, r.target?.gender || 'any', r.target2?.gender || 'any');
  text = text.replace(/\{player\}/gi, () => r.target?.name || 'alguém');
  text = text.replace(/\{player2\}/gi, () => r.target2?.name || 'alguém');
  resultChallenge.textContent = text;
  resultChallenge.className = 'result-text titan-font';

  // No modo público, esconde o desafio até o celular ser entregue e revelado.
  const concealed = state.gameMode === 'public';
  resultCard.classList.toggle('concealed', concealed);
  if (revealActorName) revealActorName.textContent = r.actor.name;

  const playScreen = document.getElementById('screenPlay');
  if (state.gameMode === 'public') {
    playScreen.style.setProperty('--result-cat-color', '#C9B8E8');
    playScreen.style.setProperty('--result-cat-text', '#111114');
    playScreen.style.setProperty('--result-cat-dim', 'rgba(201, 184, 232, 0.12)');
    playScreen.style.setProperty('--result-cat-glow', 'rgba(201, 184, 232, 0.15)');
    updatePlayCategoryProgress(null);
  } else {
    // Aplica cores da categoria
    const cat = state.categories[state.currentCategoryIndex] || r.challenge.category || '';
    applyCategoryColorsToPlayScreen(cat);
  }
}

if (btnReveal) {
  btnReveal.addEventListener('click', () => {
    resultCard.classList.remove('concealed');
  });
}

export function renderPlayers() {
  playersList.innerHTML = '';
  const totalCount = state.players.length;
  const readyBanner = document.getElementById('homeReadyBanner');
  if (readyBanner) {
    if (totalCount >= 2) {
      readyBanner.className = 'home-ready-banner ready';
      readyBanner.textContent = `Mesa pronta com ${totalCount} participantes! Escolha um modo acima.`;
    } else {
      readyBanner.className = 'home-ready-banner';
      readyBanner.textContent = totalCount === 1
        ? 'Falta só mais 1 participante para começar.'
        : 'Adicione pelo menos 2 participantes para jogar.';
    }
  }

  if (totalCount === 0) {
    playersList.innerHTML = '<div class="home-empty-players">Nenhum participante cadastrado ainda.</div>';
    return;
  }

  state.players.forEach(p => {
    const card = document.createElement('div');
    card.className = 'card';

    const left = document.createElement('div');
    left.className = 'player-info';
    left.innerHTML = `
      <div class="player-avatar">${(p.name || '?').slice(0, 1).toUpperCase()}</div>
      <div>
        <div class="player-name">${escapeHtml(p.name)}</div>
        <div class="player-details">${p.gender === 'M' ? 'Masculino' : 'Feminino'} · ${p.orientation === 'hetero' ? 'Heterossexual' : (p.orientation === 'homo' ? 'Homossexual' : 'Bissexual')}</div>
      </div>`;

    const right = document.createElement('div');
    right.className = 'player-actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'icon-btn';
    editBtn.title = 'Editar';
    editBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 21h3l11-11-3-3L3 18v3z" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.5 6.5l3 3" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    editBtn.addEventListener('click', () => openPlayerModal(p));

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn';
    delBtn.title = 'Excluir';
    delBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M18 6L6 18M6 6l12 12" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ok = await appConfirm(`Excluir o participante "${p.name}"?`, {
        title: 'Excluir participante',
        confirmText: 'Excluir',
        danger: true
      });
      if (ok) {
        const idx = state.players.indexOf(p);
        if (idx > -1) {
          state.players.splice(idx, 1);
          saveState(); 
          renderPlayers();
        }
      }
    });

    right.appendChild(editBtn);
    right.appendChild(delBtn);
    card.appendChild(left);
    card.appendChild(right);
    playersList.appendChild(card);
  });
}

/* ---------- Modal de Jogador ---------- */
export function openPlayerModal(player) {
  const isEdit = !!player;
  const html = `
    <button id="pm_close_x" class="modal-close-x" aria-label="Fechar">✕</button>
    <h3>${isEdit ? 'Editar' : 'Novo'} participante</h3>
    <div class="form-row">
      <label>Nome</label><input id="pm_name" type="text" value="${isEdit ? escapeHtml(player?.name) : ''}" placeholder="Digite o nome..." />
      <label>Gênero</label>
      <select id="pm_gender" class="select-white"><option value="F">Feminino</option><option value="M">Masculino</option></select>
      <label>Orientação</label>
      <select id="pm_orientation" class="select-white"><option value="hetero">Heterossexual</option><option value="homo">Homossexual</option><option value="bi">Bissexual</option></select>
    </div>
    <div class="modal-actions-right">
      <button id="pm_save" class="btn-primary-small">Salvar</button>
    </div>
  `;
  openModalInner(html);
  document.getElementById('pm_close_x').addEventListener('click', closeModal);
  if (isEdit) {
    document.getElementById('pm_gender').value = player.gender;
    document.getElementById('pm_orientation').value = player.orientation;
  }
  document.getElementById('pm_save').addEventListener('click', async () => {
    const name = document.getElementById('pm_name').value.trim();
    const gender = document.getElementById('pm_gender').value;
    const orient = document.getElementById('pm_orientation').value;
    if (!name) {
      await appAlert('Informe um nome para o participante.', { title: 'Nome obrigatório' });
      return;
    }
    if (isEdit) { player.name = name; player.gender = gender; player.orientation = orient; player.active = true; }
    else { state.players.push({ id: uid('p'), name, gender, orientation: orient, active: true }); }
    saveState(); closeModal(); renderPlayers();
  });
}

export function updateChallengeFilterOptions() {
  const select = document.getElementById('challengeCategoryFilter');
  if (!select) return;
  const currentVal = select.value;
  select.innerHTML = '<option value="all">Todas as Categorias</option>';
  (state.categories || []).forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    select.appendChild(opt);
  });
  if (state.categories.includes(currentVal)) {
    select.value = currentVal;
  } else {
    select.value = 'all';
  }
}

/* ---------- Renderizar Desafios (CARDS) ---------- */
export function renderChallenges() {
  const isPublic = state.challengesScope === 'public';
  if (challengesScreenTitle) {
    challengesScreenTitle.textContent = isPublic ? 'Desafios — Em público' : 'Desafios — A sós';
  }
  if (challengeCategoryFilterWrap) {
    challengeCategoryFilterWrap.style.display = isPublic ? 'none' : 'flex';
  }
  const peopleFilterWrap = document.getElementById('challengePeopleFilterWrap');
  if (peopleFilterWrap) {
    peopleFilterWrap.style.display = isPublic ? 'none' : 'flex';
  }
  if (publicChallengesNotice) {
    publicChallengesNotice.style.display = isPublic ? 'block' : 'none';
  }

  const filterSelect = document.getElementById('challengeCategoryFilter');
  const peopleFilter = document.getElementById('challengePeopleFilter');
  const searchInput = document.getElementById('challengeSearchInput');
  const activeCategoryFilter = (!isPublic && filterSelect) ? filterSelect.value : 'all';
  const activePeopleFilter = (!isPublic && peopleFilter) ? peopleFilter.value : 'all';
  const query = (searchInput?.value || '').trim().toLowerCase();
  const list = isPublic ? state.publicChallenges : state.challenges;

  challengesList.innerHTML = '';
  list.forEach(ch => {
    const participantCount = Number(ch.participantCount) === 3 || String(ch.text || '').includes('{player2}') ? 3 : 2;
    if (!isPublic && activeCategoryFilter !== 'all' && ch.category !== activeCategoryFilter) {
      return;
    }
    if (!isPublic && activePeopleFilter !== 'all' && String(participantCount) !== activePeopleFilter) {
      return;
    }
    if (query && !(ch.text || '').toLowerCase().includes(query)) {
      return;
    }
    const card = document.createElement('div');
    card.className = 'challenge-card';
    if (!isPublic) {
      card.setAttribute('data-cat', normalizeCategoryKey(ch.category));
    }

    const textEl = document.createElement('div');
    textEl.className = 'challenge-card-text climate-font'; // New font requested by user
    textEl.textContent = ch.text || '';

    const meta = document.createElement('div');
    meta.className = 'challenge-card-meta';

    if (!isPublic) {
      const catBadge = document.createElement('span');
      catBadge.className = `challenge-category-badge ${categoryClass(ch.category)}`;
      catBadge.textContent = ch.category || 'Sem categoria';
      meta.appendChild(catBadge);
    }

    if (participantCount === 3) {
      const badge = document.createElement('span');
      badge.className = 'challenge-gender-badge';
      badge.textContent = '3 pessoas';
      meta.appendChild(badge);
    }

    if (ch.actorGender && ch.actorGender !== 'any') {
      const badge = document.createElement('span');
      badge.className = 'challenge-gender-badge';
      badge.textContent = `${genderLabel(ch.actorGender)} Faz`;
      meta.appendChild(badge);
    }

    if (ch.targetGender && ch.targetGender !== 'any') {
      const badge = document.createElement('span');
      badge.className = 'challenge-gender-badge';
      badge.textContent = `${genderLabel(ch.targetGender)} Recebe`;
      meta.appendChild(badge);
    }

    if (participantCount === 3 && ch.target2Gender && ch.target2Gender !== 'any') {
      const badge = document.createElement('span');
      badge.className = 'challenge-gender-badge';
      badge.textContent = `${genderLabel(ch.target2Gender)} Recebe (2)`;
      meta.appendChild(badge);
    }

    if (!isPublic && ch.toys && ch.toys.length > 0) {
      ch.toys.forEach(toyId => {
        const toyDef = TOY_OPTIONS.find(t => t.id === toyId);
        if (toyDef) {
          const badge = document.createElement('span');
          badge.className = 'challenge-gender-badge';
          badge.style.background = 'rgba(232, 130, 92, 0.15)';
          badge.style.color = '#E8825C';
          badge.textContent = toyDef.name;
          meta.appendChild(badge);
        }
      });
    }

    const header = document.createElement('div');
    header.className = 'challenge-card-header';
    header.appendChild(textEl);

    const editBtn = document.createElement('button');
    editBtn.className = 'icon-btn';
    editBtn.title = 'Editar';
    editBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 21h3l11-11-3-3L3 18v3z" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.5 6.5l3 3" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    editBtn.addEventListener('click', () => openChallengeModal(ch));
    header.appendChild(editBtn);

    card.appendChild(header);
    card.appendChild(meta);
    challengesList.appendChild(card);
  });

  if (!challengesList.children.length) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.style.padding = '16px 4px';
    empty.textContent = (query || (!isPublic && (activeCategoryFilter !== 'all' || activePeopleFilter !== 'all')))
      ? 'Nenhum desafio encontrado.'
      : 'Nenhum desafio ainda.';
    challengesList.appendChild(empty);
  }
}

/* ---------- Modal de Desafio ---------- */
export function openChallengeModal(ch) {
  const isEdit = !!ch;
  const isPublic = state.challengesScope === 'public';
  const participantCount = isEdit ? (Number(ch.participantCount) === 3 || String(ch.text || '').includes('{player2}') ? 3 : 2) : 2;
  const html = `
    <button id="ch_close_x" class="modal-close-x" aria-label="Fechar">✕</button>
    <h3>${isEdit ? 'Editar' : 'Novo'} desafio${isPublic ? ' (Em público)' : ''}</h3>
    <div class="form-row">
      <label>Texto do desafio</label>
      <textarea id="ch_text" rows="4" placeholder="Descreva o desafio...">${isEdit ? escapeHtml(ch.text) : ''}</textarea>

      <div style="margin-top:8px">
        <label>Pessoas no desafio</label>
        <div style="display:flex;gap:16px;margin-top:6px;flex-wrap:wrap">
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="participant_count" value="2" ${participantCount === 2 ? 'checked' : ''} /> 2 pessoas</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="participant_count" value="3" ${participantCount === 3 ? 'checked' : ''} /> 3 pessoas</label>
        </div>
        <div class="muted" style="margin-top:6px;font-size:12px">Desafios de 3 pessoas só aparecem quando houver 3+ jogadores ativos.</div>
      </div>

      <div style="margin-top:4px">
        <label>Quem faz?</label>
        <div style="display:flex;gap:16px;margin-top:6px">
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="actor_sel" value="M" /> Homem</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="actor_sel" value="F" /> Mulher</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="actor_sel" value="any" checked /> Ambos</label>
        </div>
      </div>
      <div style="margin-top:4px">
        <label>Em quem? (1ª pessoa)</label>
        <div style="display:flex;gap:16px;margin-top:6px">
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target_sel" value="M" /> Homem</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target_sel" value="F" /> Mulher</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target_sel" value="any" checked /> Ambos</label>
        </div>
      </div>
      <div id="target2_wrap" style="margin-top:4px;display:${participantCount === 3 ? 'block' : 'none'}">
        <label>2ª pessoa (recebe)?</label>
        <div style="display:flex;gap:16px;margin-top:6px">
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target2_sel" value="M" /> Homem</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target2_sel" value="F" /> Mulher</label>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer"><input type="radio" name="target2_sel" value="any" checked /> Ambos</label>
        </div>
      </div>
      ${isPublic ? '' : `
        <label>Categoria</label>
        <div id="ch_category_container"></div>
        <div style="margin-top:12px">
          <label>Brinquedos Necessários</label>
          <div id="ch_toys_container" style="display:flex;gap:12px;margin-top:6px;flex-wrap:wrap;"></div>
        </div>
        <div id="cm_anal_row" class="switch-row" style="margin-top:12px;" role="switch" tabindex="0" aria-checked="${isEdit && ch.anal ? 'true' : 'false'}">
          <span>Envolve prática anal</span>
          <div id="cm_anal_switch" class="switch ${isEdit && ch.anal ? 'on' : 'off'}"><div class="knob"></div></div>
        </div>
      `}

      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;flex-wrap:wrap">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button id="ch_insert_player" class="insert-btn" type="button">{player}</button>
          <button id="ch_insert_player2" class="insert-btn" type="button" style="display:${participantCount === 3 ? 'inline-flex' : 'none'}">{player2}</button>
        </div>
        <div class="modal-actions-right" style="margin-top:0">
          ${isEdit ? '<button id="ch_delete" class="danger">Excluir</button>' : ''}
          <button id="ch_save" class="btn-primary-small">Salvar</button>
        </div>
      </div>
    </div>
  `;
  openModalInner(html);
  document.getElementById('ch_close_x').addEventListener('click', closeModal);

  let sel = null;
  let toysContainer = null;

  if (!isPublic) {
    const container = document.getElementById('ch_category_container');
    sel = document.createElement('select');
    sel.id = 'ch_category_select';
    sel.className = 'select-white';
    (state.categories || []).forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat; opt.textContent = cat;
      sel.appendChild(opt);
    });
    container.appendChild(sel);
    sel.value = isEdit ? (ch.category || (state.categories[0] || '')) : (state.categories[0] || '');

    toysContainer = document.getElementById('ch_toys_container');
    const activeToys = isEdit && ch.toys ? ch.toys : [];
    TOY_OPTIONS.forEach(toy => {
      const lbl = document.createElement('label');
      lbl.style = 'display:flex;align-items:center;gap:4px;cursor:pointer;font-size:13px;';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.value = toy.id;
      if (activeToys.includes(toy.id)) chk.checked = true;
      lbl.appendChild(chk);
      lbl.appendChild(document.createTextNode(' ' + toy.name));
      toysContainer.appendChild(lbl);
    });
  }

  if (isEdit) {
    document.querySelectorAll('input[name="actor_sel"]').forEach(r => r.checked = (r.value === (ch.actorGender || 'any')));
    document.querySelectorAll('input[name="target_sel"]').forEach(r => r.checked = (r.value === (ch.targetGender || 'any')));
    document.querySelectorAll('input[name="target2_sel"]').forEach(r => r.checked = (r.value === (ch.target2Gender || 'any')));
  }

  const textarea = document.getElementById('ch_text');
  const target2Wrap = document.getElementById('target2_wrap');
  const insertPlayer2Btn = document.getElementById('ch_insert_player2');

  function syncParticipantUI() {
    const count = Number((document.querySelector('input[name="participant_count"]:checked') || {}).value || 2);
    const isThree = count === 3;
    if (target2Wrap) target2Wrap.style.display = isThree ? 'block' : 'none';
    if (insertPlayer2Btn) insertPlayer2Btn.style.display = isThree ? 'inline-flex' : 'none';
  }
  document.querySelectorAll('input[name="participant_count"]').forEach(r => r.addEventListener('change', syncParticipantUI));
  syncParticipantUI();

  document.getElementById('ch_insert_player').addEventListener('click', (ev) => { ev.preventDefault(); insertAtCursor(textarea, '{player}'); });
  if (insertPlayer2Btn) {
    insertPlayer2Btn.addEventListener('click', (ev) => { ev.preventDefault(); insertAtCursor(textarea, '{player2}'); });
  }

  const cmAnalRow = document.getElementById('cm_anal_row');
  const cmAnalSwitch = document.getElementById('cm_anal_switch');
  if (cmAnalRow && cmAnalSwitch) {
    const toggleAnal = () => {
      const next = !cmAnalSwitch.classList.contains('on');
      cmAnalSwitch.classList.toggle('on', next);
      cmAnalSwitch.classList.toggle('off', !next);
      cmAnalRow.setAttribute('aria-checked', next ? 'true' : 'false');
    };
    cmAnalRow.addEventListener('click', toggleAnal);
    cmAnalRow.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleAnal(); }
    });
  }

  document.getElementById('ch_save').addEventListener('click', async () => {
    const text = document.getElementById('ch_text').value.trim();
    const actorGender = (document.querySelector('input[name="actor_sel"]:checked') || {}).value || 'any';
    const targetGender = (document.querySelector('input[name="target_sel"]:checked') || {}).value || 'any';
    const target2Gender = (document.querySelector('input[name="target2_sel"]:checked') || {}).value || 'any';
    const participantCount = Number((document.querySelector('input[name="participant_count"]:checked') || {}).value || 2) === 3 ? 3 : 2;

    if (!text) {
      await appAlert('Escreva o texto do desafio.', { title: 'Texto obrigatório' });
      return;
    }
    if (participantCount === 3 && !text.includes('{player2}')) {
      await appAlert('Desafios com 3 pessoas precisam incluir o marcador {player2} no texto.', { title: 'Falta {player2}' });
      return;
    }

    if (isEdit) {
      const categoryVal = (!isPublic && sel && sel.value) ? sel.value.trim() : '';
      const categoryChanged = !isPublic && (ch.category || '') !== categoryVal;
      const changed = (ch.text || '') !== text
        || (ch.actorGender || 'any') !== actorGender
        || (ch.targetGender || 'any') !== targetGender
        || (ch.target2Gender || 'any') !== target2Gender
        || (Number(ch.participantCount) === 3 ? 3 : (String(ch.text || '').includes('{player2}') ? 3 : 2)) !== participantCount
        || categoryChanged;
      // Se o usuário editou um desafio padrão, ele deixa de ser "builtin"
      // para que o merge não sobrescreva a edição no próximo carregamento.
      if (changed) markBuiltinDeleted(ch.text, isPublic);
    }

    if (isPublic) {
      if (isEdit) {
        ch.text = text; ch.actorGender = actorGender; ch.targetGender = targetGender;
        ch.participantCount = participantCount;
        if (participantCount === 3) ch.target2Gender = target2Gender; else delete ch.target2Gender;
        if (typeof ch.weight === 'undefined') ch.weight = 2;
      } else {
        const item = { id: uid('pc'), text, actorGender, targetGender, weight: 2, participantCount };
        if (participantCount === 3) item.target2Gender = target2Gender;
        state.publicChallenges.push(item);
      }
      state.publicDeck = { w1: [], w2: [] };
    } else {
      const category = (sel && sel.value) ? sel.value.trim() : DEFAULT_CATEGORIES[1];
      const selectedToys = [];
      toysContainer.querySelectorAll('input[type="checkbox"]:checked').forEach(c => selectedToys.push(c.value));

      const anal = !!document.getElementById('cm_anal_switch')?.classList.contains('on');
      if (isEdit) {
        ch.text = text; ch.category = category; ch.actorGender = actorGender; ch.targetGender = targetGender; ch.allowSelf = false; ch.toys = selectedToys; ch.anal = anal;
        ch.participantCount = participantCount;
        if (participantCount === 3) ch.target2Gender = target2Gender; else delete ch.target2Gender;
        if (typeof ch.weight === 'undefined') ch.weight = 2;
      } else {
        const item = { id: uid('c'), text, category, actorGender, targetGender, allowSelf: false, weight: 2, toys: selectedToys, anal, participantCount };
        if (participantCount === 3) item.target2Gender = target2Gender;
        state.challenges.push(item);
      }
      state.categoryDecks = {};
    }

    saveState(); closeModal(); renderChallenges();
  });

  if (isEdit) {
    document.getElementById('ch_delete').addEventListener('click', async () => {
      const ok = await appConfirm('Excluir este desafio?', {
        title: 'Excluir desafio',
        confirmText: 'Excluir',
        danger: true
      });
      if (!ok) return;
      markBuiltinDeleted(ch.text, isPublic);
      if (isPublic) {
        state.publicChallenges = state.publicChallenges.filter(x => x.id !== ch.id);
        state.publicDeck = { w1: [], w2: [] };
      } else {
        state.challenges = state.challenges.filter(x => x.id !== ch.id);
        state.categoryDecks = {};
      }
      saveState(); closeModal(); renderChallenges();
    });
  }
}

function countChallengeCombos(ch, activePlayers) {
  const needs3 = Number(ch.participantCount) === 3 || String(ch.text || '').includes('{player2}');
  if (activePlayers.length < 2) return 0;
  if (needs3 && activePlayers.length < 3) return 0;

  let count = 0;
  for (const actor of activePlayers) {
    const others = activePlayers.filter(p => p.id !== actor.id);
    for (const target of others) {
      if (!needs3) {
        if (challengeCompatible(ch, actor, target, null, false)) count++;
      } else {
        for (const target2 of others) {
          if (target2.id === target.id) continue;
          if (challengeCompatible(ch, actor, target, target2, false)) count++;
        }
      }
    }
  }
  return count;
}

function getCategoryProgress(category) {
  const active = (state.players || []).filter(p => p.active);
  const list = (state.challenges || []).filter(ch => (ch.category || '') === category);

  const deck = state.categoryDecks?.[String(category)];
  const deckIds = new Set([...(deck?.w1 || []), ...(deck?.w2 || [])]);
  const hasDeck = !!deck && ((deck.w1?.length || 0) + (deck.w2?.length || 0) > 0);

  let totalCombos = 0;
  let remainingCombos = 0;

  for (const ch of list) {
    const combos = countChallengeCombos(ch, active);
    if (combos <= 0) continue;
    totalCombos += combos;
    if (hasDeck && deckIds.has(ch.id)) remainingCombos += combos;
  }

  // Sem deck inicializado: começa em 0%. Sem combinações: barra vazia.
  const usedCombos = (!hasDeck || totalCombos === 0) ? 0 : Math.max(0, totalCombos - remainingCombos);
  const pct = totalCombos > 0 ? Math.max(0, Math.min(100, Math.round((usedCombos / totalCombos) * 100))) : 0;

  return { pct, totalCombos, usedCombos, remainingCombos, hasDeck };
}

/* ---------- Renderizar Categorias ---------- */
export function renderCategories() {
  updateChallengeFilterOptions();
  categoriesList.innerHTML = '';
  state.categories.forEach((c, i) => {
    const card = document.createElement('div');
    card.className = 'card';

    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '10px';

    const dot = document.createElement('span');
    dot.className = `challenge-category-badge ${categoryClass(c)}`;
    dot.textContent = c;
    left.appendChild(dot);

    const right = document.createElement('div');
    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn';
    delBtn.title = 'Excluir';
    delBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 6h18" stroke-width="1.4" stroke-linecap="round"/><path d="M8 6v12a2 2 0 002 2h4a2 2 0 002-2V6" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 11v6M14 11v6" stroke-width="1.4" stroke-linecap="round"/></svg>`;
    delBtn.addEventListener('click', async () => {
      const ok = await appConfirm(`Excluir a categoria "${c}"?`, {
        title: 'Excluir categoria',
        confirmText: 'Excluir',
        danger: true
      });
      if (ok) {
        state.categories.splice(i, 1);
        state.categoryDecks = {};
        saveState(); renderCategories();
      }
    });
    right.appendChild(delBtn);
    card.appendChild(left);
    card.appendChild(right);
    categoriesList.appendChild(card);
  });
}

/* ---------- Renderizar Tudo ---------- */
export function renderAll() {
  renderPlayers();
  renderChallenges();
  renderCategories();
  updateCurrentCategoryPill();
}

/* ---------- Modal de Seleção de Brinquedos ---------- */
function createSwitchRow(labelText, initialChecked, onToggle) {
  const row = document.createElement('div');
  row.className = 'switch-row';
  row.setAttribute('role', 'switch');
  row.setAttribute('tabindex', '0');
  row.setAttribute('aria-checked', initialChecked ? 'true' : 'false');

  const label = document.createElement('span');
  label.textContent = labelText;

  const sw = document.createElement('div');
  sw.className = 'switch ' + (initialChecked ? 'on' : 'off');
  sw.innerHTML = '<div class="knob"></div>';

  const setChecked = (val) => {
    sw.classList.toggle('on', val);
    sw.classList.toggle('off', !val);
    row.setAttribute('aria-checked', val ? 'true' : 'false');
  };

  const isChecked = () => sw.classList.contains('on');

  const handleToggle = () => {
    const next = !isChecked();
    setChecked(next);
    if (onToggle) onToggle(next);
  };

  row.addEventListener('click', handleToggle);
  row.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      handleToggle();
    }
  });

  row.appendChild(label);
  row.appendChild(sw);
  return { row, setChecked, isChecked };
}

export function openToysSelectionModal(onConfirm) {
  const html = `
    <button id="toys_close_x" class="modal-close-x" aria-label="Fechar">✕</button>
    <h3>Quais desses brinquedos você tem disponível?</h3>
    <div id="toys_selection_container" class="form-row" style="margin-top:16px;gap:8px;"></div>
    <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);">
      <label style="font-size:12px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:var(--muted);display:block;margin-bottom:8px;">Preferências da rodada</label>
      <div id="pref_anal_container"></div>
    </div>
    <div class="modal-actions-right" style="margin-top:24px;">
      <button id="toys_play_btn" class="btn" style="min-width:auto;width:100%;font-size:18px;">Jogar</button>
    </div>
  `;
  openModalInner(html);

  document.getElementById('toys_close_x').addEventListener('click', closeModal);
  const container = document.getElementById('toys_selection_container');
  const analContainer = document.getElementById('pref_anal_container');

  const toyControls = [];
  let noneControl = null;

  TOY_OPTIONS.forEach(toy => {
    const checked = !!(state.selectedToys && state.selectedToys.includes(toy.id));
    const ctrl = createSwitchRow(toy.name, checked, (isOn) => {
      if (isOn && noneControl) noneControl.setChecked(false);
      else if (toyControls.every(t => !t.isChecked()) && noneControl) noneControl.setChecked(true);
    });
    container.appendChild(ctrl.row);
    toyControls.push({ id: toy.id, ...ctrl });
  });

  const noneInitial = !state.selectedToys || state.selectedToys.length === 0;
  noneControl = createSwitchRow('Nenhum', noneInitial, (isOn) => {
    if (isOn) {
      toyControls.forEach(t => t.setChecked(false));
    } else if (toyControls.every(t => !t.isChecked())) {
      noneControl.setChecked(true);
    }
  });
  container.appendChild(noneControl.row);

  const analControl = createSwitchRow('Incluir desafios com prática anal', !!state.allowAnal);
  analContainer.appendChild(analControl.row);

  document.getElementById('toys_play_btn').addEventListener('click', () => {
    const selected = toyControls.filter(t => t.isChecked()).map(t => t.id);
    state.selectedToys = selected;
    state.allowAnal = analControl.isChecked();
    saveState();
    closeModal();
    if (onConfirm) onConfirm();
  });
}

/* ---------- Aviso do modo público ---------- */
export function openPublicNoticeModal(onAccept) {
  const html = `
    <button id="pn_close_x" class="modal-close-x" aria-label="Fechar">✕</button>
    <h3>Antes de jogar em público</h3>
    <div class="notice-box" style="display:block;margin-bottom:16px;">
      <strong>“Público” aqui significa discreto em bar, festa ou ambiente social.</strong>
      <p>Não é para exposição em via pública nem para envolver pessoas de fora sem consentimento.</p>
      <p>Você é responsável por garantir o consentimento, respeitar os limites do parceiro e das pessoas ao redor, e cumprir as leis do local.</p>
    </div>
    <div class="modal-actions-right">
      <button id="pn_cancel" class="btn-ghost-small">Cancelar</button>
      <button id="pn_accept" class="btn-primary-small">Entendi e concordo</button>
    </div>
  `;
  openModalInner(html);
  document.getElementById('pn_close_x').addEventListener('click', closeModal);
  document.getElementById('pn_cancel').addEventListener('click', closeModal);
  document.getElementById('pn_accept').addEventListener('click', () => {
    state.publicNoticeAccepted = true;
    saveState();
    closeModal();
    if (onAccept) onAccept();
  });
}

/* ---------- Como jogar / onboarding ---------- */
export function openHowToPlayModal() {
  state.seenHowTo = true;
  saveState();

  const html = `
    <button id="ht_close_x" class="modal-close-x" aria-label="Fechar">✕</button>
    <h3>Como jogar</h3>
    <div class="howto">
      <p>O app sorteia desafios entre os jogadores ativos. Você pode jogar a sós (em casa) ou em público (discreto).</p>

      <h4>Modos</h4>
      <ul>
        <li><strong>A sós:</strong> desafios em casa, divididos em categorias que esquentam aos poucos.</li>
        <li><strong>Em público:</strong> brincadeiras discretas em bar, festa ou ambiente social — nunca exposição em via pública.</li>
      </ul>

      <h4>Segurança e consentimento</h4>
      <ul>
        <li>O app é para maiores de 18 anos.</li>
        <li>Combine limites e uma palavra de segurança antes de começar.</li>
        <li>Qualquer pessoa pode parar ou pular um desafio a qualquer momento.</li>
        <li>Respeite o consentimento e as leis do local.</li>
      </ul>
    </div>
    <div class="modal-actions-right">
      <button id="ht_ok" class="btn-primary-small">Entendi</button>
    </div>
  `;
  openModalInner(html);
  document.getElementById('ht_close_x').addEventListener('click', closeModal);
  document.getElementById('ht_ok').addEventListener('click', closeModal);
}

const publicNoticeMore = document.getElementById('publicNoticeMore');
if (publicNoticeMore) {
  publicNoticeMore.addEventListener('click', () => openPublicNoticeModal());
}
