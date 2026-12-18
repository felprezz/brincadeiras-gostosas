/* ========== Main — Ponto de Entrada ========== */

import { uid, inferCategoryFromText, mapPortugueseGender, STORAGE_KEY } from './utils.js';
import { DEFAULT_CATEGORIES } from './data.js';
import { state, saveState, initState, markBuiltinsDeletedNotIn } from './state.js';
import { pickRound, initDeckForCategory, initPublicDeck } from './game.js';
import {
  showScreen, goBack, renderAll, renderResult,
  renderChallenges, renderPlayers, openChallengeModal,
  updateCurrentCategoryPill, historyStack, openToysSelectionModal,
  openHowToPlayModal, openPublicNoticeModal,
  appAlert, appConfirm, appPrompt
} from './ui.js';

document.addEventListener('DOMContentLoaded', () => {

  /* ---------- Inicializar estado ---------- */
  initState();

  /* ---------- Referências DOM ---------- */
  const btnPlaySolo = document.getElementById('btnPlaySolo');
  const btnPlayPublic = document.getElementById('btnPlayPublic');
  const homeAddPlayerForm = document.getElementById('homeAddPlayerForm');
  const homePlayerName = document.getElementById('homePlayerName');
  const homePlayerGender = document.getElementById('homePlayerGender');
  const homePlayerOrientation = document.getElementById('homePlayerOrientation');
  const btnBack = document.getElementById('btnBack');
  const btnNextLevel = document.getElementById('btnNextLevel');
  const btnPrevLevel = document.getElementById('btnPrevLevel');
  const btnShare = document.getElementById('btnShare');
  const countdownOverlay = document.getElementById('countdownOverlay');
  const countNumber = document.getElementById('countNumber');
  const resultArea = document.getElementById('resultArea');
  const btnAgain = document.getElementById('btnAgain');
  const hiddenCsvInput = document.getElementById('hiddenCsvInput');

  // Elementos do Timer
  const cfgTimerActive = document.getElementById('cfgTimerActive');
  const cfgTimerPublic = document.getElementById('cfgTimerPublic');
  const cfgTimerMin = document.getElementById('cfgTimerMin');
  const cfgTimerSec = document.getElementById('cfgTimerSec');
  const playTimerContainer = document.getElementById('playTimerContainer');
  const playTimerDisplay = document.getElementById('playTimerDisplay');
  const btnTimerStart = document.getElementById('btnTimerStart');
  const btnTimerPause = document.getElementById('btnTimerPause');
  const btnTimerReset = document.getElementById('btnTimerReset');

  let timerInterval = null;
  let timerRemainingMs = 0;
  let timerEndAt = 0;
  let timerRunning = false;
  let audioCtx = null;

  const ANIM_MS = 500;

  function updateLevelButtons() {
    const isFirst = state.currentCategoryIndex <= 0;
    const isLast = state.currentCategoryIndex >= state.categories.length - 1;

    if (btnPrevLevel) btnPrevLevel.disabled = isFirst;
    if (state.categories.length <= 1 || isLast) {
      btnNextLevel.textContent = 'Finalizar';
    } else {
      btnNextLevel.textContent = 'Próximo nível';
    }
  }

  /* ---------- Countdown ---------- */
  function setCountdownActive(on) {
    if (on) document.documentElement.classList.add('countdown-active');
    else document.documentElement.classList.remove('countdown-active');
  }

  async function requireEnoughPlayers() {
    const active = state.players.filter(p => p.active).length;
    if (active >= 2) return true;
    await appAlert('É necessário pelo menos 2 participantes para jogar. Adicione participantes na tela inicial.', {
      title: 'Participantes insuficientes'
    });
    showScreen('home');
    renderAll();
    if (homePlayerName) homePlayerName.focus();
    return false;
  }

  async function startCountdownThenPlay() {
    if (!(await requireEnoughPlayers())) return;

    setCountdownActive(true);
    countdownOverlay.style.display = 'flex';
    countdownOverlay.style.pointerEvents = 'auto';
    for (let n = 3; n >= 1; n--) {
      countNumber.textContent = n;
      countNumber.classList.remove('pulse');
      void countNumber.offsetWidth;
      countNumber.classList.add('pulse');
      await new Promise(res => setTimeout(res, 1000));
    }
    countdownOverlay.style.display = 'none';
    countdownOverlay.style.pointerEvents = 'none';
    setCountdownActive(false);
    enterPlayScreenAutoDraw();
  }

  /* ---------- Entrar na tela de jogo com sorteio automático ---------- */
  async function enterPlayScreenAutoDraw() {
    if (!(await requireEnoughPlayers())) return;

    if (state.gameMode === 'public') {
      initPublicDeck();
    } else {
      state.currentCategoryIndex = 0;
      saveState();
      const cat = state.categories[state.currentCategoryIndex];
      initDeckForCategory(cat);
      updateCurrentCategoryPill();
      updateLevelButtons();
    }

    showScreen('play');
    resultArea.classList.add('hidden');
    setTimeout(async () => {
      const r = pickRound();
      if (!r) {
        await appAlert('Não foi possível encontrar um desafio compatível com o gênero/orientação dos jogadores ativos.\n\nAdicione novos jogadores com orientações diferentes ou adicione desafios sem restrição de gênero.', {
          title: 'Nenhum desafio compatível'
        });
        goBack();
        return;
      }
      renderResult(r);
      setupTimerForChallenge();
      resultArea.classList.remove('hidden');
    }, 40);
  }

  /* ---------- Lógica do Cronômetro de Jogo ---------- */

  function timerTotalMs() {
    const secs = (Number(state.timerMinutes) || 0) * 60 + (Number(state.timerSeconds) || 0);
    return Math.max(0, secs * 1000);
  }

  function formatTimer(ms) {
    const totalSecs = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSecs / 60);
    const s = totalSecs % 60;
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }

  function clearTimerInterval() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function stopGameTimer() {
    clearTimerInterval();
    timerRunning = false;
  }

  function updateTimerButtons() {
    if (!btnTimerStart || !btnTimerPause) return;
    const hasTime = timerRemainingMs > 0;
    btnTimerStart.style.display = timerRunning ? 'none' : 'inline-flex';
    btnTimerPause.style.display = timerRunning ? 'inline-flex' : 'none';
    btnTimerStart.textContent = (hasTime && timerRemainingMs < timerTotalMs()) ? 'Continuar' : 'Iniciar';
    btnTimerStart.disabled = !hasTime;
  }

  function renderTimer() {
    const next = formatTimer(timerRemainingMs);
    if (playTimerDisplay.textContent !== next) {
      playTimerDisplay.textContent = next;
    }
  }

  function setupTimerForChallenge() {
    stopGameTimer();

    const total = timerTotalMs();
    const usable = state.timerEnabled && total > 0
      && (state.gameMode !== 'public' || state.timerInPublic);

    if (!usable) {
      playTimerContainer.style.display = 'none';
      return;
    }

    playTimerContainer.style.display = 'block';
    timerRemainingMs = total;
    timerEndAt = 0;
    renderTimer();
    updateTimerButtons();
  }

  function ensureAudioContext() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      if (!audioCtx) audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch (e) {
      return null;
    }
  }

  function beepTimerEnd() {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.5, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.6);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch (e) {
      console.warn('Erro ao tocar áudio', e);
    }
  }

  function finishTimer() {
    stopGameTimer();
    timerRemainingMs = 0;
    renderTimer();
    updateTimerButtons();
    if (navigator.vibrate) {
      try { navigator.vibrate([200, 100, 200]); } catch (e) {}
    }
    beepTimerEnd();
  }

  function tickTimer() {
    const left = Math.max(0, timerEndAt - Date.now());
    timerRemainingMs = left;
    renderTimer();
    if (left <= 0) finishTimer();
  }

  function startTimer() {
    if (timerRunning || timerRemainingMs <= 0) return;
    ensureAudioContext();
    timerRunning = true;
    timerEndAt = Date.now() + timerRemainingMs;
    updateTimerButtons();
    clearTimerInterval();
    timerInterval = setInterval(tickTimer, 200);
    tickTimer();
  }

  function pauseTimer() {
    if (!timerRunning) return;
    timerRemainingMs = Math.max(0, timerEndAt - Date.now());
    stopGameTimer();
    renderTimer();
    updateTimerButtons();
  }

  function resetTimer() {
    const total = timerTotalMs();
    const usable = state.timerEnabled && total > 0
      && (state.gameMode !== 'public' || state.timerInPublic);
    if (!usable) return;
    stopGameTimer();
    timerRemainingMs = total;
    timerEndAt = 0;
    renderTimer();
    updateTimerButtons();
  }

  /* ---------- Event Listeners ---------- */

  function ensurePublicNotice(next) {
    if (state.publicNoticeAccepted) {
      next();
      return;
    }
    openPublicNoticeModal(() => {
      state.publicNoticeAccepted = true;
      saveState();
      next();
    });
  }

  // Navegação
  btnBack.addEventListener('click', () => {
    stopGameTimer();
    goBack();
  });
  
  if (btnShare) {
    btnShare.addEventListener('click', async () => {
      const url = window.location.origin + window.location.pathname;
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'Brincadeiras Gostosas',
            text: 'Descubra este app de desafios e brincadeiras para casais — offline e privativo!',
            url: url
          });
        } catch (err) {
          console.log('Compartilhamento cancelado ou falhou', err);
        }
      } else {
        try {
          await navigator.clipboard.writeText(url);
          await appAlert('Link copiado para a área de transferência!', { title: 'Link copiado' });
        } catch (err) {
          await appAlert('Não foi possível copiar o link.', { title: 'Falha ao copiar' });
        }
      }
    });
  }
  
  btnPlaySolo.addEventListener('click', () => {
    state.gameMode = 'solo';
    saveState();
    openToysSelectionModal(startCountdownThenPlay);
  });
  btnPlayPublic.addEventListener('click', () => {
    ensurePublicNotice(() => {
      state.gameMode = 'public';
      saveState();
      startCountdownThenPlay();
    });
  });

  if (homeAddPlayerForm) {
    homeAddPlayerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = (homePlayerName?.value || '').trim();
      const gender = homePlayerGender?.value || '';
      const orientation = homePlayerOrientation?.value || '';

      if (!name) {
        await appAlert('Informe um nome para o jogador.', { title: 'Nome obrigatório' });
        homePlayerName?.focus();
        return;
      }
      if (!gender) {
        await appAlert('Selecione o gênero do jogador.', { title: 'Gênero obrigatório' });
        homePlayerGender?.focus();
        return;
      }
      if (!orientation) {
        await appAlert('Selecione a orientação do jogador.', { title: 'Orientação obrigatória' });
        homePlayerOrientation?.focus();
        return;
      }

      state.players.push({ id: uid('p'), name, gender, orientation, active: true });
      saveState();
      homeAddPlayerForm.reset();
      renderPlayers();
      homePlayerName?.focus();
    });
  }
  document.getElementById('btnConfig').addEventListener('click', () => { showScreen('config'); renderAll(); });
  const btnHowTo = document.getElementById('btnHowTo');
  if (btnHowTo) btnHowTo.addEventListener('click', openHowToPlayModal);

  // Cronômetro: controles manuais
  if (btnTimerStart) btnTimerStart.addEventListener('click', startTimer);
  if (btnTimerPause) btnTimerPause.addEventListener('click', pauseTimer);
  if (btnTimerReset) btnTimerReset.addEventListener('click', resetTimer);

  // Nível anterior
  if (btnPrevLevel) {
    btnPrevLevel.addEventListener('click', () => {
      stopGameTimer();
      if (state.currentCategoryIndex <= 0) return;

      state.currentCategoryIndex = state.currentCategoryIndex - 1;
      const cat = state.categories[state.currentCategoryIndex];
      initDeckForCategory(cat);
      updateCurrentCategoryPill();
      updateLevelButtons();

      resultArea.classList.add('hidden');
      setTimeout(async () => {
        const r = pickRound();
        if (!r) {
          await appAlert('Não foi possível encontrar um desafio compatível com o gênero/orientação dos jogadores ativos neste nível.', {
            title: 'Nenhum desafio compatível'
          });
          goBack();
          return;
        }
        renderResult(r);
        setupTimerForChallenge();
        resultArea.classList.remove('hidden');
      }, 40);
    });
  }

  // Próximo nível
  btnNextLevel.addEventListener('click', () => {
    stopGameTimer();
    if (state.currentCategoryIndex >= state.categories.length - 1) {
      showScreen('home');
      return;
    }
    state.currentCategoryIndex = state.currentCategoryIndex + 1;
    const cat = state.categories[state.currentCategoryIndex];
    initDeckForCategory(cat);
    updateCurrentCategoryPill();
    updateLevelButtons();
    resultArea.classList.add('hidden');
    setTimeout(async () => {
      const r = pickRound();
      if (!r) {
        await appAlert('Não foi possível encontrar um desafio compatível com o gênero/orientação dos jogadores ativos na próxima categoria.', {
          title: 'Nenhum desafio compatível'
        });
        goBack();
        return;
      }
      renderResult(r);
      setupTimerForChallenge();
      resultArea.classList.remove('hidden');
    }, 40);
  });

  // Próximo desafio (dentro da mesma categoria)
  btnAgain.addEventListener('click', async () => {
    stopGameTimer();
    resultArea.classList.add('hidden');
    await new Promise(res => setTimeout(res, ANIM_MS));
    const r = pickRound();
    if (!r) {
      await appAlert(state.gameMode === 'public'
        ? 'Sem combinação válida. Verifique os jogadores ativos e os desafios disponíveis.'
        : 'Sem combinação válida na categoria atual.', { title: 'Nenhum desafio compatível' });
      resultArea.classList.remove('hidden');
      return;
    }
    renderResult(r);
    setupTimerForChallenge();
    resultArea.classList.remove('hidden');
  });

  // Config: Menus
  document.getElementById('cfg_challenges_solo').addEventListener('click', () => {
    state.challengesScope = 'solo';
    saveState();
    renderChallenges();
    showScreen('challenges');
  });
  document.getElementById('cfg_challenges_public').addEventListener('click', () => {
    state.challengesScope = 'public';
    saveState();
    renderChallenges();
    showScreen('challenges');
  });
  document.getElementById('cfg_timer').addEventListener('click', () => showScreen('timerSettings'));
  document.getElementById('addChallengeBtn').addEventListener('click', () => openChallengeModal());

  const challengeCategoryFilter = document.getElementById('challengeCategoryFilter');
  if (challengeCategoryFilter) {
    challengeCategoryFilter.addEventListener('change', () => {
      renderChallenges();
    });
  }

  const challengePeopleFilter = document.getElementById('challengePeopleFilter');
  if (challengePeopleFilter) {
    challengePeopleFilter.addEventListener('change', () => {
      renderChallenges();
    });
  }

  const challengeSearchInput = document.getElementById('challengeSearchInput');
  if (challengeSearchInput) {
    challengeSearchInput.addEventListener('input', () => {
      renderChallenges();
    });
  }

  // Config: Cronômetro Bindings
  cfgTimerActive.checked = state.timerEnabled;
  if (cfgTimerPublic) cfgTimerPublic.checked = !!state.timerInPublic;
  cfgTimerMin.value = state.timerMinutes;
  cfgTimerSec.value = state.timerSeconds;

  function updateTimerSettings() {
    state.timerEnabled = cfgTimerActive.checked;
    if (cfgTimerPublic) state.timerInPublic = cfgTimerPublic.checked;
    state.timerMinutes = parseInt(cfgTimerMin.value) || 0;
    state.timerSeconds = parseInt(cfgTimerSec.value) || 0;
    saveState();
  }

  cfgTimerActive.addEventListener('change', updateTimerSettings);
  if (cfgTimerPublic) cfgTimerPublic.addEventListener('change', updateTimerSettings);
  cfgTimerMin.addEventListener('input', updateTimerSettings);
  cfgTimerSec.addEventListener('input', updateTimerSettings);

  // Desafios: Exportar JSON
  document.getElementById('exportChallengesBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'desafios_export.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  // Desafios: Exportar CSV
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  if (exportCsvBtn) {
    exportCsvBtn.addEventListener('click', () => {
      const isPublic = state.challengesScope === 'public';
      const list = isPublic ? state.publicChallenges : state.challenges;
      const genderLabel = g => g === 'M' ? 'Homem' : g === 'F' ? 'Mulher' : 'Ambos';
      const escapeCsv = value => {
        const s = value == null ? '' : String(value);
        return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };

      const header = isPublic
        ? ['Desafio', 'Quem', 'Em quem', '2a pessoa', 'Pessoas', 'Peso']
        : ['Categoria', 'Desafio', 'Quem', 'Em quem', '2a pessoa', 'Pessoas', 'Peso'];
      const rows = list.map(c => {
        const participantCount = Number(c.participantCount) === 3 || String(c.text || '').includes('{player2}') ? 3 : 2;
        const t2 = participantCount === 3 ? genderLabel(c.target2Gender) : '';
        if (isPublic) {
          return [c.text || '', genderLabel(c.actorGender), genderLabel(c.targetGender), t2, participantCount, c.weight ?? 2];
        }
        return [c.category || '', c.text || '', genderLabel(c.actorGender), genderLabel(c.targetGender), t2, participantCount, c.weight ?? 2];
      });
      const csv = '\uFEFF' + [header, ...rows]
        .map(row => row.map(escapeCsv).join(';'))
        .join('\r\n');

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = isPublic ? 'desafios_publico.csv' : 'desafios_solo.csv';
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // Menu Importar/Exportar
  const ioMenuWrap = document.getElementById('ioMenuWrap');
  const ioMenuBtn = document.getElementById('ioMenuBtn');
  const ioMenu = document.getElementById('ioMenu');
  function closeIoMenu() {
    if (!ioMenu) return;
    ioMenu.classList.remove('open');
    ioMenu.hidden = true;
    if (ioMenuBtn) ioMenuBtn.setAttribute('aria-expanded', 'false');
  }
  function openIoMenu() {
    if (!ioMenu) return;
    ioMenu.classList.add('open');
    ioMenu.hidden = false;
    if (ioMenuBtn) ioMenuBtn.setAttribute('aria-expanded', 'true');
  }
  if (ioMenuBtn && ioMenu) {
    ioMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ioMenu.classList.contains('open')) closeIoMenu();
      else openIoMenu();
    });
    ioMenu.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (btn) closeIoMenu();
    });
    document.addEventListener('click', (e) => {
      if (ioMenuWrap && !ioMenuWrap.contains(e.target)) closeIoMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeIoMenu();
    });
  }

  // Desafios: Importar CSV ou JSON
  document.getElementById('importChallengesBtn').addEventListener('click', () => hiddenCsvInput.click());
  hiddenCsvInput.addEventListener('change', async (ev) => {
    const f = ev.target.files[0];
    if (!f) return;
    const name = f.name.toLowerCase();
    
    if (name.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = async e => {
        try {
          const obj = JSON.parse(e.target.result);
          if (!obj || !Array.isArray(obj.players) || !Array.isArray(obj.challenges)) {
            await appAlert('O arquivo precisa conter as listas "players" e "challenges".', {
              title: 'JSON inválido'
            });
            hiddenCsvInput.value = '';
            return;
          }
          const confirmed = await appConfirm('Importar o JSON irá SUBSTITUIR o estado atual. Deseja continuar?', {
            title: 'Importar JSON',
            confirmText: 'Importar'
          });
          if (!confirmed) {
            hiddenCsvInput.value = '';
            return;
          }
          state.players = obj.players.map(p => Object.assign({
            id: p.id || uid('p'), name: p.name || 'Jogador',
            gender: p.gender || 'M', orientation: p.orientation || 'hetero',
            active: (typeof p.active !== 'undefined' ? p.active : true)
          }, p));
          state.challenges = obj.challenges.map(c => {
            const text = c.text || c.desafio || 'Desafio';
            const participantCount = Number(c.participantCount) === 3 || String(text).includes('{player2}') ? 3 : 2;
            return Object.assign({
              id: c.id || uid('c'), text,
              category: c.category || DEFAULT_CATEGORIES[1],
              actorGender: c.actorGender || 'any', targetGender: c.targetGender || 'any',
              allowSelf: !!c.allowSelf, weight: (typeof c.weight !== 'undefined' ? c.weight : 2),
              participantCount
            }, c, participantCount === 3 ? { target2Gender: c.target2Gender || 'any', participantCount } : { participantCount });
          });
          if (Array.isArray(obj.publicChallenges)) {
            state.publicChallenges = obj.publicChallenges.map(c => {
              const text = c.text || c.desafio || 'Desafio';
              const participantCount = Number(c.participantCount) === 3 || String(text).includes('{player2}') ? 3 : 2;
              return Object.assign({
                id: c.id || uid('pc'), text,
                actorGender: c.actorGender || 'any', targetGender: c.targetGender || 'any',
                weight: (typeof c.weight !== 'undefined' ? c.weight : 2),
                participantCount
              }, c, participantCount === 3 ? { target2Gender: c.target2Gender || 'any', participantCount } : { participantCount });
            });
          }
          state.categories = Array.isArray(obj.categories) && obj.categories.length
            ? obj.categories : DEFAULT_CATEGORIES.slice();
          state.nextActorIndex = 0;
          state.currentCategoryIndex = 0;
          state.categoryDecks = {};
          state.publicDeck = { w1: [], w2: [] };
          state.selectedToys = Array.isArray(obj.selectedToys) ? obj.selectedToys : [];
          state.deletedBuiltinSolo = Array.isArray(obj.deletedBuiltinSolo) ? obj.deletedBuiltinSolo : [];
          state.deletedBuiltinPublic = Array.isArray(obj.deletedBuiltinPublic) ? obj.deletedBuiltinPublic : [];
          state.publicNoticeAccepted = !!obj.publicNoticeAccepted;
          state.seenHowTo = !!obj.seenHowTo;
          state.timerInPublic = !!obj.timerInPublic;
          state.stateVersion = 2;
          saveState(); renderAll();
          await appAlert('Os dados foram importados com sucesso.', { title: 'Importação concluída' });
        } catch (err) {
          console.error(err);
          await appAlert('Não foi possível ler o arquivo JSON.', { title: 'Erro ao importar' });
        } finally {
          hiddenCsvInput.value = '';
        }
      };
      reader.readAsText(f);
      return;
    }

    if (!name.endsWith('.csv')) {
      await appAlert('Selecione um arquivo .csv ou .json.', { title: 'Arquivo inválido' });
      hiddenCsvInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const txt = e.target.result;
        const parsed = parseCsvToChallenges(txt);
        if (!parsed || !parsed.length) {
          await appAlert('O CSV não contém desafios válidos.', { title: 'CSV inválido' });
          hiddenCsvInput.value = '';
          return;
        }
        const confirmed = await appConfirm('Importar o CSV irá SUBSTITUIR todos os desafios atuais deste modo. Deseja continuar?', {
          title: 'Importar CSV',
          confirmText: 'Importar'
        });
        if (!confirmed) {
          hiddenCsvInput.value = '';
          return;
        }
        if (state.challengesScope === 'public') {
          state.publicChallenges = parsed.map(c => ({
            id: uid('pc'),
            text: c.text,
            actorGender: c.actorGender,
            targetGender: c.targetGender,
            target2Gender: c.target2Gender || 'any',
            participantCount: c.participantCount || 2,
            weight: (typeof c.weight !== 'undefined' ? c.weight : 2)
          }));
          state.publicDeck = { w1: [], w2: [] };
          markBuiltinsDeletedNotIn(state.publicChallenges.map(c => c.text), true);
        } else {
          state.challenges = parsed.map(c => Object.assign({
            id: uid('c'),
            weight: (typeof c.weight !== 'undefined' ? c.weight : 2),
            participantCount: c.participantCount || 2,
            target2Gender: c.target2Gender || 'any'
          }, c));
          state.categoryDecks = {};
          markBuiltinsDeletedNotIn(state.challenges.map(c => c.text), false);
        }
        state.nextActorIndex = 0;
        saveState(); renderChallenges();
        await appAlert('Os desafios foram importados com sucesso.', { title: 'Importação concluída' });
      } catch (err) {
        console.error(err);
        await appAlert('Não foi possível ler o arquivo CSV.', { title: 'Erro ao importar' });
      } finally {
        hiddenCsvInput.value = '';
      }
    };
    reader.readAsText(f, 'UTF-8');
  });

  // Config: Reset
  document.getElementById('cfg_reset').addEventListener('click', async () => {
    const confirmed = await appConfirm('Resetar as configurações irá restaurar categorias e desafios originais e remover jogadores. Deseja continuar?', {
      title: 'Resetar configurações',
      confirmText: 'Resetar',
      danger: true
    });
    if (!confirmed) return;
    localStorage.removeItem(STORAGE_KEY);
    state.players = [];
    state.categories = DEFAULT_CATEGORIES.slice();
    state.challenges = [];
    state.publicChallenges = [];
    state.nextActorIndex = 0;
    state.currentCategoryIndex = 0;
    state.categoryDecks = {};
    state.publicDeck = { w1: [], w2: [] };
    state.timerEnabled = false;
    state.timerInPublic = false;
    state.stateVersion = 2;
    state.timerMinutes = 1;
    state.timerSeconds = 0;
    state.selectedToys = [];
    state.gameMode = 'solo';
    state.challengesScope = 'solo';
    state.publicNoticeAccepted = false;
    state.seenHowTo = false;
    state.deletedBuiltinSolo = [];
    state.deletedBuiltinPublic = [];
    
    // Re-inicializa com builtins garantindo state limpo
    saveState();
    location.reload(); // Recarrega a página para garantir que JS/fontes resetem limpos
  });

  // Config: Adicionar categoria
  document.getElementById('addCategoryBtn').addEventListener('click', async () => {
    const name = await appPrompt('Nome da nova categoria:', {
      title: 'Nova categoria',
      placeholder: 'Ex.: Sensorial',
      confirmText: 'Adicionar'
    });
    if (name && name.trim()) {
      state.categories.push(name.trim());
      state.categoryDecks = {};
      saveState();
      renderAll();
    }
  });

  /* ---------- CSV Parser ---------- */
  function detectCsvSeparator(text) {
    let inQuotes = false;
    let semi = 0;
    let comma = 0;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"') {
        if (inQuotes && text[i + 1] === '"') i++;
        else inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (c === ';') semi++;
        else if (c === ',') comma++;
        else if (c === '\n') break;
      }
    }

    return semi >= comma ? ';' : ',';
  }

  function parseCsvRows(text, sep) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];

      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += c;
        }
        continue;
      }

      if (c === '"') {
        inQuotes = true;
      } else if (c === sep) {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c !== '\r') {
        field += c;
      }
    }

    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  function parseCsvToChallenges(text) {
    if (!text) return [];
    const clean = text.replace(/^\uFEFF/, '');
    const sep = detectCsvSeparator(clean);
    const rows = parseCsvRows(clean, sep)
      .filter(row => row.some(cell => cell.trim().length));
    if (!rows.length) return [];

    const cols = rows[0].map(c => c.trim());
    const idxCategoria = cols.findIndex(c => /categoria/i.test(c));
    const idxDesafio = cols.findIndex(c => /desafio/i.test(c));
    const idxQuem = cols.findIndex(c => /quem/i.test(c));
    const idxEmQuem = cols.findIndex(c => /em quem/i.test(c) || /emquem/i.test(c) || /em\s*quem/i.test(c));
    const idxEmQuem2 = cols.findIndex(c => /2.*(pessoa|alvo)|em quem 2|emquem2|alvo 2/i.test(c));
    const idxWeight = cols.findIndex(c => /peso/i.test(c) || /weight/i.test(c));
    const idxParticipants = cols.findIndex(c => /pessoas|participantes|participant/i.test(c));
    if (idxDesafio === -1) return [];

    const out = [];
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i].map(cell => cell.trim());
      const challengeText = row[idxDesafio] || row[1] || '';
      if (!challengeText) continue;
      const category = (idxCategoria !== -1 ? (row[idxCategoria] || DEFAULT_CATEGORIES[1]) : DEFAULT_CATEGORIES[1]);
      const who = (idxQuem !== -1 ? (row[idxQuem] || 'Ambos') : (row[2] || 'Ambos'));
      const emquem = (idxEmQuem !== -1 ? (row[idxEmQuem] || 'Ambos') : (row[3] || 'Ambos'));
      const emquem2 = (idxEmQuem2 !== -1 ? (row[idxEmQuem2] || 'Ambos') : 'Ambos');
      const weightRaw = (idxWeight !== -1 ? (row[idxWeight] || '') : '');
      const partRaw = (idxParticipants !== -1 ? (row[idxParticipants] || '') : '');
      const actorGender = mapPortugueseGender(who);
      const targetGender = mapPortugueseGender(emquem);
      const target2Gender = mapPortugueseGender(emquem2);
      const parsedWeight = Number(weightRaw);
      const weight = Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : 2;
      const participantCount = Number(partRaw) === 3 || String(challengeText).includes('{player2}') ? 3 : 2;
      const item = { text: challengeText, category, actorGender, targetGender, allowSelf: false, weight, participantCount };
      if (participantCount === 3) item.target2Gender = target2Gender || 'any';
      out.push(item);
    }
    return out;
  }

  /* ---------- Render inicial ---------- */
  renderAll();

  /* ---------- Splash inicial com botão Iniciar e fade-out ---------- */
  const splashScreen = document.getElementById('splashScreen');
  const btnSplashStart = document.getElementById('btnSplashStart');
  if (splashScreen && btnSplashStart) {
    btnSplashStart.addEventListener('click', () => {
      btnSplashStart.disabled = true;
      splashScreen.classList.add('fade-out');
      splashScreen.setAttribute('aria-hidden', 'true');
      setTimeout(() => {
        splashScreen.style.display = 'none';
        // Onboarding: mostra "Como jogar" só na primeira vez e sem participantes.
        if (!state.seenHowTo && state.players.length === 0) {
          openHowToPlayModal();
        }
      }, 550);
    });
  } else if (!state.seenHowTo && state.players.length === 0) {
    setTimeout(() => openHowToPlayModal(), 500);
  }

  /* ---------- Service Worker Registro ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').then((reg) => {
        console.log('SW registrado com sucesso', reg.scope);
      }).catch((err) => {
        console.warn('Erro ao registrar SW', err);
      });
    });
  }

}); // DOMContentLoaded
