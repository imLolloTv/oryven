# Oryven — Product Requirements Document

**Versione:** 2.2 — allineata allo stato `v1.0.0-rc.1` (M0–M7 completate + autenticazione locale)  
**Data:** 7 dicembre 2026  
**Stato:** `v1.0.0-rc.1` — Milestone M0–M7 completate (vedi Sezione 21 per lo stato implementativo reale)  
**Nome:** Oryven  
**Repository:** `oryven`  
**Tagline proposta:** "Your media, your universe."  
**Documenti collegati:** [PRODUCT-DECISIONS.md](PRODUCT-DECISIONS.md), [M2-ROADMAP.md](M2-ROADMAP.md)

> Questo documento descrive il prodotto desiderato e i suoi requisiti.  
> Non certifica che le funzionalità siano già implementate. Per lo stato tecnico effettivo fanno fede il repository, le migration e i test verificabili.

---

## 1. Visione

Oryven è una piattaforma open source, self-hosted e multiutente per organizzare, tracciare e condividere esperienze legate a film, serie TV e anime.

Combina:
- un catalogo di contenuti condiviso all'interno di ogni installazione;
- librerie e cronologie personali isolate;
- tracking approfondito e statistiche;
- una community locale con profili, relazioni e interazioni;
- un ecosistema di plugin e integrazioni;
- controllo, esportabilità e proprietà dei dati da parte degli utenti.

Oryven deve essere utilizzabile da chiunque e non deve dipendere dal dominio, dal server, dal reverse proxy o dai servizi personali dell'autore.

La motivazione primaria del prodotto è offrire un'esperienza che risolva le carenze percepite nelle alternative esistenti, soprattutto in termini di UX/UI, completezza, libertà e continuità di manutenzione. La crescita della base utenti non è un obiettivo che giustifica compromessi artificiali sul prodotto.

### 1.1 Posizionamento

Oryven non deve essere una copia di un singolo prodotto concorrente. Deve combinare:
- la profondità di catalogazione e tracking richiesta dagli utenti più assidui;
- un'interfaccia curata e accessibile;
- strumenti avanzati disponibili senza rendere complessa l'esperienza quotidiana;
- una community integrata ma subordinata alla qualità dell'esperienza personale;
- un modello self-hosted senza dipendenze cloud obbligatorie.

### 1.2 Principi guida

1. **Qualità dell'esperienza:** UX/UI è la priorità di prodotto più alta (`PD-003`, `PD-015`).
2. **Core completo:** le funzionalità essenziali non devono essere artificialmente bloccate dietro paywall (`PD-006`).
3. **Libertà:** self-hosting reale, dati esportabili, API e plugin.
4. **Privacy-first:** i dati personali restano privati per impostazione predefinita; la condivisione è controllabile (`PD-011`, `PD-026`, `PD-027`).
5. **Affidabilità:** tracking e cronologia devono essere coerenti, durevoli e recuperabili.
6. **Manutenibilità:** release curate e testate, senza stagnazione prolungata (`PD-014`).
7. **Estensibilità controllata:** plugin potenti, ma isolati e soggetti a capability esplicite (`PD-010`).
8. **Indipendenza:** nessun servizio cloud, dominio, provider o infrastruttura personale obbligatoria.

---

## 2. Ambito

### 2.1 Categorie prioritarie

- Film.
- Serie TV.
- Anime.

Le categorie devono avere esperienze e modelli specifici dove necessario. In particolare, le serie TV richiedono progressi e tracking a livello di stagione ed episodio, senza essere trattate come semplici film (`PD-007`).

### 2.2 Espansioni future

L'architettura non deve impedire l'introduzione di altre categorie. Manga, libri, audiolibri, videogiochi, musica e podcast non costituiscono però requisiti di completezza per la prima versione del prodotto (`PD-007`).

La presenza di tipi o enum nel database non equivale a supporto funzionale.

---

## 3. Modello di installazione e utenti

### 3.1 Self-hosting

Ogni installazione Oryven è un'istanza autonoma, installabile in ambienti diversi tramite una procedura documentata e generica.

Requisiti:
- Docker Compose come percorso di deployment iniziale.
- Nessuna dipendenza obbligatoria da servizi cloud gestiti da Oryven.
- Reverse proxy esterno opzionale.
- PostgreSQL non esposto pubblicamente per impostazione predefinita.
- Backup, restore, aggiornamento e procedure di recupero documentati.
- Nessun riferimento obbligatorio a domini o infrastrutture dell'autore.

