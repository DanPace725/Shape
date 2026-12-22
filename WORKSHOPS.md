# Set up a SHAPE workshop

Apply `migrations/003_workshops.sql` and then `migrations/004_link_saved_results.sql` using the database owner after the two profile migrations. The owner needs read access to the Neon Auth users table. Use a test database or branch for the first run. The existing app connection uses the `shape_app` role and keeps its existing environment variables.

The workshop owner signs into SHAPE and gets their ID from **Profile → Profile ID for leader access**. Create the workshop from the migration account with the owner’s exact ID.

```sql
INSERT INTO public.shape_workshops (church_name, title, owner_user_id)
VALUES ('Church name', 'Workshop title', 'owner-profile-id');
```

The owner can then open **Menu → Leader dashboard**, copy the signup link, and grant access by profile ID. A leader can view shared summaries. The workshop owner can download the full PDF for a shared result. Helpers can upload handed-in paper inventories and download the full PDF when they already have access to the answers.

- Send the **workshop signup link** to participants to use the workshop sharing default. A normal SHAPE link saves privately. Workshop sharing starts when the participant saves their result. They can change it in **Profile → Workshop results**.
- To repair a missing workshop link, the owner can use **Leader dashboard → Participants → Link saved result** and enter the member’s SHAPE sign-in email. This adds the saved score summary to the roster. If the member already has a workshop record, its sharing setting stays in effect.
- For paper intake, check the participant’s choice on the first page. A helper adds one participant at a time, imports their pages, resolves flagged answers, and saves. A participant who chooses private can use SHAPE’s own upload route.
- For a paper participant without a login, give them their seven-day claim code directly. They can claim the result from their own SHAPE profile and keep it private if they choose.
- Participants who previously granted a helper access to individual answers can remove it under **Profile → Workshop results**. Saving a new submission also ends that access.

Run `node Tests/run-workshops.mjs` to exercise the workshop migration and access rules against an in-memory PostgreSQL database. Run `node Tests/run-paper.mjs` to verify the current printout and scanner. Before inviting participants, verify a participant and a non-staff sign-in as well as the owner account on the deployed environment.
