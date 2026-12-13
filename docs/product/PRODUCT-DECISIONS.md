# Oryven — Product Decisions

**Versione:** 2.0 — consolidata dopo il secondo ciclo di Product Grilling  
**Data:** 6 dicembre 2026  
**Stato:** decisioni raccolte nel primo e nel secondo ciclo di product grilling  
**Documento collegato:** [PRD-v2.md](PRD-v2.md), [M2-ROADMAP.md](M2-ROADMAP.md)

Questo documento registra le decisioni espresse dall'utente. Distingue le decisioni approvate dalle interpretazioni, dalle raccomandazioni e dalle questioni ancora aperte. Non descrive lo stato implementativo e **non trasforma proposte o raccomandazioni in decisioni approvate** senza conferma esplicita dell'utente.

---

## 1. Come leggere questo documento

- **APPROVATA:** scelta esplicitamente indicata dall'utente.
- **DIREZIONE APPROVATA:** principio scelto, ma con dettagli operativi da specificare.
- **PROPOSTA:** soluzione suggerita durante l'analisi, non ancora confermata.
- **APERTO:** decisione ancora necessaria.
- **NON SELEZIONATO:** opzione non scelta; non è un requisito approvato.

---

## 2. Visione e posizionamento (Ciclo 1)

### PD-001 — Motivazione del prodotto

**Stato:** APPROVATA

Oryven deve essere il prodotto che l'autore avrebbe voluto utilizzare e che considera migliore rispetto alle alternative provate. La crescita degli utenti è positiva, ma non giustifica compromessi che peggiorino il prodotto per l'utente principale.

**Conseguenze:** non inseguire feature dei concorrenti senza motivazione; tradurre "fatto meglio" in criteri verificabili di UX, completezza, affidabilità e libertà; evitare monetizzazione tramite blocchi artificiali.

### PD-002 — Problemi percepiti nelle alternative

**Stato:** APPROVATA come motivazione

Criticità riportate dall'autore su tracker esistenti come Trakt, Must e Letterboxd (motivazioni storiche, non valutazioni tecniche indipendenti).

### PD-003 — Priorità di prodotto

**Stato:** APPROVATA

Ordine dichiarato: 1. UX/UI. 2. Funzionalità. 3. Libertà.

### PD-004 — Identità dell'interfaccia

**Stato:** APPROVATA

Esperienza ibrida: estetica curata e cinematografica; dashboard e strumenti avanzati quando necessari; UI quotidiana semplice, senza rinunciare alla profondità.

### PD-005 — Personalizzazione estetica

**Stato:** APPROVATA

Design controllato dal prodotto e poche personalizzazioni. Non è richiesto un sistema esteso di layout/widget liberamente componibili.

### PD-006 — Core e plugin

**Stato:** APPROVATA

Il core deve essere completo nelle funzioni essenziali. I plugin estendono e integrano, non completano artificialmente il prodotto né sbloccano funzioni fondamentali tramite paywall.

### PD-007 — Categorie iniziali

**Stato:** APPROVATA

Priorità a: film, serie TV, anime. L'architettura non deve precludere altre categorie future, ma non devono diventare requisito di completezza iniziale.

### PD-008 — Tracking

**Stato:** APPROVATA come direzione

Tracking completo e altamente configurabile: stati, stagioni/episodi, progressi, date, voti, note, statistiche, obiettivi, streak, liste e cronologia.

### PD-009 — Community

**Stato:** APPROVATA

Oryven deve includere una vera community con profili e interazioni, non soltanto una funzione di condivisione occasionale.

### PD-010 — Plugin SDK

**Stato:** APPROVATA come obiettivo

SDK completo con API, UI extension point, eventi, hook e integrazioni profonde, in equilibrio con isolamento, sicurezza, permessi espliciti e stabilità del design system.

### PD-011 — Privacy

**Stato:** APPROVATA _(con nota di tensione rispetto a PD-036)_