### 3.2 Multiutenza e registrazione

Una singola installazione può essere usata da un singolo utente, una famiglia, un gruppo o una community.

L'amministratore può configurare la modalità di registrazione dell'istanza scegliendo tra (`PD-029`):
- registrazione aperta;
- registrazione solo su invito;
- registrazione con approvazione dell'amministratore.

*(Nota tecnica: dalla Milestone 4 tutte e quattro le modalità — `open`, `invite_only`, `approval_required`, `disabled` — sono implementate in `instance_state.registration_mode` insieme agli inviti monouso. L'accesso supporta sia l'autenticazione locale con username/email e password sia OIDC PKCE opzionale, `PD-043`.)*

Ogni utente possiede dati personali isolati, inclusi:
- libreria;
- stati di visione;
- attività e cronologia;
- voti e note private;
- collezioni e liste private;
- statistiche personali;
- configurazioni e credenziali personali delle integrazioni.

### 3.3 Amministrazione

L'amministratore gestisce l'istanza, non i dati personali degli utenti (`PD-023`).

Può essere previsto che l'amministratore:
- gestisca utenti, ruoli e modalità di registrazione (`PD-029`);
- disabiliti account e revochi sessioni;
- gestisca impostazioni globali;
- controlli salute, stato e diagnostica tecnica;
- moderi i contenuti effettivamente pubblicati nella community secondo policy esplicite (`PD-038`).

Non deve poter consultare librerie, cronologie, note o valutazioni private degli utenti per il solo fatto di essere `ADMIN`. Eventuali poteri di moderazione sui contenuti effettivamente pubblicati non devono trasformarsi in accesso ai dati privati.

---

## 4. Domini fondamentali del prodotto

Il prodotto deve mantenere separati almeno questi domini:

1. **Catalogo:** entità e metadati dei media condivisi nell'istanza.
2. **Libreria personale:** relazione privata tra utente e contenuto.
3. **Attività:** eventi storici personali, come visioni, rewatch e progressi.
4. **Community:** contenuti e interazioni esplicitamente pubblicati o condivisi.
5. **Identità e relazioni:** profili, amicizie, follower, blocchi e silenziamenti.
6. **Integrazioni:** provider di metadati, plugin e credenziali.
7. **Statistiche:** elaborazioni personali o aggregate, con finalità distinte dalla telemetria.

La presenza di un contenuto nel catalogo condiviso non deve rivelare chi lo ha visto, possiede, valutato o aggiunto alla propria libreria.

Un'attività personale di dominio è distinta dalla sua eventuale pubblicazione nel social (`PD-019`, `PD-036`): l'eventuale automazione della pubblicazione deve comunque restare subordinata alle impostazioni di visibilità della sezione `attività` e disattivabile dall'utente *(regola di riconciliazione da finalizzare prima del rilascio social; vedi §8.5 e `PD-036`)*.

---

## 5. Catalogo e metadati

### 5.1 Catalogo locale all'istanza

Ogni installazione mantiene il proprio catalogo condiviso tra gli utenti di quella stessa installazione.

Il catalogo può contenere:
- film;
- serie TV;
- anime;
- stagioni ed episodi;
- persone, cast e crediti;
- generi e classificazioni;
- immagini e dettagli specifici per categoria;
- identificativi esterni con namespace del provider.

Il catalogo non è un servizio globale centralizzato condiviso tra tutte le installazioni.

### 5.2 Provider multipli e priorità TMDB

Oryven predispone un'architettura ad adapter multipli per interrogare fonti di metadati con fallback e fusione dei risultati (`PD-012`), senza obbligare l'integrazione di più provider nella prima release (`PD-041`).

Requisiti progettuali:
- adapter separati per provider;
- identificativi esterni namespaced;
- matching e deduplicazione;
- gestione dei conflitti e provenienza dei valori;
- aggiornamenti che non sovrascrivano automaticamente dati più affidabili o modifiche manuali;
- rispetto di API, rate limit, attribuzione, licenze e condizioni d'uso dei provider.

**Primo provider attivo:** **TMDB** è il primo provider di metadati per i film (`PD-041`). Ulteriori provider (ad esempio AniList) saranno verificati e integrati nelle milestone successive. I provider di metadati non sono plugin: alimentano il catalogo, mentre i plugin estendono Oryven o integrano servizi.

---

## 6. Libreria e tracking personale

### 6.1 Gestione della libreria

