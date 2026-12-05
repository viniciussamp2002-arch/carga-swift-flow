-- Privileged runner: edits only inside a rolled-back subtransaction.
DO $test$
DECLARE uid uuid; o public.ocorrencias; n public.notas_fiscais; item jsonb; rejected boolean;
BEGIN
 SELECT r.user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.role IN ('administrador','operacional') AND p.status_acesso='ativo' LIMIT 1;
 SELECT x.* INTO o FROM public.ocorrencias x JOIN public.notas_fiscais nf ON nf.id=x.nota_id WHERE x.excluida_em IS NULL AND jsonb_array_length(nf.itens_xml)>1 LIMIT 1;
 IF uid IS NULL OR o.id IS NULL THEN RAISE EXCEPTION 'Office account and occurrence with fiscal products required'; END IF;
 SELECT * INTO n FROM public.notas_fiscais WHERE id=o.nota_id;
 SELECT value INTO item FROM jsonb_array_elements(n.itens_xml) WHERE value->>'numero' IS DISTINCT FROM o.item_numero LIMIT 1;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
  PERFORM public.editar_produto_ocorrencia(o.id,item->>'numero',4,'FAKE','avaria','Teste transacional','Correção de produto',false);
  IF NOT EXISTS(SELECT 1 FROM public.ocorrencias WHERE id=o.id AND item_numero=item->>'numero' AND produto_codigo=item->>'codigo' AND unidade=item->>'unidade' AND quantidade=4) THEN RAISE EXCEPTION 'Product/quantity edit failed'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.ocorrencia_eventos WHERE ocorrencia_id=o.id AND anterior->>'item_numero' IS NOT DISTINCT FROM o.item_numero AND atual->>'item_numero'=item->>'numero' AND usuario_id=uid) THEN RAISE EXCEPTION 'Before/after audit missing'; END IF;
  rejected:=false;
  BEGIN PERFORM public.editar_produto_ocorrencia(o.id,'NOT-IN-NOTE',4,'','avaria','Teste','Correção',false); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%não pertence%' THEN rejected:=true; ELSE RAISE; END IF; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Foreign product accepted'; END IF;
  rejected:=false;
  BEGIN PERFORM public.editar_produto_ocorrencia(o.id,item->>'numero',0,'','avaria','Teste','Correção',false); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%positiva%' THEN rejected:=true; ELSE RAISE; END IF; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Zero quantity accepted'; END IF;
  PERFORM public.editar_produto_ocorrencia(o.id,'',0,'','avaria','Teste sem produto','Retirar produto incorreto',false);
  IF NOT EXISTS(SELECT 1 FROM public.ocorrencias WHERE id=o.id AND item_numero IS NULL AND produto_codigo IS NULL AND produto_descricao IS NULL AND quantidade_item IS NULL) THEN RAISE EXCEPTION 'Product removal failed'; END IF;
  rejected:=false;
  BEGIN PERFORM public.editar_produto_ocorrencia(o.id,'',0,'','avaria','Teste',' ',true); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%motivo%' THEN rejected:=true; ELSE RAISE; END IF; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Missing deletion reason accepted'; END IF;
  PERFORM public.editar_produto_ocorrencia(o.id,'',0,'','avaria','Teste','Exclusão de teste',true);
  IF NOT EXISTS(SELECT 1 FROM public.ocorrencias WHERE id=o.id AND excluida_em IS NOT NULL AND exclusao_motivo='Exclusão de teste' AND status='resolvida') THEN RAISE EXCEPTION 'Retained deletion failed'; END IF;
  IF (SELECT itens_xml FROM public.notas_fiscais WHERE id=n.id) IS DISTINCT FROM n.itens_xml THEN RAISE EXCEPTION 'Fiscal products were changed'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  rejected:=false;
  BEGIN PERFORM public.editar_produto_ocorrencia(o.id,'',0,'','avaria','Teste','Sem acesso',true); EXCEPTION WHEN OTHERS THEN IF SQLERRM='Acesso não autorizado' THEN rejected:=true; ELSE RAISE; END IF; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unauthorized editor accepted'; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback checks';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'PASS: edit product/quantity, fiscal identity, audit, unlink, retained deletion, reason and access; all writes rolled back';
 END;
END $test$;