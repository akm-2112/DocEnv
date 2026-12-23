\getenv password DOCENV_DB_PASSWORD
CREATE ROLE docenv LOGIN PASSWORD :'password';
CREATE DATABASE docenv OWNER docenv;
