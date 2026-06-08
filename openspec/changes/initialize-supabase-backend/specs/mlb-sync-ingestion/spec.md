## ADDED Requirements

### Requirement: Idempotent MLB imports
The system SHALL import MLB teams and games through an idempotent backend process that can be run repeatedly without creating duplicate records.

#### Scenario: Repeated schedule sync updates existing games
- **WHEN** the sync process imports the same MLB date range more than once
- **THEN** existing teams and games are updated by external identifier instead of duplicated

### Requirement: Game lifecycle updates
The system SHALL persist schedule and result changes for MLB games, including status transitions such as scheduled, live, final, and postponed.

#### Scenario: Final game results resolve winners
- **WHEN** an imported MLB game becomes final
- **THEN** the backend updates the game's status, scores as needed, and `winner_team_id` so downstream standings can resolve correctly

#### Scenario: Postponed games remain represented
- **WHEN** an imported MLB game is postponed or rescheduled
- **THEN** the backend updates the stored game status without deleting the existing game record

### Requirement: Privileged sync execution path
The system SHALL run MLB ingestion through a server-side privileged path rather than through direct browser credentials.

#### Scenario: Frontend clients cannot perform sync writes
- **WHEN** a browser user interacts with the application
- **THEN** that client cannot directly execute the privileged schedule-ingestion workflow

#### Scenario: Scheduled execution is supported
- **WHEN** operators configure recurring sync automation
- **THEN** the backend provides a supported execution entry point for scheduled imports
