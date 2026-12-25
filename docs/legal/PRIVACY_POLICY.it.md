# Informativa sulla Privacy (Software Self-Hosted)

_Ultimo aggiornamento: 2026-12-25_

Oryven è un software open source self-hosted. Ciascun gestore di istanza è il **titolare del trattamento** autonomo per gli utenti della propria installazione. I maintainer di Oryven non ospitano, non gestiscono e non hanno accesso alle istanze self-hosted. Il core di Oryven non invia telemetria d'uso ai maintainer.

---

## 1. Dati locali dell'istanza e isolamento multi-utente

Quando Oryven viene distribuito su un'infrastruttura self-hosted:

- Tutti gli account utente, i record di autenticazione, le librerie personali, la cronologia delle visioni e rewatch, il progresso degli episodi, le valutazioni, le note private, gli obiettivi, le collezioni, le notifiche e i contenuti della community sono memorizzati **esclusivamente nel database PostgreSQL e nei volumi del gestore dell'istanza**.
- Le tabelle dei dati personali sono isolate per utente tramite **PostgreSQL Row Level Security (RLS)** applicata su un ruolo applicativo dedicato non-superuser. Gli amministratori dell'istanza (`ADMIN` / `OWNER`) non hanno accesso a livello applicativo alle librerie private, cronologie, valutazioni o note degli altri utenti; possono gestire gli account e consultare i log di audit, mentre chi controlla fisicamente server o database può tecnicamente accedere a tutti i dati memorizzati.
- I maintainer di Oryven hanno **zero accesso** al database dell'istanza, agli utenti o alle attività media.

---

## 2. Autenticazione, sessioni e API key

Oryven supporta due modelli di autenticazione, configurabili dal gestore dell'istanza:

### 2.1 Autenticazione locale (username / email e password)

- Quando è attiva l'autenticazione locale (incluso il bootstrap iniziale), Oryven salva username, nome visualizzato ed email facoltativi e una **password sottoposta a hash crittografico** (mai in chiaro) nel database PostgreSQL locale dell'istanza.
- Le password non vengono mai trasmesse ai maintainer di Oryven o a servizi esterni.

### 2.2 Autenticazione OIDC (OpenID Connect) opzionale

- Se il gestore configura OIDC PKCE, Oryven salva l'URL `issuer` del provider, l'identificativo `subject` e i metadati facoltativi del profilo (`username`, `displayName`, `email`, `avatarUrl`) esclusivamente per autenticare le sessioni e associare l'account.
- Credenziali e password OIDC restano presso il provider di identità esterno scelto.

### 2.3 Sessioni e API key personali

- Le sessioni browser attive memorizzano token di sessione (cookie HttpOnly), user-agent, indirizzo IP e timestamp per consentire agli utenti di verificare e revocare i dispositivi attivi da **Impostazioni → Sicurezza e sessioni**.
- Gli utenti possono generare **Personal API Key** (`ory_pat_*`) per script, importatori o client MCP. Le chiavi sono salvate come hash nel database dell'istanza, isolate per account e revocabili immediatamente.

### 2.4 Log di audit e di sistema

Oryven conserva log di sicurezza e di sistema nel database dell'istanza (accesso, registrazione, logout, revoca sessioni, azioni amministrative) che possono includere username, indirizzo IP, request ID, azione e timestamp. I log sono consultabili dagli amministratori e vengono ripuliti automaticamente in base a `AUDIT_LOG_RETENTION_DAYS` (predefinito 90 giorni; intervallo supportato 7–3650 giorni). La conservazione dei backup è gestita separatamente dal gestore.

### 2.5 Storage del browser

Oryven utilizza un cookie di sessione HttpOnly per l'autenticazione e la protezione CSRF, lo storage locale del browser per preferenze dell'interfaccia (es. lingua e vista) e la cache del service worker per gli asset statici. Non carica tracker pubblicitari o analytics di terze parti, quindi non utilizza cookie di tracciamento non essenziali. I template email usano font di sistema e non caricano font remoti.

---

## 3. Provider esterni di metadati, notifiche e plugin

In base alla configurazione scelta dal gestore dell'istanza:

