ALTER TABLE public.shape_results
    ADD COLUMN IF NOT EXISTS answers jsonb CHECK (jsonb_typeof(answers) = 'object');
