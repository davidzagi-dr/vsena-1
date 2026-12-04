# Windows sync integration – development only

Verified existing web client contract in index.html:
- Read business_data row id zagorc, selecting data and revision.
- save_business_data(p_id, p_data, p_revision) returns the next revision; SYNC_CONFLICT requires fetching current remote state.
- app_users approval must be checked before accessing business data.
- zagorc_issue_invoice(p_invoice,p_revision) is the authoritative online issuance path. Offline invoices remain unnumbered drafts.

Implementation gates:
1. Separate local encrypted save sequence from remote revision and remote baseline. Persist baseline and remote revision atomically with the local snapshot. Never treat a local save counter as a remote revision.
2. First authorized connection pulls remote state; never upload demo data or silently replace existing local business data. Keep test profiles separate.
3. Serialize sync with local edits; retain newer edits made during an in-flight request. On conflict, merge against the last confirmed baseline or stop for review. On ambiguous network failure, read remote before retrying.
4. Keep previewPhotos and previewPhotoDeletes out of the business snapshot sent to the server. Design attachment upload/deletion separately with durable intents and authorization.
5. Keep real cloud access disabled until mock tests cover concurrent edits, lost response, stale revision, rejected authorization and restart. Then test against an isolated backend with synthetic data.
6. No offline invoice issuance or automatic destructive conflict resolution.

Current preview remains network-blocked. No production schema, policies, credentials or business data changed. Existing local adapter currently uses a local revision and empty baseline; it must not be used directly for cloud writes.
