import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { siteConfig } from "@/lib/site";

export const metadata = {
  title: "Privacy",
  description: "Informativa essenziale sul trattamento dei dati personali in Kroinos.",
  alternates: { canonical: "/privacy" }
};

export default function PrivacyPage() {
  return (
    <main className="paper-section min-h-screen px-4 pb-24 pt-36 md:pt-44">
      <article className="reading-shell public-reveal">
        <Link href="/newsletter" className="about-contact-link inline-flex min-h-11 items-center gap-3 text-[.68rem] font-semibold uppercase tracking-[.04em] text-charcoal/56">
          <ArrowLeft size={15} aria-hidden="true" /> Torna alle lettere
        </Link>
        <p className="mt-12 text-[.7rem] font-semibold uppercase tracking-[.06em] text-wine">Informativa / Dati personali</p>
        <h1 className="mt-6 font-serif text-7xl leading-none text-charcoal md:text-8xl">Privacy</h1>
        <p className="mt-7 max-w-xl text-lg leading-8 text-charcoal/64">Le informazioni essenziali sulla newsletter e sulle eventuali statistiche di lettura di Kroinos.</p>

        <div className="mt-12 space-y-10 border-t border-charcoal/20 pt-10 text-base leading-8 text-charcoal/70">
          <section>
            <p className="text-[.68rem] font-semibold text-wine">01</p>
            <h2 className="mt-2 font-serif text-3xl text-charcoal">Newsletter</h2>
            <p className="mt-3">
              Quando richiedi l’iscrizione, usiamo il tuo indirizzo email per gestire il consenso e inviarti le lettere di Kroinos.
              Se è attivo il servizio Brevo, ricevi prima una richiesta di conferma: l’iscrizione alla lista avviene solo dopo la conferma.
              Non vendiamo né cediamo l’indirizzo per finalità commerciali di terzi.
            </p>
          </section>

          <section className="border-t border-charcoal/15 pt-9">
            <p className="text-[.68rem] font-semibold text-wine">02</p>
            <h2 className="mt-2 font-serif text-3xl text-charcoal">Conservazione e fornitori</h2>
            <p className="mt-3">
              Quando le iscrizioni sono attive, l’indirizzo viene trasmesso al servizio newsletter configurato dal titolare.
              Il servizio può conservare le informazioni necessarie per gestire il consenso, gli annullamenti e impedire nuovi invii indesiderati.
              Ogni lettera contiene un collegamento per annullare l’iscrizione.
            </p>
            <p className="mt-3">
              In modalità Brevo, conserviamo anche un’impronta crittografica temporanea dell’indirizzo per circa 15 minuti e un contatore orario
              per limitare richieste ripetute. Kroinos non inserisce pixel di tracciamento propri nelle lettere; il fornitore può elaborare dati tecnici e statistiche di invio.
              Le impostazioni del fornitore devono essere verificate prima di attivare il servizio.
            </p>
          </section>

          <section className="border-t border-charcoal/15 pt-9">
            <p className="text-[.68rem] font-semibold text-wine">03</p>
            <h2 className="mt-2 font-serif text-3xl text-charcoal">Statistiche del sito</h2>
            <p className="mt-3">
              Se abilitate, le statistiche contano le visualizzazioni delle pagine pubbliche e il raggiungimento indicativo di metà del testo
              degli articoli. Lo strumento non crea cookie o identificativi dei lettori, né conserva indirizzi IP, provenienza, parametri
              dell’URL o dati del dispositivo. Invia esclusivamente l’evento e il percorso della pagina a Kroinos, che aggiorna contatori
              aggregati giornalieri. I contatori vengono conservati per circa 100 giorni presso il servizio di archiviazione configurato.
              Le preferenze Do Not Track e Global Privacy Control disattivano questa raccolta.
            </p>
          </section>

          <section className="border-t border-charcoal/15 pt-9">
            <p className="text-[.68rem] font-semibold text-wine">04</p>
            <h2 className="mt-2 font-serif text-3xl text-charcoal">I tuoi diritti</h2>
            <p className="mt-3">
              Puoi chiedere accesso, rettifica o cancellazione dei dati scrivendo a{" "}
              <a className="text-charcoal underline decoration-wine underline-offset-4" href={`mailto:${siteConfig.contactEmail}`}>
                {siteConfig.contactEmail}
              </a>.
            </p>
          </section>

          <p className="border-t border-charcoal/20 pt-8 text-sm text-charcoal/52">
            Questa informativa descrive le funzioni presenti nel sito. Prima della pubblicazione, verifica indirizzo di contatto,
            fornitori di newsletter e statistiche, configurazione dei log del servizio web e requisiti legali applicabili.
          </p>
        </div>
      </article>
    </main>
  );
}
