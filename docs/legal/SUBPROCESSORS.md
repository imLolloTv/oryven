# External Providers & Sub-Processor Register

Oryven core is self-hosted and does not send usage telemetry to its maintainers. This register describes the external providers that the software can contact. The instance operator must mark which providers are enabled, check each provider's current data-processing terms, and add any infrastructure or email vendors they use before sharing this register with users.

| Provider / service | Required? | Data that may be sent | When it is contacted |
| --- | --- | --- | --- |
| TMDB | Optional, operator-configured | Search terms and metadata requests from the server; browser requests for artwork can expose the viewer's IP and user agent | Search, metadata import, or artwork display |
| AniList | Optional, operator-configured | Anime title/metadata requests from the server | Search or metadata sync |
| GitHub | Optional, operator-configured | Plugin repository requests; linked account token/profile data when GitHub auth is configured | Plugin install/update checks or linked account use |
| Email provider / relay | Optional, operator-configured | Recipient email and transactional message contents | Sign-in, recovery, confirmation, and notifications |
| Browser push service | Optional, user-enabled | Push endpoint and notification payload, routed through the browser vendor | Web Push notifications |
| Notification destinations (Discord, Telegram, Gotify, ntfy, Apprise, webhooks) | Optional, operator-configured | Notification content and the configured destination credentials | Delivery of notifications |
| Third-party plugins | Optional, operator-installed | Data available through permissions approved by the operator; plugin authors may make further network requests | While the plugin is installed and used |

Oryven does not control provider retention or regional processing. The operator is responsible for documenting the actual configuration, applicable agreements, transfers, and provider-specific notices for their instance. This software-level list is not a substitute for that deployment record.