L'utente deve poter aggiungere contenuti alla propria libreria e gestirli con stati quali:
- `planned`
- `in_progress`
- `completed`
- `paused`
- `dropped`

Sono previsti:
- note personali private;
- valutazioni personali (indipendenti da eventuale recensione pubblica, `PD-033`);
- collezioni/liste;
- filtri, ordinamento e ricerca;
- gestione del progresso;
- date rilevanti;
- liste e obiettivi personali, secondo la progettazione funzionale.

### 6.2 Tracking di film e serie

Il tracking deve essere completo e configurabile (`PD-008`). Per i film deve supportare aggiunta in libreria, watchlist, stato, voto, note, data di visione e rewatch. Per le serie TV dovrà supportare progresso a livello di serie, stagioni ed episodi, avanzamento/completamento, date di visione, riprese/interruzioni e rewatch a livello di episodio/visione.

La UI deve presentare le informazioni in modo progressivo: semplice per le operazioni comuni, dettagliata quando l'utente vuole intervenire sul singolo episodio o analizzare la propria attività.

### 6.3 Cronologia

Le attività sono eventi storici e non semplici campi sovrascritti:
- un rewatch crea una nuova attività distinta;
- correzioni, cancellazioni e importazioni non devono distruggere silenziosamente la storia senza una policy esplicita;
- le operazioni di import devono essere idempotenti quando possibile;
- la cronologia personale rimane privata per impostazione iniziale (`PD-027`).

---

## 7. Statistiche

Oryven deve offrire nella v1 delle statistiche una vista approfondita e configurabile basata sui dati e sulle attività della libreria (`PD-040`), includendo:
- contenuti iniziati e completati;
- tempo di visione *(previa definizione formale della formula: durata nominale, durata effettiva o stima)*;
- distribuzione per genere, anno e formato;
- timeline e andamento nel tempo;
- statistiche per serie, stagione ed episodio;
- obiettivi e streak.

Le metriche, le formule, le finestre temporali e la gestione dei dati mancanti/importati devono essere documentate prima dell'implementazione della dashboard statistiche. Le statistiche della libreria non devono mai essere inviate al collector di telemetria.

---

## 8. Community e social

### 8.1 Modello di community e perimetro prima release

La community è locale alla singola installazione (`PD-016`). Non è prevista federazione tra istanze né un servizio social centrale Oryven.

La prima release community comprenderà tutte le funzionalità social approvate (`PD-039`):
- profili con privacy per sezione;
- relazioni (amicizie, follower, block rigoroso, mute);
- feed cronologico e ranking;
- Like e set limitato di reazioni;
- commenti;
- recensioni e voti separati;
- liste condivise e collaborative;
- attività social;
- sondaggi avanzati;
- moderazione completa.

La community resta fuori dal perimetro della Milestone 2 (dedicata a Movies + TMDB + percorso personale completo) e sarà realizzata in una release successiva con criteri bloccanti di sicurezza e moderazione.

### 8.2 Profili, visibilità per sezione e non-indicizzazione

La privacy è configurabile **per sezione** (`PD-026`):
- `profilo`
- `libreria`
- `attività`
- `recensioni`
- `liste`

Impostazioni iniziali approvate (`PD-027`):
- **`profilo`:** visibile alla community dell'istanza per default (sostituisce il precedente default privato registrato in `PD-017`).
- **`libreria`, `attività`, `recensioni`, `liste`:** privati per default.

Regole vincolanti:
- La visibilità pubblica anonima su Internet **non è approvata** dal secondo ciclo e resta disabilitata salvo futura decisione esplicita.
- Ogni sezione personale rispetta la propria policy indipendente lato server: il fatto che il profilo sia visibile alla community non deve esporre dati di libreria, attività, recensioni o liste.
- **Divieto assoluto di indicizzazione (`PD-028`):** i contenuti Oryven non devono essere indicizzabili dai motori di ricerca. Il controllo deve avvenire tramite autorizzazione lato server (e header/meta anti-indicizzazione come misura accessoria, non sostitutiva); `robots.txt` non va usato come controllo di sicurezza, e URL/preview/metadata non devono rivelare contenuti privati.

### 8.3 Relazioni e block rigoroso

Sono previsti due modelli distinti (`PD-018`):
- **Amicizia reciproca:** richiede richiesta e accettazione; non va mai dedotta automaticamente dal follow reciproco.
- **Follower:** relazione unidirezionale. Il proprietario del profilo può scegliere se accettare automaticamente i nuovi follower oppure richiedere l'approvazione manuale (`PD-030`).