**Decisione originale (Ciclo 1):** Privacy-first e condivisione esplicitamente facoltativa.

**Aggiornamento (Ciclo 2 — 6 dicembre 2026):** Il principio privacy-first resta valido. L'introduzione della pubblicazione automatica delle attività disattivabile dall'utente (`PD-036`) crea una tensione con la condivisione facoltativa: nella baseline `ORYVEN-M2-BASELINE.md` è stata formulata una **PROPOSTA** di riconciliazione (subordinare qualsiasi autopubblicazione alla visibilità della sezione `attività`, privata per default), non ancora formalmente ratificata per il rilascio social.

### PD-012 — Fonti di metadati

**Stato:** APPROVATA _(integrata da PD-041)_

Più fonti contemporaneamente, con fallback e fusione dei metadati (matching, deduplicazione, gestione conflitti, provenienza per campo, protezione modifiche manuali). Vedi `PD-041` per l'ordine di attivazione dei provider.

### PD-013 — Piattaforme

**Stato:** APPROVATA

Web app responsive e PWA installabile. App native non prioritarie.

### PD-014 — Manutenzione

**Stato:** APPROVATA

Preferenza per release meno frequenti, conservative e molto testate, supportate da CI, security response e cadenza sostenibile.

### PD-015 — Priorità non negoziabile

**Stato:** APPROVATA

La qualità dell'interfaccia e dell'esperienza è la priorità assoluta.

---

## 3. Decisioni community (Ciclo 1 con tracciabilità aggiornamenti Ciclo 2)

### PD-016 — Modello di community

**Stato:** APPROVATA

Community locale alla singola installazione: utenti, profili, amicizie e interazioni propri; nessuna federazione; nessun servizio social centrale; nessuna ricerca globale tra installazioni.

### PD-017 — Visibilità dei profili e delle sezioni

**Stato:** AGGIORNATA nel Ciclo 2 (sostituita nei default da `PD-026`, `PD-027`, `PD-028`)

- **Decisione precedente (Ciclo 1):** Visibilità configurabile su tre livelli (`privato`, `community/istanza`, `pubblico su Internet`) con default privato indicato come direzione approvata e granularità ancora aperta.
- **Motivo della modifica (Ciclo 2 — 6 dicembre 2026):** L'utente ha definito la granularità per sezione (`PD-026`), il default community per il solo profilo mantenendo privati i dati personali (`PD-027`), e il divieto di indicizzazione (`PD-028`).
- **Stato attuale:**
  - `profilo` visibile alla community dell'istanza per default;
  - `libreria`, `attività`, `recensioni` e `liste` privati per default;
  - granularità per sezione (non per singolo campo);
  - **visibilità pubblica anonima su Internet NON approvata** nel secondo ciclo (resta disabilitata salvo futura decisione esplicita).

### PD-018 — Relazioni

**Stato:** APPROVATA _(estesa nel Ciclo 2 da `PD-030` e `PD-031`)_

- **Decisione precedente (Ciclo 1):** Amicizie reciproche con richiesta/accettazione e follower unidirezionali distinti (senza dedurre amicizia dal follow reciproco); block e mute distinti; restavano aperti follow approval e comportamento del block.
- **Aggiornamento (Ciclo 2 — 6 dicembre 2026):**
  - Ogni utente sceglie se accettare automaticamente i nuovi follower o richiedere approvazione (`PD-030`).
  - Il block è rigoroso e reciproco, con invisibilità e blocco totale delle interazioni su tutte le superfici (`PD-031`).
  - Resta aperto il dettaglio operativo su moderazione di contenuti segnalati tra utenti bloccati.

### PD-019 — Feed

**Stato:** APPROVATA _(confermata e precisata da `PD-032`)_

- **Decisione precedente (Ciclo 1):** Feed personale (amici/follower) + sezione separata di scoperta; ordinamento cronologico sempre disponibile + algoritmo di rilevanza locale all'istanza e trasparente.
- **Aggiornamento (Ciclo 2 — 6 dicembre 2026):** Confermato il feed cronologico sempre disponibile affiancato da un ranking **semplice e spiegabile** (`PD-032`).

