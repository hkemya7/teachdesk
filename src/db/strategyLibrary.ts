// Built-in remedial strategies for the four skill categories: practical, short, ESL-friendly.
// Keyed by skill name so they attach to the matching skill when seeded.
// Teachers can add their own strategies in Settings → Skills & strategies.

export interface LibraryStrategy { title: string; steps: string; eslTip: string }

export const SKILL_VOCAB = 'Vocabulary';
export const SKILL_READING = 'Reading & Literary Skills';
export const SKILL_GRAMMAR = 'Grammar';
export const SKILL_WRITING = 'Writing';

export const STRATEGY_LIBRARY: Record<string, LibraryStrategy[]> = {
  [SKILL_VOCAB]: [
    { title: 'Context clue types', steps: 'Teach four clue types (definition, synonym, antonym, example) with signal words (is, or, but, such as). Students label the clue type before guessing the meaning.', eslTip: 'Post the signal words on the wall with Arabic translations.' },
    { title: 'Word map (Frayer)', steps: 'Definition, picture, example sentence, non-example. Use for the 5 key words of each unit.', eslTip: 'Pictures and cognates make the words stick.' },
    { title: 'Cover, guess, check', steps: 'Cover the word, read the sentence, guess a word that fits, then uncover and compare. Confirm with a dictionary.', eslTip: 'Allow the first guess in Arabic, then find the English word.' },
    { title: 'Five-a-day review', steps: 'Start each lesson with 5 unit words: say it, show a picture, use it in a sentence, quick 1-minute pair quiz.', eslTip: 'Short daily repetition beats one long review before the test.' },
    { title: 'Vocabulary journal', steps: 'Students keep a journal: word, meaning in English, Arabic translation, own sentence. Check 5 entries a week.', eslTip: 'Own sentences show real understanding, not memorising.' },
  ],
  [SKILL_READING]: [
    { title: 'It says / I say / And so (inference)', steps: 'Three columns: text evidence (It says), background knowledge (I say), conclusion (And so). Model one, then pairs, then individually.', eslTip: 'Frames for each column: "The text says…", "I know that…", "So I think…".' },
    { title: 'Headline it (main idea)', steps: 'After each paragraph, students write a 5–8 word "newspaper headline". Then combine the headlines into one sentence: the main idea.', eslTip: 'Give a bank of strong verbs (shows, explains, warns, proves).' },
    { title: 'Topic → theme ladder (literary)', steps: 'Name the topic in one word (friendship) → ask "What does the story say about it?" → write the lesson as a full sentence.', eslTip: 'Provide common topics with Arabic equivalents.' },
    { title: 'Story map (literary elements)', steps: 'Fill a story map: characters, setting, problem, key events, solution. Use it to answer selection questions.', eslTip: 'Use pictures from the selection for each box first.' },
    { title: 'Picture inferences', steps: 'Show a detailed photo: "What is happening? What clues tell you?" before moving to the text.', eslTip: 'Removes the language barrier so students practise the thinking first.' },
    { title: 'Question-type practice', steps: 'Sort past test questions by type (detail, main idea, inference, vocabulary, character). Model how to find the answer for each type in the text.', eslTip: 'Teach question words (why, how, which best describes) explicitly.' },
  ],
  [SKILL_GRAMMAR]: [
    { title: 'Mini-lesson + 5 sentence fix', steps: 'A 5-minute focused lesson on one rule (e.g. subject–verb agreement), then fix 5 sentences that contain only that error.', eslTip: 'Contrast with Arabic structure where the rule differs.' },
    { title: 'Sentence combining', steps: 'Combine two short sentences using a target structure (because, although, who/which).', eslTip: 'Provide connector cards with example sentences.' },
    { title: 'Notice it in the selection', steps: 'Find the week\'s grammar point in the reading selection, highlight it, and explain why it is used there.', eslTip: 'Seeing grammar in a real text helps students remember it.' },
    { title: 'Error hunt in own writing', steps: 'Students check their own paragraph for one error type only, using a coloured pen.', eslTip: 'One error type at a time avoids overload.' },
  ],
  [SKILL_WRITING]: [
    { title: 'Hamburger paragraph', steps: 'Top bun = topic sentence; fillings = 2–3 details with examples; bottom bun = concluding sentence. Plan on a hamburger organiser before writing.', eslTip: 'Frames: "One reason is…", "For example…", "In conclusion…".' },
    { title: 'COPS checklist', steps: 'Capitals, Organisation, Punctuation, Spelling. Students tick each letter after re-reading their work.', eslTip: 'Keep the checklist taped to the desk.' },
    { title: 'Shared writing', steps: 'Teacher and class write one paragraph together, thinking aloud. Then students write their own on a similar prompt.', eslTip: 'Shared writing models language students can borrow.' },
    { title: 'Paragraph surgery', steps: 'Give a weak paragraph; students add a topic sentence, remove an off-topic sentence, and add a transition.', eslTip: 'Focus on structure first, grammar second.' },
    { title: 'Daily sentence edit', steps: 'Project one sentence with 3–4 errors each day; students fix it in 3 minutes and explain one fix.', eslTip: 'Recycle the most common class errors.' },
  ],
};

/** Old (phase 2) sub-skills → the four categories, used once to move existing data. */
export const OLD_SKILL_TO_CATEGORY: Record<string, string> = {
  'Central Idea': SKILL_READING,
  Theme: SKILL_READING,
  Inference: SKILL_READING,
  'Text Structure': SKILL_READING,
  "Author's Purpose": SKILL_READING,
  'Point of View': SKILL_READING,
  'Vocabulary in Context': SKILL_VOCAB,
  'Writing Conventions': SKILL_WRITING,
  'Paragraph Writing': SKILL_WRITING,
};
