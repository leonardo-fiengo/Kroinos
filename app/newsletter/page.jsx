import Image from "next/image";
import { BookOpen, MapPin, Wine } from "lucide-react";
import NewsletterForm from "@/components/NewsletterForm";
import { newsletterSignupAvailable } from "@/lib/newsletter";
import styles from "./newsletter.module.css";

export const metadata = {
  title: "Lettere",
  description: "Le lettere di Kroinos: territori, assaggi e storie nella tua casella di posta.",
  alternates: { canonical: "/newsletter" }
};

const themes = [
  { icon: MapPin, name: "Luoghi", text: "Territori, paesaggi e le persone che li rendono unici." },
  { icon: Wine, name: "Assaggi", text: "Bottiglie, abbinamenti e dettagli da riscoprire nel bicchiere." },
  { icon: BookOpen, name: "Storie", text: "Incontri, curiosità e idee che meritano un po’ di tempo." }
];

export default function NewsletterPage() {
  const available = newsletterSignupAvailable();
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.hero} aria-labelledby="lettere-title">
          <div className={styles.intro}>
            <div className={styles.eyebrow}><span /> KROINOS <span className={styles.slash}>/</span> LETTERE</div>
            <h1 id="lettere-title" className={styles.title}>Lettere,<br /><em>senza rumore.</em></h1>
            <p className={styles.lead}>Un territorio, tre bottiglie, una storia da conservare. Il vino raccontato attraverso i suoi luoghi e le sue persone, direttamente nella tua casella di posta.</p>
            <div className={styles.signup}>
              <h2 className={styles.signupTitle}>Prenditi il tempo di leggerci.</h2>
              <p className={styles.signupCopy}>Iscriviti per ricevere le prossime lettere di Kroinos. Potrai cancellarti quando vuoi.</p>
              <NewsletterForm available={available} />
            </div>
            <p className={styles.signature}><span /> A cura di Carmen Buongiovanni</p>
          </div>
          <figure className={styles.showcase} aria-label="Esempio grafico di una lettera Kroinos">
            <div className={styles.showcaseMeta}><span>FORMATO EDITORIALE</span><span>ANTEPRIMA GRAFICA</span></div>
            <div className={styles.previewStack}>
              <div aria-hidden="true" className={styles.backSheet} />
              <div className={styles.letter}>
                <div className={styles.letterMasthead}>
                  <span className={styles.mark}><Image src="/favicon-v2.svg" width={30} height={30} alt="" unoptimized /></span>
                  <span className={styles.letterBrand}>kroinos<span className={styles.letterBrandSuffix}> / lettere</span></span>
                </div>
                <div className={styles.letterIllustration} aria-hidden="true">
                  <div className={styles.illustrationText}><span>VINO &amp; TEMPO</span><strong>Il tempo<br />del vino.</strong></div>
                  <div className={styles.circle} />
                  <Image src="/images/wine-bottle-cutout.png" width={1239} height={1269} alt="" sizes="(max-width: 650px) 140px, 220px" className={styles.bottle} />
                </div>
                <div className={styles.letterBody}>
                  <div className={styles.letterKicker}>APPUNTI DA CONSERVARE</div>
                  <p className={styles.letterHeadline}>Il piacere di andare più a fondo.</p>
                  <p className={styles.letterText}>Un assaggio apre una storia. Il resto è fatto di luoghi, incontri e domande da portare con sé.</p>
                  <div className={styles.letterFooter}><span>BUONA LETTURA.</span><span>K /</span></div>
                </div>
              </div>
            </div>
            <figcaption className={styles.caption}>Una composizione illustrativa, non un numero già pubblicato.</figcaption>
          </figure>
        </section>
        <section className={styles.topics} aria-labelledby="topics-title">
          <div className={styles.topicsIntro}>
            <p className={styles.eyebrow}>DENTRO LE LETTERE</p>
            <h2 id="topics-title">Cose da portare con sé.</h2>
          </div>
          <div className={styles.topicGrid}>
            {themes.map(({ icon: Icon, name, text }, index) => (
              <div key={name} className={styles.topic}>
                <div className={styles.topicMeta}><span>0{index + 1}</span><Icon size={20} strokeWidth={1.5} aria-hidden="true" /></div>
                <h3>{name}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