### PD-020 — Interazioni social

**Stato:** APPROVATA _(dettagliata nel Ciclo 2 da `PD-033`–`PD-039`)_

- **Decisione precedente (Ciclo 1):** Selezionati Like/reazioni, commenti, recensioni/voti, liste condivise, attività social, sondaggi. **Non selezionati:** messaggi privati e gruppi.
- **Aggiornamento (Ciclo 2 — 6 dicembre 2026):**
  - Voto indipendente e recensione facoltativa (`PD-033`).
  - Like + set limitato di reazioni (`PD-034`, catalogo esatto aperto).
  - Liste condivise e collaborative con permessi (`PD-035`).
  - Attività social automatizzabili e disattivabili (`PD-036`).
  - Sondaggi avanzati (`PD-037`).
  - Moderazione completa richiesta (`PD-038`).
  - Tutte le funzionalità social approvate incluse nella prima release community (`PD-039`); messaggi privati e gruppi restano esclusi.

---

## 4. Decisioni architetturali e operative (Ciclo 1)

### PD-021 — Identity Provider

**Stato:** APPROVATA

OIDC esterno generico. Identità federata basata esclusivamente sulla coppia `(issuer, subject)`; mai usare l'email come chiave per collegare automaticamente account.

### PD-022 — Primo amministratore

**Stato:** APPROVATA

Bootstrap tramite procedura protetta one-time con controlli server-side (implementato lato API in M1; UI web `/setup` pianificata in M2).

### PD-023 — Accesso amministratore ai dati

**Stato:** APPROVATA

L'amministratore gestisce l'istanza, non le librerie personali degli utenti; nessun bypass generalizzato delle policy RLS sui dati personali.

### PD-024 — Telemetria

**Stato:** DIREZIONE APPROVATA, revisione privacy obbligatoria

Telemetria opt-out attiva per default (`TELEMETRY_ENABLED=true` attuale) e disattivabile; collector non implementato. Revisione privacy/legale obbligatoria prima di qualsiasi invio; nessun contenuto o dato personale raccolto.

### PD-025 — Sessioni

**Stato:** DIREZIONE TECNICA APPROVATA

Sessioni server-side opache con digest sicuro, cookie protetti, scadenza e revoca. Idle/absolute timeout e policy multi-device da documentare puntualmente.

---

## 5. Nuove decisioni del secondo ciclo di Product Grilling (`PD-026` – `PD-042`)

### PD-026 — Granularità della privacy per sezione

**Stato:** APPROVATA

La privacy è configurabile separatamente per sezione: `profilo`, `libreria`, `attività`, `recensioni` e `liste`.

### PD-027 — Default di visibilità

**Stato:** APPROVATA

Il `profilo` è visibile alla community dell'istanza per default; i dati personali (`libreria`, `attività`, `recensioni`, `liste`) restano privati per default. _(Nota: non equivale a visibilità pubblica anonima su Internet.)_

### PD-028 — Divieto di indicizzazione

**Stato:** APPROVATA

I contenuti Oryven non devono essere indicizzabili dai motori di ricerca. Il controllo deve basarsi su autorizzazione server-side (non `robots.txt` come controllo di sicurezza).

### PD-029 — Modalità di registrazione configurabili

**Stato:** APPROVATA

L'amministratore può configurare la registrazione in tre modalità: aperta, solo su invito, oppure con approvazione.

### PD-030 — Controllo approvazione follower

**Stato:** APPROVATA

Ogni utente sceglie se accettare automaticamente i nuovi follower oppure richiedere approvazione.

### PD-031 — Block rigoroso e reciproco

**Stato:** APPROVATA

Il block è rigoroso e reciproco: gli utenti bloccati non possono trovarsi né interagire attraverso profili, contenuti, follow, amicizie, feed, commenti, reazioni o liste condivise.

