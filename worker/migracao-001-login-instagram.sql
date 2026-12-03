-- Rodar uma vez em bancos criados antes do Login do Instagram
ALTER TABLE accounts ADD COLUMN api TEXT NOT NULL DEFAULT 'facebook';
ALTER TABLE accounts ADD COLUMN token_expires_at INTEGER;