Blocco e silenziamento sono distinti:
- **Block rigoroso e reciproco (`PD-031`):** gli utenti bloccati non possono trovarsi né interagire attraverso profili, contenuti, ricerca utenti, follow, amicizie, feed, commenti, reazioni o liste condivise. Il blocco prevale sulle relazioni esistenti ed è applicato lato server in modo simmetrico. *(Resta da specificare come un moderatore esamini contenuti segnalati tra utenti che si sono bloccati senza ripristinare visibilità tra loro.)*
- **Mute:** nasconde o riduce la presenza di contenuti nel feed personale senza interrompere necessariamente la relazione.

### 8.4 Feed

Il feed combina (`PD-019`, `PD-032`):
- feed personale di amici e account seguiti;
- sezione separata per scoprire contenuti e utenti.

Ordinamenti selezionabili:
- **cronologico:** deve restare sempre disponibile;
- **ranking semplice e spiegabile:** elaborato localmente nell'istanza, senza penalizzare arbitrariamente chi pubblica poco e senza inviare dati personali a servizi centrali.

### 8.5 Interazioni approvate e attività social

Funzionalità social approvate (`PD-020`, `PD-033`–`PD-037`):
- **Voto e recensione separati (`PD-033`):** il voto è indipendente; la recensione scritta è facoltativa. *(Scala esatta e relazione tra voto personale e voto pubblico da specificare.)*
- **Like e set limitato di reazioni (`PD-034`):** reazioni in numero limitato (es. ❤️, 😂, 😮 come esempi indicativi; catalogo definitivo e regole di modifica/rimozione da specificare).
- **Commenti:** interazione sui contenuti condivisi *(threading e moderazione conversazioni da specificare)*.
- **Liste condivise e liste collaborative (`PD-035`):** con permessi espliciti (es. proprietario, editor, lettore — ruoli e gestione inviti/conflitti da specificare).
- **Attività social automatizzabili (`PD-036`):** la pubblicazione delle attività nel social è automatizzabile e l'utente deve poterla disattivare.
  - *Questione aperta / tensione con `PD-011`:* la regola raccomandata nella baseline è che l'autopubblicazione non possa mai superare la visibilità della sezione `attività` (privata per default, quindi nessuna pubblicazione implicita finché l'utente non rende la sezione condivisibile), ma la regola esatta e gli eventi pubblicabili restano da finalizzare prima del rilascio social.
- **Sondaggi avanzati (`PD-037`):** supporto a anonimato, voto multiplo, modifica del voto, scadenza e configurazione della visibilità dei risultati *(dettagli operativi da specificare)*.

**Esclusioni confermate:** messaggi privati e gruppi non sono requisiti approvati.

### 8.6 Moderazione

La prima release community richiede moderazione completa (`PD-038`):
- segnalazione di contenuti e utenti;
- gestione delle segnalazioni con motivazioni registrate;
- audit delle azioni di moderazione;
- rimozione/limitazione dei contenuti pubblicati e sospensione/disabilitazione account;
- procedura di ricorso;
- protezione anti-spam e rate limiting;
- blocco e silenziamento.

L'amministratore/moderatore non ottiene per questo accesso alle librerie private degli utenti (`PD-023`).

---

## 9. Import ed export

### 9.1 Importazione (Plugin Ryot)

La migrazione completa da Ryot è un requisito strategico e sarà realizzata come **plugin dedicato** dopo il primo rilascio utilizzabile di Oryven (`PD-042`).

Prima di implementare il plugin importer:
- esaminare un export reale di Ryot;
- documentare lo schema effettivo e le differenze tra versioni;
- identificare mapping e limiti;
- prevedere dry-run;
- produrre un report degli errori;
- supportare ripresa e idempotenza tramite le API ufficiali (`/api/v1`) e `@oryven/plugin-sdk`;
- evitare duplicazioni e perdita di cronologia.

Non si deve inventare o presumere il formato di export di Ryot, né anticipare l'importer a M2.

### 9.2 Esportazione

Gli utenti devono poter esportare i propri dati in un formato documentato, completo e riutilizzabile.

L'export deve distinguere i dati personali dai metadati condivisi e includere le informazioni necessarie per ricostruire libreria, attività, valutazioni, note e collezioni, nei limiti dei diritti e delle licenze applicabili ai dati esterni.

---

## 10. Ecosistema plugin e API

