# Statistiche private Kroinos Studio

Kroinos può contare le visite senza caricare script di terzi e senza creare cookie o
identificativi dei visitatori. Le statistiche sono **disattivate per impostazione
predefinita**. Niente numeri dimostrativi, niente ricostruzioni storiche.

## Attivazione (solo produzione, dopo verifica privacy)

1. Configura un database Redis persistente con endpoint REST Upstash. Su Vercel
   è disponibile l'integrazione Redis del Marketplace. Non occorre mai scrivere
   contatori nel repository GitHub. Verifica costi, retention, accessi e aspetti
   privacy del fornitore prima di attivare.
2. Aggiungi le variabili **server-side**, mai con prefisso `NEXT_PUBLIC_`, nella
   configurazione dell'ambiente Production:
   - `UPSTASH_REDIS_REST_URL` (HTTPS, dominio `*.upstash.io`)
   - `UPSTASH_REDIS_REST_TOKEN` (accesso in lettura/scrittura al database)
   - `KROINOS_ANALYTICS_ENABLED=1`
   - facoltativo `KROINOS_ANALYTICS_NAMESPACE=kroinos:analytics:v1` (namespace
     distinto se più siti condividono il database, da non cambiare dopo l'attivazione)
   In alternativa la coppia `KV_REST_API_URL` / `KV_REST_API_TOKEN` va bene se
   punta a un endpoint Upstash; non si combinano coppie diverse.
3. Ridistribuisci il sito. Le pagine statiche legano l'attivazione al build, le
   API la verificano anche a runtime. Le distribuzioni Vercel Preview e Development e le anteprime PR di Render
   restano escluse. Verifica in una sessione anonima separata dall'admin che una
   pagina pubblica aumenti il contatore.
4. Accedi alla redazione e apri le statistiche. Se manca la configurazione le
   statistiche sono indicate come non attive. Se Redis non risponde o rifiuta
   l'accesso, il pannello indica l'indisponibilità, non inventa un risultato a zero.

Per fermare la raccolta: imposta `KROINOS_ANALYTICS_ENABLED=0` e ridistribuisci.
I contatori precedenti scadono automaticamente (circa 100 giorni dalla giornata
registrata); possono anche essere rimossi dal database esplicitamente dal titolare.

## Significato delle metriche

- **Visualizzazioni sito**: apertura/navigazione verso una pagina pubblica valida
  effettivamente visibile, incluse le pagine degli articoli. I ricaricamenti sono
  nuove visualizzazioni; navigazione tra pagine, aggiornamenti dei filtri o hash
  nella stessa pagina non generano doppie visualizzazioni. Non sono visitatori unici.
- **Visualizzazioni articoli**: sottoinsieme delle visualizzazioni sito, per indirizzo
  canonico `/article/<slug>`. Alias con redirect, pagine inesistenti, studio
  editoriale, anteprime e sessione admin autenticata non vengono contati.
- **Letture coinvolte**: al massimo un segnale per visualizzazione accettata,
  quando uno scroll su una pagina visibile raggiunge circa metà di un corpo
  articolo sufficientemente lungo. Non dimostra che il testo sia stato letto,
  non è tempo di lettura, né lettore unico. Visualizzazioni e scroll vengono
  attribuiti alla data UTC di ricezione; un'eventuale lettura a cavallo della
  mezzanotte può trovarsi in due giornate diverse.
- Gli intervalli 7/30/90 giorni contano anche la giornata UTC in corso. L'andamento
  storico è disponibile solo dopo l'attivazione. I totali del sito includono i
  contatori già raccolti per articoli eliminati; il dettaglio riguarda gli articoli
  ancora presenti nell'archivio. Cambiare lo slug avvia un nuovo contatore.

## Privacy, disponibilità e limiti

Il payload contiene soltanto un tipo evento e un percorso canonico, senza query
string, frammento, indirizzo IP, user agent, URL di provenienza, cookie di
statistiche o identificatori. Al provider Redis passano soltanto chiavi/campi
di contatori aggregati e il giorno UTC. Il browser invia il cookie admin già
esistente esclusivamente alla stessa origine: il server lo usa per escludere
le visite della redazione. Il browser applica DNT e GPC quando disponibili e
il server rispetta gli header DNT e Sec-GPC. Nessuna raccolta retroattiva.

I server web, hosting e rete possono avere propri log tecnici indipendenti
dalle statistiche; verifica la loro configurazione, il fornitore e i requisiti
applicabili. Non si presume che queste scelte siano sufficienti a soddisfare
tutti gli obblighi di privacy o consenso.

POST JSON strettamente validata, origine esatta, route/slug noti, body max 512 byte,
salvataggio atomico e retention Redis 100 giorni. Il servizio usa una protezione
grossolana di 300 eventi/minuto per processo e 50.000 eventi/giorno nel database,
senza individuare utenti. Client automatici o richieste ostili possono comunque
alterare i conteggi e generare operazioni Redis: **non è un sistema anti-bot né una
misura esatta di audience**. Se il traffico cresce, configurare limiti del provider
o CDN senza introdurre profili dei lettori. Errori di rete, blocker, limiti,
visite prive di JavaScript e preferenze privacy possono ridurre i conteggi.
Nessun retry automatico: evita doppi conteggi quando manca la conferma di scrittura.

I dati sono esposti soltanto a sessioni admin attive, con header no-store.
La raccolta e il report usano timeout; un errore non interrompe la lettura del sito.
