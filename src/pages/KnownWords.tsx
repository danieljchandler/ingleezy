import { useNavigate } from "react-router-dom";
import { BandTile } from "@/components/caption/BandTile";
import { WordRow } from "@/components/caption/WordRow";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { SayingList } from "@/components/sayings/SayingList";
import { PageCorner } from "@/components/shell/PageCorner";
import { countSayings, KNOWN_WORDS } from "@/data/sayings";
import { FIRST_LESSONS } from "@/lib/firstLesson";

/** English words already used in Arabic: a first win for someone who thinks they know none. */
const KnownWords = () => {
  const navigate = useNavigate();
  return (
    <AppShell>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader
        section="كلمات"
        title={`تعرف ${countSayings(KNOWN_WORDS)} كلمة إنجليزية منذ الآن`}
        word="You know"
        subtitle="كلمات نستعملها بالعربية وأصلها إنجليزي. اسمع كيف تُقال هناك، وانتبه إلى ما يتغير."
      />
      <SayingList groups={KNOWN_WORDS} source="known-words" />
      <div className="mt-8">
        <BandTile
          title="ابدأ الدرس الأول"
          subtitle="سلّم وعرّف بنفسك بالإنجليزية"
          word="Lesson 1"
          onClick={() => navigate(`/learn/${FIRST_LESSONS.A1}`)}
        />
        <WordRow to="/everyday-phrases" title="عبارات نقولها كل يوم" subtitle="نعيماً، تسلم إيدك، الله يعطيك العافية" word="Every day" />
      </div>
    </AppShell>
  );
};

export default KnownWords;
