// Encuestas propuestas por la comunidad: comentarios del tipo "Cats vs Dogs". Sin dependencias de runtime.
import type { Poll } from './polls.ts';
import { isNameClean } from './ship.ts';

/** Mínimo de votos que necesita un comentario para convertirse en la encuesta del día. */
export const COMMUNITY_MIN_VOTES = 3;
export const MAX_OPTION_LENGTH = 24;
const MAX_LINE_LENGTH = 80;

const EMOJI_START = /^(\p{Extended_Pictographic}[️‍\p{Extended_Pictographic}]*)\s*/u;
const LINK = /https?:|www\.|\.(com|net|org|io|gg|ly)\b/i;
const MARKDOWN = /[*_~`>#]/g;
const TRAILING_PUNCTUATION = /[?!.,;:]+$/;

const parseOption = (raw: string): { text: string; emoji: string } | null => {
  let text = raw.replace(MARKDOWN, '').trim();
  let emoji = '';
  const found = EMOJI_START.exec(text);
  if (found?.[1]) {
    emoji = found[1];
    text = text.slice(found[0].length);
  }
  text = text.replace(TRAILING_PUNCTUATION, '').trim();
  if (text.length === 0 || text.length > MAX_OPTION_LENGTH) return null;
  if (LINK.test(text) || !isNameClean(text)) return null;
  return { text, emoji };
};

/**
 * Convierte un comentario del tipo "Cats vs Dogs" en una encuesta. Devuelve null si no tiene
 * ese formato, es demasiado largo, repite la misma opción o contiene enlaces o palabras prohibidas.
 */
export const parseVersus = (body: string, id: string, author: string): Poll | null => {
  const line =
    body
      .split('\n')
      .map((text) => text.trim())
      .find((text) => text.length > 0) ?? '';
  if (line.length === 0 || line.length > MAX_LINE_LENGTH) return null;
  const parts = line.split(/\s+(?:vs\.?|versus)\s+/i);
  if (parts.length !== 2) return null;
  const a = parseOption(parts[0] ?? '');
  const b = parseOption(parts[1] ?? '');
  if (!a || !b || a.text.toLowerCase() === b.text.toLowerCase()) return null;
  return {
    id,
    question: `${a.text} or ${b.text}?`,
    optionA: a.text,
    optionB: b.text,
    emojiA: a.emoji || '🅰️',
    emojiB: b.emoji || '🅱️',
    suggestedBy: author,
  };
};

/**
 * Preguntas añadidas por moderadores, una por línea: "Pregunta | 🍍 Opción A | 🚫 Opción B".
 * Las líneas no válidas se devuelven aparte para que el moderador las corrija.
 */
export const parseQuestionLines = (
  text: string,
  idPrefix: string
): { polls: Poll[]; rejected: string[] } => {
  const polls: Poll[] = [];
  const rejected: string[] = [];
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
  lines.forEach((line, index) => {
    const parts = line.split('|').map((part) => part.trim());
    const question = parts[0] ?? '';
    const a = parts.length === 3 ? parseOption(parts[1] ?? '') : null;
    const b = parts.length === 3 ? parseOption(parts[2] ?? '') : null;
    if (!a || !b || a.text.toLowerCase() === b.text.toLowerCase() || question.length === 0 || question.length > 80 || !isNameClean(question)) {
      rejected.push(line);
      return;
    }
    polls.push({
      id: `${idPrefix}-${index}`,
      question,
      optionA: a.text,
      optionB: b.text,
      emojiA: a.emoji || '🅰️',
      emojiB: b.emoji || '🅱️',
    });
  });
  return { polls, rejected };
};
