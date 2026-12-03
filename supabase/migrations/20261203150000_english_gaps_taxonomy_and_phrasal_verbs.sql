-- English gaps (G2, G3, G4):
--   1. Extend the grammar-concept taxonomy with `present-perfect` and
--      `phrasal-verbs` (placed before `verb-conjugation` so specific terms
--      match first) and merge/re-key matching `curriculum_concepts` rows
--      safely per (dialect, canonical) without colliding on
--      UNIQUE (kind, key, dialect).
--      The `_grammar_kw` VALUES table mirrors CATEGORY_KEYWORDS in
--      supabase/functions/_shared/grammarTaxonomy.ts (pinned by
--      src/test/grammarTaxonomy.test.ts).
--   2. Seed a `phrasal-verbs` occasion in `public.set_phrase_occasions` for
--      each supported dialect (Gulf, Egyptian, Yemeni).
--   3. Seed `public.interference_rules` rows for present perfect vs past
--      simple, phrasal verbs, and capitalization/punctuation mechanics.

DO $$
DECLARE
  rec       record;
  survivor  uuid;
  merged    int := 0;
  rekeyed   int := 0;
BEGIN

CREATE TEMP TABLE _grammar_canon ON COMMIT DROP AS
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
),
normalised AS (
  SELECT
    c.id,
    c.dialect,
    c.key,
    c.display_english,
    c.created_at,
    btrim(regexp_replace(
      lower(regexp_replace(c.key, '[ً-ْٰ]', '', 'g')),
      '[^[:alnum:]؀-ۿ]+', ' ', 'g'
    )) AS n
  FROM public.curriculum_concepts c
  WHERE c.kind = 'grammar'
),
variants AS (
  SELECT
    *,
    regexp_replace(n, '(^| )ال([^ ]{2,})', '\1\2', 'g') AS n_match
  FROM normalised
),
matched AS (
  SELECT
    v.id,
    v.dialect,
    v.key,
    v.display_english,
    v.created_at,
    (SELECT k.category
       FROM _grammar_kw k
      WHERE v.n_match ~ ('(^| )' || k.keyword || '( |$)')
      ORDER BY k.priority
      LIMIT 1) AS canonical
  FROM variants v
  WHERE v.n <> ''
)
SELECT id, dialect, key, display_english, created_at, canonical
  FROM matched
 WHERE canonical IN ('present-perfect', 'phrasal-verbs');

FOR rec IN
  SELECT dialect, canonical, count(*) AS n
    FROM _grammar_canon
   GROUP BY dialect, canonical
LOOP
  SELECT id INTO survivor
    FROM _grammar_canon
   WHERE dialect = rec.dialect AND canonical = rec.canonical
   ORDER BY (key = canonical) DESC, created_at ASC, id ASC
   LIMIT 1;

  IF rec.n > 1 THEN
    DELETE FROM public.content_concept_links l
     WHERE l.concept_id IN (
             SELECT id FROM _grammar_canon
              WHERE dialect = rec.dialect AND canonical = rec.canonical AND id <> survivor
           )
       AND (
             EXISTS (
               SELECT 1 FROM public.content_concept_links s
                WHERE s.concept_id = survivor
                  AND s.content_type = l.content_type
                  AND s.content_id = l.content_id
                  AND s.role = l.role
             )
             OR EXISTS (
               SELECT 1 FROM public.content_concept_links o
                WHERE o.concept_id IN (
                        SELECT id FROM _grammar_canon
                         WHERE dialect = rec.dialect AND canonical = rec.canonical
                           AND id <> survivor
                      )
                  AND o.content_type = l.content_type
                  AND o.content_id = l.content_id
                  AND o.role = l.role
                  AND o.id < l.id
             )
           );

    UPDATE public.content_concept_links l
       SET concept_id = survivor
     WHERE l.concept_id IN (
             SELECT id FROM _grammar_canon
              WHERE dialect = rec.dialect AND canonical = rec.canonical AND id <> survivor
           );

    WITH losers AS (
      SELECT id FROM _grammar_canon
       WHERE dialect = rec.dialect AND canonical = rec.canonical AND id <> survivor
    ),
    folded AS (
      SELECT
        m.user_id,
        sum(m.exposures)  AS exposures,
        sum(m.correct)    AS correct,
        sum(m.incorrect)  AS incorrect,
        min(m.ease)       AS ease,
        max(m.last_seen_at) AS last_seen_at,
        min(m.next_due_at)  AS next_due_at,
        min(array_position(
          ARRAY['new','learning','familiar','strong','mastered']::text[],
          m.strength::text
        )) AS rung
      FROM public.user_concept_mastery m
      WHERE m.concept_id IN (SELECT id FROM losers) OR m.concept_id = survivor
      GROUP BY m.user_id
    )
    INSERT INTO public.user_concept_mastery
      (user_id, concept_id, exposures, correct, incorrect, ease, strength, last_seen_at, next_due_at)
    SELECT
      f.user_id, survivor, f.exposures, f.correct, f.incorrect, f.ease,
      (ARRAY['new','learning','familiar','strong','mastered'])[f.rung]::public.mastery_strength,
      f.last_seen_at, f.next_due_at
    FROM folded f
    ON CONFLICT (user_id, concept_id) DO UPDATE SET
      exposures    = EXCLUDED.exposures,
      correct      = EXCLUDED.correct,
      incorrect    = EXCLUDED.incorrect,
      ease         = EXCLUDED.ease,
      strength     = EXCLUDED.strength,
      last_seen_at = EXCLUDED.last_seen_at,
      next_due_at  = EXCLUDED.next_due_at;

    UPDATE public.curriculum_concepts c
       SET display_english = sub.gloss
      FROM (
        SELECT g.display_english AS gloss
          FROM _grammar_canon g
         WHERE g.dialect = rec.dialect AND g.canonical = rec.canonical
           AND g.id <> survivor AND g.display_english IS NOT NULL
         ORDER BY g.created_at ASC, g.id ASC
         LIMIT 1
      ) sub
     WHERE c.id = survivor AND c.display_english IS NULL;

    DELETE FROM public.curriculum_concepts
     WHERE id IN (
             SELECT id FROM _grammar_canon
              WHERE dialect = rec.dialect AND canonical = rec.canonical AND id <> survivor
           );
    merged := merged + rec.n - 1;
  END IF;

  UPDATE public.curriculum_concepts c
     SET key = rec.canonical,
         display_english = COALESCE(c.display_english, g.key)
    FROM _grammar_canon g
   WHERE c.id = survivor AND g.id = survivor AND c.key <> rec.canonical;
  IF FOUND THEN rekeyed := rekeyed + 1; END IF;
END LOOP;

RAISE NOTICE 'grammar concepts (G2/G3): % merged away, % re-keyed', merged, rekeyed;
END $$;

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
