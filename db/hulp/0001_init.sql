-- ============================================================================
--  Mentes Hulp — databaseschema (MySQL / RDS-Aurora, eu-west-1)
--
--  Twee soorten gebruikers:
--    * helper  — het kleinkind/de mantelzorger. Logt in met metro-auth
--                (mentesme-standaard), net als het zorgdossier.
--    * senior  — oma/opa. Logt NIET in. Hun computer wordt één keer gekoppeld
--                met een koppelcode; daarna onthoudt het apparaat een token.
--
--  Toegangscontrole gebeurt in de applicatie (zie lib/access.ts). MySQL kent
--  geen RLS. Tokens staan alleen gehasht (sha256) in de database.
--
--  Draaien:  mysql --host=... --user=... -p mentes_hulp < db/hulp/0001_init.sql
-- ============================================================================

-- 1. HELPERS — één per metro-gebruiker; id = metro user-id (als string).
create table if not exists helpers (
  id          varchar(64)  not null primary key,
  full_name   varchar(255),
  email       varchar(255),
  created_at  timestamp    not null default current_timestamp
) engine=InnoDB default charset=utf8mb4;

-- 2. SENIOREN — oma, opa. `voice` bepaalt de aanspreektoon van de assistent.
create table if not exists seniors (
  id             char(36)     not null primary key,
  name           varchar(120) not null,          -- "Oma Riet"
  about          text,                            -- context voor de assistent
  photo          mediumtext,                      -- optionele foto (data-URL)
  text_scale     tinyint      not null default 2, -- 1..4, schermgrootte thuis
  created_by     varchar(64),
  created_at     timestamp    not null default current_timestamp,
  updated_at     timestamp    not null default current_timestamp on update current_timestamp,
  constraint fk_seniors_creator foreign key (created_by) references helpers(id)
) engine=InnoDB default charset=utf8mb4;

-- 3. HELPERS PER SENIOR (meerdere kinderen/kleinkinderen kunnen meehelpen)
create table if not exists senior_helpers (
  senior_id  char(36)    not null,
  helper_id  varchar(64) not null,
  role       enum('owner','helper') not null default 'helper',
  added_at   timestamp   not null default current_timestamp,
  primary key (senior_id, helper_id),
  constraint fk_sh_senior foreign key (senior_id) references seniors(id) on delete cascade,
  constraint fk_sh_helper foreign key (helper_id) references helpers(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 4. APPARATEN — de computer van oma/opa. Het token staat gehasht opgeslagen;
--    de browser van het apparaat bewaart het onversleutelde token.
create table if not exists devices (
  id           char(36)     not null primary key,
  senior_id    char(36)     not null,
  label        varchar(120) not null default 'Computer',
  token_hash   char(64)     not null,
  user_agent   varchar(255),
  -- Optionele afstandsbediening (RustDesk / AnyDesk / TeamViewer). Alleen het
  -- ID; wachtwoorden bewaren we bewust niet.
  remote_tool  enum('geen','rustdesk','anydesk','teamviewer') not null default 'geen',
  remote_id    varchar(64),
  last_seen    timestamp    null default null,
  created_at   timestamp    not null default current_timestamp,
  unique key uq_devices_token (token_hash),
  key idx_devices_senior (senior_id),
  constraint fk_devices_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 5. KOPPELCODES — eenmalig, kort geldig. Zo "log je in" op hun computer.
create table if not exists pair_codes (
  code        varchar(12)  not null primary key,
  senior_id   char(36)     not null,
  label       varchar(120) not null default 'Computer',
  created_by  varchar(64),
  expires_at  timestamp    not null,
  used_at     timestamp    null default null,
  device_id   char(36)     null default null,
  constraint fk_pair_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 6. HULPVRAGEN — de grote rode knop. Blijft staan tot een helper hem oppakt.
create table if not exists help_requests (
  id           char(36)    not null primary key,
  senior_id    char(36)    not null,
  device_id    char(36)    null,
  note         varchar(500),
  status       enum('open','opgepakt','klaar') not null default 'open',
  claimed_by   varchar(64) null,
  created_at   timestamp   not null default current_timestamp,
  closed_at    timestamp   null default null,
  key idx_help_senior (senior_id, status, created_at),
  constraint fk_help_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 7. MEEKIJK-SESSIES — bewijs van wie wanneer heeft meegekeken (AVG).
create table if not exists watch_sessions (
  id           char(36)    not null primary key,
  senior_id    char(36)    not null,
  device_id    char(36)    null,
  helper_id    varchar(64) not null,
  started_at   timestamp   not null default current_timestamp,
  ended_at     timestamp   null default null,
  key idx_watch_senior (senior_id, started_at),
  constraint fk_watch_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 8. BERICHTEN — helper stuurt een briefje dat groot op oma's scherm komt.
create table if not exists messages (
  id          char(36)    not null primary key,
  senior_id   char(36)    not null,
  from_role   enum('helper','senior') not null,
  helper_id   varchar(64) null,
  body        text        not null,
  seen_at     timestamp   null default null,
  created_at  timestamp   not null default current_timestamp,
  key idx_msg_senior (senior_id, created_at),
  constraint fk_msg_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 9. AI-INSTELLINGEN — per senior stelt de helper de assistent in.
create table if not exists ai_settings (
  senior_id       char(36)    not null primary key,
  enabled         tinyint(1)  not null default 1,
  persona         varchar(120) not null default 'Rustige computerhulp',
  instructions    text,                              -- extra systeeminstructies
  share_with_helper tinyint(1) not null default 1,   -- mag de helper meelezen?
  daily_limit     int         not null default 40,   -- max vragen per dag
  updated_by      varchar(64),
  updated_at      timestamp   not null default current_timestamp on update current_timestamp,
  constraint fk_ai_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

-- 10. AI-GESPREKKEN
create table if not exists ai_threads (
  id          char(36)     not null primary key,
  senior_id   char(36)     not null,
  title       varchar(200) not null default 'Gesprek',
  created_at  timestamp    not null default current_timestamp,
  updated_at  timestamp    not null default current_timestamp on update current_timestamp,
  key idx_thread_senior (senior_id, updated_at),
  constraint fk_thread_senior foreign key (senior_id) references seniors(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;

create table if not exists ai_messages (
  id          char(36)   not null primary key,
  thread_id   char(36)   not null,
  role        enum('user','assistant') not null,
  body        mediumtext not null,
  created_at  timestamp  not null default current_timestamp,
  key idx_aimsg_thread (thread_id, created_at),
  constraint fk_aimsg_thread foreign key (thread_id) references ai_threads(id) on delete cascade
) engine=InnoDB default charset=utf8mb4;
