# Web import capabilities

The tray accepts local files/folders and pasted images/text. Direct URL analysis uses a user-triggered HEAD request with CORS, omitted credentials and no referrer. The result shows domain, filename, MIME and size where exposed. Actual bytes are fetched only after **Import into workspace**. A streaming 100 MB cap stops oversized imports. The resulting File enters the same local tray and engines.

The source necessarily receives the request and IP address. No application proxy handles the content. CORS, source permissions, redirects, HTTP errors, unknown sizes and unsupported types remain real limitations. HTML page gallery scraping, signed provider integrations and media manifests are planned. Use official exports/local files where direct access is unavailable.

No private-account scraping, authentication bypass, paywall circumvention, anti-bot bypass, DRM handling or decryption-key extraction. There are no credentials/tokens stored by this feature. URL credentials and non-HTTP(S) schemes are rejected.
