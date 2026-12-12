CREATE TABLE IF NOT EXISTS public.shape_results (
    user_id text PRIMARY KEY CHECK (user_id <> ''),
    version integer NOT NULL,
    categories jsonb NOT NULL CHECK (jsonb_typeof(categories) = 'array'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shape_results ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    CREATE POLICY shape_profile_owner ON public.shape_results
        USING (user_id = current_setting('shape.user_id', true))
        WITH CHECK (user_id = current_setting('shape.user_id', true));
EXCEPTION WHEN duplicate_object THEN
    NULL;
END
$$;

GRANT USAGE ON SCHEMA public TO shape_app;
GRANT SELECT, INSERT, UPDATE ON public.shape_results TO shape_app;