### 10.1 Plugin

Il core deve essere completo nelle funzionalità essenziali (`PD-006`). I plugin aggiungono integrazioni e capacità opzionali, non sbloccano artificialmente funzionalità fondamentali.

I plugin potranno:
- integrare servizi esterni;
- importare e sincronizzare media e attività (incluso il futuro plugin di import Ryot, `PD-042`, e `oryven-plugin-streamvault`);
- sottoscrivere eventi;
- eseguire job asincroni o pianificati;
- esporre configurazioni;
- aggiungere UI attraverso extension point controllati.

### 10.2 Sicurezza plugin

- Il codice arbitrario dei plugin non deve essere eseguito nel processo API.
- I plugin non accedono direttamente al database.
- Le operazioni passano da API e capability autorizzate.
- I permessi seguono il principio del least privilege e sono espliciti, verificabili e revocabili.
- I segreti persistiti devono essere protetti.
- I plugin installati globalmente non ottengono automaticamente accesso ai dati privati di tutti gli utenti.
- Le estensioni UI devono usare punti di estensione dichiarati e controllati.

L'SDK completo, il runtime out-of-process, il dispatcher eventi, i job plugin e il lifecycle devono essere realizzati e verificati progressivamente. Il registry/marketplace pubblico non è un requisito per la prima release.

### 10.3 Provider e plugin

I provider di metadati e i plugin sono concetti distinti:
- **provider:** alimentano il catalogo con metadati (TMDB primo provider attivo, `PD-041`);
- **plugin:** estendono il prodotto o integrano servizi (es. import Ryot `PD-042`, StreamVault, Jellyfin, Trakt).

### 10.4 API

L'API REST versionata (`/api/v1`) e documentata (OpenAPI 3.1) è il contratto stabile per frontend, integrazioni e plugin.

Sono previsti progressivamente: paginazione e filtri coerenti, errori strutturati, idempotency key per operazioni adatte, webhook, MCP e client tipizzati (`@oryven/api-client`). n8n può essere integrato, ma non deve essere una dipendenza runtime.

---

## 11. UX, UI e accessibilità

### 11.1 Direzione visiva

- Dark theme "dark obsidian".
- Accento viola.
- Font DM Sans.
- Glassmorphism discreto.
- Estetica curata e cinematografica.
- Dashboard e strumenti avanzati quando servono.

### 11.2 Filosofia d'interazione

L'esperienza deve essere ibrida (`PD-004`, `PD-005`):
- semplice e immediata nelle attività quotidiane;
- dettagliata e configurabile nei flussi avanzati;
- coerente tra libreria, catalogo, statistiche e community;
- con poche personalizzazioni estetiche controllate dal prodotto.

Non è richiesto un sistema esteso di layout liberamente componibili o widget trascinabili.

### 11.3 Requisiti di qualità

- Responsive, PWA installabile, accessibile e navigabile da tastiera.
- Stati loading, empty, error e retry curati.
- Prestazioni adeguate anche su installazioni self-hosted modeste.
- Coerenza del design system e delle interazioni; rispetto delle preferenze di movimento e contrasto.

---

## 12. Piattaforme

La piattaforma iniziale è:
- Web app responsive.
- PWA installabile (`PD-013`).

Non sono previste applicazioni native dedicate nella prima fase.

---

## 13. Autenticazione, identità e sessioni

Le decisioni consolidate includono:
- provider OIDC esterno generico (`PD-021`);
- identità federata basata sulla coppia `(issuer, subject)`;
- nessun account linking automatico basato soltanto sull'email;
- bootstrap iniziale tramite procedura protetta (`PD-022` — implementata lato API in M1; UI web `/setup` da collegare in M2);
- sessioni server-side opache con digest sicuro, scadenza e revoca (`PD-025`);
- ruoli iniziali `ADMIN` e `USER`.

La configurazione del provider OIDC avviene attualmente tramite variabili d'ambiente (`OIDC_*`); un eventuale wizard web OIDC richiederà decisione dedicata e non sostituirà la precedenza delle environment variables.

---

## 14. Privacy e telemetria

### 14.1 Privacy

- I dati personali sono isolati per utente.
- La visibilità è configurabile per sezione (`PD-026`) con `profilo` visibile alla community dell'istanza e sezioni personali private per default (`PD-027`).
- Nessuna indicizzazione dai motori di ricerca (`PD-028`).
- Le policy sono applicate server-side; l'amministratore non può consultare le librerie private (`PD-023`).
- Le funzionalità principali non devono dipendere da un collector esterno.

