CREATE OR REPLACE FUNCTION public.recalcular_fretes_pendentes(_fornecedor uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE doc text; r record; calc uuid; tot numeric; err text; total_n int:=0; ok_n int:=0; pend jsonb:='{}'::jsonb;
BEGIN
  IF NOT private.can_finance(auth.uid()) THEN RAISE EXCEPTION 'Acesso não autorizado'; END IF;
  SELECT cnpj INTO doc FROM fornecedores WHERE id=_fornecedor;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fornecedor não encontrado'; END IF;
  FOR r IN
    SELECT n.id FROM notas_fiscais n
    LEFT JOIN financeiro f ON f.nota_fiscal_id=n.id
    LEFT JOIN calculos_frete c ON c.id=f.calculo_id
    WHERE regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g')=doc
      AND c.total IS NULL
      AND coalesce(f.estado_frete,'') NOT IN ('conferido','pronto_faturamento','faturado')
      AND NOT EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=f.id)
    ORDER BY n.created_at
  LOOP
    total_n:=total_n+1;
    BEGIN
      calc:=private.prepare_freight(r.id,'Recálculo das notas pendentes pela regra de frete');
      SELECT c.total, c.memoria->>'erro' INTO tot, err FROM calculos_frete c WHERE c.id=calc;
      IF tot IS NULL THEN
        err:=coalesce(nullif(err,''),'Cálculo pendente');
        pend:=jsonb_set(pend,ARRAY[err],to_jsonb(coalesce((pend->>err)::int,0)+1));
      ELSE
        ok_n:=ok_n+1;
        INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',r.id,'frete_recalculado','Recálculo das notas pendentes pela regra de frete',auth.uid());
      END IF;
    EXCEPTION WHEN OTHERS THEN
      err:=SQLERRM;
      pend:=jsonb_set(pend,ARRAY[err],to_jsonb(coalesce((pend->>err)::int,0)+1));
    END;
  END LOOP;
  RETURN jsonb_build_object('total',total_n,'calculadas',ok_n,'pendentes',total_n-ok_n,'motivos',pend);
END $function$;

REVOKE ALL ON FUNCTION public.recalcular_fretes_pendentes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalcular_fretes_pendentes(uuid) TO authenticated, service_role;