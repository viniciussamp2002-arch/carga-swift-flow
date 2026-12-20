-- Privileged test runner; every write rolls back in the subtransaction (ends with ROLLBACK_OK).
DO $test$
DECLARE uid uuid; drv uuid; a public.notas_fiscais; b public.notas_fiscais; rejected boolean; r jsonb; ids uuid[]; cnt int;
BEGIN
 SELECT user_id INTO uid FROM public.user_roles r JOIN public.profiles p ON p.id=r.user_id WHERE r.role IN ('operacional','administrador') AND p.status_acesso='ativo' LIMIT 1;
 SELECT user_id INTO drv FROM public.user_roles WHERE role='motorista' AND user_id NOT IN (SELECT user_id FROM public.user_roles WHERE role IN ('operacional','administrador')) LIMIT 1;
 SELECT n.* INTO a FROM public.notas_fiscais n JOIN public.cargas c ON c.id=n.carga_id WHERE n.status='em_rota' AND c.situacao='ativa' AND c.status='em_rota'
   AND NOT EXISTS(SELECT 1 FROM public.comprovantes k WHERE k.nota_id=n.id OR k.nota_envio_id=n.id) AND NOT EXISTS(SELECT 1 FROM public.entregas e WHERE e.nota_id=n.id) ORDER BY n.id LIMIT 1;
 SELECT n.* INTO b FROM public.notas_fiscais n JOIN public.cargas c ON c.id=n.carga_id WHERE n.status='em_rota' AND c.situacao='ativa' AND c.status='em_rota' AND n.id<>a.id
   AND NOT EXISTS(SELECT 1 FROM public.comprovantes k WHERE k.nota_id=n.id OR k.nota_envio_id=n.id) AND NOT EXISTS(SELECT 1 FROM public.entregas e WHERE e.nota_id=n.id) ORDER BY n.id LIMIT 1;
 IF uid IS NULL OR a.id IS NULL OR b.id IS NULL THEN RAISE EXCEPTION 'Office user and two en-route notes required'; END IF;
 BEGIN
   IF drv IS NOT NULL THEN
     PERFORM set_config('request.jwt.claim.sub',drv::text,true);
     PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',drv,'role','authenticated')::text,true);
     rejected:=false;
     BEGIN PERFORM public.recusar_nota_carga(a.id,'Cliente recusou'); EXCEPTION WHEN OTHERS THEN IF SQLERRM='Acesso não autorizado' THEN rejected:=true; ELSE RAISE; END IF; END;
     IF NOT rejected THEN RAISE EXCEPTION 'Driver refused a note'; END IF;
   END IF;
   PERFORM set_config('request.jwt.claim.sub',uid::text,true);
   PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
   -- A reason is required.
   rejected:=false;
   BEGIN PERFORM public.recusar_nota_carga(a.id,'  '); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%motivo%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Refusal without reason accepted'; END IF;
   -- Refusal: leaves the load as a refusal row, frozen as devolvida awaiting refatura, never a delivery.
   PERFORM public.recusar_nota_carga(a.id,'Nota vencida','voltou no caminhão',true);
   IF NOT EXISTS(SELECT 1 FROM public.notas_fiscais WHERE id=a.id AND status='devolvida' AND carga_id IS NULL AND refatura='aguardando') THEN RAISE EXCEPTION 'Refused note state wrong'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.carga_retornos WHERE nota_id=a.id AND carga_id=a.carga_id AND tipo='recusa' AND motivo LIKE 'Nota vencida%') THEN RAISE EXCEPTION 'Refusal row missing'; END IF;
   IF EXISTS(SELECT 1 FROM public.entregas WHERE nota_id=a.id) THEN RAISE EXCEPTION 'Refusal created a delivery'; END IF;
   -- Frozen: no delivery, no direct release.
   rejected:=false;
   BEGIN PERFORM public.baixa_direta_entrega(a.id,(now() AT TIME ZONE 'America/Fortaleza')::date); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%recusada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Refused note delivered'; END IF;
   rejected:=false;
   BEGIN UPDATE public.notas_fiscais SET status='disponivel' WHERE id=a.id; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%recusada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Refused note released directly'; END IF;
   -- Refatura needs a new number.
   rejected:=false;
   BEGIN PERFORM public.refaturar_nota(a.id,'[]'::jsonb); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%ao menos uma%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Empty refatura accepted'; END IF;
   rejected:=false;
   BEGIN PERFORM public.refaturar_nota(a.id,jsonb_build_array(jsonb_build_object('numero',a.numero,'cliente','X'))); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%diferente%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Same number accepted'; END IF;
   -- One refused note split into two new notes for different clients.
   SELECT count(*) INTO cnt FROM public.notas_fiscais;
   r:=public.refaturar_nota(a.id,jsonb_build_array(
     jsonb_build_object('numero','TESTE-REF-1','cliente','CLIENTE A','cidade','TERESINA','uf','pi','peso',100.5,'valor',2000,'volumes',10),
     jsonb_build_object('numero','TESTE-REF-2','cliente','CLIENTE B','cidade','PICOS','uf','PI','peso',50,'valor',1000,'volumes',5)));
   SELECT array_agg(v::uuid) INTO ids FROM jsonb_array_elements_text(r->'notas') v;
   IF array_length(ids,1)<>2 OR (SELECT count(*) FROM public.notas_fiscais)<>cnt+2 THEN RAISE EXCEPTION 'Two notes expected'; END IF;
   IF (SELECT count(*) FROM public.notas_fiscais WHERE id=ANY(ids) AND status='disponivel' AND recebida AND carga_id IS NULL AND fornecedor=a.fornecedor AND cnpj_emissor IS NOT DISTINCT FROM a.cnpj_emissor)<>2 THEN RAISE EXCEPTION 'New notes not available in the depot'; END IF;
   IF (SELECT count(*) FROM public.nota_refaturas WHERE nota_origem_id=a.id AND nota_nova_id=ANY(ids))<>2 THEN RAISE EXCEPTION 'Links missing'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.notas_fiscais WHERE id=a.id AND status='devolvida' AND refatura='refaturada' AND numero=a.numero) THEN RAISE EXCEPTION 'Origin not kept as refaturada'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.historico WHERE entidade_id=a.id AND acao='refatura' AND descricao LIKE '%TESTE-REF-1%' AND descricao LIKE '%TESTE-REF-2%') THEN RAISE EXCEPTION 'Origin history missing'; END IF;
   IF (SELECT count(*) FROM public.historico WHERE entidade_id=ANY(ids) AND acao='refatura_origem')<>2 THEN RAISE EXCEPTION 'New note history missing'; END IF;
   -- A typed number that this supplier already has in the system is never created twice.
   rejected:=false;
   BEGIN PERFORM public.refaturar_nota(a.id,jsonb_build_array(jsonb_build_object('numero','TESTE-REF-1','cliente','CLIENTE C'))); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%já está cadastrada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Existing note duplicated'; END IF;
   -- Other fields of a refused note stay editable.
   UPDATE public.notas_fiscais SET observacoes='teste' WHERE id=a.id;
   -- A new note cannot serve two refaturas, and a refaturada note cannot be undone.
   rejected:=false;
   BEGIN PERFORM public.refaturar_nota(a.id,jsonb_build_array(jsonb_build_object('id',ids[1]))); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%já está ligada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Note linked twice'; END IF;
   rejected:=false;
   BEGIN PERFORM public.desfazer_recusa_nota(a.id,'engano'); EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE '%já foi refaturada%' THEN rejected:=true; ELSE RAISE; END IF; END;
   IF NOT rejected THEN RAISE EXCEPTION 'Refaturada refusal undone'; END IF;
   -- Plain refusal, marked later as awaiting, then undone: available again and still out of the load.
   PERFORM public.recusar_nota_carga(b.id,'Cliente recusou');
   IF NOT EXISTS(SELECT 1 FROM public.notas_fiscais WHERE id=b.id AND status='devolvida' AND refatura IS NULL) THEN RAISE EXCEPTION 'Plain refusal state wrong'; END IF;
   PERFORM public.definir_refatura_nota(b.id,true);
   IF NOT EXISTS(SELECT 1 FROM public.notas_fiscais WHERE id=b.id AND refatura='aguardando') THEN RAISE EXCEPTION 'Awaiting flag not set'; END IF;
   PERFORM public.desfazer_recusa_nota(b.id,'registrada por engano');
   IF NOT EXISTS(SELECT 1 FROM public.notas_fiscais WHERE id=b.id AND status='disponivel' AND refatura IS NULL AND carga_id IS NULL) THEN RAISE EXCEPTION 'Undo did not release the note'; END IF;
   RAISE EXCEPTION 'ROLLBACK_OK';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_OK' THEN RAISE; END IF;
 END;
END $test$;
SELECT 'ROLLBACK_OK' AS resultado, (SELECT count(*) FROM public.nota_refaturas) AS refaturas_gravadas, (SELECT count(*) FROM public.notas_fiscais WHERE status='devolvida') AS recusadas_gravadas;