### 14.2 Telemetria

L'intenzione di prodotto approvata è telemetria opt-out attiva per default e disattivabile dall'amministratore dell'istanza (`TELEMETRY_ENABLED=true` come default attuale, `PD-024`).

Il collector e l'invio effettivo non sono implementati. Prima di attivare la raccolta occorre completare la revisione privacy/legale su gestore, finalità, base giuridica, endpoint, retention, allowlist dei campi e cancellazione. Non raccogliere titoli, ID media, cronologie, attività, valutazioni, recensioni, note, collezioni, ricerche, username, email, credenziali, token, URL personali, payload API o log grezzi.

---

## 15. Manutenzione e release

Release meno frequenti ma curate e testate (`PD-014`), supportate da CI riproducibile, test unitari/integrazione/RLS/E2E, release note, migrazioni versionate e procedure di backup/restore e rollback.

---

## 16. Stack e architettura tecnica di riferimento

- Bun e Bun workspaces, TypeScript strict.
- React + Vite, Tailwind CSS + shadcn/ui.
- Hono, Drizzle ORM, PostgreSQL 17, Zod, OpenAPI 3.1.
- Vitest e Playwright, Docker Compose.

Modular monolith con PostgreSQL come persistenza primaria (inclusi `job_queue` e `event_outbox`), senza Redis, Kubernetes o microservizi. Runtime plugin separato dal processo API.

---

## 17. Licensing e open source

- Core (`apps/*` e pacchetti interni): `AGPL-3.0-only`.
- `@oryven/plugin-sdk`: `Apache-2.0`.
- Plugin di terze parti: licenza scelta autonomamente dai rispettivi autori, compatibilmente con le modalità d'integrazione e gli obblighi applicabili.
- La licenza software non concede automaticamente diritti sul marchio Oryven; trademark policy e governance vanno mantenute nel repository.

---

## 18. Distribuzione e operatività

Docker Compose generico, PostgreSQL isolato su rete interna senza esposizione pubblica, ruolo applicativo non-superuser (`oryven_app` `NOBYPASSRLS`) separato dall'owner/migrator, reverse proxy esterno opzionale, backup/restore e migrazioni versionate senza dipendenze da Pangolin, Cloudflare o infrastrutture dell'autore.

---

## 19. Non-obiettivi attuali

- Federazione tra istanze (`PD-016`).
- Servizio social centrale gestito da Oryven.
- Messaggi privati e gruppi (`PD-020`).
- Applicazioni native nella prima fase (`PD-013`).
- Marketplace plugin completo nella prima release.
- Dipendenza obbligatoria da n8n.
- Microservizi prematuri o Redis in v1.
- Cloud account obbligatorio o paywall artificiali.
- Layout UI liberamente componibili (`PD-005`).
- Indicizzazione sui motori di ricerca (`PD-028`) o accesso pubblico anonimo su Internet.
- Telemetria di contenuti o attività personali (`PD-024`).

---

## 20. Criteri generali di qualità

Autorizzazione server-side, isolamento multiutente, policy RLS verificate con ruolo non-superuser, protezione da IDOR e CSRF, validazione input Zod, rate limiting su operazioni sensibili, logging privo di segreti/dati privati, test unitari + integrazione + E2E, migrazioni controllate, documentazione allineata e accessibilità UI.

---

## 21. Stato implementativo reale vs requisiti

Il PRD non costituisce certificazione di implementazione. Stato verificabile nel repository:

