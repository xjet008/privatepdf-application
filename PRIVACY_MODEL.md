# Privacy model

Default file operations run in the browser. No processing endpoint, document POST, analytics SDK, cloud OCR or third-party fonts/models are used. Same-origin application code and processing assets are downloaded normally. An explicit public URL import contacts its chosen source; content is not sent to the application server.

Files/results live in session memory and clear on reload. Theme/favorites and explicitly saved workflow settings use localStorage. No signature/document vault or automatic IndexedDB/OPFS document storage is implemented. Workflow settings may themselves contain user-entered text; the save action is explicit and privacy center can remove it.

Offline caching is opt-in. The service worker caches only the app shell and whitelisted same-origin static code/PDF assets. It never caches File/Blob content, imported URLs, API responses or user documents. Engines must be visited while online before offline reuse. OCR model caching is not currently included; OCR needs assets available. Clear settings/app caches removes this app’s storage keys/cache and unregisters its worker. Browsers cannot guarantee physical disk erasure.

Memory boundaries: image/page 24 MP, edge 16,384 px; PDF combined input 100 MB; group utility input 200 MB; text 20 MB; ZIP 2,000 entries and streaming expansion caps. Workers terminate on completion/error/cancellation/timeout. DOM media elements, AudioContexts, object URLs, ImageBitmaps and canvases are cleaned up. Mobile devices may require smaller inputs than these ceilings.

HTML/SVG/XML content is never inserted as active UI. Office XML DTD/entities are rejected. Archive paths, entry sizes and expansion ratios are validated. Source filenames are sanitized for output. Passwords are neither accepted by web engines nor stored. Existing Python password tools remain local, separate utilities.

OCR redaction rebuilds visible pixels and omits original PDF text/objects. OCR can miss matches; inspect the output. Signature images are not trust infrastructure. Metadata cleaning is not authorship verification. These are product limits, not hidden services.
