\set ON_ERROR_STOP on
\getenv migrator_password ZINCC_MIGRATOR_PASSWORD
\getenv service_password ZINCC_SERVICE_PASSWORD
\getenv identity_password ZINCC_IDENTITY_PASSWORD
CREATE ROLE zincc_reader NOLOGIN;
CREATE ROLE zincc_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE zincc_service LOGIN PASSWORD :'service_password' IN ROLE zincc_reader;
CREATE SCHEMA zincc AUTHORIZATION zincc_migrator;
CREATE ROLE zincc_idp LOGIN PASSWORD :'identity_password';
CREATE DATABASE identity OWNER zincc_idp;
REVOKE CONNECT ON DATABASE identity FROM PUBLIC;
GRANT CONNECT ON DATABASE identity TO zincc_idp;
