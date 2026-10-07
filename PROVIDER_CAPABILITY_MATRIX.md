# Provider capability matrix

| Provider class | Mode | Implemented behavior |
|---|---|---|
| Direct public HTTP(S) file with CORS permission | PUBLIC_DIRECT | Analyze headers, display resource, import on request. |
| Social websites / private accounts / protected resources | MANUAL_ONLY | Open a file obtained through an official permitted export. |
| Official APIs | Planned OFFICIAL_API | No live account connection or API credentials implemented. |
| User-authorized integrations | Planned USER_AUTHORIZED | Requires separately audited authorization/integration. |
| DRM / protected encrypted streaming | UNSUPPORTED_PROTECTED | No bypass or key extraction. |

`providerCapabilities` is the registry for these capability classes. Do not convert planned provider modes into advertised download support.
