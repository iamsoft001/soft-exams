
-- Preserve official JAMB institution identifiers and metadata.

ALTER TABLE public.institutions
ADD COLUMN IF NOT EXISTS jamb_institution_id BIGINT,
ADD COLUMN IF NOT EXISTS jamb_inst_type INTEGER,
ADD COLUMN IF NOT EXISTS jamb_inst_category INTEGER,
ADD COLUMN IF NOT EXISTS daps_code TEXT,
ADD COLUMN IF NOT EXISTS caps_code TEXT,
ADD COLUMN IF NOT EXISTS abbreviation TEXT,
ADD COLUMN IF NOT EXISTS official_address TEXT,
ADD COLUMN IF NOT EXISTS school_name TEXT,
ADD COLUMN IF NOT EXISTS jamb_raw_data JSONB;

-- Each official JAMB institution ID must identify one record.
CREATE UNIQUE INDEX IF NOT EXISTS
institutions_jamb_institution_id_unique
ON public.institutions (jamb_institution_id)
WHERE jamb_institution_id IS NOT NULL;

-- Indexes for institution filtering and lookup.
CREATE INDEX IF NOT EXISTS
institutions_jamb_inst_type_idx
ON public.institutions (jamb_inst_type);

CREATE INDEX IF NOT EXISTS
institutions_jamb_inst_category_idx
ON public.institutions (jamb_inst_category);