- **Completato:**
  - **M0 (`f57503b`):** monorepo Bun, config/logger, API health/readiness, worker PostgreSQL, contratti `@oryven/plugin-sdk`, UI shell dark iniziale, Docker Compose, dual-license e documenti legali.
  - **M1 (`aa58fee`):** backend API per bootstrap protetto (`UNINITIALIZED`/`INITIALIZED` + setup token `0600`), OIDC PKCE (`(issuer, subject)`, negoziazione `client_secret_basic`/`client_secret_post`/`none` via env vars), sessioni hashate con scadenza e revoca, CSRF fail-closed, rate limiting auth/bootstrap, RBAC `ADMIN`/`USER`, catalogo globale base, libreria personale isolata con PostgreSQL RLS e ruolo runtime `oryven_app`, CI con PostgreSQL 17.
  - **M2 (Milestone 2 — Movies):**
    - **M2.1:** frontend `/setup` bootstrap token, `/login` OIDC, gestione sessioni & profilo in `/settings`, protezione delle route client-side e redirect su sessione scaduta.
    - **M2.2:** adapter `TmdbProviderAdapter` (v3/v4 auth, timeout, 404/429/503), endpoints `/api/v1/movies/*`, import deduplicato e idempotente (`media_items`, `media_external_ids`, `movie_details`, `media_genres`, `media_item_genres`, `media_people`, `media_credits`), UI `/discover` e scheda film `/movies/:mediaItemId` & `/movies/tmdb/:tmdbId` con attribuzione TMDB.
    - **M2.3:** libreria film completa (`GET /api/v1/library` con join `mediaItem`, ricerca `q`, ordinamento `sort`, filtri stato & watchlist), UI `/library` poster-first, voti 0–10 e note private.
    - **M2.4:** cronologia visioni append-only (`media_activity` con PostgreSQL RLS e FK `ON DELETE RESTRICT`), `/api/v1/activity` con idempotenza e rewatch automatici/espliciti, UI `/history` e storico per film.
  - **M3 (Milestone 3 — TV Shows & Private Personal Collections, vedi [M3-ROADMAP.md](M3-ROADMAP.md)):**
    - **Catalogo e stagioni/episodi TV:** estensione schema `tv_show_details`, `tv_seasons`, `tv_episodes` (`0008_common_gamora.sql`), import deduplicato/concorrente TMDB (`POST /api/v1/tv/tmdb/:tmdbId/import`), sync on-demand per stagione (`GET /api/v1/tv/:mediaItemId/seasons/:seasonNumber`), regola Season 0 (`Specials`) tracciabile manualmente ma esclusa da completamento automatico e percentuale.
    - **Tracking episodico, Next Up e libreria unificata:** `media_activity.tv_episode_id` (`ON DELETE RESTRICT`) per visioni/rewatch per episodio, `POST /api/v1/tv/:mediaItemId/seasons/:seasonNumber/watch`, `GET /api/v1/activity/next-up`, filtro `mediaType` + avanzamento serie su `GET /api/v1/library`.
    - **Collezioni private ordinate:** `collections` & `collection_items` (`0009_collections_rls.sql`, PostgreSQL RLS con `oryven_app`, `visibility = 'private'` e `ON DELETE RESTRICT`), CRUD + riordino esplicito (`/api/v1/collections/*`).
    - **UI Web:** `/tv/:mediaItemId` e `/tv/tmdb/:tmdbId` con selettore stagioni, badge `Specials`, episodi/rewatch, **Mark season watched**; `/collections` e `/collections/:collectionId` con riordino accessibile da tastiera; picker rapido *Add to collection* su film e serie; **Next Up** su Home, filtro tipo su `/library` e badge episodio `SxxEyy` su `/history`.
  - **M4 (Milestone 4 — Statistics, Goals, Portable Export & Registration Modes):**
    - **Statistiche e obiettivi (`PD-040`):** `user_goals` con PostgreSQL RLS (`0010_strange_sage.sql`, `0011_goals_and_invites_rls.sql`), `GET /api/v1/statistics`, CRUD `/api/v1/statistics/goals`, tempo di visione stimato (durata film + runtime episodio/serie, fallback esplicito escluso se mancante), streak giornalieri UTC, distribuzione voti, top generi e timeline mensile; pagina `/statistics`.
    - **Export portabile v1.0:** `GET /api/v1/export` (profilo, libreria, cronologia, collezioni, obiettivi in JSON scaricabile dalla scheda Account in `/settings`).
    - **Modalità registrazione (`PD-029`):** `registration_mode` (`open` | `invite_only` | `approval_required` | `disabled`), tabella `registration_invites` (inviti single-use hashati SHA-256), `users.approval_status` (`approved` | `pending` | `rejected`), gestione Admin in `/settings` e route `/api/v1/admin/registration`, `/api/v1/admin/invites`.
  - **M5 (Milestone 5 — Local Community, Privacy, Relations, Polls & Moderation):**
    - **Privacy & non indicizzazione (`PD-026`, `PD-027`, `PD-028`):** header globale `X-Robots-Tag: noindex, nofollow, noarchive` su tutte le risposte API e Nginx, zero accesso anonimo, `user_privacy_settings` con default conservativi (`library/activity/collections/statistics = private`, `profile/reviews = community`, `requireFollowApproval = true`).
    - **Relazioni & Block reciproco (`PD-030`, `PD-031`):** `user_follows`, `user_friendships`, `user_blocks` (invisibilità reciproca rigorosa in feed, membri, commenti, recensioni), `user_mutes` (PostgreSQL RLS `0013_community_rls_and_grants.sql`).
    - **Feed, Recensioni, Reazioni, Liste collaborative, Sondaggi & Moderazione (`PD-032`–`PD-039`):** feed cronologico e ranked spiegabile (`/api/v1/community/feed`), recensioni con flag spoiler, commenti, reazioni limitate, collaboratori liste (`editor`/`viewer`), sondaggi (pubblici o anonimi), segnalazioni/azioni/ricorsi di moderazione con audit; pagina `/community`.
  - **M6 (Milestone 6 — Out-of-Process Plugin Host & Dedicated Ryot Importer — `PD-042`):**
    - **Plugin Host & Scoped Tokens:** `installed_plugins`, `plugin_audit_logs`, `import_jobs`, `import_errors` (`0014_marvelous_the_call.sql`, `0015_plugins_and_imports_rls.sql` con PostgreSQL RLS su `import_jobs` e `import_errors`), validazione manifest `@oryven/plugin-sdk`, approvazione esplicita permessi, token scoped revocabili SHA-256, `/api/v1/plugins/self`, `/api/v1/plugins/ui-extensions`, worker handlers `outbox.dispatch` e `plugin.job.execute`.
    - **Plugin Ryot Importer dedicato (`PD-042`):** manifest `oryven-plugin-ryot-importer`, runner out-of-process (`plugins/oryven-plugin-ryot-importer/src/runner.ts`) senza accesso diretto al DB, `/api/v1/imports/ryot` con dry-run, idempotenza e preservazione dati alla disinstallazione; pagina `/plugins`.
  - **M7 (v1.0.0-rc.1 — Release Candidate Hardening & Auth locale):**
    - Autenticazione locale con username/email e password (`0016_neat_doctor_octopus.sql`, `PD-043`) e bootstrap amministratore locale (`/api/v1/bootstrap/local`, `/api/v1/auth/local/*`) affiancati a OIDC PKCE opzionale, workflow release GHCR versionato (`release.yml`), rimozione placeholder residui, `X-Robots-Tag` su Nginx, copertura PostgreSQL RLS su tutte le 9 tabelle personali (`oryven_app`), test unit/integration/RLS/Playwright E2E e collaudo stack Docker Compose live.
