BEGIN;

CREATE TABLE public.shape_workshops (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    church_name text NOT NULL CHECK (length(btrim(church_name)) BETWEEN 1 AND 120),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    invite_code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
    owner_user_id text NOT NULL CHECK (owner_user_id <> ''),
    accepting boolean NOT NULL DEFAULT true
);

CREATE TABLE public.shape_workshop_staff (
    workshop_id uuid REFERENCES public.shape_workshops(id) ON DELETE CASCADE,
    user_id text CHECK (user_id <> ''),
    role text NOT NULL CHECK (role IN ('leader', 'helper')),
    PRIMARY KEY (workshop_id, user_id)
);

CREATE TABLE public.shape_workshop_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workshop_id uuid NOT NULL REFERENCES public.shape_workshops(id) ON DELETE CASCADE,
    user_id text CHECK (user_id <> ''),
    participant_name text NOT NULL CHECK (length(btrim(participant_name)) BETWEEN 1 AND 80),
    shared boolean NOT NULL,
    help_requested boolean NOT NULL DEFAULT false,
    source text NOT NULL CHECK (source IN ('member', 'assisted')),
    answers jsonb CHECK (answers IS NULL OR jsonb_typeof(answers) = 'object'),
    categories jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(categories) = 'array'),
    version integer NOT NULL,
    answered integer NOT NULL DEFAULT 0 CHECK (answered >= 0),
    revision uuid NOT NULL DEFAULT gen_random_uuid(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    claim_hash text UNIQUE,
    claim_expires_at timestamptz,
    UNIQUE (workshop_id, user_id),
    CHECK (source = 'assisted' OR (claim_hash IS NULL AND ((answers IS NOT NULL) = help_requested))),
    CHECK (NOT help_requested OR (source = 'member' AND shared)),
    CHECK (claim_hash IS NULL OR (user_id IS NULL AND claim_expires_at IS NOT NULL))
);

CREATE INDEX shape_workshop_roster ON public.shape_workshop_participants (workshop_id, participant_name) WHERE shared;

CREATE TABLE public.shape_workshop_edits (
    participant_id uuid NOT NULL REFERENCES public.shape_workshop_participants(id) ON DELETE CASCADE,
    revision uuid NOT NULL,
    actor_user_id text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now(),
    previous_answers jsonb NOT NULL CHECK (jsonb_typeof(previous_answers) = 'object'),
    PRIMARY KEY (participant_id, revision)
);

ALTER TABLE public.shape_workshop_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shape_workshop_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shape_workshop_edits ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.shape_workshop_role(workshop uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
    SELECT CASE WHEN w.owner_user_id = current_setting('shape.user_id', true) THEN 'owner'
        ELSE (SELECT s.role FROM public.shape_workshop_staff s
              WHERE s.workshop_id = w.id AND s.user_id = current_setting('shape.user_id', true)) END
    FROM public.shape_workshops w WHERE w.id = workshop
$$;

CREATE POLICY shape_staff_read ON public.shape_workshop_staff FOR SELECT USING (
    user_id = current_setting('shape.user_id', true) OR EXISTS (
        SELECT 1 FROM public.shape_workshops w
        WHERE w.id = workshop_id AND w.owner_user_id = current_setting('shape.user_id', true)
    )
);

CREATE POLICY shape_staff_manage ON public.shape_workshop_staff FOR ALL USING (
    EXISTS (SELECT 1 FROM public.shape_workshops w
        WHERE w.id = workshop_id AND w.owner_user_id = current_setting('shape.user_id', true))
);

CREATE POLICY shape_participant_read ON public.shape_workshop_participants FOR SELECT USING (
    user_id = current_setting('shape.user_id', true)
    OR (shared AND public.shape_workshop_role(workshop_id) IS NOT NULL)
    OR (claim_hash = current_setting('shape.claim_hash', true) AND claim_expires_at > now())
);

CREATE POLICY shape_participant_insert ON public.shape_workshop_participants FOR INSERT WITH CHECK (
    (source = 'member' AND user_id = current_setting('shape.user_id', true))
    OR (source = 'assisted' AND shared AND user_id IS NULL AND public.shape_workshop_role(workshop_id) IN ('owner', 'helper'))
);

CREATE POLICY shape_participant_update ON public.shape_workshop_participants FOR UPDATE USING (
    user_id = current_setting('shape.user_id', true)
    OR (shared AND ((source = 'assisted' AND user_id IS NULL) OR help_requested)
        AND public.shape_workshop_role(workshop_id) IN ('owner', 'helper'))
    OR (claim_hash = current_setting('shape.claim_hash', true) AND claim_expires_at > now())
) WITH CHECK (
    user_id = current_setting('shape.user_id', true)
    OR (shared AND ((source = 'assisted' AND user_id IS NULL) OR help_requested)
        AND public.shape_workshop_role(workshop_id) IN ('owner', 'helper'))
);

CREATE POLICY shape_edit_read ON public.shape_workshop_edits FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.shape_workshop_participants p WHERE p.id = participant_id AND (
        p.user_id = current_setting('shape.user_id', true)
        OR (p.shared AND ((p.source = 'assisted' AND p.user_id IS NULL) OR p.help_requested)
            AND public.shape_workshop_role(p.workshop_id) IN ('owner', 'helper'))
    ))
);

CREATE POLICY shape_edit_insert ON public.shape_workshop_edits FOR INSERT WITH CHECK (
    actor_user_id = current_setting('shape.user_id', true) AND EXISTS (
        SELECT 1 FROM public.shape_workshop_participants p WHERE p.id = participant_id
        AND p.shared AND ((p.source = 'assisted' AND p.user_id IS NULL) OR p.help_requested)
        AND public.shape_workshop_role(p.workshop_id) IN ('owner', 'helper')
    )
);

GRANT SELECT ON public.shape_workshops TO shape_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shape_workshop_staff TO shape_app;
GRANT SELECT, INSERT, UPDATE ON public.shape_workshop_participants TO shape_app;
GRANT SELECT, INSERT ON public.shape_workshop_edits TO shape_app;

COMMIT;
