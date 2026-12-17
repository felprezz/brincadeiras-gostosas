/* ========== Constantes ========== */
export const STORAGE_KEY = 'desafios_eroticos_v1';

export const TOY_OPTIONS = [
  { id: 'venda', name: 'Venda' },
  { id: 'algema', name: 'Algema/Corda' },
  { id: 'vibrador', name: 'Vibrador' }
];

/* ========== Funções auxiliares puras ========== */

export function uid(pref = 'id') {
  return pref + Math.random().toString(36).slice(2, 9);
}

export function escapeHtml(s) {
  if (!s) return '';
  return s.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

export function shuffle(a) {
  const arr = a.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Tenta inferir a categoria de um desafio pelo texto (best-effort).
 * Retorna null se não conseguir determinar.
 */
export function inferCategoryFromText(text) {
  if (!text) return null;
  const t = text.toLowerCase();
  if (t.includes('masturb') || t.includes('masturbe') || t.includes('masturba')) return 'Masturbação';
  if (t.includes('clit') || t.includes('sexo oral') || t.includes('69') || t.includes('garganta profunda') || t.includes('lamba') || t.includes('chupe') || t.includes('chupar') || t.includes('oral') || t.includes('sopre')) return 'Oral';
  if (t.includes('amarre') || t.includes('chicote') || t.includes('submiss') || t.includes('domine')) return 'Submissão';
  if (t.includes('transe') || t.includes('papai') || t.includes('de quatro') || t.includes('sente no rosto') || t.includes('garganta')) return 'Pesado';
  if (t.includes('beij') || t.includes('massag') || t.includes('acarici') || t.includes('olho') || t.includes('rosto')) return 'Aquecimento';
  return null;
}

/**
 * Ajusta artigos, contrações e pronomes que acompanham {player}/{player2} para o
 * gênero real do alvo. Se o gênero não for conhecido, mantém o formato neutro.
 */
export function unifyArticlesForPlayerPlaceholders(text, gender = 'any', gender2 = 'any') {
  if (!text) return text;

  const applyFor = (input, token, g) => {
    let out = input;
    const t = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    if (g !== 'M' && g !== 'F') {
      out = out.replace(new RegExp(`\\b(do|da)\\s+${t}`, 'gi'), `do(a) ${token}`);
      out = out.replace(new RegExp(`\\b(no|na)\\s+${t}`, 'gi'), `no(a) ${token}`);
      out = out.replace(new RegExp(`\\b(o|a)\\s+${t}`, 'gi'), `o(a) ${token}`);
      out = out.replace(new RegExp(`\\b(um|uma)\\s+${t}`, 'gi'), `um(a) ${token}`);
      out = out.replace(new RegExp(`\\b(seu|sua)\\s+${t}`, 'gi'), `seu(a) ${token}`);
      out = out.replace(new RegExp(`\\b(seus|suas)\\s+${t}`, 'gi'), `seus(as) ${token}`);
      out = out.replace(new RegExp(`\\b(ao|à|aos|às)\\s+${t}`, 'gi'), `ao(a) ${token}`);
      return out;
    }

    const pick = (male, female) => (g === 'M' ? male : female);
    out = out.replace(new RegExp(`\\b(?:do\\(a\\)|da\\(o\\)|do|da)\\s+${t}`, 'gi'), () => pick('do', 'da') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:no\\(a\\)|na\\(o\\)|no|na)\\s+${t}`, 'gi'), () => pick('no', 'na') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:ao\\(a\\)|ao)\\s+${t}`, 'gi'), () => pick('ao', 'à') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:aos\\(as\\)|aos)\\s+${t}`, 'gi'), () => pick('aos', 'às') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:o\\(a\\)|a\\(o\\)|\\(a\\)o|\\(a\\)|o|a)\\s+${t}`, 'gi'), () => pick('o', 'a') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:um\\(a\\)|um|uma)\\s+${t}`, 'gi'), () => pick('um', 'uma') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:seu\\(a\\)|seu|sua)\\s+${t}`, 'gi'), () => pick('seu', 'sua') + ' ' + token);
    out = out.replace(new RegExp(`\\b(?:seus\\(as\\)|seus|suas)\\s+${t}`, 'gi'), () => pick('seus', 'suas') + ' ' + token);
    return out;
  };

  // {player2} primeiro para não conflitar com {player}
  text = applyFor(text, '{player2}', gender2);
  text = applyFor(text, '{player}', gender);

  // Pronomes soltos (dele/dela/ele/ela) - só quando há um único alvo, para não errar em 3 pessoas.
  const hasPlayer2 = text.includes('{player2}');
  if (!hasPlayer2) {
    if (gender !== 'M' && gender !== 'F') {
      text = text.replace(/\b(?:dele\/dela|dela\/dele|dele\(a\)|dela\(e\)|dele|dela)\b/gi, 'dele(a)');
      text = text.replace(/\b(?:ele\(a\)|ela\(e\)|ele|ela)\b/gi, 'ele(a)');
    } else {
      const pick = (male, female) => (gender === 'M' ? male : female);
      text = text.replace(/\b(?:dele\/dela|dela\/dele|dele\(a\)|dela\(e\)|dele|dela)\b/gi, () => pick('dele', 'dela'));
      text = text.replace(/\b(?:ele\(a\)|ela\(e\)|ele|ela)\b/gi, () => pick('ele', 'ela'));
    }
    text = text.replace(/\bo\(a\)\s+(masturba)\b/gi, (m, verb) => (gender === 'F' ? 'a' : 'o') + ' ' + verb);
  }

  return text;
}

/**
 * Mapeia termos em português para gênero ('M', 'F', 'any').
 */
export function mapPortugueseGender(str) {
  if (!str) return 'any';
  const s = str.toLowerCase().trim();
  if (s === 'm' || s === 'homem' || s.includes('mascul')) return 'M';
  if (s === 'f' || s === 'mulher' || s.includes('femin')) return 'F';
  return 'any';
}

/**
 * Insere texto na posição do cursor de um textarea.
 */
export function insertAtCursor(textarea, textToInsert) {
  if (!textarea) return;
  const start = textarea.selectionStart || 0;
  const end = textarea.selectionEnd || 0;
  const val = textarea.value || '';
  textarea.value = val.slice(0, start) + textToInsert + val.slice(end);
  const pos = start + textToInsert.length;
  textarea.selectionStart = textarea.selectionEnd = pos;
  textarea.focus();
}
