\set ON_ERROR_STOP on
COPY (SELECT sequence,occurred_at,operator_name,action,subject,old_value,new_value
      FROM zincc.workspace_admin_event WHERE workspace_id=:'workspace'::uuid ORDER BY sequence)
TO STDOUT WITH (FORMAT csv, HEADER true);
