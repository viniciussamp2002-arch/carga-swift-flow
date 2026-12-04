-- Run through the privileged database data-query tool. All operational writes
-- are inside a subtransaction deliberately rolled back, including snapshots.
DO $test$
DECLARE ids uuid[]; gid uuid; fixed numeric; manual_id uuid; n_id uuid;
BEGIN
  BEGIN
    SELECT array_agg(n.id ORDER BY n.id), n.grupo_importacao INTO ids, gid
    FROM public.notas_fiscais n
    JOIN public.fornecedores s ON s.cnpj=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g')
    WHERE s.nome ILIKE '%itam%' AND n.cidade='PICOS' AND n.grupo_importacao IS NOT NULL
    GROUP BY n.grupo_importacao HAVING count(*)=3 LIMIT 1;
    IF ids IS NULL THEN RAISE EXCEPTION 'Fixture required: three grouped Itambé notes in Picos'; END IF;
    FOREACH n_id IN ARRAY ids LOOP
      PERFORM private.prepare_freight(n_id,'Verificação transacional da taxa única');
    END LOOP;
    SELECT sum((c.memoria->>'adicionais')::numeric) INTO fixed
    FROM public.financeiro f JOIN public.calculos_frete c ON c.id=f.calculo_id
    WHERE f.nota_fiscal_id=ANY(ids);
    IF fixed IS DISTINCT FROM 88.81 THEN RAISE EXCEPTION 'Grouped fixed value: expected 88.81, got %',fixed; END IF;

    UPDATE public.notas_fiscais SET grupo_importacao=NULL WHERE id=ANY(ids);
    SELECT sum((c.memoria->>'adicionais')::numeric) INTO fixed
    FROM public.financeiro f JOIN public.calculos_frete c ON c.id=f.calculo_id
    WHERE f.nota_fiscal_id=ANY(ids);
    IF fixed IS DISTINCT FROM 266.43 THEN RAISE EXCEPTION 'Ungrouped: expected 266.43, got %',fixed; END IF;

    UPDATE public.notas_fiscais SET grupo_importacao=gid WHERE id=ANY(ids);
    SELECT sum((c.memoria->>'adicionais')::numeric) INTO fixed
    FROM public.financeiro f JOIN public.calculos_frete c ON c.id=f.calculo_id
    WHERE f.nota_fiscal_id=ANY(ids);
    IF fixed IS DISTINCT FROM 88.81 THEN RAISE EXCEPTION 'Regrouped: expected 88.81, got %',fixed; END IF;

    manual_id:=ids[1];
    PERFORM set_config('app.frete_manual','1',true);
    UPDATE public.financeiro SET valor_manual=123.45 WHERE nota_fiscal_id=manual_id;
    PERFORM set_config('app.frete_manual','0',true);
    UPDATE public.notas_fiscais SET grupo_importacao=NULL WHERE id=ANY(ids);
    UPDATE public.notas_fiscais SET grupo_importacao=gid WHERE id=ANY(ids);
    IF NOT EXISTS(SELECT 1 FROM public.financeiro WHERE nota_fiscal_id=manual_id AND valor_manual=123.45 AND valor_frete=123.45) THEN
      RAISE EXCEPTION 'Manual override must survive both grouping changes';
    END IF;
    RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback successful regression checks';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN
    RAISE NOTICE 'PASS: fixed once; ungroup restores; regroup fixes; manual value preserved; all writes rolled back';
  END;
END $test$;