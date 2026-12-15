# SOFT EXAMS: database structure

Generated from `supabase/migrations/*.sql`. Column lists show the original definition plus later `add column` changes.
Run order: 0001 to 0010. Every table has Row Level Security enabled.

## Tables (31)

### `organisations`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- name text not null
- address text, phone text
- created_at timestamptz not null default now()
- suspended boolean not null default false  (added in 0009)

### `profiles`  (created in 0001)
- id uuid primary key references auth.users(id) on delete cascade
- full_name text not null
- role app_role not null default 'student'
- organisation_id uuid references organisations(id),
- username text unique
- created_at timestamptz not null default now()
- phone text  (added in 0002)
- state text  (added in 0002)
- target_exam exam_body  (added in 0002)

### `organisation_members`  (created in 0001)
- organisation_id uuid not null references organisations(id) on delete cascade
- user_id uuid not null references profiles(id) on delete cascade
- member_role app_role not null

### `classes`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- organisation_id uuid not null references organisations(id) on delete cascade
- name text not null

### `class_members`  (created in 0001)
- class_id uuid not null references classes(id) on delete cascade
- user_id uuid not null references profiles(id) on delete cascade
- is_teacher boolean not null default false

### `subjects`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- body exam_body not null,
- name text not null
- active boolean not null default true
- category text not null default 'general' check (category in ('general'  (added in 0005)
- formats question_type[] not null default '{objective  (added in 0005)

### `disciplines`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- name text not null unique

### `courses`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- discipline_id uuid not null references disciplines(id)
- name text not null

### `course_subject_combinations`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- course_id uuid not null references courses(id) on delete cascade
- subject_id uuid not null references subjects(id)
- source text, version text, date_verified date
- approval_status verify_status not null default 'pending'
- group_no int not null default 0 check (group_no >= 0)  (added in 0004)

### `syllabus_versions`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- body exam_body not null
- exam_year int, version text not null
- source text, date_verified date
- approval_status verify_status not null default 'pending'
- created_at timestamptz not null default now()
- approved_by uuid references profiles(id)  (added in 0005)
- approved_at timestamptz  (added in 0005)

### `syllabus_topics`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- syllabus_version_id uuid not null references syllabus_versions(id) on delete cascade
- subject_id uuid not null references subjects(id)
- parent_id uuid references syllabus_topics(id)
- title text not null
- position int not null default 0  (added in 0005)

### `questions`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- body exam_body not null
- subject_id uuid not null references subjects(id)
- topic_id uuid references syllabus_topics(id)
- organisation_id uuid references organisations(id),
- exam_year int
- qtype question_type not null default 'objective'
- body_text text not null
- image_path text
- explanation text
- difficulty smallint check (difficulty between 1 and 5)
- marks numeric(5,2) not null default 1
- source_kind source_kind not null default 'original_practice'
- source_info text
- status verify_status not null default 'draft'
- created_by uuid references profiles(id)
- created_at timestamptz not null default now()
- subtopic_id uuid references syllabus_topics(id)  (added in 0006)
- content_hash text  (added in 0006)

### `question_options`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- question_id uuid not null references questions(id) on delete cascade
- label char(1) not null
- option_text text not null

### `question_answer_keys`  (created in 0001)
- question_id uuid primary key references questions(id) on delete cascade
- correct_label char(1) not null

### `examinations`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- body exam_body not null
- organisation_id uuid references organisations(id)
- class_id uuid references classes(id)
- title text not null
- duration_minutes int not null check (duration_minutes > 0)
- config jsonb not null default '{}',
- starts_at timestamptz, ends_at timestamptz
- results_released boolean not null default false
- created_by uuid references profiles(id)
- created_at timestamptz not null default now()
- owner_id uuid references profiles(id)  (added in 0007)
- kind text not null default 'school' check (kind in ('school'  (added in 0007)

### `examination_subjects`  (created in 0001)
- examination_id uuid references examinations(id) on delete cascade
- subject_id uuid references subjects(id)
- question_count int not null

### `examination_questions`  (created in 0001)
- examination_id uuid references examinations(id) on delete cascade
- question_id uuid references questions(id)
- position int not null

### `examination_attempts`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- examination_id uuid not null references examinations(id)
- user_id uuid not null references profiles(id)
- started_at timestamptz not null default now(),
- deadline timestamptz not null
- submitted_at timestamptz
- status attempt_status not null default 'in_progress'

### `student_answers`  (created in 0001)
- attempt_id uuid references examination_attempts(id) on delete cascade
- question_id uuid references questions(id)
- selected_label char(1)
- text_answer text
- flagged boolean not null default false
- saved_at timestamptz not null default now()

### `results`  (created in 0001)
- attempt_id uuid primary key references examination_attempts(id) on delete cascade
- user_id uuid not null references profiles(id)
- total_score numeric not null, max_score numeric not null
- correct int not null, incorrect int not null, unanswered int not null
- is_simulated boolean not null default true
- marked_at timestamptz not null default now()
- theory_pending boolean not null default false  (added in 0007)

### `result_details`  (created in 0001)
- attempt_id uuid references results(attempt_id) on delete cascade
- subject_id uuid references subjects(id)
- score numeric not null, max_score numeric not null

### `notifications`  (created in 0001)
- id uuid primary key default gen_random_uuid()
- user_id uuid not null references profiles(id) on delete cascade
- message text not null, read boolean not null default false
- created_at timestamptz not null default now()

### `audit_logs`  (created in 0001)
- id bigint generated always as identity primary key
- actor_id uuid, action text not null, entity text, entity_id text
- detail jsonb, created_at timestamptz not null default now()

### `student_subject_selections`  (created in 0002)
- user_id uuid not null references profiles(id) on delete cascade
- subject_id uuid not null references subjects(id) on delete cascade
- created_at timestamptz not null default now()

### `platform_settings`  (created in 0004)
- key text primary key, value jsonb not null
- verified boolean not null default false, note text
- updated_at timestamptz not null default now()

### `student_jamb_choice`  (created in 0004)
- user_id uuid primary key references profiles(id) on delete cascade
- course_id uuid not null references courses(id)
- updated_at timestamptz not null default now()

### `question_imports`  (created in 0006)
- id uuid primary key
- user_id uuid not null references profiles(id)
- organisation_id uuid references organisations(id)
- filename text, body exam_body
- total_rows int not null default 0, imported int not null default 0
- duplicates int not null default 0, failed int not null default 0
- errors jsonb not null default '[]'
- created_at timestamptz not null default now()

### `attempt_questions`  (created in 0007)
- attempt_id uuid not null references examination_attempts(id) on delete cascade
- question_id uuid not null references questions(id)
- position int not null

### `attempt_events`  (created in 0007)
- id bigint generated always as identity primary key
- attempt_id uuid not null references examination_attempts(id) on delete cascade
- event text not null, created_at timestamptz not null default now()

### `theory_marks`  (created in 0007)
- attempt_id uuid not null, question_id uuid not null
- marks_awarded numeric not null check (marks_awarded >= 0), comment text
- marked_by uuid references profiles(id), marked_at timestamptz not null default now()

### `rate_limits`  (created in 0010)
- user_id uuid not null, key text not null, window_start timestamptz not null, hits int not null default 0

## Functions by migration

- **0001_core_schema.sql**: `auth_org`, `auth_role`, `handle_new_user`, `is_super`, `save_answer`, `start_attempt`, `submit_attempt`
- **0002_student_features.sql**: `set_my_subjects`, `student_stats`
- **0003_school_portal.sql**: `handle_new_user`, `school_overview`
- **0004_jamb_engine.sql**: `set_jamb_plan`, `start_attempt`, `validate_jamb_plan`
- **0005_syllabus_modules.sql**: `check_question_body`, `check_topic_body`, `set_syllabus_status`
- **0006_question_bank.sql**: `_upsert_question`, `get_question_for_edit`, `import_questions`, `save_question`, `set_question_hash`
- **0007_exam_engine.sql**: `_can_manage_exam`, `_can_mark`, `_compute_result`, `_finalise_attempt`, `_setting_num`, `assemble_exam`, `clear_exam_questions`, `close_my_expired`, `create_jamb_mock`, `create_practice`, `exam_brief`, `exam_participation`, `exam_question_counts`, `expire_all_attempts`, `get_attempt_questions`, `get_attempt_result`, `has_attempt`, `log_attempt_event`, `mark_theory`, `my_exams`, `pending_theory`, `save_answers`, `start_attempt`, `submit_attempt`, `topic_question_counts`
- **0008_reports_analytics.sql**: `approve_pending_questions`, `exam_report`, `platform_analytics`, `student_trend`, `student_weak_topics`
- **0009_super_admin.sql**: `_set_role`, `admin_bulk_set_role`, `admin_list_orgs`, `admin_list_users`, `admin_run_expiry`, `admin_set_org_suspended`, `admin_set_role`, `auth_org`, `auth_org_raw`, `database_health`
- **0010_hardening.sql**: `_finalise_attempt`, `_rate_limit`, `create_jamb_mock`, `create_practice`, `exam_guard`, `import_questions`, `mark_theory`, `save_answers`, `start_attempt`

## Key rules
- Students never read `questions`, `question_options`, `question_answer_keys` or `attempt_questions` directly; they use functions.
- `body` (JAMB/WAEC/NECO) is checked by triggers so WAEC and NECO records can never mix.
- Every school-owned row has an `organisation_id`; policies compare it with `auth_org()`.
- Internal helpers start with an underscore and are not callable by clients.