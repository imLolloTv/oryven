# Condizioni d'uso (Software Self-Hosted)

_Ultimo aggiornamento: 2026-12-25_

Oryven è un software self-hosted. Il gestore dell'istanza deve configurare la propria identità e i propri recapiti (`LEGAL_CONTROLLER_NAME`, `LEGAL_CONTACT_EMAIL`) prima di presentare queste condizioni agli utenti. Il software non vende abbonamenti né invia comunicazioni di marketing; non si applicano clausole su pagamenti, rimborsi o rinnovi.

---

## 1. Natura del software e licenze open source

- Oryven è un software open source self-hosted per la catalogazione e il tracciamento di media, distribuito con modello a **doppia licenza**:
  - Oryven Core, web app, API backend, worker e pacchetti interni sono distribuiti con licenza **`AGPL-3.0-only`** (vedi `LICENSE` nella root).
  - `@oryven/plugin-sdk` è distribuito con licenza **`Apache-2.0`** (vedi `packages/plugin-sdk/LICENSE`).
  - I plugin di terze parti indipendenti sono soggetti alle rispettive licenze.
- **Esclusione di garanzia:** nella misura massima consentita dalla legge applicabile, il software è fornito **"COSÌ COM'È"** e **"SECONDO DISPONIBILITÀ"**, senza garanzie di alcun tipo, espresse o implicite, né impegni di disponibilità continua.

---

## 2. Responsabilità del gestore dell'istanza self-hosted

Ogni installazione di Oryven è gestita autonomamente dal proprio operatore/amministratore, che è l'unico responsabile di:

- Sicurezza dell'infrastruttura, terminazione HTTPS/TLS, backup del database e aggiornamenti software;
- Scelta e gestione dei metodi di autenticazione (password locale e/o OIDC) e delle politiche di registrazione (`open`, `invite_only`, `approval_required`, `disabled`);
- Configurazione delle integrazioni esterne opzionali (TMDB, AniList, relay email SMTP/HTTP, Web Push, canali di notifica, GitHub e plugin di terze parti) nel rispetto dei termini e limiti dei rispettivi fornitori;
- Pubblicazione di Informativa Privacy e Condizioni d'uso specifiche dell'istanza, conformità normativa e moderazione dei contenuti community;
- Definizione dei tempi di conservazione per log di audit e backup, nonché gestione delle richieste degli utenti su accesso, esportazione e cancellazione dei dati.

---

## 3. Account utente e sicurezza

- Gli utenti sono responsabili della custodia della propria password locale, dell'account OIDC, delle sessioni attive e delle eventuali Personal API Key (`ory_pat_*`).
- In caso di sospetta compromissione, gli utenti devono revocare tempestivamente sessioni o API key da **Impostazioni** e avvisare il gestore dell'istanza.

---

## 4. Uso consentito (istanze multi-utente e community)

Gli utenti che accedono a un'istanza Oryven si impegnano a non:

- Tentare di aggirare autenticazione, isolamento dati multi-utente (RLS), protezioni CSRF, permessi o rate limit API;
- Abusare delle integrazioni metadati esterne, degli importatori automatici o caricare plugin malevoli o file manipolati;
- Pubblicare contenuti illeciti, offensivi, molesti o lesivi di diritti di terzi in recensioni, commenti, sondaggi o profili pubblici;
- Utilizzare l'istanza in violazione delle leggi applicabili o delle regole locali stabilite dal gestore.

---

## 5. Contenuti dell'utente, proprietà e portabilità

- Mantieni la piena proprietà dei dati personali registrati in Oryven (libreria, cronologia visioni/rewatch, valutazioni, note, collezioni, obiettivi e recensioni).
- Puoi esportare libreria, cronologia visioni, valutazioni, note, collezioni, obiettivi, episodi ignorati e progresso di riproduzione in formato JSON da **Impostazioni**, ed eliminare definitivamente il tuo account in qualsiasi momento da **Impostazioni → Account**. Recensioni e altri contenuti community non sono inclusi nell'export self-service e possono essere richiesti al gestore.
- Sulle istanze condivise, gestori e moderatori possono moderare contenuti community, sospendere o rimuovere account secondo le regole dell'istanza e le procedure di ricorso.

---

## 6. Servizi di terze parti e plugin

- Oryven si collega opzionalmente a provider metadati esterni (come TMDB e AniList), relay di notifica e plugin installati autonomamente e approvati dall'amministratore dell'istanza.
- Disponibilità, accuratezza, licenze e termini d'uso di API e plugin di terze parti sono regolati esclusivamente dai rispettivi fornitori e autori. I maintainer di Oryven non rispondono di servizi esterni o plugin di terze parti.

---

## 7. Limitazione di responsabilità

Nella misura massima consentita dalla legge, né gli autori/contributori di Oryven né il gestore dell'istanza (salvo quanto inderogabilmente previsto dalla legge) rispondono di danni indiretti, incidentali, speciali, consequenziali o punitivi, o di perdite di dati derivanti dall'uso o dall'impossibilità di usare il software, da configurazioni errate o dalla mancata esecuzione di backup.
