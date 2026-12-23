# Lettere Kroinos: iscrizioni confermate e campagne

Il nuovo pannello crea anteprime e bozze senza inviare e senza esporre indirizzi
degli iscritti. La modalità Brevo è **disattivata** finché il titolare non conclude
la configurazione. Il sito non finge di accettare iscrizioni senza un servizio.

## Configurazione produzione

1. Crea una lista **statica, dedicata** alle Lettere in Brevo. Non mescolarla
   con altre mailing list, contatti commerciali, segmenti dinamici o indirizzi
   non confermati. L'endpoint di iscrizione Brevo utilizza il doppio opt-in;
   l'app non inserisce contatti direttamente nell'elenco. Brevo gestisce
   disiscrizioni e blocchi di marketing. I conteggi mostrati sono una stima
   degli iscritti attivi fornita dal servizio, non una promessa di consegna;
   l'audience è la lista al momento dell'invio, con le disiscrizioni rispettate.
2. Configura e verifica il mittente (inclusa l'autenticazione del dominio).
   Crea un modello di conferma DOI attivo nella stessa lingua, selezionando lo
   stesso mittente e il link di conferma per l'API
   `{{ params.DOIurl }}`. Non inserire altre finalità nel modello.
   Kroinos verifica che il modello risulti attivo e riconosciuto come DOI,
   che contenga il link e che il mittente abbia lo stesso ID.
3. Verifica informativa privacy, termini del provider, consenso, gestione
   delle richieste, cancellazione e eventuali altri adempimenti applicabili.
   Brevo traccia aperture e clic per impostazione predefinita: prima
   dell'abilitazione configura **tracking anonimo** a livello account,
   consenso per il pixel con default senza tracking individuale, disabilita
   i parametri UTM e i profili dei lettori. L'app non usa report di aperture,
   clic, indirizzi o profili, non incorpora pixel propri, e specifica
   `contactPixelTrackingConsent:false` nella richiesta DOI. Alcuni eventi
   aggregati possono ancora essere contati dal provider, e l'app non può
   verificare via API tutte le impostazioni globali. Non è una garanzia di
   conformità legale. Non attivare il flag di privacy finché non hai verificato
   autonomamente queste impostazioni. Configura un footer/header Brevo vuoto,
   senza inserimenti automatici aggiuntivi; la lettera HTML di Kroinos contiene
   già il proprio link di disiscrizione `{{ unsubscribe }}`.
4. Configura Redis REST Upstash persistente, **senza eviction** delle chiavi delle
   lettere. È possibile condividere il database delle statistiche ma con
   namespace separato. Redis serve a salvare ricevute e blocchi permanenti
   per impedire un secondo invio della stessa campagna, anche dopo riavvii
   o timeout: non cancellare queste chiavi, non cambiare namespace dopo
   l'attivazione, fai backup della configurazione e del database.
5. Inserisci nel servizio Render (ambiente Production) esclusivamente
   variabili **server-side**; non caricarle su GitHub e non usare prefisso
   `NEXT_PUBLIC_` per le credenziali:
   - `KROINOS_NEWSLETTER_ENABLED=1`
   - `KROINOS_NEWSLETTER_PRIVACY_READY=1` dopo i controlli manuali del punto 3
   - `BREVO_API_KEY`: chiave Brevo autorizzata a leggere lista/mittente/modello
     e creare campagne, DOI e invii
   - `BREVO_LIST_ID`, `BREVO_SENDER_ID`, `BREVO_DOI_TEMPLATE_ID`: ID numerici
     esatti degli oggetti configurati
   - `NEXT_PUBLIC_SITE_URL`: origine HTTPS reale di Kroinos, oppure
     `RENDER_EXTERNAL_URL` fornito dall'hosting
   - `KROINOS_NEWSLETTER_REDIRECT_URL`: URL HTTPS effettivo
     `https://<dominio-kroinos>/newsletter`, medesima origine pubblica
   - `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (o la coppia
     `KV_REST_API_URL` / `KV_REST_API_TOKEN`)
   - opzionale `KROINOS_NEWSLETTER_REDIS_NAMESPACE=kroinos:letters:v1`
6. Rimuovi `NEWSLETTER_WEBHOOK_URL` e `NEWSLETTER_WEBHOOK_TOKEN` prima
   di abilitare la modalità Brevo. Se entrambi i sistemi sono configurati,
   Kroinos rifiuta l'iscrizione invece di segmentare inavvertitamente gli
   iscritti. Le precedenti iscrizioni non vengono migrate automaticamente:
   trasferisci solo contatti con consenso verificato e le relative
   disiscrizioni/blocchi, dopo aver esaminato la provenienza e la base
   applicabile. Senza Brevo, il webhook HTTPS preesistente può continuare a
   ricevere richieste (non significa che l'iscrizione sia stata confermata)
   e il pannello campagne resta non configurato.
7. Ridistribuisci Kroinos affinché il formulario rifletta la configurazione.
   Prima di una campagna reale, verifica manualmente una prova DOI su una
   lista di test e il comportamento del link di disiscrizione; non usare il
   pannello produzione per prove verso l'intera lista.

## Invio con revisione

- L'anteprima privata usa lo stesso HTML che viene fornito a Brevo; nessun
  HTML grezzo, variabile di template o link esterno fornito dal redattore
  viene interpretato. Il corpo è testo letterale e i collegamenti CTA sono
  limitati a pagine pubbliche HTTPS di Kroinos senza query.
- **Crea bozza** crea una campagna classica non programmata soltanto nella
  lista configurata. Non invia niente. Il pannello conserva una ricevuta
  con ID, oggetto, identificativi di lista/mittente e impronte del contenuto
  e del mittente, oltre al timestamp della bozza. Il contenuto rimane in
  Brevo; nessun indirizzo degli iscritti viene memorizzato in Redis.
- **Invia** richiede la conferma esplicita di oggetto e ID lista. Rilegge la
  bozza Brevo, verifica contenuto esatto, mittente attivo, lista non vuota,
  destinatari, assenza di segmenti/altre liste, stato draft e assenza di
  modifiche, allegati o impostazioni aggiuntive non autorizzate. Se il
  servizio normalizza HTML o aggiunge header/footer, UTM, allegati o altre
  variazioni, Kroinos non invia: controlla la configurazione. Non modificare
  contemporaneamente una bozza nel dashboard Brevo: l'API di invio non
  offre un precondition token transazionale.
- Ogni ID ha un blocco atomico in Redis prima dell'unica richiesta
  `sendNow`. Il blocco non scade, non viene mai rimosso automaticamente
  neppure dopo un errore o tempo scaduto. Se la risposta non è verificabile,
  consulta Brevo per sapere lo stato effettivo, **non ripetere**. Risposta
  accettata significa richiesta programmata dal provider, non consegna.
  La cronologia mostra fino alle 12 bozze/campagne più recenti della
  redazione, non campagne esterne né dati dei singoli destinatari.
- Il form pubblico richiede consenso esplicito, usa un campo trappola,
  origine browser esatta, limite payload e frequenza. Brevo riceve l'email
  solo per il DOI; non viene effettuata profilazione dall'app. Per evitare
  ripetute richieste di conferma, il database conserva per 15 minuti una
  impronta HMAC dell'indirizzo e contatori generali di frequenza per circa
  un'ora. Sono protezioni antiabuso, non statistiche o cookie; il fornitore
  conserva i dati secondo la propria configurazione. Limiti grossolani
  non sono un sistema anti-bot e non impediscono ogni abuso.

## Riferimenti tecnici

- https://developers.brevo.com/reference/create-doi-contact
- https://developers.brevo.com/reference/get-smtp-template
- https://developers.brevo.com/reference/get-senders
- https://developers.brevo.com/reference/get-list
- https://developers.brevo.com/reference/create-email-campaign
- https://developers.brevo.com/reference/get-email-campaign
- https://developers.brevo.com/reference/send-email-campaign-now
- https://help.brevo.com/hc/en-us/articles/209553645-Insert-a-custom-unsubscribe-link-in-your-emails
- https://help.brevo.com/hc/en-us/articles/11643306229906-Can-I-anonymize-the-tracking-of-opens-and-clicks-for-my-emails
