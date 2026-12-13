# Set up a SHAPE workshop

Apply `migrations/003_workshops.sql` using a database migration account after the two profile migrations. Use a test database or branch for the first run. The existing app connection uses the `shape_app` role and keeps its existing environment variables.

The workshop owner signs into SHAPE and gets their ID from **Profile → Profile ID for leader access**. Create the workshop from the migration account with the owner’s exact ID.

```sql
INSERT INTO public.shape_workshops (church_name, title, owner_user_id)
VALUES ('Church name', 'Workshop title', 'owner-profile-id');
```

The owner can then open **Menu → Leader dashboard**, copy the signup link, and grant access by profile ID. A leader can view shared summaries. A helper can also enter handed-in paper inventories and assist members who grant access to their individual answers.

- Send the **workshop signup link** to participants to use the workshop sharing default. A normal SHAPE link saves privately. Workshop sharing starts when the participant saves their result. They can change it in **Profile → Workshop results**.
- For paper intake, check the participant’s choice on the first page. A helper adds one participant at a time, imports their pages, resolves flagged answers, and saves. A participant who chooses private can use SHAPE’s own upload route.
- For a paper participant without a login, give them their seven-day claim code directly. They can claim the result from their own SHAPE profile and keep it private if they choose.
- Corrected workshop results appear under **Profile → Workshop results**. A member can remove helper access there when they’re finished.

Run `node Tests/run-workshops.mjs` to exercise the workshop migration and access rules against an in-memory PostgreSQL database. Run `node Tests/run-paper.mjs` to verify the current printout and scanner. Before inviting participants, verify a participant and a non-staff sign-in as well as the owner account on the deployed environment.
