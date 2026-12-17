DO $migration$
DECLARE definition text; old_clause text := 'IF b->>''unidade'' NOT IN (''kg'',''tonelada'',''fixo'') THEN RAISE EXCEPTION ''Unidade inválida''; END IF;'; new_clause text := 'IF b->>''unidade'' NOT IN (''kg'',''tonelada'',''fixo'',''percentual'') THEN RAISE EXCEPTION ''Unidade inválida''; END IF; IF b->>''unidade''=''percentual'' AND ((b->>''tarifa'')::numeric<=0 OR (b->>''tarifa'')::numeric>=100) THEN RAISE EXCEPTION ''Informe o percentual da faixa sobre o valor da NF (maior que zero e menor que 100)''; END IF;';
BEGIN
  SELECT pg_get_functiondef('public.tg_freight_version()'::regprocedure) INTO definition;
  IF position(old_clause IN definition)=0 THEN RAISE EXCEPTION 'Validação de unidade não encontrada; nenhuma alteração aplicada'; END IF;
  EXECUTE replace(definition,old_clause,new_clause);
END $migration$;