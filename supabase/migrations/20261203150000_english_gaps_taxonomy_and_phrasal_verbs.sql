-- English gaps (G2, G3, G4):
--   1. Extend the grammar-concept taxonomy with `present-perfect` and
--      `phrasal-verbs` (placed before `verb-conjugation` so specific terms
--      match first) and re-key matching `curriculum_concepts` rows.
--      The `_grammar_kw` CTE mirrors CATEGORY_KEYWORDS in
--      supabase/functions/_shared/grammarTaxonomy.ts (pinned by
--      src/test/grammarTaxonomy.test.ts).
--   2. Seed a `phrasal-verbs` occasion in `public.set_phrase_occasions` for
--      each supported dialect (Gulf, Egyptian, Yemeni).
--   3. Seed `public.interference_rules` rows for present perfect vs past
--      simple, phrasal verbs, and capitalization/punctuation mechanics.

WITH _grammar_kw (priority, category, keyword) AS (
  VALUES
  (1, 'articles', 'article'),
  (2, 'articles', 'articles'),
  (3, 'articles', 'a/an'),
  (4, 'articles', 'definite article'),
  (5, 'articles', 'indefinite article'),
  (6, 'articles', 'أداة التعريف'),
  (7, 'articles', 'أداة تنكير'),
  (8, 'articles', 'ادوات التعريف'),
  (9, 'prepositions', 'preposition'),
  (10, 'prepositions', 'prepositions'),
  (11, 'prepositions', 'حرف جر'),
  (12, 'prepositions', 'حروف الجر'),
  (13, 'prepositions', 'حروف جر'),
  (14, 'negation', 'negation'),
  (15, 'negation', 'negative'),
  (16, 'negation', 'negate'),
  (17, 'negation', 'negating'),
  (18, 'negation', 'نفي'),
  (19, 'negation', 'منفي'),
  (20, 'possessives', 'possessive'),
  (21, 'possessives', 'possession'),
  (22, 'possessives', 'possessed'),
  (23, 'possessives', 'genitive'),
  (24, 'possessives', 'idafa'),
  (25, 'possessives', 'idaafa'),
  (26, 'possessives', 'iḍāfa'),
  (27, 'possessives', 'اضافة'),
  (28, 'possessives', 'ملكية'),
  (29, 'questions', 'question'),
  (30, 'questions', 'questions'),
  (31, 'questions', 'interrogative'),
  (32, 'questions', 'asking'),
  (33, 'questions', 'wh word'),
  (34, 'questions', 'wh words'),
  (35, 'questions', 'سؤال'),
  (36, 'questions', 'اسئلة'),
  (37, 'questions', 'استفهام'),
  (38, 'pronouns', 'pronoun'),
  (39, 'pronouns', 'pronouns'),
  (40, 'pronouns', 'demonstrative'),
  (41, 'pronouns', 'demonstratives'),
  (42, 'pronouns', 'ضمير'),
  (43, 'pronouns', 'ضمائر'),
  (44, 'pronouns', 'اشارة'),
  (45, 'sentence-structure', 'sentence structure'),
  (46, 'sentence-structure', 'word order'),
  (47, 'sentence-structure', 'syntax'),
  (48, 'sentence-structure', 'nominal sentence'),
  (49, 'sentence-structure', 'verbal sentence'),
  (50, 'sentence-structure', 'clause'),
  (51, 'sentence-structure', 'بنية الجملة'),
  (52, 'sentence-structure', 'ترتيب'),
  (53, 'present-perfect', 'present perfect'),
  (54, 'present-perfect', 'past participle'),
  (55, 'present-perfect', 'since vs for'),
  (56, 'present-perfect', 'already and yet'),
  (57, 'present-perfect', 'ever and never'),
  (58, 'present-perfect', 'مضارع تام'),
  (59, 'present-perfect', 'المضارع التام'),
  (60, 'phrasal-verbs', 'phrasal verb'),
  (61, 'phrasal-verbs', 'phrasal verbs'),
  (62, 'phrasal-verbs', 'verb particle'),
  (63, 'phrasal-verbs', 'separable verb'),
  (64, 'phrasal-verbs', 'فعل مركب'),
  (65, 'phrasal-verbs', 'أفعال مركبة'),
  (66, 'phrasal-verbs', 'افعال مركبة'),
  (67, 'verb-conjugation', 'conjugation'),
  (68, 'verb-conjugation', 'conjugate'),
  (69, 'verb-conjugation', 'conjugating'),
  (70, 'verb-conjugation', 'verb'),
  (71, 'verb-conjugation', 'verbs'),
  (72, 'verb-conjugation', 'tense'),
  (73, 'verb-conjugation', 'past tense'),
  (74, 'verb-conjugation', 'present tense'),
  (75, 'verb-conjugation', 'future tense'),
  (76, 'verb-conjugation', 'imperative'),
  (77, 'verb-conjugation', 'imperfect'),
  (78, 'verb-conjugation', 'perfect'),
  (79, 'verb-conjugation', 'تصريف'),
  (80, 'verb-conjugation', 'فعل'),
  (81, 'verb-conjugation', 'افعال')
)
UPDATE public.curriculum_concepts c
SET key = kw.category
FROM (
  SELECT DISTINCT ON (c2.id) c2.id, k.category
  FROM public.curriculum_concepts c2
  JOIN _grammar_kw k
    ON position(k.keyword IN lower(c2.key)) > 0
  WHERE c2.kind = 'grammar'
    AND c2.key NOT IN (SELECT DISTINCT category FROM _grammar_kw)
    AND k.category IN ('present-perfect', 'phrasal-verbs')
  ORDER BY c2.id, k.priority
) kw
WHERE c.id = kw.id;