### PD-032 — Ranking del feed

**Stato:** APPROVATA

Il feed offre una modalità cronologica (sempre disponibile) e una modalità con ranking semplice e spiegabile elaborato localmente.

### PD-033 — Separazione voto e recensione

**Stato:** APPROVATA

Voto e recensione sono separati: il voto è indipendente; la recensione testuale è facoltativa.

### PD-034 — Set limitato di reazioni

**Stato:** DIREZIONE APPROVATA

Oltre al Like è previsto un set limitato di reazioni (❤️, 😂, 😮 sono solo esempi indicativi; il catalogo definitivo resta da definire).

### PD-035 — Liste condivise e collaborative

**Stato:** APPROVATA

Sono previste liste condivise e liste collaborative con gestione dei permessi.

### PD-036 — Pubblicazione automatica delle attività

**Stato:** DIREZIONE APPROVATA; regole di privacy da finalizzare

La pubblicazione delle attività nel social è automatizzabile e l'utente deve poterla disattivare.

- **Tensione aperta con `PD-011`:** per evitare condivisione implicita di dati privati, la baseline propone di subordinare qualsiasi autopubblicazione alla visibilità della sezione `attività` (`PROPOSTA`, non ancora ratificata). Restano da definire gli eventi pubblicabili e le eccezioni per singolo evento.

### PD-037 — Sondaggi avanzati

**Stato:** APPROVATA come direzione

Sono previsti sondaggi avanzati con: anonimato, voto multiplo, modifica del voto, scadenza e configurazione della visibilità dei risultati.

### PD-038 — Moderazione completa della community

**Stato:** APPROVATA

La community deve includere moderazione completa: segnalazioni, audit, motivazioni, ricorsi, anti-spam e rate limiting.

### PD-039 — Perimetro della prima release community

**Stato:** APPROVATA

Tutte le funzionalità social approvate nel primo ciclo rientrano nella prima release community: profili, relazioni, feed, Like/reazioni, commenti, recensioni/voti, liste condivise/collaborative, attività social e sondaggi (esclusi messaggi privati e gruppi).

### PD-040 — Statistiche v1 approfondite

**Stato:** APPROVATA come obiettivo; metriche da specificare

La v1 delle statistiche prevede: tempo di visione, generi, formati, timeline, serie, stagioni, obiettivi e streak. Formule, finestre temporali e semantica dei dati mancanti vanno definite prima dell'implementazione.

### PD-041 — Provider di metadati (TMDB primo attivo)

**Stato:** APPROVATA

TMDB è il primo provider di metadati attivo; l'architettura predispone adapter multipli senza obbligare a integrare più provider nella prima release.

### PD-042 — Importer esterni come plugin dedicati

**Stato:** APPROVATA

L'import da tracker esterni è realizzato esclusivamente come **plugin esterno dedicato** fuori dal core di Oryven.

### PD-043 — Autenticazione locale con password accanto a OIDC

**Stato:** APPROVATA _(supera la regola M1 "nessuna password locale amministrativa / solo OIDC")_

- **Decisione precedente (M1):** Solo autenticazione OIDC PKCE (`(issuer, subject)`), nessuna password locale amministrativa o credenziali locali gestite dal core.
- **Motivo della modifica (6 dicembre 2026):** Rendere Oryven realmente self-hostable out-of-the-box anche senza un Identity Provider OIDC esterno (es. Pocket ID, Authentik, Keycloak), riducendo l'attrito iniziale per singoli utenti e famiglie.
- **Decisione attuale:** Oryven supporta nativamente l'autenticazione locale tramite username/email e password (hashing sicuro server-side in `users.password_hash`, migration `0016_neat_doctor_octopus.sql`) e il bootstrap locale del primo amministratore protetto dal setup token monouso (`POST /api/v1/bootstrap/local`), mantenendo OIDC PKCE come metodo di accesso opzionale di prima classe accanto al login locale e preservando tutte le modalità di registrazione (`PD-029`), gli inviti e il flusso di approvazione admin.

