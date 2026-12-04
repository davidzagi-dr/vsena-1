# Offline acceptance gate
Development only. Serve this branch on a separate origin from production. Never use live credentials or customer data.
1. Open windows/offline-demo.html on HTTPS or localhost. Wait for service worker activation.
2. Unlock with a test password, enter a project and await the saved message.
3. Disable network, reload, unlock and confirm the project persists.
4. Test wrong password, corrupted ciphertext, storage quota failure and multiple tabs.
5. Before real offline login, replace plaintext localStorage persistence and isolate all attachment/PDF caches by user. Do not treat cached authorization as server authorization.
6. Reconcile pending snapshots with server revision using three-way merge; do not overwrite conflicts or issue invoices offline.
7. Test actual Windows, iOS and Android devices before production release.