INSERT INTO public.set_phrase_occasions
  (slug, name, name_arabic, description, icon_name, display_order, dialect, difficulty_floor, status)
VALUES
  ('phrasal-verbs', 'Phrasal Verbs', 'الأفعال المركبة', 'أفعال مركبة شائعة في المحادثة اليومية مثل turn on وlook up وgive up', 'Link2', 90, 'Gulf', 'A2', 'published'),
  ('phrasal-verbs', 'Phrasal Verbs', 'الأفعال المركبة', 'أفعال مركبة شائعة في المحادثة اليومية مثل turn on وlook up وgive up', 'Link2', 90, 'Egyptian', 'A2', 'published'),
  ('phrasal-verbs', 'Phrasal Verbs', 'الأفعال المركبة', 'أفعال مركبة شائعة في المحادثة اليومية مثل turn on وlook up وgive up', 'Link2', 90, 'Yemeni', 'A2', 'published')
ON CONFLICT (dialect, slug) DO NOTHING;

INSERT INTO public.interference_rules
  (dialect, category, rule, explanation_ar, examples, priority, status, source)
SELECT v.dialect, v.category, v.rule, v.explanation_ar, v.examples::jsonb, v.priority, 'approved', 'manual'
FROM (
  VALUES
  (
    NULL::text,
    'morphology',
    'Arabic has one past form and no present perfect; distinguish past simple (finished time like yesterday) from present perfect (have/has + past participle for life experience, unfinished time with since/for, or present result).',
    'العربية تستخدم صيغة ماضٍ واحدة ولا تفرق بين الماضي البسيط والمضارع التام: استخدم الماضي البسيط مع وقت منتهٍ مثل yesterday، والمضارع التام (have/has + التصريف الثالث) للخبرة أو الحدث المستمر مع since وfor وalready.',
    '{"bad": ["I saw this movie already", "I have seen him yesterday", "She lives here since 2020"], "good": ["I have seen this movie already", "I saw him yesterday", "She has lived here since 2020"]}'
    , 4
  ),
  (
    NULL::text,
    'morphology',
    'Phrasal verbs pair a verb with a particle that changes its meaning; object pronouns go between verb and particle (turn it on, not turn on it), and avoid stiff literal translations.',
    'الأفعال المركبة يتغير معناها مع حرف الجر المرافق، وإذا كان المفعول ضميراً يأتي في الوسط: turn it on وليس turn on it.',
    '{"bad": ["turn on it", "pick up him", "I will search my keys"], "good": ["turn it on", "pick him up", "I will look for my keys"]}'
    , 3
  ),
  (
    NULL::text,
    'register',
    'Arabic has no capital letters and uses Arabic punctuation (، ؟ ؛); English requires uppercase I, capitalized sentence starts, and ASCII punctuation (, ? ;).',
    'العربية لا تحتوي على أحرف كبيرة وتستخدم علامات الترقيم العربية (، ؟ ؛). في الإنجليزية اكتب الضمير I بحرف كبير دائماً، وابدأ كل جملة بحرف كبير، واستخدم الفاصلة وعلامة الاستفهام الإنجليزية (, ? ;).',
    '{"bad": ["i went home. it was late؟", "yes، i agree"], "good": ["I went home. It was late?", "Yes, I agree"]}'
    , 3
  )
) AS v(dialect, category, rule, explanation_ar, examples, priority)
WHERE NOT EXISTS (
  SELECT 1 FROM public.interference_rules existing WHERE existing.rule = v.rule
);