### PD-044 — Default aggiornati per la visibilità delle sezioni profilo/community (`#36`)

**Stato:** APPROVATA _(aggiorna i default iniziali di `PD-027`)_

- **Decisione precedente (`PD-027`):** `profile = community`, tutte le altre sezioni (`library`, `activity`, `reviews`, `lists`) = `private`.
- **Motivo della modifica (7 dicembre 2026):** Migliorare la fruibilità iniziale della community locale all'interno della propria istanza privata (sempre protetta da autenticazione e `X-Robots-Tag: noindex, nofollow, noarchive`), mantenendo comunque ogni sezione configurabile individualmente dall'utente.
- **Default attuali:** `profile = community`, `library = followers` (Followers & Friends), `activity = community`, `reviews = community`, `lists = friends` (Friends only).

---

## 6. Assunzioni tecniche conservative adottate in v1.0.0-rc.1 (non modificano le decisioni approvate)

Per completare M4–M7 senza inventare decisioni di prodotto definitive, l'implementazione `v1.0.0-rc.1` adotta i seguenti **default conservativi e reversibili** (tutti verificabili e modificabili in seguito):

1. **Autopubblicazione (`PD-036` vs `PD-011`):** subordinata alla visibilità della sezione `activity` (default `private`); nessuna pubblicazione automatica verso la community senza opt-in esplicito dell'utente.
2. **Profilo community (`PD-027`):** espone solo `username`, `displayName`, `avatarUrl` e ruolo; email e sessioni restano sempre private.
3. **Accesso pubblico anonimo su Internet (`PD-028`):** rigorosamente disabilitato (`401` su tutti gli endpoint applicativi/community) + header `X-Robots-Tag: noindex, nofollow, noarchive` su API e Nginx.
4. **Block e moderazione (`PD-031`, `PD-038`):** blocco reciproco immediato in feed, directory membri, commenti e recensioni; gli amministratori possono comunque ispezionare segnalazioni e ricorsi tramite endpoint di moderazione dedicati con audit log.
5. **Moderazione (`PD-038`):** gestita dal ruolo `ADMIN` con segnalazioni (`moderation_reports`), azioni tracciate (`moderation_actions`) e ricorsi (`moderation_appeals`).
6. **Sondaggi (`PD-037`):** creabili e votabili da utenti autenticati dell'istanza; opzione `isAnonymous` per voto singolo senza esposizione pubblica dei votanti; chiusura manuale/scadenza.
7. **Liste collaborative (`PD-035`):** ruoli `editor` e `viewer` su `collection_collaborators` gestiti dal proprietario della collezione.
8. **Statistiche (`PD-040`):** tempo di visione stimato calcolato da `movie_details.runtime_minutes` e `tv_episodes.runtime_minutes` (fallback `tv_show_details.episode_run_time_minutes`); streak calcolati su date giornaliere UTC.
9. **Recensioni, voti e reazioni (`PD-033`, `PD-034`):** scala voto `0–10` coerente con la libreria personale; recensioni separate con flag `containsSpoilers`; set chiuso di reazioni (`like`, `love`, `laugh`, `wow`, `fire`).
10. **Provider TMDB (`PD-041`):** configurato via `TMDB_API_KEY` / `TMDB_ACCESS_TOKEN`, sync stagioni on-demand e attribuzione TMDB obbligatoria in UI.

---

## 7. Regole di modifica del documento

Quando una decisione cambia:

1. registrare la decisione precedente e il motivo della modifica;
2. aggiornare questo documento;
3. aggiornare `PRD-v2.md`;
4. creare o aggiornare un ADR/documento architetturale se la decisione ha impatti tecnici;
5. distinguere sempre la decisione approvata dall'implementazione effettivamente completata.

Una proposta o raccomandazione dell'assistente non diventa mai una decisione approvata senza conferma esplicita dell'utente.
