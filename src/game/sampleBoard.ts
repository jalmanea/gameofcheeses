import type { Board, Category, Clue } from './types';

const VALUES = [200, 400, 600, 800, 1000];

type Tile = [question: string, answer: string] | Pick<Clue, 'clue' | 'platterAnswers'>;

function category(name: string, tiles: Tile[]): Category {
  return {
    name,
    clues: tiles.map((t, i) =>
      Array.isArray(t) ? { value: VALUES[i], clue: t[0], answer: t[1] } : { value: VALUES[i], answer: '', ...t },
    ),
  };
}

/** Seeds the board library, and can be added back from it. Shows off every cheese. */
export const SAMPLE_BOARD: Board = {
  id: 'sample-board',
  title: 'Sample Board',
  categories: [
    category('Geography', [
      ['What is the largest ocean on Earth?', 'The Pacific Ocean'],
      ['Which country has the most people in South America?', 'Brazil'],
      ['Which sea does the Danube flow into?', 'The Black Sea'],
      ['What is the capital city of Canada?', 'Ottawa'],
      ['Which African country was formerly known as Abyssinia?', 'Ethiopia'],
    ]),
    category('Science', [
      ['H2O is the chemical formula for what?', 'Water'],
      ['Which planet is known as the Red Planet?', 'Mars'],
      ['What is the hardest natural substance?', 'Diamond'],
      ['Which part of the cell is called its powerhouse?', 'The mitochondrion'],
      ['Which element has the atomic number 1?', 'Hydrogen'],
    ]),
    category('History', [
      ['Which ship sank on its maiden voyage in 1912?', 'The Titanic'],
      ['Who was the first President of the United States?', 'George Washington'],
      ['Which wall fell in 1989?', 'The Berlin Wall'],
      ['Which ancient wonder stood in the harbor of Rhodes?', 'The Colossus of Rhodes'],
      ['Which 1215 charter limited the power of the English king?', 'The Magna Carta'],
    ]),
    category('Words', [
      ['What word means the opposite of "ancient"?', 'Modern'],
      ['What do you call a word that reads the same backward, like "level"?', 'A palindrome'],
      ['Which punctuation mark ends a question?', 'The question mark'],
      ['"Hangry" blends which two words?', 'Hungry and angry'],
      ['What is the longest word you can type with only the top letter row?', 'Typewriter'],
    ]),
    category('Sports', [
      ['Which sport uses a shuttlecock?', 'Badminton'],
      ['How many kilometers long is a marathon, to the nearest whole number?', '42'],
      ['Which country has won the most FIFA World Cups?', 'Brazil'],
      ['In tennis, which word means a score of zero?', 'Love'],
      ['Which city hosted the first modern Olympic Games in 1896?', 'Athens'],
    ]),
    category('Arts & Music', [
      ['Which famous smiling portrait did Leonardo da Vinci paint?', 'The Mona Lisa'],
      ['Which instrument has 88 keys?', 'The piano'],
      ['Who composed "The Four Seasons"?', 'Antonio Vivaldi'],
      // Made-up survey results, for trying out the Cheese Platter.
      {
        clue: 'Name something you bring to a picnic',
        platterAnswers: [
          { text: 'Sandwiches', points: 34 },
          { text: 'A blanket', points: 26 },
          { text: 'Drinks', points: 15 },
          { text: 'Fruit', points: 11 },
          { text: 'Chips', points: 8 },
          { text: 'A basket', points: 6 },
        ],
      },
      ['Which opera by Bizet is set in Seville?', 'Carmen'],
    ]),
  ],
  cheeseSettings: {
    randomCount: 4,
    pool: ['gouda', 'swiss', 'limburger', 'brie', 'mozzarella', 'feta', 'blue', 'wheel'],
    // Aged Parmesan and the Cheese Platter are never random, so the sample puts them on tiles.
    fixed: [
      { categoryIndex: 2, clueIndex: 2, cheese: 'parmesan' },
      { categoryIndex: 5, clueIndex: 3, cheese: 'platter' },
    ],
    platterPotMultiplier: 2,
  },
};