- **Provider metadati (TMDB / AniList):** le ricerche e le sincronizzazioni di metadati (titoli, stagioni, episodi, locandine) vengono inviate dal server Oryven alle API configurate secondo le rispettive informative privacy. Cronologie di visione e valutazioni personali non vengono **mai** inviate ai provider metadati.
- **Richieste dal browser:** la web app serve i font DM Sans dall'istanza, mentre le locandine possono essere caricate dai server immagini dei provider metadati.
- **Email e notifiche Push (opzionali):** se configurati SMTP, relay HTTP o Web Push (VAPID), i payload e i recapiti vengono trasmessi esclusivamente per recapitare gli avvisi e le email di account. I messaggi Web Push transitano tramite il servizio push del browser.
- **Canali di notifica (opzionali):** in base alla configurazione, i contenuti possono essere inviati a Discord, Telegram, Gotify, ntfy (predefinito `ntfy.sh`), Apprise, webhook personalizzati o relay email.
- **GitHub (installazione e aggiornamenti plugin):** il server contatta GitHub per installare plugin e verificare aggiornamenti. Se un amministratore collega un account GitHub (OAuth o PAT), token, nome account e avatar vengono salvati nel database dell'istanza.
- **Plugin e token scoped:** i plugin di terze parti richiedono l'approvazione esplicita dei permessi da parte dell'amministratore prima dell'attivazione. Gli handler di route ed eventi girano attualmente in-process nel perimetro di fiducia dell'amministratore, mentre le integrazioni out-of-process usano token scoped revocabili (`/api/v1/plugins/self/*`). Eventuali connessioni esterne dei plugin sono regolate dal codice e dalla privacy policy del singolo plugin.

---

## 4. Community locale e controlli di visibilità

- Le funzioni community (profili, recensioni, commenti, reazioni, sondaggi, follow, amicizie) esistono **esclusivamente all'interno della singola installazione** ed emettono `X-Robots-Tag: noindex, nofollow, noarchive`.
- Ogni utente controlla la visibilità per sezione (`Community`, `Follower`, `Amici` o `Privato`) da **Impostazioni → Privacy** e può silenziare o bloccare reciprocamente altri account.
- Le visioni personali non vengono **mai** pubblicate nel feed community a meno che non sia consentito dalle impostazioni di visibilità scelte dall'utente.

---

## 5. Telemetria e AI

Il core di Oryven non invia telemetria o heartbeat ai maintainer e non include funzioni di addestramento AI né invia dati degli utenti a provider AI per addestrare modelli. Eventuali plugin o servizi esterni installati separatamente vanno valutati dal gestore prima dell'attivazione.

---

## 6. Proprietà dei dati, portabilità, conservazione ed eliminazione

- **Portabilità:** gli utenti possono esportare in qualsiasi momento libreria (con valutazioni e note), cronologia visioni (incluse date sconosciute), collezioni, obiettivi, episodi ignorati e progresso di riproduzione in formato JSON (`schemaVersion 1.0`) da **Impostazioni**, e ripristinare backup compatibili. Contenuti community, sessioni e log non sono inclusi nell'export self-service e vanno richiesti al gestore.
- **Revoca sessioni e chiavi:** le sessioni attive e le Personal API Key possono essere revocate immediatamente da **Impostazioni**.
- **Eliminazione account:** gli utenti possono eliminare definitivamente il proprio account da **Impostazioni → Account** (l'`OWNER` e l'ultimo `ADMIN` attivo devono prima trasferire il ruolo). I log di audit e i backup del database restano secondo le politiche di conservazione del gestore.

---

## 7. Contatto legale e configurazione dell'istanza

Questo documento descrive il comportamento predefinito del software Oryven. Il gestore dell'istanza deve configurare la propria identità e il contatto privacy tramite le variabili d'ambiente `LEGAL_CONTROLLER_NAME` e `LEGAL_CONTACT_EMAIL` (mostrate nella pagina `/legal`), oltre a eventuali termini, accordi sub-responsabili e tempi di conservazione specifici. Oryven non vende abbonamenti e non invia comunicazioni di marketing.

---

## 8. Registro di accettazione delle condizioni

Durante il primo accesso (onboarding), l'utente deve accettare esplicitamente le condizioni visualizzate. L'istanza registra versione e timestamp di accettazione sull'account utente. Il software non raccoglie la data di nascita: spetta al gestore definire una policy sull'età minima conforme alla propria giurisdizione.
