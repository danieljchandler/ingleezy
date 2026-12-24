import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageCorner } from "@/components/shell/PageCorner";
import { Footer } from "@/components/Footer";

const Terms = () => {
  return (
    <AppShell>
      <div className="mb-3 empty:hidden"><PageCorner /></div>
      <PageHeader title="شروط الاستخدام" word="Terms" section="Ingleezy" subtitle="آخر تحديث: 29 مايو 2026. النص بالإنجليزية." />
      {/* The text is in English, so it reads left to right. */}
      <article dir="ltr" lang="en" className="max-w-none font-english text-[15px] leading-7 [&_h2]:mb-1 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p]:mt-2 [&_ul]:list-disc [&_ul]:ps-5">

        <p>
          Welcome to Ingleezy. By creating an account or using this site you agree to
          these terms. They're written in plain English on purpose.
        </p>

        <h2>What Ingleezy is</h2>
        <p>
          Ingleezy is a web app for Arabic speakers learning everyday spoken English,
          with explanations in their own dialect (Gulf, Egyptian, Yemeni). We provide lessons, flashcards, audio, AI-assisted
          practice, and tools to learn from real media (videos, social posts,
          transcriptions you upload).
        </p>

        <h2>Your account</h2>
        <ul>
          <li>You must be at least 13 years old to create an account.</li>
          <li>You're responsible for keeping your password safe.</li>
          <li>Don't share your account with others.</li>
          <li>One person, one account.</li>
        </ul>

        <h2>Acceptable use</h2>
        <p>Don't do any of the following:</p>
        <ul>
          <li>Upload copyrighted material you don't have the right to use.</li>
          <li>Upload anything illegal, hateful, harassing, or sexually explicit.</li>
          <li>Try to break, probe, or overload our systems.</li>
          <li>Resell or redistribute the content without permission.</li>
          <li>Use the AI features to generate harmful, deceptive, or illegal content.</li>
        </ul>
        <p>
          We may suspend or remove accounts that violate these rules, with no refund.
        </p>

        <h2>Free and paid plans</h2>
        <p>
          We offer a free tier with daily limits on AI-heavy features (transcription,
          image generation, conversation practice, etc.). Paid plans remove or raise
          those limits. Prices, limits and features can change with notice. If you
          cancel a paid plan you keep access until the end of the current billing
          period; we don't pro-rate refunds.
        </p>

        <h2>Your content</h2>
        <p>
          You keep ownership of audio, text, or media you upload. You grant Ingleezy a
          limited license to store, process, and display that content so we can
          provide the service to you (e.g. transcribing audio, generating
          flashcards). We won't sell your content.
        </p>

        <h2>Contributing practice recordings (optional)</h2>
        <p>
          In Settings you can choose to contribute your pronunciation practice
          recordings. This is <strong>off by default</strong>. If you turn it on, we
          keep the audio clips you record during pronunciation practice, together
          with the phrase you were practising and the score you received, and we may
          use them to improve Arabic speech recognition and the learning features in
          Ingleezy — including training or fine-tuning speech and language models.
        </p>
        <p>
          Contributed recordings are stored privately, are never published or shared
          as identifiable audio, and are kept separate from your name and email in
          our training data. You can turn contribution off at any time in Settings —
          new recordings stop being kept immediately. To have previously contributed
          recordings deleted, contact us and we will remove them.
        </p>

        <h2>AI-generated content</h2>
        <p>
          Ingleezy uses AI models to generate translations, explanations, images, audio,
          and example sentences. AI output can be wrong. Don't rely on it for
          professional, legal, medical, or safety-critical decisions.
        </p>

        <h2>No warranty</h2>
        <p>
          The service is provided "as is". We don't guarantee uninterrupted access,
          perfect accuracy of any content, or fitness for any particular purpose.
        </p>

        <h2>Limitation of liability</h2>
        <p>
          To the maximum extent allowed by law, Ingleezy's liability for any claim
          related to the service is limited to the amount you paid us in the 12
          months before the claim.
        </p>

        <h2>Changes</h2>
        <p>
          We may update these terms. If a change is material we'll tell you in the
          app or by email. Continuing to use Ingleezy after a change means you accept
          the new terms.
        </p>

        <h2>Contact</h2>
        <p>
          Questions? Email <a href="mailto:hello@ingleezy.app">hello@ingleezy.app</a>.
        </p>
      </article>
      <Footer />
    </AppShell>
  );
};

export default Terms;
