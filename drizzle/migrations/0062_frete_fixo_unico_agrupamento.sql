CREATE OR REPLACE FUNCTION private.freight_fixed_scope(_rules jsonb, _charge boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT jsonb_set(_rules,'{operacoes}',coalesce((SELECT jsonb_agg(op ORDER BY pos)
 FROM jsonb_array_elements(coalesce(_rules->'operacoes','[]')) WITH ORDINALITY AS x(op,pos)
 WHERE _charge OR NOT (coalesce(op->>'tipo','')='fixo' AND coalesce(op->>'substitui_base','false')<>'true'
 AND (coalesce(op->>'por_agrupamento','false')='true' OR (nullif(op->>'cidade','') IS NOT NULL AND coalesce(op->>'nome','') LIKE 'Valor fixo — %')))), '[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION private.freight_fixed_scope(jsonb,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.note_freight_table(_note public.notas_fiscais)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH supplier AS (SELECT id FROM fornecedores WHERE cnpj=regexp_replace(coalesce(_note.cnpj_emissor,''),'\D','','g')),
 latest AS (SELECT DISTINCT ON (t.nome) t.* FROM tabelas_frete t JOIN supplier s ON s.id=t.fornecedor_id
 WHERE t.inicio<=coalesce(_note.data_emissao,current_date) AND (t.fim IS NULL OR t.fim>=coalesce(_note.data_emissao,current_date)) ORDER BY t.nome,t.versao DESC,t.created_at DESC),
 candidates AS (SELECT id FROM latest WHERE ativo)
 SELECT CASE WHEN _note.tabela_frete_id IS NOT NULL THEN
 (SELECT t.id FROM tabelas_frete t JOIN supplier s ON s.id=t.fornecedor_id WHERE t.id=_note.tabela_frete_id AND t.ativo AND t.inicio<=coalesce(_note.data_emissao,current_date) AND (t.fim IS NULL OR t.fim>=coalesce(_note.data_emissao,current_date)))
 ELSE (SELECT min(id::text)::uuid FROM candidates HAVING count(*)=1) END;
$$;
REVOKE ALL ON FUNCTION private.note_freight_table(public.notas_fiscais) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION private.freight_group_rules(_rules jsonb,_nota uuid,_table uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE n notas_fiscais; owner_id uuid; scoped jsonb;
BEGIN
 SELECT * INTO n FROM notas_fiscais WHERE id=_nota;
 IF n.grupo_importacao IS NULL THEN RETURN _rules; END IF;
 SELECT x.id INTO owner_id FROM notas_fiscais x
 WHERE x.grupo_importacao=n.grupo_importacao
 AND x.carga_entrada_id IS NOT DISTINCT FROM n.carga_entrada_id
 AND regexp_replace(coalesce(x.cnpj_destinatario,''),'\D','','g')=regexp_replace(coalesce(n.cnpj_destinatario,''),'\D','','g')
 AND regexp_replace(coalesce(x.cnpj_emissor,''),'\D','','g')=regexp_replace(coalesce(n.cnpj_emissor,''),'\D','','g')
 AND lower(trim(coalesce(nullif(x.destino_entrega_cidade,''),x.cidade)))=lower(trim(coalesce(nullif(n.destino_entrega_cidade,''),n.cidade)))
 AND upper(trim(coalesce(nullif(x.destino_entrega_uf,''),x.uf,'')))=upper(trim(coalesce(nullif(n.destino_entrega_uf,''),n.uf,'')))
 AND private.note_freight_table(x)=_table
 ORDER BY x.created_at,x.id LIMIT 1;
 scoped:=private.freight_fixed_scope(_rules,coalesce(owner_id=_nota,true));
 RETURN scoped||jsonb_build_object('fixo_agrupamento',jsonb_build_object('grupo',n.grupo_importacao,'nota_responsavel',owner_id,'cobrado_nesta_nota',coalesce(owner_id=_nota,true)));
END $$;
REVOKE ALL ON FUNCTION private.freight_group_rules(jsonb,uuid,uuid) FROM PUBLIC,anon,authenticated;
DO $change$
DECLARE old_def text; new_def text;
BEGIN
 SELECT pg_get_functiondef('private.prepare_freight(uuid,text)'::regprocedure) INTO old_def;
 new_def:=replace(old_def,'SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;',
 'PERFORM 1 FROM cargas_entrada WHERE id=(SELECT carga_entrada_id FROM notas_fiscais WHERE id=_nota) FOR UPDATE;
  SELECT * INTO n FROM notas_fiscais WHERE id=_nota FOR UPDATE;');
 new_def:=replace(new_def,'regras:=private.freight_city_rules(t.regras,city,destination_uf);',
 'regras:=private.freight_city_rules(private.freight_group_rules(t.regras,_nota,t.id),city,destination_uf);');
 IF new_def=old_def OR position('private.freight_group_rules(t.regras,_nota,t.id)' in new_def)=0 OR position('PERFORM 1 FROM cargas_entrada' in new_def)=0 THEN RAISE EXCEPTION 'Estrutura do cálculo mudou: ajuste não aplicado'; END IF;
 EXECUTE new_def;
END $change$;
CREATE OR REPLACE FUNCTION private.guard_freight_group_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[];
BEGIN
 IF NEW.grupo_importacao IS NOT DISTINCT FROM OLD.grupo_importacao THEN RETURN NEW; END IF;
 PERFORM 1 FROM cargas_entrada WHERE id=coalesce(NEW.carga_entrada_id,OLD.carga_entrada_id) FOR UPDATE;
 SELECT array_agg(id ORDER BY id) INTO ids FROM notas_fiscais
 WHERE id=OLD.id OR grupo_importacao=OLD.grupo_importacao OR grupo_importacao=NEW.grupo_importacao;
 PERFORM 1 FROM financeiro WHERE nota_fiscal_id=ANY(ids) ORDER BY nota_fiscal_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM financeiro f WHERE f.nota_fiscal_id=ANY(ids)
 AND (f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo))) THEN
 RAISE EXCEPTION 'Agrupamento bloqueado: há frete conferido, faturado ou em cobrança entre as notas afetadas';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.guard_freight_group_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_freight_group_change BEFORE UPDATE OF grupo_importacao ON public.notas_fiscais FOR EACH ROW EXECUTE FUNCTION private.guard_freight_group_change();
CREATE OR REPLACE FUNCTION private.refresh_group_freight()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE ids uuid[]; groups uuid[]; r record;
BEGIN
 IF TG_OP='INSERT' THEN
 SELECT array_agg(id),array_agg(DISTINCT grupo_importacao) INTO ids,groups FROM new_freight_rows WHERE grupo_importacao IS NOT NULL;
 ELSE
 SELECT array_agg(n.id),array_agg(DISTINCT g.gid) FILTER (WHERE g.gid IS NOT NULL) INTO ids,groups
 FROM new_freight_rows n JOIN old_freight_rows o USING(id)
 CROSS JOIN LATERAL (VALUES(n.grupo_importacao),(o.grupo_importacao)) g(gid)
 WHERE n.grupo_importacao IS DISTINCT FROM o.grupo_importacao
 OR ((n.grupo_importacao IS NOT NULL OR o.grupo_importacao IS NOT NULL) AND
 (n.cnpj_emissor IS DISTINCT FROM o.cnpj_emissor OR n.cnpj_destinatario IS DISTINCT FROM o.cnpj_destinatario
 OR n.destino_entrega_cidade IS DISTINCT FROM o.destino_entrega_cidade OR n.destino_entrega_uf IS DISTINCT FROM o.destino_entrega_uf
 OR n.cidade IS DISTINCT FROM o.cidade OR n.uf IS DISTINCT FROM o.uf OR n.tabela_frete_id IS DISTINCT FROM o.tabela_frete_id OR n.data_emissao IS DISTINCT FROM o.data_emissao));
 END IF;
 IF ids IS NULL THEN RETURN NULL; END IF;
 FOR r IN SELECT n.id FROM notas_fiscais n WHERE (n.id=ANY(ids) OR n.grupo_importacao=ANY(groups)) ORDER BY n.carga_entrada_id,n.id LOOP
 IF NOT EXISTS(SELECT 1 FROM financeiro f WHERE f.nota_fiscal_id=r.id AND
 (f.estado_frete IN ('conferido','pronto_faturamento','faturado') OR EXISTS(SELECT 1 FROM cobranca_itens i WHERE i.financeiro_id=f.id AND i.ativo))) THEN
 PERFORM private.prepare_freight(r.id,'Atualização do adicional fixo único do agrupamento');
 END IF;
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.refresh_group_freight() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER refresh_group_freight_insert AFTER INSERT ON public.notas_fiscais REFERENCING NEW TABLE AS new_freight_rows FOR EACH STATEMENT EXECUTE FUNCTION private.refresh_group_freight();
CREATE TRIGGER refresh_group_freight_update AFTER UPDATE ON public.notas_fiscais REFERENCING NEW TABLE AS new_freight_rows OLD TABLE AS old_freight_rows FOR EACH STATEMENT EXECUTE FUNCTION private.refresh_group_freight();
DO $tests$
DECLARE rules jsonb:='{"metodo":"faixas","limites_inclusivos":true,"arredondar_etapas":true,"minimo":0,"faixas":[{"inicio":0,"fim":100,"tarifa":299.52,"unidade":"tonelada"}],"operacoes":[{"nome":"Valor fixo — 42 A 100","tipo":"fixo","base":"acumulado","valor":79.39,"cidade":"ALTOS","uf":"PI"},{"nome":"ICMS","tipo":"icms","base":"acumulado","por_dentro":true,"valor":22.5}]}'; a jsonb; b jsonb; c jsonb;
BEGIN
 a:=public.simular_frete(private.freight_city_rules(private.freight_fixed_scope(rules,true),'ALTOS','PI'),100,0,50);
 b:=public.simular_frete(private.freight_city_rules(private.freight_fixed_scope(rules,false),'ALTOS','PI'),100,0,50);
 IF (a->>'total')::numeric<>141.08 OR (b->>'total')::numeric<>38.65 OR (a->>'total')::numeric+2*(b->>'total')::numeric<>218.38 THEN RAISE EXCEPTION 'Teste falhou: 79,39 deve ser cobrado uma vez para três notas'; END IF;
 c:=private.freight_fixed_scope('{"operacoes":[{"nome":"Outra taxa","tipo":"fixo","valor":10},{"nome":"Tarifa legada","tipo":"fixo","valor":40.13,"cidade":"TERESINA","substitui_base":true}]}',false);
 IF jsonb_array_length(c->'operacoes')<>2 THEN RAISE EXCEPTION 'Taxas alheias ao agrupamento não podem ser removidas'; END IF;
END $tests$;