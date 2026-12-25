# Writing a lesson

One file per lesson in `units/`, checked by `src/lib/lessonContent.ts` (the shape) and
`src/test/curriculum.test.ts` (the rules below that a machine can check). `units/01-meeting-someone.json`
is the model: match its length, tone and level of detail.

**Learner:** an Arab adult who had school English, reads Latin letters, and freezes when someone talks.
**Aim:** they can handle this one situation tomorrow. Everything in the lesson serves it.

## English
- Say what people really say. Short turns, contractions, natural fillers. No textbook English ("How do you do?").
- Stay at the lesson's CEFR level: grammar and vocabulary from this and earlier lessons, plus what the situation needs. Dialogue lines: up to about 9 words at A1, 13 at A2, 18 at B1.
- American spelling and usage. Speakers may be British, Indian or Filipino where the learner would meet them; accents live in the voice, never in misspelled or "broken" English, and those speakers are competent.
- Every word and chunk appears in the dialogue, or in its own example sentence in a natural way. At least 8 of them appear in the dialogue.
- Chunks before single words: 4 to 6 whole phrases first (`I'd like…`, `How much is it?`), then single words. A chunk is written as you would say it, with a capital only for a full sentence or question. Single words are lower case, nouns without an article.
- A word is taught once in the whole course. Do not reuse another lesson's headword.
- No real companies, no real people, no politics, religion, alcohol, dating or pork. Names: a mix of Arab and other names. Do not tie the course to one country.

## Arabic
- `ar`, notes, explanations and questions: simple modern Arabic that a tired adult reads once. No dialect words, no literary words, no diacritics except where a word is ambiguous. Address the learner in the masculine singular (the app does). Dialogue lines take the gender of the person spoken to.
- Translate the meaning, not the words. If the Arabic sounds translated, rewrite it.
- `gulf`, `egyptian`, `yemeni`: give one only where people there really say something else in daily speech. If you are not sure a form is real, leave it out: a missing form shows the simple Arabic, a wrong one teaches nonsense. Yemeni is Sanaani-leaning. Never copy Gulf into Yemeni to fill the gap.
- `dialects`: the grammar explanation, the mistake's reason and the sound explanation as Gulf, Egyptian and Yemeni speakers would say them (stage 1 has all three; the others are explained in simple Arabic until these have been read). Line for line with the simple Arabic, with the same English in each line. Change the simple Arabic and change all three. `reviewed` stays `false` until a native speaker of that dialect has read it.
- English inside an Arabic sentence stays in Latin letters: «نقول I am».
- Arabic punctuation (، ؟ ؛) in Arabic, English punctuation in English. Digits 0-9.
- Never use em or en dashes. No emoji.

## Parts
- `canDo`: "I can …", concrete, checkable by the learner.
- `dialogue`: 8 to 12 lines, a small real problem that gets solved. `questions`: 2 or 3, in Arabic, answerable from **listening** only; the wrong options are plausible, not silly. Vary which option is right.
- `words`: 13 to 15. `note` only when there is a trap (false friend, wrong register, common Arabic-speaker error).
- `grammar`: the one point this situation needs. `explain`: start from what Arabic does, then what English does. `mistake`: an error Arabic speakers really make. `practice`: 6 items, 4 `choice` and 2 `order`; exactly one right answer each (check that no other option could also be right); test the point, not vocabulary; vary the position of the right answer. An `order` sentence is 4 to 8 words with only one correct order.
- `sound`: one thing to hear or say that this situation provokes.
- `speak`: 4 prompts in Arabic telling them what to say, with a model answer.
- `tryIt`: 2 things to do today without anyone's help.
- `gaps`: which of these the lesson really teaches: G1 weak vowels, word stress; G2 present perfect or past simple; G3 phrasal verbs; G4 capitals and punctuation; G6 sound pairs (p/b, f/v, i/ee, e/a, ch/sh); G7 do/does/did in questions and negatives, connected speech, silent letters.
