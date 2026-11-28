CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Evaluations table
CREATE TABLE IF NOT EXISTS public.evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    decision VARCHAR(16) NOT NULL CHECK (decision IN ('ALLOW', 'REVIEW', 'BLOCK')),
    intent_match BOOLEAN NOT NULL DEFAULT false,
    intent_status TEXT NOT NULL DEFAULT 'UNCERTAIN' CHECK (intent_status IN ('MATCH', 'MISMATCH', 'UNCERTAIN')),
    user_intent JSONB NOT NULL DEFAULT '{}'::jsonb,
    transaction_inspection JSONB NOT NULL DEFAULT '{}'::jsonb,
    reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    simulation_attempted BOOLEAN NOT NULL DEFAULT false,
    simulation_success BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure columns exist if `evaluations` already existed from an earlier run
ALTER TABLE public.evaluations
    ADD COLUMN IF NOT EXISTS decision VARCHAR(16) NOT NULL DEFAULT 'ALLOW',
    ADD COLUMN IF NOT EXISTS intent_match BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS intent_status TEXT NOT NULL DEFAULT 'UNCERTAIN' CHECK (intent_status IN ('MATCH', 'MISMATCH', 'UNCERTAIN')),
    ADD COLUMN IF NOT EXISTS user_intent JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS transaction_inspection JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS reasons TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN IF NOT EXISTS simulation_attempted BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS simulation_success BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.evaluations
    ALTER COLUMN simulation_success DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_evaluations_created_at
    ON public.evaluations (created_at DESC);

-- Policies table
CREATE TABLE IF NOT EXISTS public.policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    max_transfer_sol NUMERIC(18, 9) NOT NULL DEFAULT 1.0,
    require_simulation BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.policies
    ADD COLUMN IF NOT EXISTS max_transfer_sol NUMERIC(18, 9) NOT NULL DEFAULT 1.0,
    ADD COLUMN IF NOT EXISTS require_simulation BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Seed default policy row if empty
INSERT INTO public.policies (max_transfer_sol)
SELECT 1.0
WHERE NOT EXISTS (SELECT 1 FROM public.policies);

ALTER TABLE public.policies
    ADD COLUMN IF NOT EXISTS review_unsupported_transactions BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE public.policies
SET
    review_unsupported_transactions = COALESCE(review_unsupported_transactions, true),
    updated_at = NOW();

-- Refresh Supabase PostgREST schema cache
NOTIFY pgrst, 'reload schema';
