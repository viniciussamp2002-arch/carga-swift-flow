DO $migration$
DECLARE definition text; original text;
BEGIN
original := pg_get_functiondef('public.simular_frete(jsonb,numeric,numeric,numeric)'::regprocedure);
definition := replace(original, 'SELECT value INTO b FROM jsonb_array_elements(_regras->''faixas'') WHERE _km<=(value->>''fim'')::numeric AND (_km>(value->>''inicio'')::numeric OR (_km=0 AND (value->>''inicio'')::numeric=0))', 'IF _regras->>''limites_inclusivos''=''true'' AND (_km<>trunc(_km) OR _km<0) THEN RETURN jsonb_build_object(''situacao'',''calculo_pendente'',''erro'',''Informe quilômetros inteiros'',''total'',NULL); END IF; SELECT value INTO b FROM jsonb_array_elements(_regras->''faixas'') WHERE _km<=(value->>''fim'')::numeric AND (CASE WHEN _regras->>''limites_inclusivos''=''true'' THEN _km>=(value->>''inicio'')::numeric ELSE (_km>(value->>''inicio'')::numeric OR (_km=0 AND (value->>''inicio'')::numeric=0)) END)');
IF definition=original THEN RAISE EXCEPTION 'Unexpected freight engine definition'; END IF;
EXECUTE definition;
original := pg_get_functiondef('public.tg_freight_version()'::regprocedure);
definition := replace(original, '(b->>''fim'')::numeric<=(b->>''inicio'')::numeric', '(CASE WHEN NEW.regras->>''limites_inclusivos''=''true'' THEN (b->>''fim'')::numeric<(b->>''inicio'')::numeric OR (b->>''inicio'')::numeric<>trunc((b->>''inicio'')::numeric) OR (b->>''fim'')::numeric<>trunc((b->>''fim'')::numeric) ELSE (b->>''fim'')::numeric<=(b->>''inicio'')::numeric END)');
definition := replace(definition, 'prev<>-1 AND (b->>''inicio'')::numeric<>prev', 'prev<>-1 AND (b->>''inicio'')::numeric<>prev+(CASE WHEN NEW.regras->>''limites_inclusivos''=''true'' THEN 1 ELSE 0 END)');
IF definition=original THEN RAISE EXCEPTION 'Unexpected freight version definition'; END IF;
EXECUTE definition;
END $migration$;