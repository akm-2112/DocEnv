-- Keep the source identity even if retention later prunes that snapshot.
ALTER TABLE document_revisions ADD COLUMN restored_from_id UUID;
