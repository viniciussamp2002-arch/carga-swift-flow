CREATE OR REPLACE FUNCTION public.simular_frete(_regras jsonb, _peso numeric, _valor numeric, _km numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$ DECLARE metodo text:=_regras->>'metodo'; tarifa numeric:=coalesce((_regras->>'tarifa')::numeric,0); base numeric:=0; total numeric:=0; v numeric; bc numeric; trib numeric:=0; adv numeric:=0; extras numeric:=0; b jsonb; op jsonb; passos jsonb:='[]'; unidade text; arr boolean:=coalesce(_regras->>'arredondar_etapas','false')='true'; BEGIN IF _peso<0 OR _valor<0 THEN RAISE EXCEPTION 'Peso ou valor inválido'; END IF; IF metodo='faixas' THEN IF _km IS NULL THEN RETURN jsonb_build_object('situacao','aguardando_distancia','total',NULL); END IF; IF _regras->>'limites_inclusivos'='true' AND (_km<>trunc(_km) OR _km<0) THEN RETURN jsonb_build_object('situacao','calculo_pendente','erro','Informe quilômetros inteiros','total',NULL); END IF; SELECT value INTO b FROM jsonb_array_elements(_regras->'faixas') WHERE _km<=(value->>'fim')::numeric AND (CASE WHEN _regras->>'limites_inclusivos'='true' THEN _km>=(value->>'inicio')::numeric ELSE (_km>(value->>'inicio')::numeric OR (_km=0 AND (value->>'inicio')::numeric=0)) END) ORDER BY (value->>'inicio')::numeric LIMIT 1; IF b IS NULL THEN RETURN jsonb_build_object('situacao','calculo_pendente','erro','Distância fora das faixas','total',NULL); END IF; tarifa:=(b->>'tarifa')::numeric; unidade:=b->>'unidade'; ELSE unidade:=metodo; END IF; base:=CASE unidade WHEN 'kg' THEN _peso*tarifa WHEN 'tonelada' THEN _peso/1000*tarifa WHEN 'percentual' THEN CASE WHEN _regras->>'base_percentual'='contratual' THEN coalesce((_regras->>'base_contratual')::numeric,0) ELSE _valor END *tarifa/100 WHEN 'fixo' THEN tarifa ELSE NULL END; IF base IS NULL THEN RETURN jsonb_build_object('situacao','calculo_pendente','total',NULL); END IF; IF arr THEN base:=round(base,2); END IF; total:=base; FOR op IN SELECT value FROM jsonb_array_elements(coalesce(_regras->'operacoes','[]')) LOOP bc:=CASE op->>'base' WHEN 'nf' THEN _valor WHEN 'frete' THEN base WHEN 'contratual' THEN coalesce((_regras->>'base_contratual')::numeric,0) ELSE total END; IF op->>'uf' IS NOT NULL OR op->>'cidade' IS NOT NULL OR op->>'regiao' IS NOT NULL THEN CONTINUE; END IF; v:=(op->>'valor')::numeric; IF op->>'tipo'='minimo' THEN v:=greatest(v-total,0); ELSIF op->>'tipo'<>'fixo' THEN IF op->>'por_dentro'='true' THEN IF v>=100 THEN RAISE EXCEPTION 'Percentual inválido'; END IF; v:=bc/(1-v/100)-bc; ELSE v:=bc*v/100; END IF; END IF; IF arr THEN v:=round(v,2); END IF; total:=total+v; IF op->>'tipo' IN ('icms','iss') THEN trib:=trib+v; ELSIF op->>'tipo'='percentual' THEN adv:=adv+v; ELSE extras:=extras+v; END IF; passos:=passos||jsonb_build_array(jsonb_build_object('nome',op->>'nome','tipo',op->>'tipo','base',bc,'valor',round(v,2))); END LOOP; total:=greatest(total,coalesce((_regras->>'minimo')::numeric,0)); RETURN jsonb_build_object('situacao','pre_calculado','peso',_peso,'valor_nf',_valor,'distancia',_km,'faixa',b,'tarifa',tarifa,'base',round(base,2),'ad_valorem',round(adv,2),'adicionais',round(extras,2),'tributos',round(trib,2),'passos',passos,'total',round(total,2)); END $function$;

CREATE OR REPLACE FUNCTION public.recalcular_fretes_calculados(_fornecedor uuid)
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
    JOIN financeiro f ON f.nota_fiscal_id=n.id
    JOIN calculos_frete c ON c.id=f.calculo_id
    WHERE regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g')=doc
      AND c.total IS NOT NULL
      AND f.estado_frete NOT IN ('conferido','pronto_faturamento','faturado')
      AND NOT EXISTS(SELECT 1 FROM cobranca_itens ci WHERE ci.ativo AND ci.financeiro_id=f.id)
    ORDER BY n.created_at
  LOOP
    total_n:=total_n+1;
    BEGIN
      calc:=private.prepare_freight(r.id,'Recálculo das notas já calculadas pela regra de frete');
      SELECT c.total, c.memoria->>'erro' INTO tot, err FROM calculos_frete c WHERE c.id=calc;
      IF tot IS NULL THEN
        err:=coalesce(nullif(err,''),'Cálculo pendente');
        pend:=jsonb_set(pend,ARRAY[err],to_jsonb(coalesce((pend->>err)::int,0)+1));
      ELSE
        ok_n:=ok_n+1;
        INSERT INTO historico(entidade,entidade_id,acao,descricao,user_id) VALUES('nota',r.id,'frete_recalculado','Recálculo das notas já calculadas pela regra de frete',auth.uid());
      END IF;
    EXCEPTION WHEN OTHERS THEN
      err:=SQLERRM;
      pend:=jsonb_set(pend,ARRAY[err],to_jsonb(coalesce((pend->>err)::int,0)+1));
    END;
  END LOOP;
  RETURN jsonb_build_object('total',total_n,'calculadas',ok_n,'pendentes',total_n-ok_n,'motivos',pend);
END $function$;

REVOKE ALL ON FUNCTION public.recalcular_fretes_calculados(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recalcular_fretes_calculados(uuid) TO authenticated, service_role;