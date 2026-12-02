// Lista inicial de encuestas del creador (borrador, editable). Solo temas ligeros: nada de política,
// religión ni temas delicados. Sin dependencias.

export type Poll = {
  id: string;
  question: string;
  optionA: string;
  optionB: string;
  emojiA: string;
  emojiB: string;
  /** Usuario de Reddit que propuso la pregunta, si vino de la comunidad. */
  suggestedBy?: string;
};

export const POLLS: readonly Poll[] = [
  { id: 'pineapple', question: 'Pineapple on pizza?', optionA: 'Pineapple', optionB: 'No Pineapple', emojiA: '🍍', emojiB: '🚫' },
  { id: 'cats-dogs', question: 'Cats or dogs?', optionA: 'Cats', optionB: 'Dogs', emojiA: '🐱', emojiB: '🐶' },
  { id: 'cereal-soup', question: 'Is cereal a soup?', optionA: 'Soup', optionB: 'Not Soup', emojiA: '🥣', emojiB: '🥄' },
  { id: 'hotdog-sandwich', question: 'Is a hot dog a sandwich?', optionA: 'Sandwich', optionB: 'Not Sandwich', emojiA: '🥪', emojiB: '🌭' },
  { id: 'milk-first', question: 'Milk or cereal first?', optionA: 'Milk First', optionB: 'Cereal First', emojiA: '🥛', emojiB: '🥣' },
  { id: 'morning-night', question: 'Morning person or night owl?', optionA: 'Morning', optionB: 'Night', emojiA: '🌅', emojiB: '🦉' },
  { id: 'tabs-spaces', question: 'Tabs or spaces?', optionA: 'Tabs', optionB: 'Spaces', emojiA: '↹', emojiB: '␣' },
  { id: 'mountains-beach', question: 'Mountains or beach?', optionA: 'Mountains', optionB: 'Beach', emojiA: '⛰️', emojiB: '🏖️' },
  { id: 'coffee-tea', question: 'Coffee or tea?', optionA: 'Coffee', optionB: 'Tea', emojiA: '☕', emojiB: '🍵' },
  { id: 'toilet-paper', question: 'Toilet paper: over or under?', optionA: 'Over', optionB: 'Under', emojiA: '⬆️', emojiB: '⬇️' },
  { id: 'sweet-salty', question: 'Sweet or salty snacks?', optionA: 'Sweet', optionB: 'Salty', emojiA: '🍬', emojiB: '🥨' },
  { id: 'summer-winter', question: 'Summer or winter?', optionA: 'Summer', optionB: 'Winter', emojiA: '☀️', emojiB: '❄️' },
  { id: 'ketchup-fridge', question: 'Ketchup in the fridge?', optionA: 'Fridge', optionB: 'Pantry', emojiA: '🧊', emojiB: '🍅' },
  { id: 'gif-pronounce', question: 'GIF: hard G or soft G?', optionA: 'Hard G', optionB: 'Soft G', emojiA: '🅶', emojiB: '🅹' },
  { id: 'pancakes-waffles', question: 'Pancakes or waffles?', optionA: 'Pancakes', optionB: 'Waffles', emojiA: '🥞', emojiB: '🧇' },
  { id: 'books-movies', question: 'The book or the movie?', optionA: 'Book', optionB: 'Movie', emojiA: '📖', emojiB: '🎬' },
  { id: 'shower-bath', question: 'Shower or bath?', optionA: 'Shower', optionB: 'Bath', emojiA: '🚿', emojiB: '🛁' },
  { id: 'dark-light', question: 'Dark mode or light mode?', optionA: 'Dark Mode', optionB: 'Light Mode', emojiA: '🌙', emojiB: '💡' },
  { id: 'chocolate-vanilla', question: 'Chocolate or vanilla?', optionA: 'Chocolate', optionB: 'Vanilla', emojiA: '🍫', emojiB: '🍦' },
  { id: 'pirates-ninjas', question: 'Pirates or ninjas?', optionA: 'Pirates', optionB: 'Ninjas', emojiA: '🏴‍☠️', emojiB: '🥷' },
];

/** Número de días desde 1970-01-01 para una fecha 'YYYY-MM-DD' (UTC). */
export const dayNumber = (day: string): number =>
  Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** Encuesta de la lista del creador que toca en un día: rota por la lista sin repetir seguidas. */
export const pollForDay = (day: string, polls: readonly Poll[] = POLLS): Poll => {
  const index = ((dayNumber(day) % polls.length) + polls.length) % polls.length;
  return polls[index] as Poll;
};

export const pollById = (id: string): Poll | undefined =>
  POLLS.find((poll) => poll.id === id);
