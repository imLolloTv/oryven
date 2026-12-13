# License Analysis & Adopted Dual-License Policy

> **Decision status:** **Finalized by project owner.**
>
> - **Oryven Core, Web, API, Worker & Internal Packages:** `AGPL-3.0-only` (see root [LICENSE](../../LICENSE))
> - **`@oryven/plugin-sdk`:** `Apache-2.0` (see [packages/plugin-sdk/LICENSE](../../packages/plugin-sdk/LICENSE))
> - **Third-party Plugins:** Independent out-of-process plugins communicating through `/api/v1` and `@oryven/plugin-sdk` may choose their own license freely.

Choosing a license for an open-source, self-hosted platform shapes community adoption, commercial fork behavior, and contributor expectations. Below is the comparison that guided the final dual-license decision.

---

## Comparison

| Criterion                         | MIT                                    | Apache-2.0                                   | AGPL-3.0                                                                                          |
| --------------------------------- | -------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Permissiveness**                | Maximum                                | High                                         | Strong copyleft (network trigger)                                                                 |
| **Patent grant**                  | Implicit only                          | Explicit patent license & retaliation clause | Explicit patent license                                                                           |
| **Closed-source SaaS forks**      | Allowed without contributing back      | Allowed without contributing back            | Must release modified source when offered over a network                                          |
| **Enterprise / library adoption** | Frictionless                           | Very high (widely accepted in enterprise)    | Often restricted in corporate environments due to copyleft                                        |
| **Plugin ecosystem friction**     | Very low (plugins can use any license) | Low (plugins can use any license)            | Requires clear boundary/classpath/IPC separation so independent plugins are not forced under AGPL |
| **Self-hosted alignment**         | Good for simple tools                  | Strong balance of openness and legal clarity | Strongest protection against proprietary hosted clones                                            |

---

## Analysis for Oryven

1. **MIT**
   - _Pros:_ Minimal legal text, universal familiarity, zero friction for contributors and third-party plugin authors.
   - _Cons:_ No explicit patent grant; anyone can take Oryven, add proprietary features, and sell it as closed-source SaaS without giving back.

2. **Apache-2.0**
   - _Pros:_ Retains permissive adoption for self-hosters and plugin developers while adding an explicit patent grant, trademark/attribution preservation (`NOTICE`), and clear contributor protections.
   - _Cons:_ Like MIT, it allows closed-source SaaS forks.

3. **AGPL-3.0**
   - _Pros:_ Guarantees that any hosted/SaaS derivative of Oryven must remain open source and share modifications back to users interacting with it over a network. Fits Oryven's principle against proprietary hosted lock-in.
   - _Cons:_ Higher legal friction for some corporate contributors and requires documenting that out-of-process plugins communicating over documented HTTP/RPC APIs are independent works if third-party developers want permissive plugin licenses.

---

## Adopted Decision

The project owner adopted the **dual-license** strategy:

1. **`AGPL-3.0-only`** for Oryven Core (`apps/*` and internal packages) to prevent proprietary closed-source SaaS forks.
2. **`Apache-2.0`** for `@oryven/plugin-sdk` (`packages/plugin-sdk`) so external plugin authors retain full freedom to license their independent, out-of-process plugins however they choose.
