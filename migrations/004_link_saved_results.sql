BEGIN;

CREATE FUNCTION public.shape_link_saved_result(target_workshop uuid, account_email text, roster_name text)
RETURNS TABLE (outcome text, participant_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    member_id text;
    linked_id uuid;
    saved record;
    display_name text;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.shape_workshops w WHERE w.id = target_workshop
        AND w.owner_user_id = current_setting('shape.user_id', true)
    ) THEN
        RAISE EXCEPTION 'Only the workshop owner can link saved results' USING ERRCODE = '42501';
    END IF;

    BEGIN
        SELECT u.id::text INTO STRICT member_id FROM neon_auth."user" u
        WHERE lower(btrim(u.email)) = lower(btrim(account_email));
    EXCEPTION
        WHEN no_data_found THEN RETURN QUERY SELECT 'no-account', NULL::uuid; RETURN;
        WHEN too_many_rows THEN RETURN QUERY SELECT 'ambiguous-account', NULL::uuid; RETURN;
    END;

    SELECT p.id INTO linked_id FROM public.shape_workshop_participants p
    WHERE p.workshop_id = target_workshop AND p.user_id = member_id AND p.shared;
    IF FOUND THEN
        RETURN QUERY SELECT 'already-linked', linked_id;
        RETURN;
    END IF;

    SELECT r.version, r.categories, r.updated_at, r.answers->>'participantName' AS saved_name,
        (SELECT count(*)::int FROM jsonb_object_keys(r.answers) AS question(key)
         WHERE question.key ~ '^q[1-9][0-9]*$') AS answered
    INTO saved FROM public.shape_results r WHERE r.user_id = member_id;
    IF NOT FOUND THEN
        RETURN QUERY SELECT 'no-result', NULL::uuid;
        RETURN;
    END IF;

    display_name := coalesce(nullif(btrim(roster_name), ''), nullif(btrim(saved.saved_name), ''));
    IF display_name IS NULL OR char_length(display_name) > 80 OR display_name ~ '[[:cntrl:]]' THEN
        RETURN QUERY SELECT 'need-name', NULL::uuid;
        RETURN;
    END IF;

    INSERT INTO public.shape_workshop_participants
        (workshop_id, user_id, participant_name, shared, source, categories, version, answered, updated_at)
    VALUES (target_workshop, member_id, display_name, true, 'member', saved.categories,
        saved.version, saved.answered, saved.updated_at)
    ON CONFLICT (workshop_id, user_id) DO NOTHING
    RETURNING id INTO linked_id;
    IF FOUND THEN
        RETURN QUERY SELECT 'linked', linked_id;
        RETURN;
    END IF;

    SELECT p.id INTO linked_id FROM public.shape_workshop_participants p
    WHERE p.workshop_id = target_workshop AND p.user_id = member_id AND p.shared;
    IF FOUND THEN
        RETURN QUERY SELECT 'already-linked', linked_id;
    ELSE
        RETURN QUERY SELECT 'unavailable', NULL::uuid;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.shape_link_saved_result(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shape_link_saved_result(uuid, text, text) TO shape_app;

COMMIT;
