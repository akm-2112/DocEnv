-- Keep audit identifiers even after a token is removed or a heading deleted.
ALTER TABLE document_revisions
  ADD COLUMN personal_token_id UUID,
  ADD COLUMN section_id UUID;