- **Fuori perimetro v1.0.0-rc.1 (rinviati a post-1.0):**
  - Wizard web di configurazione OIDC in-app (OIDC è configurato tramite variabili ambiente `OIDC_*`).
  - Provider aggiuntivi oltre TMDB (es. AniList/IGDB/OpenLibrary), plugin esterni aggiuntivi (`oryven-plugin-streamvault`, Jellyfin/Trakt), collector telemetria esterno.

---

## 22. Questioni aperte per le milestone post-M2

Non bloccano l'avvio di M2 (vedi [M2-ROADMAP.md](M2-ROADMAP.md)), ma devono essere specificate prima di community e statistiche avanzate:

1. **Autopubblicazione (`PD-036` vs `PD-011`):** lista eventi condivisibili, default effettivo e conferma formale della regola di subordinazione alla visibilità della sezione `attività`.
2. **Profilo (`PD-027`):** campi di presentazione visibili alla community ed eventuale personalizzazione per campo.
3. **Block e moderazione (`PD-031`, `PD-038`):** gestione dei contenuti già pubblicati, commenti preesistenti, liste collaborative, notifiche e accesso dei moderatori a contenuti segnalati tra utenti bloccati.
4. **Moderazione (`PD-038`):** ruoli, azioni, escalation, tempi di ricorso, retention audit e account sospesi.
5. **Sondaggi (`PD-037`):** chi può creare/votare, definizione di anonimato, visibilità risultati e chiusura.
6. **Liste collaborative (`PD-035`):** ruoli (proprietario, editor, lettore), inviti e gestione conflitti.
7. **Statistiche (`PD-040`):** formule del tempo di visione, dati storici importati, fusi orari, streak e obiettivi.
8. **Recensioni, voti e reazioni (`PD-033`, `PD-034`):** catalogo finale reazioni, scala di voto, modifica/rimozione e distinzione tra voto personale e voto pubblicato.
9. **Provider TMDB (per M2):** gestione/configurazione API key, policy di caching, attribuzione e aggiornamento metadati.
